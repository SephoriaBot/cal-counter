import { createClient } from '@libsql/client/web'
import { getRecipes } from './_recipes.js'

const STORES = ['Food Lion', 'Aldi', 'Walmart', 'Kroger', 'Target', 'Lidl', 'Publix']
const SKIP = ['water', 'ice', 'salt', 'pepper', 'salt and pepper', 'black pepper', 'kosher salt', 'sea salt']
const FILLER = /\b(fresh|freshly|dried|chopped|diced|sliced|minced|grated|shredded|ground|large|medium|small|boneless|skinless|organic|ripe|raw|cooked|lean|extra|virgin|low sodium|reduced fat|unsalted)\b/g

// recipe wording to store wording: "fresh chopped basil" -> "basil"
const simple = (name: string) =>
  name.replace(/^ground (?=beef|turkey|pork|chicken)/, 'ground_').replace(FILLER, '')
    .replace('ground_', 'ground ').replace(/[^a-z0-9% ]/g, ' ').replace(/\s+/g, ' ').trim() || name
// different recipe wordings for the same thing you buy
const SAME: [RegExp, string][] = [
  [/\b(cloves? (of )?garlic|garlic cloves?)\b/, 'garlic'],
  [/\b(scallions?|spring onions?|green onions?)\b/, 'green onion'],
  [/^(yellow|white|brown|sweet) onion$/, 'onion'],
  [/^(granny smith|gala|fuji|honeycrisp|red|green|tart) apple$|^granny smith$/, 'apple'],
  [/^(iceberg )?lettuce( leave)?$|^iceberg$/, 'lettuce'],
  [/^egg (white|yolk)$/, 'egg'],
  [/\b(parmigiano( reggiano)?|parmesan)( cheese)?\b/, 'parmesan'],
  [/^(all purpose|plain|white|wheat) flour$|^all purpose$/, 'flour'],
  [/^(granulated|white|caster) sugar$/, 'sugar'],
  [/^(whole|skim|2%|1%|cow s|dairy) milk$/, 'milk'],
  [/^(canola|vegetable|cooking) oil$/, 'vegetable oil'],
  [/^(flat leaf |italian )?parsley( leave)?$/, 'parsley'],
  [/^(cilantro|basil|mint|spinach) leave$/, '$1'],
]

const canon = (name: string) => {
  const plain = name.replace(/-/g, ' ')
  const kept = /sun ?dried|dried (cranberr|apricot|fruit|date|fig)/.test(plain)
  const one = (kept ? plain.replace(/sundried/, 'sun dried') : simple(plain))
    .replace(/ies$/, 'y').replace(/oes$/, 'o').replace(/(?<![su]|si)s$/, '')
  // stray single letters left over from recipe typos or symbols: "apple r" -> "apple"
  const tidy = one.replace(/( [a-z])+$/, '')
  return SAME.reduce((n, [from, to]) => n.replace(from, to), tidy)
}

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
type Offer = { store: string; product: string; price: number }

