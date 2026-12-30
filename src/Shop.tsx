
import { useState } from 'react'

type Item = {
  name: string
  amount: string
  price?: {
    product: string
    size: string
    price: number
  } | null
}

type Props = {
  password: string
  zip: string
  store: string
}

export default function Shop({ password, zip, store }: Props) {
  const [items, setItems] = useState<Item[]>([])
  const [from, setFrom] = useState(0)
  const [to, setTo] = useState(2)
  const [have, setHave] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function call(method: 'GET' | 'POST', extra = '') {
    const res = await fetch(
      `/api/shop?zip=${zip}&from=${from}&to=${to}&store=${encodeURIComponent(store)}${extra}`,
      {
        method,
        headers: { 'x-app-password': password, 'content-type': 'application/json' },
        body: method === 'POST' ? JSON.stringify({ skip: have }) : undefined,
      }
    )

    const json = await res.json()

    if (!res.ok) {
      throw new Error(json.error)
    }

    return json
  }

  async function load(getPrices: boolean) {
    setBusy(true)
    setMessage(
      getPrices
        ? `Looking up prices at ${store}…`
        : 'Gathering your shopping list…'
    )

    try {
      let json = await call(getPrices ? 'POST' : 'GET')
      setItems(json.items)

      if (json.pending) {
        setMessage(
          `Checking ${store}. You can close the app and return to check your list later.`
        )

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

  function pick(start: number, end: number) {
    setFrom(start)
    setTo(Math.min(start + 6, Math.max(start, end)))
    setItems([])
    setMessage('')
  }

  const needed = items.filter(item => !have.includes(item.name))

  const total = needed.reduce(
    (sum, item) => sum + (item.price?.price ?? 0),
    0
  )

  const pricedCount = needed.filter(item => item.price).length

  return (
    <section className="shop-page">
      <header className="shop-heading">
        <span className="shop-eyebrow">THE PANTRY & MARKET</span>
        <h2>Shopping List</h2>
        <p>Shop a few days at a time. Untick what you already have.</p>
      </header>

      <div className="shop-controls">
        <label htmlFor="shop-from">Days</label>

        <select id="shop-from" value={from} disabled={busy} onChange={e => pick(Number(e.target.value), to)}>
          {Array.from({ length: 28 }, (_, n) => (
            <option key={n} value={n}>Day {n + 1}</option>
          ))}
        </select>

        <span>to</span>

        <select aria-label="Last day" value={to} disabled={busy} onChange={e => pick(from, Number(e.target.value))}>
          {Array.from({ length: 7 }, (_, n) => from + n).map(n => (
            <option key={n} value={n}>Day {n + 1}</option>
          ))}
        </select>
      </div>

      <div className="shop-actions">
        <button
          className="shop-primary-button"
          disabled={busy}
          onClick={() => load(false)}
        >
          {busy ? 'Please wait…' : 'Make shopping list'}
        </button>

        <button
          className="shop-secondary-button"
          disabled={busy}
          onClick={() => load(true)}
        >
          Get {store} prices
        </button>
      </div>

      {message && (
        <p className="shop-status" role="status">
          {message}
        </p>
      )}

      {!items.length && (
        <div className="shop-empty-state">
          <img
            src="/empty.png"
            alt="An open vintage cookbook"
          />
          <h3>Your basket awaits.</h3>
          <p>Your shopping list will appear here.</p>
        </div>
      )}

      {!!items.length && (
        <>
          <div className="shop-list-header">
            <div>
              <span>YOUR MARKET LIST</span>
              <strong>{needed.length} items</strong>
            </div>
            <span>DAYS {from + 1}–{to + 1}</span>
          </div>

          <div className="shop-items">
            {items.map((item, index) => (
              <div className="shop-item" key={`${item.name}-${index}`}>
                <div className="shop-item-copy">
                  <strong>{item.name}</strong>
                  <span>{item.amount}</span>

                  <small>
                    {item.price
                      ? `${item.price.product} ${item.price.size ?? ''}: $${item.price.price.toFixed(2)}`
                      : item.price === null
                        ? 'No match found'
                        : 'Not priced yet'}
                  </small>
                </div>

                <input
                  type="checkbox"
                  aria-label={`Need ${item.name}`}
                  checked={!have.includes(item.name)}
                  disabled={busy}
                  onChange={() =>
                    setHave(old => old.includes(item.name) ? old.filter(n => n !== item.name) : [...old, item.name])}
                  style={{ width: 22, height: 22, minHeight: 0, flex: '0 0 auto' }}
                />
              </div>
            ))}
          </div>

          {total > 0 && (
            <div className="shop-total-card">
              <span>ESTIMATED MARKET TOTAL</span>
              <strong>${total.toFixed(2)}</strong>
              <p>
                {pricedCount} matched items · Counting one of each item
              </p>
            </div>
          )}
        </>
      )}
    </section>
  )
}
