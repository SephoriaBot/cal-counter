import { useState } from 'react'

type Recipe = { id: number; title: string; url: string; image?: string; calories: number }
type Item = { meal: number; options: { id: number; servings: number }[] }
type List = { recipes: Recipe[]; next: number; more: boolean }

type Props = {
  id: number
  password: string
  calories: number
  diet: string
  weeks: string
  avoid: string
}

const MEALS = ['Breakfast', 'Lunch', 'Dinner']
const PLANNER = 3

export default function Plan({ id, password, calories, diet, weeks, avoid }: Props) {
  const [view, setView] = useState<number | null>(null)
  const [day, setDay] = useState(0)
  const [lists, setLists] = useState<Record<string, List>>({})
  const [days, setDays] = useState<Item[][]>([])
  const [known, setKnown] = useState<Record<number, Recipe>>({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  // a new diet or avoid list gets its own results
  const key = (meal: number) => `${meal}|${diet}|${avoid}`
  const list = view !== null && view < PLANNER ? lists[key(view)] : undefined
  const count = Math.max(Number(weeks) * 7, days.length)
  const items = days[day] ?? []
  const total = items.reduce(
    (sum, item) => sum + (known[item.options[0].id]?.calories ?? 0) * item.options[0].servings, 0)

  const remember = (recipes: Recipe[]) =>
    setKnown(old => ({ ...old, ...Object.fromEntries(recipes.map(r => [r.id, r])) }))

  async function call(query: string, body?: unknown) {
    setBusy(true)
    setMessage('')
    try {
      const res = await fetch(`/api/plan?id=${id}${query}`, {
        method: body ? 'PUT' : 'GET',
        headers: { 'x-app-password': password, 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      return json
    } catch (e: any) {
      setMessage(e.message || 'Couldn’t reach your cookbook.')
    } finally {
      setBusy(false)
    }
  }

  async function browse(meal: number, more = false) {
    setView(meal)
    const have = lists[key(meal)]
    if (have && !more) return setMessage('')
    const params = new URLSearchParams({
      browse: String(meal), offset: String(have?.next ?? 0), diet, avoid,
    })
    const json = await call(`&${params}`)
    if (!json) return
    remember(json.recipes)
    setLists(old => ({
      ...old,
      [key(meal)]: { ...json, recipes: [...(old[key(meal)]?.recipes ?? []), ...json.recipes] },
    }))
  }

  async function openDay(at: number) {
    setView(PLANNER)
    setDay(at)
    const json = await call(`&day=${at}`)
    if (!json) return
    setDays(json.days)
    remember(json.recipes)
  }

  async function add(recipe: Recipe) {
    const json = await call('', { action: 'add', day, meal: view, recipe: recipe.id })
    if (!json) return
    setDays(json.days)
    setMessage(`Added ${recipe.title} to day ${day + 1}.`)
  }

  async function remove(index: number) {
    const json = await call('', { action: 'remove', day, index })
    if (json) setDays(json.days)
  }

  const card = (recipe: Recipe, action: string, onClick: () => void, key: string | number) => (
    <div className="browse-card" key={key}>
      {recipe.image && <img src={recipe.image} alt="" loading="lazy" />}
      <div>
        <strong>{recipe.title}</strong>
        <small>{recipe.calories} calories per serving</small>
        <a className="meal-recipe-link" href={recipe.url} target="_blank" rel="noreferrer">
          View recipe
        </a>
      </div>
      <button className="meal-secondary-button" disabled={busy} onClick={onClick}>{action}</button>
    </div>
  )

  return (
    <section className="meals-page">
      <header className="meals-heading">
        <span className="meals-eyebrow">FROM YOUR COOKBOOK</span>
        <h2>Meal Planner</h2>
        <p>Browse, then add whatever sounds good.</p>
      </header>

      <div className="meal-actions meal-tabs">
        {[...MEALS, 'My planner'].map((name, i) => (
          <button
            key={name}
            className="meal-secondary-button"
            aria-pressed={view === i}
            disabled={busy}
            onClick={() => (i === PLANNER ? openDay(day) : browse(i))}
          >
            {name}
          </button>
        ))}
      </div>

      {view !== null && (
        <div className="meal-day-picker">
          <label htmlFor="meal-day">{view === PLANNER ? 'Showing' : 'Adding to'}</label>
          <select
            id="meal-day"
            value={day}
            disabled={busy}
            onChange={e => {
              const next = Number(e.target.value)
              if (view === PLANNER) openDay(next)
              else setDay(next)
            }}
          >
            {Array.from({ length: count }, (_, i) => (
              <option key={i} value={i}>Day {i + 1}</option>
            ))}
          </select>
        </div>
      )}

      {(message || busy) && (
        <p className="meal-status" role="status">{busy ? 'One moment…' : message}</p>
      )}

      {view === null && (
        <div className="meal-empty-state">
          <img src="/empty.png" alt="An open vintage cookbook" />
          <h3>Your cookbook is waiting.</h3>
          <p>Choose breakfast, lunch or dinner to start browsing.</p>
        </div>
      )}

      {list && (
        <div className="meal-list">
          {list.recipes.map(r => card(r, '+ Add', () => add(r), r.id))}
          {!list.recipes.length && <p className="meal-status">No recipes matched.</p>}
          {list.more && (
            <button className="meal-primary-button" disabled={busy} onClick={() => browse(view!, true)}>
              Show more
            </button>
          )}
        </div>
      )}

      {view === PLANNER && (
        <>
          <div className="meal-list">
            {MEALS.map((name, meal) => (
              <fieldset className="meal-card" key={name}>
                <legend>{name}</legend>
                {items.map((item, index) => {
                  const recipe = known[item.options[0].id]
                  return item.meal === meal && recipe
                    ? card(recipe, 'Remove', () => remove(index), index)
                    : null
                })}
                {!items.some(item => item.meal === meal) && (
                  <p className="meal-description">Nothing added yet.</p>
                )}
              </fieldset>
            ))}
          </div>

          <div className="meal-total-card">
            <span>DAILY CALORIE TOTAL</span>
            <strong>
              {Math.round(total).toLocaleString()}
              <small>{' / '}{calories ? calories.toLocaleString() : '—'}</small>
            </strong>
            <p>Calories from your planned recipes</p>
          </div>
        </>
      )}
    </section>
  )
}