import { useState } from 'react'

const start = {
  sex: 'female', age: '', feet: '', inches: '', pounds: '', activity: '1.375',
  focus: 'gain', diet: 'Anything', weeks: '1', store: 'Food Lion', zip: '', override: '',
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

export default function App() {
  const [p, setP] = useState<Profile>(start)
  const [password, setPassword] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [message, setMessage] = useState('')

  const set = (key: keyof Profile) => (e: { target: { value: string } }) =>
    setP({ ...p, [key]: e.target.value })

  async function call(method: 'GET' | 'PUT') {
    setMessage(method === 'GET' ? 'Opening…' : 'Saving…')
    try {
      const res = await fetch('/api/profile', {
        method,
        headers: { 'x-app-password': password, 'content-type': 'application/json' },
        body: method === 'PUT' ? JSON.stringify(p) : undefined,
      })
      if (res.status === 401) return setMessage('Wrong password.')
      if (!res.ok) throw new Error()
      if (method === 'GET') {
        const data = await res.json()
        if (data) setP({ ...start, ...data })
        setLoaded(true)
        setMessage('')
      } else setMessage('Saved.')
    } catch {
      setMessage('Couldn’t reach your database. Check the Vercel settings and try again.')
    }
  }

  if (!loaded)
    return (
      <main>
        <h1>Meal plan</h1>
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
      <h1>Your profile</h1>

      <section className="target">
        {calories ? (
          <>
            <strong>{calories}</strong> calories a day
            <p>{Math.round(calories * protein / 4)} g protein, {Math.round(calories * carbs / 4)} g carbs, {Math.round(calories * fat / 9)} g fat</p>
          </>
        ) : <p>Enter your age (18+), height and weight to get a target.</p>}
      </section>

      <div className="grid">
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

      <button onClick={() => call('PUT')}>Save profile</button>
      <p role="status">{message}</p>
    </main>
  )
}
