import { useEffect, useState } from 'react'
import Plan from './Plan'
import Shop from './Shop'
import Log from './Log'

const start = {
  name: '', sex: 'female', age: '', feet: '', inches: '', pounds: '', activity: '1.375',
  focus: 'gain', diet: 'Anything', weeks: '1', store: 'Food Lion', zip: '', override: '', avoid: '',
}
type Profile = typeof start

const extra: Record<string, number> = { gain: 400, muscle: 250, maintain: 0 }
// share of calories: protein, carbs, fat
const splits: Record<string, number[]> = { 'High-protein': [0.3, 0.4, 0.3], Keto: [0.2, 0.05, 0.75] }

function recommend(p: Profile) {
  const age = +p.age, pounds = +p.pounds, height = +p.feet * 12 + +p.inches
  if (age < 18 || pounds <= 0 || height <= 0) return 0
  const bmr = 10 * pounds * 0.4536 + 6.25 * height * 2.54 - 5 * age + (p.sex === 'male' ? 5 : -161)
  return Math.round((bmr * +p.activity + extra[p.focus]) / 50) * 50
}

// storage can be blocked (private browsing), so never let it crash the app
const remember = {
  get: () => { try { return localStorage.getItem('password') ?? '' } catch { return '' } },
  set: (value: string) => { try { localStorage.setItem('password', value) } catch {} },
  clear: () => { try { localStorage.removeItem('password') } catch {} },
}

export default function App() {
  const [p, setP] = useState<Profile>(start)
  const [password, setPassword] = useState(remember.get)
  const [loaded, setLoaded] = useState(false)
  const [message, setMessage] = useState('')
  const [id, setId] = useState(1)
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState('Log')

  const set = (key: keyof Profile) => (e: { target: { value: string } }) =>
    setP({ ...p, [key]: e.target.value })

  async function call(method: 'GET' | 'PUT', who = id) {
    setBusy(true)
    setMessage(method === 'GET' ? 'Opening…' : 'Saving…')
    try {
      const res = await fetch(`/api/profile?id=${who}`, {
        method,
        headers: { 'x-app-password': password, 'content-type': 'application/json' },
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
        setId(who)
        setLoaded(true)
        remember.set(password)
        setMessage('')
      } else setMessage('Saved.')
    } catch {
      setMessage('Couldn’t reach your database. Check the Vercel settings and try again.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { if (password) call('GET') }, [])

  if (!loaded)
    return (
      <main>
        <h1>Tome</h1>
        <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} /></label>
        <button onClick={() => call('GET')}>Open</button>
        <p role="status">{message}</p>
      </main>
    )

  const suggested = recommend(p)
  const calories = +p.override || suggested
  const [protein, carbs, fat] = splits[p.diet] ?? [0.2, 0.5, 0.3]

  const number = (key: keyof Profile, label: string) => (
    <label>{label}<input type="number" inputMode="numeric" min="0" value={p[key]} onChange={set(key)} /></label>
  )
  const pick = (key: keyof Profile, label: string, options: string[][]) => (
    <label>{label}
      <select value={p[key]} onChange={set(key)}>
        {options.map(([value, text = value]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>
  )

  return (
    <main>
      <header className="brand">
        <img src="/app-icon.png" alt="" />
        <div><h1>Tome</h1><p>Your personal food journal</p></div>
      </header>

      <div className="grid people">
        {[1, 2].map(n => (
          <button key={n} aria-pressed={id === n} disabled={busy} onClick={() => id !== n && call('GET', n)}>Person {n}</button>
        ))}
      </div>

      <p role="status">{message}</p>

      <nav aria-label="Main navigation">
        {[['Log', '/log.png'], ['Meals', '/meals.png'], ['Shop', '/shop.png'], ['Profile', '/profile.png']].map(([t, art]) => (
          <button className="tab-button" key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            <img src={art} alt="" />
            <span>{t}</span>
          </button>
        ))}
      </nav>

      <div className="page-panel" hidden={tab !== 'Profile'}>
      <section className="target">
        {calories ? (
          <>
            <strong>{calories}</strong> calories a day
            <p>{Math.round(calories * protein / 4)} g protein, {Math.round(calories * carbs / 4)} g carbs, {Math.round(calories * fat / 9)} g fat</p>
          </>
        ) : <p>Enter your age (18+), height and weight to get a target.</p>}
      </section>

      <div className="grid">
        <label>Name<input value={p.name} maxLength={30} onChange={set('name')} /></label>
        {pick('sex', 'Sex', [['female', 'Female'], ['male', 'Male']])}
        {number('age', 'Age')}
        {number('feet', 'Height (ft)')}
        {number('inches', 'Height (in)')}
        {number('pounds', 'Weight (lb)')}
        {pick('activity', 'Activity', [['1.2', 'Mostly sitting'], ['1.375', 'Lightly active'], ['1.55', 'On my feet a lot'], ['1.725', 'Very active']])}
        {pick('focus', 'Focus', [['gain', 'Gain weight'], ['muscle', 'Build muscle'], ['maintain', 'Maintain']])}
        {pick('diet', 'Diet', [['Anything'], ['High-protein'], ['Vegetarian'], ['Pescetarian'], ['Gluten-free'], ['Keto']])}
        {pick('weeks', 'Plan length', [['1', '1 week'], ['2', '2 weeks'], ['4', '4 weeks']])}
        {pick('store', 'Store', [['Food Lion'], ['Aldi']])}
        {number('zip', 'ZIP code')}
        <label>My own calorie target
          <input type="number" placeholder={suggested ? String(suggested) : ''} value={p.override} onChange={set('override')} />
        </label>
      </div>

      <label>Foods to avoid
        <input value={p.avoid} maxLength={300} placeholder="tuna, mushrooms" onChange={set('avoid')} />
      </label>

      <button disabled={busy} onClick={() => call('PUT')}>Save profile</button>
      <button onClick={() => { remember.clear(); location.reload() }}>Forget password on this device</button>
      </div>

      <div className="page-panel" hidden={tab !== 'Log'}>
        <Log key={`log-${id}`} id={id} password={password} target={calories} />
      </div>
      <div className="page-panel" hidden={tab !== 'Meals'}>
        <Plan key={id} id={id} password={password} calories={calories} diet={p.diet} weeks={p.weeks} avoid={p.avoid} />
      </div>
      <div className="page-panel" hidden={tab !== 'Shop'}>
        <Shop password={password} zip={p.zip} store={p.store} />
      </div>
    </main>
  )
}
