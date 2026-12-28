import { createClient } from '@libsql/client/web'

export default async function handler(req: any, res: any) {
  const password = process.env.APP_PASSWORD
  if (!password || req.headers['x-app-password'] !== password) return res.status(401).end()

  const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN })
  await db.execute('CREATE TABLE IF NOT EXISTS profile (id INTEGER PRIMARY KEY, data TEXT NOT NULL)')

  if (req.method === 'GET') {
    const { rows } = await db.execute('SELECT data FROM profile WHERE id = 1')
    return res.status(200).json(rows[0] ? JSON.parse(String(rows[0].data)) : null)
  }
  if (req.method === 'PUT') {
    const data = JSON.stringify(req.body)
    if (!data || data.length > 2000) return res.status(400).end()
    await db.execute({
      sql: 'INSERT INTO profile (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
      args: [data],
    })
    return res.status(204).end()
  }
  return res.status(405).end()
}
