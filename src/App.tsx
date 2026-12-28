
import { useEffect, useState } from 'react'
import Plan from './Plan'
import Shop from './Shop'
import Log from './Log'

const start = {
  name: '',
  sex: 'female',
  age: '',
  feet: '',
  inches: '',
  pounds: '',
  activity: '1.375',
  focus: 'gain',
  diet: 'Anything',
  weeks: '1',
  store: 'Food Lion',
  zip: '',
  override: '',
  avoid: '',
}

type Profile = typeof start

const extra: Record<string, number> = {
  gain: 400,
  muscle: 250,
  maintain: 0,
}

const splits: Record<string, number[]> = {
  'High-protein': [0.3, 0.4, 0.3],
  Keto: [0.2, 0.05, 0.75],
}

function recommend(p: Profile) {
  const age = +p.age
  const pounds = +p.pounds
  const height = +p.feet * 12 + +p.inches

  if (age < 18 || pounds <= 0 || height <= 0) return 0

  const bmr =
    10 * pounds * 0.4536 +
    6.25 * height * 2.54 -
    5 * age +
    (p.sex === 'male' ? 5 : -161)

  return Math.round(
    (bmr * +p.activity + extra[p.focus]) / 50
  ) * 50
}

const remember = {
  get: () => {
    try {
      return localStorage.getItem('password') ?? ''
    } catch {
      return ''
    }
  },
  set: (value: string) => {
    try {
      localStorage.setItem('password', value)
    } catch {}
  },
  clear: () => {
    try {
      localStorage.removeItem('password')
    } catch {}
  },
}

