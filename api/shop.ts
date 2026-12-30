import { createClient } from '@libsql/client/web'
import { getRecipes } from './_recipes.js'

const ACTOR = 'alduinxx~stop-shop-food-lion-giant-hannaford-scraper'
const SKIP = ['water', 'ice', 'salt', 'pepper', 'salt and pepper', 'black pepper', 'kosher salt', 'sea salt']
const ALDI_ACTOR = 'zaiq~aldi-us-scraper'
const FILLER = /\b(fresh|freshly|dried|chopped|diced|sliced|minced|grated|shredded|ground|large|medium|small|boneless|skinless|organic|ripe|raw|cooked|lean|extra|virgin|low sodium|reduced fat|unsalted)\b/g

// recipe wording to store wording: "fresh chopped basil" -> "basil"
const simple = (name: string) =>
  name.replace(/^ground (?=beef|turkey|pork|chicken)/, 'ground_').replace(FILLER, '')
    .replace('ground_', 'ground ').replace(/[^a-z0-9% ]/g, ' ').replace(/\s+/g, ' ').trim() || name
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
  if (!r.ok) {
    const body: any = await r.json().catch(() => ({}))
    throw new Error(`Lookup failed (${new URL(url).hostname}, ${r.status}). ${body.error?.message ?? ''}`)
  }
  return r.json()
}
const apify = (path: string, body?: unknown) =>
  getJson(`https://api.apify.com/v2/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${process.env.APIFY_TOKEN}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })

const RUNNING = ['READY', 'RUNNING', 'TIMING-OUT', 'ABORTING']

type Product = { name: string; size: string; price: number; search?: string }

// best word match first, then cheapest; the main (last) word must be there
async function savePrice(db: any, key: string, term: string, products: Product[]) {
  const words = term.split(' ').map(w => w.replace(/(?<=o)es$|s$/, ''))
  const has = (title: string, w: string) => new RegExp(`\\b${w}`).test(title)
  const need = words.length < 3 ? words.length : words.length - 1
  const match = products
    .filter(p => p.price > 0 && (!p.search || p.search === term))
    .map(p => {
      const title = String(p.name).toLowerCase()
      return { ...p, score: words.filter(w => has(title, w)).length, head: has(title, words[words.length - 1]) }
    })
    .filter(p => p.head && p.score >= need)
    .sort((a, b) => b.score - a.score || a.price - b.price)[0]
  await db.execute({
    sql: 'INSERT OR REPLACE INTO prices (key, data, saved) VALUES (?, ?, ?)',
    args: [key, match ? JSON.stringify({ product: match.name, size: match.size, price: match.price }) : null, Date.now()],
  })
}

export default async function handler(req: any, res: any) {
  const password = process.env.APP_PASSWORD
  if (!password || req.headers['x-app-password'] !== password) return res.status(401).end()
  const zip = String(req.query.zip ?? '')
  const from = Math.max(0, Number(req.query.from) || 0)
  const to = Math.min(from + 6, Math.max(from, Number(req.query.to) || from))
  const skip = new Set<string>(req.body?.skip ?? [])
  if (!/^\d{5}$/.test(zip)) return res.status(400).json({ error: 'Add a 5-digit ZIP code to your profile.' })

  try {
    const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN })
    await db.execute('CREATE TABLE IF NOT EXISTS prices (key TEXT PRIMARY KEY, data TEXT, saved INTEGER NOT NULL)')
    await db.execute('CREATE TABLE IF NOT EXISTS runs (zip TEXT PRIMARY KEY, run TEXT NOT NULL, asked TEXT NOT NULL)')

    // collect a saved search first, so prices are kept even if Spoonacular is at its limit
    let pending = false
    const aldi = req.query.store === 'Aldi'
    const prefix = aldi ? `v2|aldi|${zip}|` : `v2|${zip}|`
    const job = aldi ? `aldi|${zip}` : zip
    const saved = (await db.execute({ sql: 'SELECT run, asked FROM runs WHERE zip = ?', args: [job] })).rows[0]
    if (saved) {
      const { data: run } = await apify(`actor-runs/${saved.run}`)
      pending = RUNNING.includes(run.status)
      if (!pending) {
        const found = await apify(`datasets/${run.defaultDatasetId}/items`)
        await db.execute({ sql: 'DELETE FROM runs WHERE zip = ?', args: [job] })
        if (run.status !== 'SUCCEEDED' && !found.length)
          throw new Error(`The price lookup failed. Check run ${saved.run} in Apify.`)
        const products: Product[] = aldi
          ? found.map((p: any) => ({ name: p.title, size: p.size, price: p.price, search: p.search }))
          : found
        for (const name of JSON.parse(String(saved.asked)) as string[])
          await savePrice(db, prefix + name, simple(name), products)
      }
    }
    if (pending && req.query.poll) return res.status(200).json({ pending })

    // both people's meals for the chosen days
    const plans = await db.execute('SELECT data FROM plans')
    const picked = plans.rows.flatMap(row =>
      JSON.parse(String(row.data)).slice(from, to + 1).flat()
        .map((s: any) => s.options?.[s.pick]).filter(Boolean))
    if (!picked.length) return res.status(400).json({ error: 'No meals planned for those days.' })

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
    const missing = [...items.keys()].filter(n => !skip.has(n) && !prices.has(prefix + n)).slice(0, 30)

    if (req.method === 'POST' && !pending && missing.length) {
      const terms = [...new Set(missing.map(simple))]
      const run = aldi
        ? await apify(`acts/${ALDI_ACTOR}/runs?timeout=600&maxTotalChargeUsd=1`, {
            searches: terms, zipCodes: [zip], maxProductsPerSearch: 8,
          })
        : await apify(`acts/${ACTOR}/runs?timeout=900&maxTotalChargeUsd=1.1`, {
            banners: ['foodlion'], zipCode: zip, keywords: terms, maxProducts: Math.min(200, terms.length * 6),
          })
      await db.execute({
        sql: 'INSERT OR REPLACE INTO runs (zip, run, asked) VALUES (?, ?, ?)',
        args: [job, run.data.id, JSON.stringify(missing)],
      })
      pending = true
    }

    res.status(200).json({
      pending,
      items: [...items].sort().map(([name, units]) => ({
        name,
        amount: Object.entries(units).map(([u, a]) => `${Math.round(a * 10) / 10} ${u}`.trim()).join(' + '),
        price: prices.get(prefix + name),
      })),
    })
  } catch (e: any) {
    res.status(500).json({ error: e.message })
  }
}
