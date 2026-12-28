import { createClient } from '@libsql/client/web'
import { getRecipes } from './_recipes.js'

const ACTOR = 'alduinxx~stop-shop-food-lion-giant-hannaford-scraper'
const SKIP = ['water', 'salt', 'pepper', 'salt and pepper']
const WEEK = 7 * 24 * 60 * 60 * 1000

async function detail(r: Response) {
  const body: any = await r.json().catch(() => ({}))
  return `Spoonacular says: ${body.message ?? r.status} (points used: ${r.headers.get('x-api-quota-used') ?? '?'}, left: ${r.headers.get('x-api-quota-left') ?? '?'}, key ends in ${process.env.SPOONACULAR_API_KEY?.trim().slice(-4) ?? 'none'})`
}

function limitMessage() {
  const reset = new Date()
  reset.setUTCHours(24, 0, 0, 0)
  const time = reset.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' })
  return `Your daily limit is reached. Try again after ${time}.`
}

async function getJson(url: string, init?: RequestInit) {
  const r = await fetch(url, init)
  if (r.status === 402 && url.includes('spoonacular')) throw new Error(`${limitMessage()} ${await detail(r)}`)
  if (!r.ok) throw new Error(`Lookup failed (${new URL(url).hostname}, ${r.status}).`)
  return r.json()
}
const apify = (path: string, body?: unknown) =>
  getJson(`https://api.apify.com/v2/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${process.env.APIFY_TOKEN}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })

export default async function handler(req: any, res: any) {
  const password = process.env.APP_PASSWORD
  if (!password || req.headers['x-app-password'] !== password) return res.status(401).end()
  const zip = String(req.query.zip ?? '')
  const week = Math.max(0, Number(req.query.week) || 0)
  if (!/^\d{5}$/.test(zip)) return res.status(400).json({ error: 'Add a 5-digit ZIP code to your profile.' })

  try {
    const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN })
    await db.execute('CREATE TABLE IF NOT EXISTS prices (key TEXT PRIMARY KEY, data TEXT, saved INTEGER NOT NULL)')
    await db.execute('CREATE TABLE IF NOT EXISTS runs (zip TEXT PRIMARY KEY, run TEXT NOT NULL, asked TEXT NOT NULL)')

    // collect a saved search first, so prices are kept even if Spoonacular is at its limit
    let pending = false
    const saved = (await db.execute({ sql: 'SELECT run, asked FROM runs WHERE zip = ?', args: [zip] })).rows[0]
    if (saved) {
      const { data: run } = await apify(`actor-runs/${saved.run}`)
      pending = ['READY', 'RUNNING', 'TIMING-OUT', 'ABORTING'].includes(run.status)
      if (!pending) {
        const products = await apify(`datasets/${run.defaultDatasetId}/items`)
        if (run.status !== 'SUCCEEDED' && !products.length) {
          await db.execute({ sql: 'DELETE FROM runs WHERE zip = ?', args: [zip] })
          throw new Error('The price lookup failed. Check the run in Apify.')
        }
        for (const name of JSON.parse(String(saved.asked)) as string[]) {
          const words = name.split(' ').map(w => w.replace(/e?s$/, ''))
          const match = products
            .filter((p: any) => p.price > 0 && words.every(w => String(p.name).toLowerCase().includes(w)))
            .sort((a: any, b: any) => a.price - b.price)[0]
          await db.execute({
            sql: 'INSERT OR REPLACE INTO prices (key, data, saved) VALUES (?, ?, ?)',
            args: [`${zip}|${name}`, match ? JSON.stringify({ product: match.name, size: match.size, price: match.price }) : null, Date.now()],
          })
        }
        await db.execute({ sql: 'DELETE FROM runs WHERE zip = ?', args: [zip] })
      }
    }
    if (pending && req.query.poll) return res.status(200).json({ pending })

    // both people's picked meals for the chosen week
    const plans = await db.execute('SELECT data FROM plans')
    const picked = plans.rows.flatMap(row =>
      JSON.parse(String(row.data)).slice(week * 7, week * 7 + 7).flat()
        .map((s: any) => s.options?.[s.pick]).filter(Boolean))
    if (!picked.length) return res.status(400).json({ error: 'No meals saved for that week. Make a plan first.' })

    const ids = [...new Set(picked.map((m: any) => Number(m.id)))]
    const recipes = await getRecipes(db, ids, list => getJson(`https://api.spoonacular.com/recipes/informationBulk?ids=${list}&includeNutrition=true&apiKey=${process.env.SPOONACULAR_API_KEY}`))
    const items = new Map<string, Record<string, number>>()
    for (const meal of picked) {
      const recipe = recipes.find((r: any) => r.id === meal.id)
      for (const ing of recipe?.extendedIngredients ?? []) {
        const name = String(ing.nameClean || ing.name).toLowerCase()
        if (SKIP.includes(name)) continue
        const { amount, unitShort } = ing.measures.us
        const units = items.get(name) ?? {}
        units[unitShort] = (units[unitShort] ?? 0) + amount * meal.servings / (recipe.servings || 1)
        items.set(name, units)
      }
    }

    const cache = await db.execute({ sql: 'SELECT key, data FROM prices WHERE saved > ?', args: [Date.now() - WEEK] })
    const prices = new Map(cache.rows.map(r => [String(r.key), r.data ? JSON.parse(String(r.data)) : null]))
    const missing = [...items.keys()].filter(n => !prices.has(`${zip}|${n}`)).slice(0, 40)

    if (req.method === 'POST' && !pending && missing.length) {
      const run = await apify(`acts/${ACTOR}/runs?timeout=900&maxTotalChargeUsd=1.1`, {
        banners: ['foodlion'], zipCode: zip, keywords: missing, maxProducts: Math.min(200, missing.length * 5),
      })
      await db.execute({
        sql: 'INSERT OR REPLACE INTO runs (zip, run, asked) VALUES (?, ?, ?)',
        args: [zip, run.data.id, JSON.stringify(missing)],
      })
      pending = true
    }

    res.status(200).json({
      pending,
      items: [...items].sort().map(([name, units]) => ({
        name,
        amount: Object.entries(units).map(([u, a]) => `${Math.round(a * 10) / 10} ${u}`.trim()).join(' + '),
        price: prices.get(`${zip}|${name}`),
      })),
    })
  } catch (e: any) {
    res.status(500).json({ error: e.message })
  }
}