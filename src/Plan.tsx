import { useState } from 'react'

type Data = {
  days: {
    pick: number
    options: {
      id: number
      servings: number
    }[]
  }[][]
  recipes: {
    id: number
    title: string
    url: string
    calories: number
  }[]
}

type Props = {
  id: number
  password: string
  calories: number
  diet: string
  weeks: string
  avoid: string
}

const MEAL_NAMES = ['Breakfast', 'Lunch', 'Dinner']

const MEAL_DESCRIPTIONS = [
  'A good start to the day',
  'Something lovely for midday',
  'Your evening meal',
]

export default function Plan({ id, password, ...settings }: Props) {
  const [data, setData] = useState<Data | null>(null)
  const [day, setDay] = useState(0)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function load(method: 'GET' | 'POST', at = day) {
    setBusy(true)
    setMessage(
      method === 'POST'
        ? 'Preparing your recipes…'
        : 'Opening your cookbook…'
    )

    try {
      const res = await fetch(`/api/plan?id=${id}&day=${at}`, {
        method,
        headers: {
          'x-app-password': password,
          'content-type': 'application/json',
        },
        body: method === 'POST' ? JSON.stringify(settings) : undefined,
      })

      const json = await res.json()

      if (!res.ok) {
        throw new Error(json.error)
      }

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
      headers: {
        'x-app-password': password,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ day, meal, pick }),
    }).catch(() => null)

    setMessage(
      res?.ok ? '' : 'Couldn’t save that choice. Try again.'
    )
  }

  const find = (recipeId: number) =>
    data!.recipes.find(recipe => recipe.id === recipeId)

  let total = 0

  const meals = (data?.days[day] ?? []).map((slot, i) => {
    const chosen = slot.options[slot.pick]

    total +=
      (find(chosen.id)?.calories ?? 0) * chosen.servings

    return (
      <fieldset className="meal-card" key={i}>
        <legend>
          {MEAL_NAMES[i] ?? `Meal ${i + 1}`}
        </legend>

        <p className="meal-description">
          {MEAL_DESCRIPTIONS[i] ?? 'Choose a recipe you love'}
        </p>

        <div className="meal-options">
          {slot.options.map((option, n) => {
            const recipe = find(option.id)

            if (!recipe) return null

            const selected = n === slot.pick

            return (
              <div
                className={
                  selected
                    ? 'meal-option picked'
                    : 'meal-option'
                }
                key={option.id}
              >
                <label className="meal-option-label">
                  <input
                    type="radio"
                    name={`meal-${i}`}
                    checked={selected}
                    onChange={() => choose(i, n)}
                  />

                  <span className="meal-option-copy">
                    <strong>{recipe.title}</strong>

                    <small>
                      {option.servings} serving
                      {option.servings > 1 ? 's' : ''}
                      {' · '}
                      {Math.round(
                        recipe.calories * option.servings
                      )}{' '}
                      calories
                    </small>
                  </span>
                </label>

                <a
                  className="meal-recipe-link"
                  href={recipe.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  View recipe
                </a>
              </div>
            )
          })}
        </div>
      </fieldset>
    )
  })

  return (
    <section className="meals-page">
      <header className="meals-heading">
        <span className="meals-eyebrow">
          FROM YOUR COOKBOOK
        </span>

        <h2>Meal Planner</h2>

        <p>A little inspiration for every meal.</p>
      </header>

      <div className="meal-actions">
        <button
          className="meal-primary-button"
          disabled={busy || !settings.calories}
          onClick={() => load('POST')}
        >
          {busy ? 'Please wait…' : 'Create a new plan'}
        </button>

        <button
          className="meal-secondary-button"
          disabled={busy}
          onClick={() => load('GET')}
        >
          Open saved plan
        </button>
      </div>

      {message && (
        <p className="meal-status" role="status">
          {message}
        </p>
      )}

      {!data?.days.length && (
        <div className="meal-empty-state">
          <img
            src="/empty.png"
            alt="An open vintage cookbook"
          />

          <h3>Your cookbook is waiting.</h3>

          <p>
            Create a meal plan and your recipes will appear here.
          </p>
        </div>
      )}

      {!!data?.days.length && (
        <>
          <div className="meal-day-picker">
            <label htmlFor="meal-day">
              Your meal plan
            </label>

            <select
              id="meal-day"
              value={day}
              disabled={busy}
              onChange={e => {
                const next = Number(e.target.value)

                const have = data.days[next].every(slot =>
                  slot.options.every(option =>
                    data.recipes.some(
                      recipe => recipe.id === option.id
                    )
                  )
                )

                if (have) {
                  setDay(next)
                } else {
                  load('GET', next)
                }
              }}
            >
              {data.days.map((_, i) => (
                <option key={i} value={i}>
                  Day {i + 1}
                </option>
              ))}
            </select>
          </div>

          <div className="meal-list">
            {meals}
          </div>

          <div className="meal-total-card">
            <span>DAILY CALORIE TOTAL</span>

            <strong>
              {Math.round(total).toLocaleString()}
              <small>
                {' / '}
                {settings.calories.toLocaleString()}
              </small>
            </strong>

            <p>
              Calories from your selected recipes
            </p>
          </div>
        </>
      )}
    </section>
  )
}