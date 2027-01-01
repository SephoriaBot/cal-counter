import { createClient } from '@libsql/client/web'
import { getRecipes, saveRecipes } from './_recipes.js'
import { browseTasty } from './_tasty.js'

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
  image: r.image,
  makes: r.servings,
  calories: Math.round(r.nutrition?.nutrients?.find((n: any) => n.name === 'Calories')?.amount ?? 0),
})

type Item = { meal: number; pick: 0; options: { id: number; servings: number }[] }

// also converts plans saved by the older 3-choices version
const tidy = (days: any[]): Item[][] => days.map(day => day.flatMap((slot: any, i: number) => {
  const chosen = slot.options?.[slot.pick]
  return chosen ? [{ meal: slot.meal ?? i, pick: 0 as const, options: [chosen] }] : []
}))

// Spoonacular has no "lunch" type, so lunch is main courses ready in 30 minutes
const BROWSE: Record<string, string>[] = [
  { type: 'breakfast', maxSugar: '15' },
  { type: 'main course', maxReadyTime: '30' },
  { type: 'main course' },
]

export default async function handler(req: any, res: any) {
  const password = process.env.APP_PASSWORD
  if (!password || req.headers['x-app-password'] !== password) return res.status(401).end()
  const id = Number(req.query.id)
  if (id !== 1 && id !== 2) return res.status(400).end()

  try {
    if (req.query.browse !== undefined) {
      const kind = BROWSE[Number(req.query.browse)]
      if (!kind) return res.status(400).end()
      const diet = String(req.query.diet)
      const filters: Record<string, string> = {
        ...kind,
        excludeIngredients: String(req.query.avoid ?? '').slice(0, 300),
        addRecipeInformation: 'true', addRecipeNutrition: 'true', sort: 'random',
        number: '12', 
      }
      if (diet === 'Vegetarian') filters.diet = 'vegetarian'
      if (diet === 'Pescetarian') filters.diet = 'pescetarian'
      if (diet === 'Keto') filters.diet = 'ketogenic'
      if (diet === 'Gluten-free') filters.intolerances = 'gluten'
      if (diet === 'High-protein') filters.minProtein = '20'
      const category = String(req.query.category ?? '').slice(0, 30)
      if (category) filters.titleMatch = category
      // either source can fail (daily or monthly limit) and the other still shows
      const [spoonacular, tasty] = await Promise.allSettled([
        spoon('complexSearch', filters),
        browseTasty(Number(req.query.browse), diet, category, String(req.query.avoid ?? '')),
      ])
      if (spoonacular.status === 'rejected' && tasty.status === 'rejected') throw spoonacular.reason
      const found: any = spoonacular.status === 'fulfilled' ? spoonacular.value : { results: [], totalResults: 0 }
      const extra = tasty.status === 'fulfilled' ? tasty.value : []
      if (extra.length) {
        const cache = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN })
        await saveRecipes(cache, extra)
      }
      if (tasty.status === 'rejected') console.error(tasty.reason)
      return res.status(200).json({
        recipes: [...extra, ...found.results
          .filter((r: any) => !(req.query.browse === '0' && r.dishTypes?.includes('dessert')))]
          .map(simplify).filter((r: any) => r.calories > 0),
        more: found.totalResults > found.results.length || extra.length > 0,
      })
    }

    const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN })
    await db.execute('CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY, data TEXT NOT NULL)')
    const { rows } = await db.execute({ sql: 'SELECT data FROM plans WHERE id = ?', args: [id] })
    const days = tidy(rows[0] ? JSON.parse(String(rows[0].data)) : [])

    if (req.method === 'PUT') {
      const { action, day, meal, recipe, index, servings } = req.body ?? {}
      if (!Number.isInteger(day) || day < 0 || day > 27) return res.status(400).json({ error: 'Pick a day.' })
      while (days.length <= day) days.push([])
      if (action === 'add' && [0, 1, 2].includes(meal) && Number.isInteger(recipe))
        days[day].push({ meal, pick: 0, options: [{ id: recipe, servings: 1 }] })
      else if (action === 'remove' && days[day][index])
        days[day].splice(index, 1)
      else if (action === 'servings' && days[day][index] && servings >= 0.5 && servings <= 8)
        days[day][index].options[0].servings = servings
      else return res.status(400).json({ error: 'Couldn’t change the planner.' })
      await db.execute({
        sql: 'INSERT INTO plans (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
        args: [id, JSON.stringify(days)],
      })
      return res.status(200).json({ days })
    }

    // only the day on screen, to save Spoonacular points
    const shown = days[Number(req.query.day) || 0] ?? []
    const ids = [...new Set(shown.map(x => x.options[0].id))]
    const recipes = ids.length
      ? (await getRecipes(db, ids, list => spoon('informationBulk', { ids: list, includeNutrition: 'true' }))).map(simplify)
      : []
    res.status(200).json({ days, recipes })
  } catch (e: any) {
    res.status(500).json({ error: e.message })
  }
}