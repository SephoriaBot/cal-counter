import { useState } from 'react'

type Data = {
  days: { id: number; servings: number }[][]
  recipes: { id: number; title: string; url: string; calories: number }[]
}
type Props = { id: number; password: string; calories: number; diet: string; weeks: string; avoid: string }

export default function Plan({ id, password, ...settings }: Props) {
  const [data, setData] = useState<Data | null>(null)
  const [day, setDay] = useState(0)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function load(method: 'GET' | 'POST') {
    setBusy(true)
    setMessage(method === 'POST' ? 'Building your plan…' : 'Opening your plan…')
    try {
      const res = await fetch(`/api/plan?id=${id}`, {
        method,
        headers: { 'x-app-password': password, 'content-type': 'application/json' },
        body: method === 'POST' ? JSON.stringify(settings) : undefined,
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setData(json)
      setDay(0)
      setMessage(json.days.length ? '' : 'No saved plan yet.')
    } catch (e: any) {
      setMessage(e.message || 'Couldn’t load the plan.')
    } finally {
      setBusy(false)
    }
  }

  let total = 0
  const meals = (data?.days[day] ?? []).map((m, i) => {
    const recipe = data!.recipes.find(r => r.id === m.id)
    if (!recipe) return null
    total += recipe.calories * m.servings
    return (
      <li key={i}>
        {['Breakfast', 'Lunch', 'Dinner'][i]}: <a href={recipe.url} target="_blank" rel="noreferrer">{recipe.title}</a>
        <br />{m.servings} serving{m.servings > 1 ? 's' : ''}, {Math.round(recipe.calories * m.servings)} calories
      </li>
    )
  })

  return (
    <section>
      <h2>Meal Plan</h2>
      <button disabled={busy || !settings.calories} onClick={() => load('POST')}>Make a new plan</button>
      <button disabled={busy} onClick={() => load('GET')}>Show saved plan</button>
      <p role="status">{message}</p>
      {!!data?.days.length && (
        <>
          <label>Day
            <select value={day} onChange={e => setDay(+e.target.value)}>
              {data.days.map((_, i) => <option key={i} value={i}>Day {i + 1}</option>)}
            </select>
          </label>
          <ul>{meals}</ul>
          <p><strong>{Math.round(total)}</strong> of {settings.calories} calories</p>
        </>
      )}
    </section>
  )
}