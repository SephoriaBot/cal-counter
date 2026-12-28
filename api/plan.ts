import { createClient } from '@libsql/client/web'
import { getRecipes } from './_recipes.js'

const API = 'https://api.spoonacular.com/recipes'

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

async function spoon(path: string, params: Record<string, string>) {
  const url = `${API}/${path}?${new URLSearchParams({ ...params, apiKey: process.env.SPOONACULAR_API_KEY! })}`
  const r = await fetch(url)
  if (!r.ok) throw new Error(r.status === 402 ? `${limitMessage()} ${await detail(r)}` : await detail(r))
  return r.json()
}

const simplify = (r: any) => ({
  id: r.id,
  title: r.title,
  url: r.sourceUrl || r.spoonacularSourceUrl,
  calories: Math.round(r.nutrition?.nutrients?.find((n: any) => n.name === 'Calories')?.amount ?? 0),
})

export default async function handler(req: any, res: any) {
  const password = process.env.APP_PASSWORD
  if (!password || req.headers['x-app-password'] !== password) return res.status(401).end()
  const id = Number(req.query.id)
  if (id !== 1 && id !== 2) return res.status(400).end()

  try {
    const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN })
    await db.execute('CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY, data TEXT NOT NULL)')
    let days: { pick: number; options: { id: number; servings: number }[] }[][] = []
    let recipes: ReturnType<typeof simplify>[] = []

    if (req.method === 'PUT') {
      const { day, meal, pick } = req.body ?? {}
      const { rows } = await db.execute({ sql: 'SELECT data FROM plans WHERE id = ?', args: [id] })
      const saved = rows[0] ? JSON.parse(String(rows[0].data)) : []
      const slot = saved[day]?.[meal]
      if (!slot?.options?.[pick]) return res.status(400).json({ error: 'Make a new plan first.' })
      slot.pick = pick
      await db.execute({ sql: 'UPDATE plans SET data = ? WHERE id = ?', args: [JSON.stringify(saved), id] })
      return res.status(204).end()
    }

    if (req.method === 'POST') {
      const calories = Number(req.body?.calories)
      const weeks = [1, 2, 4].includes(Number(req.body?.weeks)) ? Number(req.body.weeks) : 1
      const diet = String(req.body?.diet)
      if (!(calories > 0)) return res.status(400).json({ error: 'Set a calorie target first.' })

      const filters: Record<string, string> = {
        excludeIngredients: String(req.body?.avoid ?? '').slice(0, 300),
        addRecipeInformation: 'true', addRecipeNutrition: 'true', sort: 'random',
      }
      if (diet === 'Vegetarian') filters.diet = 'vegetarian'
      if (diet === 'Pescetarian') filters.diet = 'pescetarian'
      if (diet === 'Keto') filters.diet = 'ketogenic'
      if (diet === 'Gluten-free') filters.intolerances = 'gluten'
      if (diet === 'High-protein') filters.minProtein = '20'

      const [breakfast, mains] = await Promise.all([
        spoon('complexSearch', { ...filters, type: 'breakfast', number: '12' }),
        spoon('complexSearch', { ...filters, type: 'main course', number: '24' }),
      ])
      const b = breakfast.results.map(simplify).filter((r: any) => r.calories > 0)
      const m = mains.results.map(simplify).filter((r: any) => r.calories > 0)
      if (!b.length || !m.length) return res.status(400).json({ error: 'No recipes matched. Try avoiding fewer foods.' })

      const meal = (r: any, share: number) => ({
        id: r.id,
        servings: Math.min(3, Math.max(1, Math.round((calories * share * 2) / r.calories) / 2)),
      })
      const slot = (pool: any[], start: number, share: number) => ({
        pick: 0,
        options: [...new Set([0, 1, 2].map(k => pool[(start + k) % pool.length]))].map(r => meal(r, share)),
      })
      days = Array.from({ length: weeks * 7 }, (_, i) => [
        slot(b, i * 3, 0.25),
        slot(m, i * 6, 0.35),
        slot(m, i * 6 + 3, 0.4),
      ])
      recipes = [...b, ...m]
      await db.execute({
        sql: 'INSERT INTO plans (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
        args: [id, JSON.stringify(days)],
      })
    } else {
      const { rows } = await db.execute({ sql: 'SELECT data FROM plans WHERE id = ?', args: [id] })
      if (rows[0]) {
        days = JSON.parse(String(rows[0].data))
        if (!days[0]?.[0]?.options) return res.status(400).json({ error: 'This plan is from the old version. Make a new one.' })
        // only the day on screen, to save Spoonacular points
        const shown = days[Number(req.query.day) || 0] ?? days[0]
        const ids = [...new Set(shown.flatMap(x => x.options.map(o => o.id)))]
        recipes = (await getRecipes(db, ids, list => spoon('informationBulk', { ids: list, includeNutrition: 'true' }))).map(simplify)
      }
    }
    res.status(200).json({ days, recipes })
  } catch (e: any) {
    res.status(500).json({ error: e.message })
  }
}
