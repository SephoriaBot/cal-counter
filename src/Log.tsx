import { useEffect, useMemo, useState } from 'react'

type Entry = { id: number; day: string; name: string; calories: number }
type Food = { id: number; name: string; per100: number; portions: { label: string; grams: number }[] }
type Props = { id: number; password: string; target: number }

const dayString = (ago: number) => {
  const d = new Date()
  d.setDate(d.getDate() - ago)
  return d.toLocaleDateString('en-CA')
}

export default function Log({ id, password, target }: Props) {
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => dayString(13 - i)), [])
  const [day, setDay] = useState(dayString(0))
  const [entries, setEntries] = useState<Entry[]>([])
  const [query, setQuery] = useState('')
  const [foods, setFoods] = useState<Food[]>([])
  const [name, setName] = useState('')
  const [calories, setCalories] = useState('')
  const [message, setMessage] = useState('')
  const [searching, setSearching] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)
  const [portion, setPortion] = useState(0)
  const [amount, setAmount] = useState('1')
  const [saving, setSaving] = useState(false)
  const [showForm, setShowForm] = useState(false)

  async function call(params: string, method = 'GET', body?: unknown) {
    try {
      const res = await fetch(`/api/log?id=${id}&from=${days[0]}${params}`, {
        method,
        headers: { 'x-app-password': password, 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Something went wrong.')
      setMessage('')
      return json
    } catch (e: unknown) {
      setMessage(e instanceof Error ? e.message : 'Couldn’t reach the food log.')
      return undefined
    }
  }

  useEffect(() => {
    let active = true
    call('').then(rows => { if (active && rows) setEntries(rows) })
    return () => { active = false }
  }, [])

  async function add(foodName = name, kcal = Number(calories)) {
    if (!foodName.trim() || !Number.isFinite(kcal) || kcal <= 0) {
      setMessage('Enter a food and a calorie amount greater than zero.')
      return
    }
    setSaving(true)
    const rows = await call('', 'POST', { day, name: foodName.trim(), calories: kcal })
    if (rows) {
      setEntries(rows)
      setName('')
      setCalories('')
      setFoods([])
      setQuery('')
      setPicked(null)
      setShowForm(false)
    }
    setSaving(false)
  }

  // search shortly after typing stops; ignore results for older text
  useEffect(() => {
    setFoods([])
    setPicked(null)
    setSearching(false)
    if (query.trim().length < 3) return
    let active = true
    const timer = setTimeout(async () => {
      setSearching(true)
      const found = await call(`&search=${encodeURIComponent(query.trim())}`)
      if (!active) return
      if (found) {
        setFoods(found)
        if (!found.length) setMessage('No foods found. Try fewer words or add it manually.')
      }
      setSearching(false)
    }, 500)
    return () => { active = false; clearTimeout(timer) }
  }, [query])

  const total = (d: string) => entries.filter(e => e.day === d).reduce((sum, e) => sum + e.calories, 0)
  const eaten = total(day)
  const remaining = target - eaten
  const progress = target > 0 ? Math.min(eaten / target, 1) : 0
  const dayEntries = entries.filter(e => e.day === day)
  const maxValue = Math.max(target, ...days.map(total), 1)
  const hitTarget = target > 0 && eaten >= target

  async function removeEntry(entryId: number) {
    const rows = await call(`&entry=${entryId}`, 'DELETE')
    if (rows) setEntries(rows)
  }

  return (
    <section className="food-log">
      <div className="log-heading">
        <div>
          <p className="eyebrow">YOUR DAILY RECORD</p>
          <h2>Food log</h2>
        </div>
        <label className="log-date">Day
          <input type="date" value={day} min={days[0]} max={days[13]} onChange={e => setDay(e.target.value)} />
        </label>
      </div>

      <div className={`calorie-card${hitTarget ? ' is-complete' : ''}`}>
        <div className="calorie-card-top">
          <span className="calorie-caption">Calories consumed</span>
          {hitTarget && <img className="goal-ribbon" src="/target-hit.png" alt="Daily calorie target reached" />}
        </div>
        <div className="calorie-number-row">
          <strong className="calorie-number">{eaten.toLocaleString()}</strong>
          <span className="calorie-of">/ {target > 0 ? target.toLocaleString() : '—'}</span>
        </div>
        <div className="calorie-track" role="progressbar" aria-label="Daily calorie target progress" aria-valuemin={0} aria-valuemax={target || 1} aria-valuenow={target > 0 ? Math.min(eaten, target) : 0}>
          <span style={{ width: `${progress * 100}%` }} />
        </div>
        <p className="calorie-note">{target > 0 ? (hitTarget ? 'Daily target reached. Well done!' : `${remaining.toLocaleString()} calories remaining`) : 'Set a daily target in your profile to track progress.'}</p>
      </div>

      <div className="log-section-heading">
        <h3>{dayEntries.length ? 'Today’s entries' : 'Your entries'}</h3>
        <span>{dayEntries.length} {dayEntries.length === 1 ? 'item' : 'items'}</span>
      </div>

      {dayEntries.length ? (
        <div className="food-entry-list">
          {dayEntries.map(entry => (
            <div className="food-entry" key={entry.id}>
              <div className="food-entry-mark" aria-hidden="true">✦</div>
              <div className="food-entry-info"><strong>{entry.name}</strong><small>{entry.calories.toLocaleString()} calories</small></div>
              <button className="text-button" type="button" onClick={() => removeEntry(entry.id)} aria-label={`Remove ${entry.name}`}>Remove</button>
            </div>
          ))}
        </div>
      ) : (
        <div className="log-empty-state">
          <img src="/empty.png" alt="An open cookbook with a blank page" />
          <p>No food logged for this day yet.</p>
          <span>Add your first entry below.</span>
        </div>
      )}

      <div className="add-food-panel">
        <div className="log-section-heading add-food-heading">
          <div><p className="eyebrow">BUILD YOUR DAILY RECORD</p><h3>Add food</h3></div>
          <button className="subtle-button" type="button" onClick={() => setShowForm(v => !v)} aria-expanded={showForm}>{showForm ? 'Close' : '+ Add manually'}</button>
        </div>
        <div className="food-search-row">
          <label className="search-label">Find a food<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Try oatmeal or peanut butter" /></label>
        </div>

        {searching && <p className="log-message" role="status">Searching…</p>}

        {foods.length > 0 && <div className="food-results" aria-label="Food search results">
          {foods.map(food => {
            const open = picked === food.id
            const size = food.portions[open ? portion : 0]
            const kcal = Math.round(food.per100 * size.grams / 100 * (open ? Number(amount) || 0 : 1))
            return <div className="food-result" key={food.id} style={{ flexWrap: 'wrap' }}>
              <div className="food-entry-info"><strong>{food.name}</strong><small>{kcal} calories{open ? '' : ` · ${size.label}`}</small></div>
              <button className="text-button" type="button" onClick={() => { setPicked(open ? null : food.id); setPortion(0); setAmount('1') }}>{open ? 'Cancel' : 'Choose'}</button>
              {open && <div className="portion-row">
                <input type="number" inputMode="decimal" min="0.25" step="0.25" aria-label="How many" value={amount} onChange={e => setAmount(e.target.value)} />
                <select aria-label="Portion size" value={portion} onChange={e => setPortion(Number(e.target.value))}>
                  {food.portions.map((p, i) => <option key={i} value={i}>{p.label} ({Math.round(p.grams)} g)</option>)}
                </select>
                <button className="add-entry-button" type="button" disabled={saving || kcal <= 0} onClick={() => add(food.name, kcal)}>Add</button>
              </div>}
            </div>
          })}
        </div>}

        {showForm && <div className="manual-food-form">
          <div className="grid">
            <label>Food name<input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Greek yogurt" /></label>
            <label>Calories<input type="number" inputMode="numeric" min="1" step="1" value={calories} onChange={e => setCalories(e.target.value)} placeholder=" e.g. 150" /></label>
          </div>
          <button className="add-entry-button" type="button" disabled={saving || !name.trim() || !calories || Number(calories) <= 0} onClick={() => add()}>{saving ? 'Adding…' : 'Add to food log'}</button>
        </div>}
      </div>

      {message && <p className="log-message" role="status">{message}</p>}

      <div className="history-panel">
        <div className="log-section-heading"><div><p className="eyebrow">A LOOK BACK</p><h3>Last 14 days</h3></div><span>Daily calories</span></div>
        <div className="history-chart-wrap">
          <svg className="history-chart" viewBox="0 0 280 118" role="img" aria-label="Bar chart of calories consumed over the last 14 days">
            {target > 0 && <line x1="0" x2="280" y1={100 - target / maxValue * 88} y2={100 - target / maxValue * 88} stroke="#8d7950" strokeDasharray="4 3" strokeWidth="1.5" />}
            {days.map((d, i) => {
              const value = total(d)
              const height = value ? Math.max(3, value / maxValue * 88) : 0
              return <g key={d}>
                <rect x={i * 20 + 3} y={100 - height} width="14" height={height} rx="3" fill={target > 0 && value >= target ? '#d4a92e' : '#c9c4b0'} />
                <title>{d}: {value} calories</title>
              </g>
            })}
            <line x1="0" x2="280" y1="101" y2="101" stroke="#e2ded0" />
          </svg>
        </div>
        <div className="chart-legend"><span><i className="legend-dot logged" /> Calories logged</span>{target > 0 && <span><i className="legend-line" /> Daily target</span>}</div>
      </div>
    </section>
  )
}
