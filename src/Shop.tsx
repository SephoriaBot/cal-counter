
import { useState, useEffect, useRef } from 'react'

type Item = {
  name: string
  amount: string
  offers?: { store: string; product: string; price: number }[]
}

type Props = {
  password: string
  zip: string
  store?: string
}

export default function Shop({ password, zip }: Props) {
  const [items, setItems] = useState<Item[]>([])
  const [from, setFrom] = useState(0)
  const [to, setTo] = useState(2)
  const [have, setHave] = useState<string[]>([])
  const [planned, setPlanned] = useState(1)
  const page = useRef<HTMLElement>(null)
  // keep the chosen days inside what's actually planned
  const start = Math.min(from, planned - 1)
  const end = Math.min(Math.max(to, start), start + 6, planned - 1)

  // recount each time the Shop tab is opened
  useEffect(() => {
    const watch = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return
      try {
        const res = await fetch('/api/shop?planned=1', { headers: { 'x-app-password': password } })
        if (res.ok) setPlanned((await res.json()).planned)
      } catch {}
    })
    watch.observe(page.current!)
    return () => watch.disconnect()
  }, [password])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function call(method: 'GET' | 'POST') {
    const res = await fetch(
      `/api/shop?zip=${zip}&from=${start}&to=${end}`,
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
    setMessage(getPrices ? 'Comparing store prices…' : 'Gathering your shopping list…')

    try {
      let json = await call(getPrices ? 'POST' : 'GET')
      setItems(json.items)
      while (json.pending) {
        json = await call('POST')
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

  const cheapest = (item: Item) => [...(item.offers ?? [])].sort((a, b) => a.price - b.price)[0]
  const total = needed.reduce((sum, item) => sum + (cheapest(item)?.price ?? 0), 0)
  const pricedCount = needed.filter(cheapest).length
  const byStore = [...new Set(needed.flatMap(item => item.offers?.map(o => o.store) ?? []))].map(store => {
    const found = needed.flatMap(item => item.offers?.filter(o => o.store === store) ?? [])
    return { store, count: found.length, total: found.reduce((sum, o) => sum + o.price, 0) }
  })

  return (
    <section ref={page} className="shop-page">
      <header className="shop-heading">
        <span className="shop-eyebrow">THE PANTRY & MARKET</span>
        <h2>Shopping List</h2>
        <p>Shop a few days at a time. Untick what you already have.</p>
      </header>

      <div className="shop-controls">
        <label htmlFor="shop-from">Days</label>

        <select id="shop-from" value={start} disabled={busy} onChange={e => pick(Number(e.target.value), end)}>
          {Array.from({ length: planned }, (_, n) => (
            <option key={n} value={n}>Day {n + 1}</option>
          ))}
        </select>

        <span>to</span>

        <select aria-label="Last day" value={end} disabled={busy} onChange={e => pick(start, Number(e.target.value))}>
          {Array.from({ length: Math.min(7, planned - start) }, (_, n) => start + n).map(n => (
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
          Build Smart Cart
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
            <span>DAYS {start + 1}–{end + 1}</span>
          </div>

          <div className="shop-items">
            {items.map((item, index) => (
              <div className="shop-item" key={`${item.name}-${index}`}>
                <div className="shop-item-copy">
                  <strong>{item.name}</strong>
                  <span>{item.amount}</span>

                  {item.offers?.map(offer => (
                    <small key={offer.store}>
                      {offer === cheapest(item) ? '★ ' : ''}{offer.store} ${offer.price.toFixed(2)}: {offer.product}
                    </small>
                  ))}
                  {!item.offers?.length && <small>{item.offers ? 'No match found' : 'Not priced yet'}</small>}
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
              <p>Cheapest mix, {pricedCount} of {needed.length} items found</p>
              {byStore.map(s => (
                <p key={s.store}>{s.store} only: ${s.total.toFixed(2)} ({s.count} found)</p>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