export default function App() {
  const [p, setP] = useState<Profile>(start)
  const [password, setPassword] = useState(remember.get)
  const [loaded, setLoaded] = useState(false)
  const [message, setMessage] = useState('')
  const [id, setId] = useState(1)
const [names, setNames] = useState<Record<number, string>>({
  1: 'Person 1',
  2: 'Person 2',
})
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState('Log')

  const set = (key: keyof Profile) =>
    (e: { target: { value: string } }) =>
      setP({ ...p, [key]: e.target.value })

  async function call(method: 'GET' | 'PUT', who = id) {
    setBusy(true)
    setMessage(method === 'GET' ? 'Opening…' : 'Saving…')

    try {
      const res = await fetch(`/api/profile?id=${who}`, {
        method,
        headers: {
          'x-app-password': password,
          'content-type': 'application/json',
        },
        body: method === 'PUT' ? JSON.stringify(p) : undefined,
      })

      if (res.status === 401) {
        remember.clear()
        return setMessage('Wrong password.')
      }

      if (!res.ok) throw new Error()

      if (method === 'GET') {
        const data = await res.json()

        setP({ ...start, ...data })
setNames(prev => ({
  ...prev,
  [who]: data.name?.trim() || `Person ${who}`,
}))
setId(who)

const other = who === 1 ? 2 : 1

fetch(`/api/profile?id=${other}`, {
  headers: { 'x-app-password': password },
})
  .then(res => res.ok ? res.json() : null)
  .then(otherData => {
    if (otherData) {
      setNames(prev => ({
        ...prev,
        [other]: otherData.name?.trim() || `Person ${other}`,
      }))
    }
  })
  .catch(() => {})
        setLoaded(true)
        remember.set(password)
        setMessage('')
      } else {
        setMessage('Saved.')
      }
    } catch {
      setMessage(
        'Couldn’t reach your database. Check the Vercel settings and try again.'
      )
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (password) call('GET')
  }, [])

  if (!loaded) {
    return (
      <main className="login-page">
        <header className="brand">
  <img src="/tome-logo.webp" alt="Tome" className="brand-logo" />
</header>

        <section className="login-card">
          <h2>Welcome back</h2>
          <p>Open your personal cookbook.</p>

          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
          </label>

          <button
            className="profile-save-button"
            disabled={busy || !password}
            onClick={() => call('GET')}
          >
            Open Tome
          </button>

          <p role="status">{message}</p>
        </section>
      </main>
    )
  }

  const suggested = recommend(p)
  const calories = +p.override || suggested
  const [protein, carbs, fat] =
    splits[p.diet] ?? [0.2, 0.5, 0.3]

  const number = (key: keyof Profile, label: string) => (
  <label className="profile-field">
    {label}
    <input
      type="number"
      inputMode="numeric"
      value={p[key]}
      onChange={set(key)}
      onFocus={e => e.currentTarget.select()}
    />
  </label>
)

  const pick = (
    key: keyof Profile,
    label: string,
    options: string[][]
  ) => (
    <label className="profile-field">
      {label}
      <select value={p[key]} onChange={set(key)}>
        {options.map(([value, text = value]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )

  return (
    <main>
      <header className="brand">
  <img src="/tome-logo.webp" alt="Tome" className="brand-logo" />
</header>

      <div className="grid people">
        {[1, 2].map(n => (
          <button
            key={n}
            aria-pressed={id === n}
            disabled={busy}
            onClick={() => id !== n && call('GET', n)}
          >
            {names[n] || `Person ${n}`}
          </button>
        ))}
      </div>

      <p role="status">{message}</p>

      <nav aria-label="Main navigation">
        {[
          ['Log', '/log.png'],
          ['Meals', '/meals.png'],
          ['Shop', '/shop.png'],
          ['Profile', '/profile.png'],
        ].map(([t, art]) => (
          <button
            className="tab-button"
            key={t}
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
          >
            <img src={art} alt="" />
            <span>{t}</span>
          </button>
        ))}
      </nav>

      <div className="page-panel" hidden={tab !== 'Profile'}>
        <section className="profile-page">
          <header className="profile-heading">
            <span className="profile-eyebrow">
              YOUR PERSONAL DETAILS
            </span>
            <h2>My Profile</h2>
            <p>A little about you and your daily goals.</p>
          </header>

          <section className="profile-target">
            <span>YOUR DAILY CALORIE GOAL</span>

            {calories ? (
              <>
                <strong>{calories.toLocaleString()}</strong>
                <p>calories per day</p>

                <div className="profile-macros">
                  <div>
                    <strong>
                      {Math.round(calories * protein / 4)}g
                    </strong>
                    <span>Protein</span>
                  </div>

                  <div>
                    <strong>
                      {Math.round(calories * carbs / 4)}g
                    </strong>
                    <span>Carbs</span>
                  </div>

                  <div>
                    <strong>
                      {Math.round(calories * fat / 9)}g
                    </strong>
                    <span>Fat</span>
                  </div>
                </div>
              </>
            ) : (
              <p>
                Enter your age (18+), height and weight to get a target.
              </p>
            )}
          </section>

          <section className="profile-section">
            <div className="profile-section-heading">
              <span>01</span>
              <h3>About You</h3>
            </div>

            <div className="profile-fields">
              <label className="profile-field profile-full">
                Name
                <input
                  value={p.name}
                  maxLength={30}
                  onChange={e => {
  setP({ ...p, name: e.target.value })
  setNames(prev => ({ ...prev, [id]: e.target.value }))
}}
                  placeholder="Your name"
                />
              </label>

              {pick('sex', 'Sex', [
                ['female', 'Female'],
                ['male', 'Male'],
              ])}

              {number('age', 'Age')}
              {number('feet', 'Height (ft)')}
              {number('inches', 'Height (in)')}
              {number('pounds', 'Weight (lb)')}
            </div>
          </section>

          <section className="profile-section">
            <div className="profile-section-heading">
              <span>02</span>
              <h3>Your Goals</h3>
            </div>

            <div className="profile-fields">
              {pick('activity', 'Activity level', [
                ['1.2', 'Mostly sitting'],
                ['1.375', 'Lightly active'],
                ['1.55', 'On my feet a lot'],
                ['1.725', 'Very active'],
              ])}

              {pick('focus', 'Main focus', [
                ['gain', 'Gain weight'],
                ['muscle', 'Build muscle'],
                ['maintain', 'Maintain'],
              ])}

              <label className="profile-field profile-full">
                My own calorie target
                <input
                  type="number"
                  placeholder={suggested ? String(suggested) : ''}
                  value={p.override}
                  onChange={set('override')}
                />
              </label>
            </div>
          </section>

          <section className="profile-section">
            <div className="profile-section-heading">
              <span>03</span>
              <h3>Food Preferences</h3>
            </div>

            <div className="profile-fields">
              {pick('diet', 'Eating style', [
                ['Anything'],
                ['High-protein'],
                ['Vegetarian'],
                ['Pescetarian'],
                ['Gluten-free'],
                ['Keto'],
              ])}

              {pick('weeks', 'Meal plan length', [
                ['1', '1 week'],
                ['2', '2 weeks'],
                ['4', '4 weeks'],
              ])}

              {pick('store', 'Preferred store', [
                ['Food Lion'],
                ['Aldi'],
              ])}

              <label className="profile-field">
                ZIP code
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={5}
                  value={p.zip}
                  onChange={set('zip')}
                />
              </label>

              <label className="profile-field profile-full">
                Foods to avoid
                <input
                  value={p.avoid}
                  maxLength={300}
                  placeholder="tuna, mushrooms"
                  onChange={set('avoid')}
                />
              </label>
            </div>
          </section>

          <div className="profile-actions">
            <button
              className="profile-save-button"
              disabled={busy}
              onClick={() => call('PUT')}
            >
              Save my profile
            </button>

            <button
              className="profile-password-button"
              onClick={() => {
                remember.clear()
                location.reload()
              }}
            >
              Forget password on this device
            </button>
          </div>
        </section>
      </div>

      <div className="page-panel" hidden={tab !== 'Log'}>
        <Log
          key={`log-${id}`}
          id={id}
          password={password}
          target={calories}
        />
      </div>

      <div className="page-panel" hidden={tab !== 'Meals'}>
        <Plan
          key={id}
          id={id}
          password={password}
          calories={calories}
          diet={p.diet}
          weeks={p.weeks}
          avoid={p.avoid}
        />
      </div>

      <div className="page-panel" hidden={tab !== 'Shop'}>
        <Shop
          password={password}
          zip={p.zip}
          store={p.store}
        />
      </div>
    </main>
  )
}
