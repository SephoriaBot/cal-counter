import { createClient } from '@libsql/client/web'

export default async function handler(req: any, res: any) {
  const password = process.env.APP_PASSWORD
  if (!password || req.headers['x-app-password'] !== password) return res.status(401).end()
  const person = Number(req.query.id)
  if (person !== 1 && person !== 2) return res.status(400).end()

  try {
    if (req.query.search) {
      const query = String(req.query.search).slice(0, 100)
      const find = async (dataType: string[], pageSize: number) => {
        const r = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${process.env.USDA_API_KEY}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ query, dataType, pageSize, requireAllWords: true }),
        })
        if (!r.ok) throw new Error(`Food search failed (${r.status}).`)
        return (await r.json()).foods
      }
      // everyday foods first, then packaged brands
      const [plain, branded] = await Promise.all([
        find(['Survey (FNDDS)', 'Foundation', 'SR Legacy'], 8), find(['Branded'], 6),
      ])
      return res.status(200).json([...plain, ...branded].flatMap((f: any) => {
        // calories per 100 g
        const energy = [1008, 2047, 2048]
          .map(id => f.foodNutrients.find((n: any) => n.nutrientId === id && n.unitName === 'KCAL'))
          .find(Boolean)
        if (!energy) return []
        const portions = (f.foodMeasures ?? [])
          .filter((m: any) => m.gramWeight > 0 && m.disseminationText && !/not specified/i.test(m.disseminationText))
          .map((m: any) => ({ label: m.disseminationText, grams: m.gramWeight }))
        const unit = String(f.servingSizeUnit ?? '').toLowerCase()
        if (f.servingSize > 0 && /^(g|grm|ml|mlt)$/.test(unit))
          portions.push({ label: f.householdServingFullText || 'serving', grams: f.servingSize })
        portions.push({ label: '1 oz', grams: 28.35 }, { label: '100 g', grams: 100 })
        const brand = f.brandName || f.brandOwner
        return [{ id: f.fdcId, name: brand ? `${f.description} (${brand})` : f.description, per100: energy.value, portions }]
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