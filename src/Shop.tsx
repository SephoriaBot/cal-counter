import { useState } from 'react'

type Item = { name: string; amount: string; price?: { product: string; size: string; price: number } | null }
type Props = { password: string; zip: string; store: string }

export default function Shop({ password, zip, store }: Props) {
  const [items, setItems] = useState<Item[]>([])
  const [week, setWeek] = useState(0)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function call(method: 'GET' | 'POST', extra = '') {
    const res = await fetch(`/api/shop?zip=${zip}&week=${week}&store=${encodeURIComponent(store)}${extra}`, { method, headers: { 'x-app-password': password } })
    const json = await res.json()
    if (!res.ok) throw new Error(json.error)
    return json
  }

  async function load(getPrices: boolean) {
    setBusy(true)
    setMessage('Working…')
    try {
      let json = await call(getPrices ? 'POST' : 'GET')
      setItems(json.items)
      if (json.pending) {
        setMessage(`Checking ${store}. You can close the app, then tap Make list later.`)
        do {
          await new Promise(done => setTimeout(done, 15000))
          json = await call('GET', '&poll=1')
        } while (json.pending)
        setItems(json.items)
      }
      setMessage('')
    } catch (e: any) {
      setMessage(e.message || 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  const total = items.reduce((sum, i) => sum + (i.price?.price ?? 0), 0)

  return (
    <section>
      <h2>Shopping list for both of you</h2>
      <label>Week
        <select value={week} disabled={busy} onChange={e => { setWeek(+e.target.value); setItems([]) }}>
          {[0, 1, 2, 3].map(n => <option key={n} value={n}>Week {n + 1}</option>)}
        </select>
      </label>
      <button disabled={busy} onClick={() => load(false)}>Make list</button>
      <button disabled={busy} onClick={() => load(true)}>Get {store} prices</button>
      <p role="status">{message}</p>
      {!items.length && (
        <div className="art-callout empty-state">
          <img src="/empty.png" alt="Open cookbook on a blank page" />
          <span>Your shopping list will appear here.</span>
        </div>
      )}
      {items.map(i => (
        <div className="option" key={i.name}>
          <span>
            <strong>{i.name}</strong>, {i.amount}
            <small>{i.price ? `${i.price.product} ${i.price.size ?? ''}: $${i.price.price.toFixed(2)}` : i.price === null ? 'No match found' : 'Not priced yet'}</small>
          </span>
        </div>
      ))}
      {total > 0 && <p><strong>About ${total.toFixed(2)}</strong>, counting one of each matched item.</p>}
    </section>
  )
}
