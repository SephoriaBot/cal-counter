import { getTasty } from './_tasty.js'

// Recipe details, reused for at most an hour (Spoonacular's limit), then deleted.
const TABLE = 'CREATE TABLE IF NOT EXISTS recipe_cache (id INTEGER PRIMARY KEY, data TEXT, saved INTEGER)'

export async function saveRecipes(db: any, recipes: any[]) {
  await db.execute(TABLE)
  if (!recipes.length) return
  await db.batch(recipes.map(r => ({
    sql: 'INSERT OR REPLACE INTO recipe_cache (id, data, saved) VALUES (?, ?, ?)',
    args: [r.id, JSON.stringify(r), Date.now()],
  })))
}

export async function getRecipes(db: any, ids: number[], fetchJson: (ids: string) => Promise<any[]>) {
  await db.execute(TABLE)
  await db.execute({ sql: 'DELETE FROM recipe_cache WHERE saved < ?', args: [Date.now() - 3600000] })
  const { rows } = await db.execute('SELECT data FROM recipe_cache')
  const found: any[] = rows.map((r: any) => JSON.parse(String(r.data))).filter((r: any) => ids.includes(r.id))
  const missing = ids.filter(id => !found.some(r => r.id === id))
  const spoon = missing.filter(id => id > 0)
  const tasty = missing.filter(id => id < 0)
  const fresh = [
    ...(spoon.length ? await fetchJson(spoon.join(',')) : []),
    ...(tasty.length ? await getTasty(tasty) : []),
  ]
  await saveRecipes(db, fresh)
  return [...found, ...fresh]
}