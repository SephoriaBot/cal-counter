import { useState } from 'react'

type Data = {
  days: { pick: number; options: { id: number; servings: number }[] }[][]
  recipes: { id: number; title: string; url: string; calories: number }[]
}
type Props = { id: number; password: string; calories: number; diet: string; weeks: string; avoid: string }

export default function Plan({ id, password, ...settings }: Props) {
  const [data, setData] = useState<Data | null>(null)
  const [day, setDay] = useState(0)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function load(method: 'GET' | 'POST', at = day) {
    setBusy(true)
    setMessage(method === 'POST' ? 'Building your plan…' : 'Opening your plan…')
    try {
      const res = await fetch(`/api/plan?id=${id}&day=${at}`, {
        method,
        headers: { 'x-app-password': password, 'content-type': 'application/json' },
        body: method === 'POST' ? JSON.stringify(settings) : undefined,
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setData(json)
      setDay(method === 'POST' ? 0 : at)
      setMessage(json.days.length ? '' : 'No saved plan yet.')
    } catch (e: any) {
      setMessage(e.message || 'Couldn’t load the plan.')
    } finally {
      setBusy(false)
    }
  }

  async function choose(meal: number, pick: number) {
    const next = structuredClone(data!)
    next.days[day][meal].pick = pick
    setData(next)
    const res = await fetch(`/api/plan?id=${id}`, {
      method: 'PUT',
      headers: { 'x-app-password': password, 'content-type': 'application/json' },
      body: JSON.stringify({ day, meal, pick }),
    }).catch(() => null)
    setMessage(res?.ok ? '' : 'Couldn’t save that choice. Try again.')
  }

  const find = (recipeId: number) => data!.recipes.find(r => r.id === recipeId)
  let total = 0
  const meals = (data?.days[day] ?? []).map((slot, i) => {
    const chosen = slot.options[slot.pick]
    total += (find(chosen.id)?.calories ?? 0) * chosen.servings
    return (
      <fieldset key={i}>
        <legend>{['Breakfast', 'Lunch', 'Dinner'][i]}</legend>
        {slot.options.map((o, n) => {
          const recipe = find(o.id)
          if (!recipe) return null
          return (
            <div className={n === slot.pick ? 'option picked' : 'option'} key={o.id}>
              <label>
                <input type="radio" name={`meal-${i}`} checked={n === slot.pick} onChange={() => choose(i, n)} />
                <span>{recipe.title}<small>{o.servings} serving{o.servings > 1 ? 's' : ''}, {Math.round(recipe.calories * o.servings)} calories</small></span>
              </label>
              <a href={recipe.url} target="_blank" rel="noreferrer">Recipe</a>
            </div>
          )
        })}
      </fieldset>
    )
  })

  return (
    <section>
      <h2>Meal plan</h2>
      <button disabled={busy || !settings.calories} onClick={() => load('POST')}>Make a new plan</button>
      <button disabled={busy} onClick={() => load('GET')}>Show saved plan</button>
      <p role="status">{message}</p>
      {!data?.days.length && (
        <div className="art-callout empty-state">
          <img src="/empty.png" alt="Open cookbook on a blank page" />
          <span>Your meal plan will appear here.</span>
        </div>
      )}
      {!!data?.days.length && (
        <>
          <label>Day
            <select value={day} disabled={busy} onChange={e => {
              const next = +e.target.value
              const have = data.days[next].every(s => s.options.every(o => data.recipes.some(r => r.id === o.id)))
              if (have) setDay(next)
              else load('GET', next)
            }}>
              {data.days.map((_, i) => <option key={i} value={i}>Day {i + 1}</option>)}
            </select>
          </label>
          {meals}
          <p><strong>{Math.round(total)}</strong> of {settings.calories} calories</p>
        </>
      )}
    </section>
  )
}
