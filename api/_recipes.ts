// Recipe details, reused for at most an hour (Spoonacular's limit), then deleted.
export async function getRecipes(db: any, ids: number[], fetchJson: (ids: string) => Promise<any[]>) {
  await db.execute('CREATE TABLE IF NOT EXISTS recipe_cache (id INTEGER PRIMARY KEY, data TEXT, saved INTEGER)')
  await db.execute({ sql: 'DELETE FROM recipe_cache WHERE saved < ?', args: [Date.now() - 3600000] })
  const { rows } = await db.execute('SELECT data FROM recipe_cache')
  const found: any[] = rows.map((r: any) => JSON.parse(String(r.data))).filter((r: any) => ids.includes(r.id))
  const missing = ids.filter(id => !found.some(r => r.id === id))
  if (missing.length) {
    const fresh = await fetchJson(missing.join(','))
    await db.batch(fresh.map(r => ({
      sql: 'INSERT OR REPLACE INTO recipe_cache (id, data, saved) VALUES (?, ?, ?)',
      args: [r.id, JSON.stringify(r), Date.now()],
    })))
    found.push(...fresh)
  }
  return found
}