async function serp(query: string, zip: string): Promise<any[]> {
  const params = new URLSearchParams({
    engine: 'google_shopping', q: query, gl: 'us', hl: 'en', api_key: process.env.SERPAPI_KEY!,
  })
  let r = await fetch(`https://serpapi.com/search.json?${params}&location=${zip}`)
  let data: any = await r.json()
  // some ZIP codes aren't recognised as a location
  if (/location/i.test(data.error ?? '')) {
    r = await fetch(`https://serpapi.com/search.json?${params}`)
    data = await r.json()
  }
  if (/hasn't returned any results/i.test(data.error ?? '')) return []
  if (!r.ok || data.error) throw new Error(`Price search failed: ${data.error ?? r.status}`)
  return data.shopping_results ?? []
}

// cheapest matching product at each store: every main word, including the last
function offersFrom(term: string, results: any[]): Offer[] {
  const words = term.split(' ').map(w => w.replace(/(?<=o)es$|s$/, '').replace(/(?<=rr)y$/, ''))
  const has = (title: string, w: string) => new RegExp(`\\b${w}`).test(title)
  const need = words.length < 3 ? words.length : words.length - 1
  return STORES.flatMap(store => {
    const best = results
      .filter(p => {
        const title = String(p.title).toLowerCase()
        return String(p.source).toLowerCase().includes(store.toLowerCase()) && p.extracted_price > 0 &&
          has(title, words[words.length - 1]) && words.filter(w => has(title, w)).length >= need
      })
      .sort((a, b) => a.extracted_price - b.extracted_price)[0]
    return best ? [{ store, product: String(best.title), price: Number(best.extracted_price) }] : []
  })
}

async function lookUp(db: any, key: string, name: string, zip: string) {
  const term = name
  let offers = offersFrom(term, await serp(term, zip))
  // extra searches only where needed: your two stores, then Walmart if nothing turned up
  for (const store of ['Food Lion', 'Aldi', 'Walmart']) {
    if (offers.some(o => o.store === store) || (store === 'Walmart' && offers.length)) continue
    offers = offers.concat(offersFrom(term, await serp(`${term} ${store}`, zip)).filter(o => o.store === store))
  }
  await db.execute({
    sql: 'INSERT OR REPLACE INTO prices (key, data, saved) VALUES (?, ?, ?)',
    args: [key, JSON.stringify(offers), Date.now()],
  })
  return offers
}

export default async function handler(req: any, res: any) {
  const password = process.env.APP_PASSWORD
  if (!password || req.headers['x-app-password'] !== password) return res.status(401).end()
  const zip = String(req.query.zip ?? '')
  const from = Math.max(0, Number(req.query.from) || 0)
  const to = Math.min(from + 6, Math.max(from, Number(req.query.to) || from))
  const skip = new Set<string>(req.body?.skip ?? [])
  if (!req.query.planned && !/^\d{5}$/.test(zip)) return res.status(400).json({ error: 'Add a 5-digit ZIP code to your profile.' })

  try {
    const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN })
    await db.execute('CREATE TABLE IF NOT EXISTS prices (key TEXT PRIMARY KEY, data TEXT, saved INTEGER NOT NULL)')
    // how far into the plan either person has filled, for the day pickers
    if (req.query.planned) {
      const { rows: plans } = await db.execute('SELECT data FROM plans')
      const planned = Math.max(1, ...plans.map(r =>
        (JSON.parse(String(r.data)) as any[][]).reduce(
          (last, day, i) => (day.some(slot => slot.options?.[slot.pick]) ? i + 1 : last), 0)))
      return res.status(200).json({ planned })
    }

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
        const name = canon(String(ing.nameClean || ing.name).toLowerCase())
        if (SKIP.includes(name)) continue
        const { amount, unitShort } = ing.measures.us
        const units = items.get(name) ?? {}
        // "Tbsps" and "tbsp" are one unit; egg sizes aren't a unit
        const unit = String(unitShort).toLowerCase().replace(/s$/, '').replace(/^(small|medium|large)$/, '')
        units[unit] = (units[unit] ?? 0) + amount * meal.servings / (recipe.servings || 1)
        items.set(name, units)
      }
    }

    const prefix = `serp2|${zip}|`
    const cache = await db.execute({ sql: 'SELECT key, data FROM prices WHERE saved > ?', args: [Date.now() - WEEK] })
    const prices = new Map<string, Offer[]>(cache.rows
      .filter(r => String(r.key).startsWith(prefix))
      .map(r => [String(r.key), JSON.parse(String(r.data))]))
    let missing = [...items.keys()].filter(n => !skip.has(n) && !prices.has(prefix + n))

    if (req.method === 'POST') {
      // 8 at a time; the app asks again until the list is done
      const batch = missing.slice(0, 8)
      await Promise.all(batch.map(async name =>
        prices.set(prefix + name, await lookUp(db, prefix + name, name, zip))))
      missing = missing.slice(8)
    }

    res.status(200).json({
      pending: req.method === 'POST' && missing.length > 0,
      items: [...items].sort().map(([name, units]) => ({
        name,
        amount: Object.entries(units).map(([u, a]) => `${Math.round(a * 10) / 10} ${u}`.trim()).join(' + '),
        offers: prices.get(prefix + name),
      })),
    })
  } catch (e: any) {
    res.status(500).json({ error: e.message })
  }
}
