import { createClient } from '@libsql/client/web'

export default async function handler(req: any, res: any) {
  const password = process.env.APP_PASSWORD
  if (!password || req.headers['x-app-password'] !== password) return res.status(401).end()
  const person = Number(req.query.id)
  if (person !== 1 && person !== 2) return res.status(400).end()

  try {
    if (req.query.search) {
      const params = new URLSearchParams({ api_key: process.env.USDA_API_KEY!, query: String(req.query.search), pageSize: '8' })
      const r = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?${params}`)
      if (!r.ok) throw new Error(`Food search failed (${r.status}).`)
      const { foods } = await r.json()
      return res.status(200).json(foods.flatMap((f: any) => {
        // calories per 100 g
        const energy = f.foodNutrients.find((n: any) => [1008, 2047, 2048].includes(n.nutrientId) && n.unitName === 'KCAL')
        if (!energy) return []
        const grams = f.servingSizeUnit?.toLowerCase().startsWith('g') ? f.servingSize : 100
        return [{ name: f.brandName ? `${f.description} (${f.brandName})` : f.description, per100: energy.value, grams }]
      }))
    }

    const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN })
    await db.execute('CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY, person INTEGER, day TEXT, name TEXT, calories INTEGER)')

    if (req.method === 'POST') {
      const { day, name, calories } = req.body ?? {}
      const kcal = Math.round(Number(calories))
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !String(name ?? '').trim() || !(kcal > 0 && kcal < 20000))
        return res.status(400).json({ error: 'Enter a food name and its calories.' })
      await db.execute({ sql: 'INSERT INTO log (person, day, name, calories) VALUES (?, ?, ?, ?)', args: [person, day, String(name).slice(0, 120), kcal] })
    }
    if (req.method === 'DELETE')
      await db.execute({ sql: 'DELETE FROM log WHERE id = ? AND person = ?', args: [Number(req.query.entry), person] })

    const { rows } = await db.execute({ sql: 'SELECT id, day, name, calories FROM log WHERE person = ? AND day >= ? ORDER BY id', args: [person, String(req.query.from ?? '')] })
    res.status(200).json(rows)
  } catch (e: any) {
    res.status(500).json({ error: e.message })
  }
}