import { useEffect, useState } from 'react'

type Entry = { id: number; day: string; name: string; calories: number }
type Food = { name: string; per100: number; grams: number }
type Props = { id: number; password: string; target: number }

const dayString = (ago: number) => {
  const d = new Date()
  d.setDate(d.getDate() - ago)
  return d.toLocaleDateString('en-CA') // YYYY-MM-DD in your time zone
}

export default function Log({ id, password, target }: Props) {
  const days = Array.from({ length: 14 }, (_, i) => dayString(13 - i))
  const [day, setDay] = useState(dayString(0))
  const [entries, setEntries] = useState<Entry[]>([])
  const [query, setQuery] = useState('')
  const [foods, setFoods] = useState<Food[]>([])
  const [name, setName] = useState('')
  const [calories, setCalories] = useState('')
  const [message, setMessage] = useState('')

  async function call(params: string, method = 'GET', body?: unknown) {
    try {
      const res = await fetch(`/api/log?id=${id}&from=${days[0]}${params}`, {
        method,
        headers: { 'x-app-password': password, 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setMessage('')
      return json
    } catch (e: any) {
      setMessage(e.message || 'Couldn’t reach the food log.')
    }
  }

  useEffect(() => { call('').then(rows => rows && setEntries(rows)) }, [])

  async function add() {
    const rows = await call('', 'POST', { day, name, calories })
    if (!rows) return
    setEntries(rows)
    setName('')
    setCalories('')
    setFoods([])
    setQuery('')
  }

  const total = (d: string) => entries.filter(e => e.day === d).reduce((sum, e) => sum + e.calories, 0)
  const top = Math.max(target, ...days.map(total), 1)
  const eaten = total(day)

  return (
    <section>
      <h2>Food log</h2>
      <label>Date<input type="date" value={day} min={days[0]} max={days[13]} onChange={e => setDay(e.target.value)} /></label>
      <p><strong>{eaten}</strong> of {target || '?'} calories{target > 0 && (eaten >= target ? '. Target hit.' : `. ${target - eaten} to go.`)}</p>
      {target > 0 && eaten >= target && (
        <div className="art-callout celebration">
          <img src="/target-hit.png" alt="Open cookbook with a gold star ribbon" />
          <span>Daily target reached!</span>
        </div>
      )}
      {entries.filter(e => e.day === day).length === 0 && (
        <div className="art-callout empty-state">
          <img src="/empty.png" alt="Open cookbook on a blank page" />
          <span>Your page is waiting for its first entry.</span>
        </div>
      )}

      {entries.filter(e => e.day === day).map(e => (
        <div className="option" key={e.id}>
          <span style={{ flex: 1 }}>{e.name}<small>{e.calories} calories</small></span>
          <a href="#" onClick={async ev => { ev.preventDefault(); const rows = await call(`&entry=${e.id}`, 'DELETE'); if (rows) setEntries(rows) }}>Remove</a>
        </div>
      ))}

      <label>Search foods<input value={query} onChange={e => setQuery(e.target.value)} placeholder="peanut butter" /></label>
      <button disabled={!query.trim()} onClick={async () => {
        const found = await call(`&search=${encodeURIComponent(query)}`)
        if (found) { setFoods(found); if (!found.length) setMessage('No foods found.') }
      }}>Search</button>
      {foods.map((f, i) => (
        <div className="option" key={i}>
          <span style={{ flex: 1 }}>{f.name}<small>{Math.round(f.per100 * f.grams / 100)} calories in {f.grams} g</small></span>
          <a href="#" onClick={ev => { ev.preventDefault(); setName(f.name); setCalories(String(Math.round(f.per100 * f.grams / 100))); setFoods([]) }}>Use</a>
        </div>
      ))}

      <div className="grid">
        <label>Food<input value={name} onChange={e => setName(e.target.value)} /></label>
        <label>Calories you ate<input type="number" min="1" value={calories} onChange={e => setCalories(e.target.value)} /></label>
      </div>
      <button onClick={add}>Add to log</button>
      <p role="status">{message}</p>

      <h2>Last 14 days</h2>
      <svg viewBox="0 0 280 110" width="100%" role="img" aria-label="Calories per day compared with your target">
        {days.map((d, i) => (
          <rect key={d} x={i * 20 + 3} y={100 - total(d) / top * 90} width="14" height={total(d) / top * 90} fill={target && total(d) >= target ? '#f2c218' : '#c9c4b0'}>
            <title>{d}: {total(d)} calories</title>
          </rect>
        ))}
        {target > 0 && <line x1="0" x2="280" y1={100 - target / top * 90} y2={100 - target / top * 90} stroke="#1f1d17" strokeDasharray="4 3" />}
        <line x1="0" x2="280" y1="100" y2="100" stroke="#e2ded0" />
      </svg>
      <small>Dashed line is your target. Yellow days hit it.</small>
    </section>
  )
}