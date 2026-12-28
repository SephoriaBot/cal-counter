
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
  const [week, setWeek] = useState(0)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function call(method: 'GET' | 'POST', extra = '') {
    const res = await fetch(
      `/api/shop?zip=${zip}&week=${week}&store=${encodeURIComponent(store)}${extra}`,
      {
        method,
        headers: { 'x-app-password': password },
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

  const total = items.reduce(
    (sum, item) => sum + (item.price?.price ?? 0),
    0
  )

  const pricedCount = items.filter(item => item.price).length

  return (
    <section className="shop-page">
      <header className="shop-heading">
        <span className="shop-eyebrow">THE PANTRY & MARKET</span>
        <h2>Shopping List</h2>
        <p>Everything you need for the week ahead.</p>
      </header>

      <div className="shop-controls">
        <label htmlFor="shop-week">Shopping for</label>

        <select
          id="shop-week"
          value={week}
          disabled={busy}
          onChange={e => {
            setWeek(Number(e.target.value))
            setItems([])
            setMessage('')
          }}
        >
          {[0, 1, 2, 3].map(n => (
            <option key={n} value={n}>
              Week {n + 1}
            </option>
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
              <strong>{items.length} items</strong>
            </div>
            <span>WEEK {week + 1}</span>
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

                <span className="shop-item-number">
                  {String(index + 1).padStart(2, '0')}
                </span>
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
