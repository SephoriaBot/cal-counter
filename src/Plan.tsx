import { useEffect, useRef, useState } from 'react'

type Recipe = { id: number; title: string; url: string; image?: string; calories: number; makes?: number }
type Item = { meal: number; options: { id: number; servings: number }[] }
type List = { recipes: Recipe[]; more: boolean }

type Props = {
  id: number
  password: string
  calories: number
  diet: string
  weeks: string
  avoid: string
}

const MEALS = ['Breakfast', 'Lunch', 'Dinner']
const CATEGORIES = [
  ['egg', 'oatmeal', 'pancake', 'toast', 'smoothie', 'potato', 'sausage'],
  ['sandwich', 'chicken', 'soup', 'salad', 'wrap', 'pasta', 'rice'],
  ['chicken', 'beef', 'pork', 'pasta', 'rice', 'potato', 'fish', 'soup'],
]

export default function Plan({ id, password, calories, diet, weeks, avoid }: Props) {
  const [meal, setMeal] = useState(0)
  const [day, setDay] = useState(0)
  const [lists, setLists] = useState<Record<string, List>>({})
  const [days, setDays] = useState<Item[][]>([])
  const [known, setKnown] = useState<Record<number, Recipe>>({})
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(0)
  const [over, setOver] = useState<number | null>(null)
  const page = useRef<HTMLElement>(null)
  const busy = pending > 0
  const [categories, setCategories] = useState(['', '', ''])
  const [hidden, setHidden] = useState<number[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(`hidden-recipes-${id}`) ?? '[]')
    } catch {
      return []
    }
  })

  function saveHidden(next: number[]) {
    setHidden(next)
    try {
      localStorage.setItem(`hidden-recipes-${id}`, JSON.stringify(next))
    } catch {}
  }

  // a new diet or avoid list gets its own results
  const key = (m: number, category = categories[m]) => `${m}|${category}|${diet}|${avoid}`
  const list = lists[key(meal)]
  const count = Math.max(Number(weeks) * 7, days.length)
  const items = days[day] ?? []
  const total = items.reduce(
    (sum, item) => sum + (known[item.options[0].id]?.calories ?? 0) * item.options[0].servings, 0)

  const remember = (recipes: Recipe[]) =>
    setKnown(old => ({ ...old, ...Object.fromEntries(recipes.map(r => [r.id, r])) }))

  async function call(query: string, body?: unknown) {
    setPending(n => n + 1)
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
      setPending(n => n - 1)
    }
  }

  async function browse(m: number, more = false, category = categories[m]) {
    setMeal(m)
    const at = key(m, category)
    if (lists[at] && !more) return
    const params = new URLSearchParams({ browse: String(m), category, diet, avoid })
    const json = await call(`&${params}`)
    if (!json) return
    remember(json.recipes)
    setLists(old => {
      const have = old[at]?.recipes ?? []
      const fresh = json.recipes.filter((r: Recipe) => !have.some(h => h.id === r.id))
      return { ...old, [at]: { more: json.more, recipes: [...have, ...fresh] } }
    })
  }

  async function openDay(at: number) {
    setDay(at)
    const missing = (days[at] ?? []).some(item => !known[item.options[0].id])
    if (days.length && !missing) return
    const json = await call(`&day=${at}`)
    if (!json) return
    setDays(json.days)
    remember(json.recipes)
  }

  async function add(recipeId: number, slot: number) {
    if (busy || !known[recipeId]) return
    const json = await call('', { action: 'add', day, meal: slot, recipe: recipeId })
    if (json) setDays(json.days)
  }

  async function remove(index: number) {
    const json = await call('', { action: 'remove', day, index })
    if (json) setDays(json.days)
  }

  async function setServings(index: number, servings: number) {
    const json = await call('', { action: 'servings', day, index, servings })
    if (json) setDays(json.days)
  }

  // load only once the Meals tab is actually opened, to save recipe points
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      watch.disconnect()
      openDay(0)
      browse(0)
    })
    watch.observe(page.current!)
    return () => watch.disconnect()
  }, [])

  return (
    <section className="meals-page" ref={page}>
      <header className="meals-heading">
        <h2>Meal Planner</h2>
        <p>Tap a recipe, or drag it into a slot.</p>
      </header>

      <div className="day-step">
        <button aria-label="Previous day" disabled={busy || day === 0} onClick={() => openDay(day - 1)}>‹</button>
        <select aria-label="Day" value={day} disabled={busy} onChange={e => openDay(Number(e.target.value))}>
          {Array.from({ length: count }, (_, i) => (
            <option key={i} value={i}>Day {i + 1}</option>
          ))}
        </select>
        <button aria-label="Next day" disabled={busy || day >= count - 1} onClick={() => openDay(day + 1)}>›</button>
      </div>

      <p className="meal-status" role="status">{busy ? 'One moment…' : message}</p>


      <div className="board">
        <div className="board-options">
          <h3>{MEALS[meal]} ideas</h3>
          <select
            aria-label="Browse by"
            value={categories[meal]}
            disabled={busy}
            onChange={e => {
              const next = e.target.value
              setCategories(old => old.map((c, i) => (i === meal ? next : c)))
              browse(meal, false, next)
            }}
          >
            <option value="">Browse: everything</option>
            {CATEGORIES[meal].map(c => (
              <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>
            ))}
          </select>
          {list?.recipes.filter(r => !hidden.includes(r.id)).map(recipe => (
            <div
              className="option-card"
              key={recipe.id}
              draggable
              onDragStart={e => e.dataTransfer.setData('text/plain', String(recipe.id))}
              onDragEnd={() => setOver(null)}
            >
              <button disabled={busy} onClick={() => add(recipe.id, meal)}>
                {recipe.image && <img src={recipe.image} alt="" loading="lazy" draggable={false} />}
                <strong>{recipe.title}</strong>
                <small>{recipe.calories} cal per serving{recipe.makes ? ` · makes ${recipe.makes}` : ''}</small>
              </button>
              <a href={recipe.url} target="_blank" rel="noreferrer">Recipe</a>
              <button className="hide-recipe" onClick={() => saveHidden([...hidden, recipe.id])}>Not for me</button>
            </div>
          ))}
          {list && !list.recipes.length && <p>No recipes matched.</p>}
          {(!list || list.more) && (
            <button className="meal-secondary-button" disabled={busy} onClick={() => browse(meal, !!list)}>
              {list ? 'Show more' : 'Load recipes'}
            </button>
          )}
          {hidden.length > 0 && (
            <button className="hide-recipe" onClick={() => saveHidden([])}>
              Bring back hidden ({hidden.length})
            </button>
          )}
        </div>

        <div className="board-slots">
          {MEALS.map((name, m) => (
            <div
              key={name}
              className={`slot${meal === m ? ' active' : ''}${over === m ? ' over' : ''}`}
              onDragOver={e => { e.preventDefault(); setOver(m) }}
              onDragLeave={() => setOver(null)}
              onDrop={e => {
                e.preventDefault()
                setOver(null)
                add(Number(e.dataTransfer.getData('text/plain')), m)
              }}
            >
              <button className="slot-title" aria-pressed={meal === m} onClick={() => browse(m)}>
                {name}
              </button>
              {items.map((item, index) => {
                const recipe = known[item.options[0].id]
                if (item.meal !== m || !recipe) return null
                return (
                  <div className="slot-item" key={index}>
                    <span>
                      <a href={recipe.url} target="_blank" rel="noreferrer">{recipe.title}</a>
                      <small>{Math.round(recipe.calories * item.options[0].servings).toLocaleString()} cal</small>
                      <span className="servings-step">
                        <button disabled={busy || item.options[0].servings <= 0.5} aria-label={`Fewer servings of ${recipe.title}`} onClick={() => setServings(index, item.options[0].servings - 0.5)}>−</button>
                        <small>{item.options[0].servings} serving{item.options[0].servings === 1 ? '' : 's'}</small>
                        <button disabled={busy || item.options[0].servings >= 8} aria-label={`More servings of ${recipe.title}`} onClick={() => setServings(index, item.options[0].servings + 0.5)}>+</button>
                      </span>
                    </span>
                    <button disabled={busy} aria-label={`Remove ${recipe.title}`} onClick={() => remove(index)}>
                      ×
                    </button>
                  </div>
                )
              })}
              {!items.some(item => item.meal === m) && <p>Empty</p>}
            </div>
          ))}

          <div className="slot-total">
            <strong>{Math.round(total).toLocaleString()}</strong>
            <small> / {calories ? calories.toLocaleString() : '—'} cal</small>
          </div>
        </div>
      </div>
    </section>
  )
}