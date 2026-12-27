import { useState } from 'react'
import { todayInputValue } from '../lib/calculations'
import { cashSplit, heldDeposit, listingFields, listingTotals, previewSale, proceeds, readListing, validListing, type Listing } from '../lib/consignment'
import { getMapleServerLabel, MAPLE_SERVERS } from '../lib/mapleServers'
import { formatCash } from '../lib/format'
import type { T } from '../lib/i18n'
import type { CashCurrency, CashEntryDraft, LedgerEntry, LedgerEntryDraft, MapleServer } from '../types'

type Shared = {
  t: T
  initial: MapleServer
  balances: Record<MapleServer, number>
  busy: boolean
  refresh: () => void
}

type Props = Shared & {
  entries: LedgerEntry[]
  collect: (rows: { entry: LedgerEntry; draft: LedgerEntryDraft }[]) => Promise<string[]>
  account?: string
  save: (draft: LedgerEntryDraft, entry?: LedgerEntry) => Promise<void>
}

const num = (n: number) => n.toLocaleString('ko-KR')
const money = (n: number, t: T) => {
  const value = Math.abs(n)
  const parts = [Math.floor(value / 1e8), Math.floor(value / 1e4) % 10000, value % 10000]
  return (n < 0 ? '−' : '') + (parts[0] ? num(parts[0]) + t.units.eok + ' ' : '') +
    (parts[1] ? num(parts[1]) + t.units.man + ' ' : '') + (parts[2] || !n ? num(parts[2]) : '') + t.units.raw
}
const integer = (s: string) => /^\d+$/.test(s) ? Number(s) : NaN
const blank = ['', '', '']
function value(parts: string[]) {
  const [eok, man, raw] = parts.map(s => s ? integer(s) : 0)
  return man >= 10000 || raw >= 10000 ? NaN : eok * 1e8 + man * 1e4 + raw
}

function Amount({ t, label, parts, set }: { t: T; label: string; parts: string[]; set: (parts: string[]) => void }) {
  return <fieldset className="mvp-amount"><legend>{label}</legend>
    {[t.units.eok, t.units.man, t.units.raw].map((unit, i) =>
      <label key={unit}>{unit}<input inputMode="numeric" pattern="[0-9]*" placeholder="0" value={parts[i]}
        onChange={e => set(parts.map((v, j) => i === j ? e.target.value : v))} /></label>)}
  </fieldset>
}

function Wallet({ t, balances, server, change, refresh, busy }: Shared & { server: MapleServer; change: (world: MapleServer) => void }) {
  return <>
    <div className="mvp-row">
      {MAPLE_SERVERS.map(world => <button type="button" key={world} aria-pressed={world === server}
        onClick={() => change(world)}>{getMapleServerLabel(t, world)}</button>)}
      <button type="button" disabled={busy} onClick={refresh}>{t.sales.refresh}</button>
    </div>
    <div className="mvp-total"><span>{t.sales.total}</span><strong>{money(balances[server], t)}</strong></div>
  </>
}

export function ConsignmentPanel(props: Props) {
  const [server, setServer] = useState(props.initial)
  return <section className="mvp-panel">
    <h2>{props.t.sales.title}</h2><p>{props.t.sales.intro}</p>
    <Wallet {...props} server={server} change={setServer} />
    <Listings key={server} {...props} server={server} />
  </section>
}

function Listings({ t, entries, account, busy, save, collect, server, balances }: Props & { server: MapleServer }) {
  const s = t.sales
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState('')
  const [done, setDone] = useState(false)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [edit, setEdit] = useState<LedgerEntry>()
  const [name, setName] = useState('')
  const [qty, setQty] = useState('')
  const [parts, setParts] = useState(blank)
  const [rate, setRate] = useState<3 | 5>(3)
  const [date, setDate] = useState(todayInputValue())
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const price = value(parts)
  const count = integer(qty)
  const previous = edit && readListing(edit)
  const listing: Listing = { price, count, rate, closed: false, sales: previous?.sales ?? [] }
  const valid = validListing(listing)
  const pastGross = listing.sales.reduce((sum, sale) => sum + sale.count * sale.price, 0)
  const totals = listingTotals(listing)
  const items = entries.flatMap(entry => {
    if (entry.server !== server || !entry.boss_name?.toLowerCase().includes(search.trim().toLowerCase())) return []
    const item = readListing(entry)
    return item && listingTotals(item).done === done ? [{ entry, item }] : []
  })
  // Only visible listings with the same saved revision can be collected.
  const selected = items.filter(({ entry }) => chosen[entry.memo!] !== undefined)
  const rows = selected.map(({ entry, item }) => ({
    entry, sale: previewSale(item, integer(chosen[entry.memo!]), todayInputValue()),
  }))
  const total = rows.reduce((sum, row) => sum + (row.sale?.net ?? 0), 0)
  const ready = rows.length > 0 && rows.every(row => row.sale) && Number.isSafeInteger(total)
  const all = items.length > 0 && selected.length === items.length
  function choose(entry: LedgerEntry, quantity?: string) {
    const next = { ...chosen }
    if (quantity === undefined) delete next[entry.memo!]
    else next[entry.memo!] = quantity
    setChosen(next)
    setNotice('')
  }
  async function receive() {
    if (!ready || busy || edit) return
    setNotice('')
    try {
      const failed = await collect(rows.map(({ entry, sale }) => ({
        entry, draft: { ...listingFields(sale!.next), server, occurred_on: entry.occurred_on,
          account_id: entry.account_id, boss_name: entry.boss_name },
      })))
      const missing = rows.filter(row => failed.includes(row.entry.id))
      setChosen(Object.fromEntries(missing.map(({ entry }) => [entry.memo!, chosen[entry.memo!]])))
      const completed = rows.filter(row => !failed.includes(row.entry.id))
      setNotice(s.success + ' ' + completed.length + '/' + rows.length + ' · ' +
        money(completed.reduce((sum, row) => sum + row.sale!.net, 0), t) +
        (missing.length ? ' · ' + s.failed + ' (' + missing.map(row => row.entry.boss_name).join(', ') + ')' : ''))
    } catch { setNotice(s.failure) }
  }
  function reset() {
    setEdit(undefined); setName(''); setQty(''); setParts(blank); setError('')
    setDate(todayInputValue()); setRequestId(crypto.randomUUID())
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!account && !edit) return setError(t.settlement.missing)
    if (!valid || !name.trim()) return setError(s.invalid)
    try {
      await save({ ...listingFields(listing), ...(!edit && { id: requestId }), account_id: edit?.account_id ?? account!,
        server, occurred_on: date, boss_name: name.trim() }, edit)
      reset()
      setDone(listingTotals(listing).done); setSearch(''); setNotice('')
    } catch { setError(s.failure) }
  }
  return <div className="mvp-columns">
    <form className="mvp-box" onSubmit={submit}>
      <label>{s.date}<input type="date" required value={date} onChange={e => setDate(e.target.value)} /></label>
      <label>{s.name}<input required value={name} onChange={e => setName(e.target.value)} /></label>
      <div className="mvp-row">
        <label>{s.quantity}<input type="number" min="1" required value={qty} onChange={e => setQty(e.target.value)} /></label>
        <label>{s.fee}<select value={rate} onChange={e => setRate(e.target.value === '5' ? 5 : 3)}>
          <option value="3">3%</option><option value="5">5%</option></select></label>
      </div>
      <Amount t={t} label={s.unit} parts={parts} set={setParts} />
      {edit && <small>{s.editHint}</small>}
      {valid && <div className="balance-calc" aria-live="polite">
        <span>{s.gross} {money(pastGross + price * totals.remaining, t)}</span>
        <strong>{s.estimate} {money(totals.net + proceeds(price, totals.remaining, rate), t)}</strong>
      </div>}
      {error && <p role="alert">{error}</p>}
      <button className="primary-button" disabled={busy}>{edit ? t.form.save : s.add}</button>
      {edit && <button type="button" onClick={reset}>{t.form.cancel}</button>}
    </form>
    <div className="mvp-list">
      <div className="mvp-row">{[false, true].map(v => <button key={String(v)} aria-pressed={done === v}
        disabled={busy} onClick={() => { setDone(v); setChosen({}); setNotice('') }}>{v ? s.history : s.active}</button>)}</div>
      <input type="search" aria-label={s.search} placeholder={s.search} value={search} disabled={busy} onChange={e => { setSearch(e.target.value); setChosen({}); setNotice('') }} />
      {notice && <div className="batch-notice" role="status">{notice}</div>}
      {!done && !!items.length && <>
        <label className="batch-check">
          <input type="checkbox" checked={all} disabled={busy || !!edit} onChange={() => {
            setChosen(all ? {} : Object.fromEntries(items.map(({ entry, item }) =>
              [entry.memo!, chosen[entry.memo!] ?? String(listingTotals(item).remaining)])))
            setNotice('')
          }} />{s.selectAll} ({items.length})
        </label>
        <small>{s.batchHelp}</small>
        {!!rows.length && <div className="batch-total">
          <div aria-live="polite">{s.selected} {rows.length}{t.misc.records}
            <strong>{ready ? money(total, t) : s.check}</strong>
          </div>
          <div className="mvp-row">
            <button disabled={busy} onClick={() => setChosen({})}>{s.clear}</button>
            <button className="primary-button" disabled={!ready || busy || !!edit} onClick={() => void receive()}>{s.collect}</button>
          </div>
        </div>}
      </>}
      {!items.length && <p>{busy ? t.finance.loading : s.empty}</p>}
      {items.map(({ entry, item }) => <ListingCard key={entry.id + entry.memo?.slice(0, 70)} t={t} entry={entry} item={item}
        quantityInput={chosen[entry.memo!]} choose={quantity => choose(entry, quantity)}
        busy={busy || !!edit} balance={balances[server]} save={save} edit={() => {
          setEdit(entry); setName(entry.boss_name ?? ''); setDate(entry.occurred_on); setQty(String(item.count))
          setParts([Math.floor(item.price / 1e8), Math.floor(item.price / 1e4) % 10000, item.price % 10000].map(n => n ? String(n) : ''))
          setRate(item.rate); setError('')
          document.querySelector('.mvp-columns form')?.scrollIntoView({ block: 'center' })
        }} />)}
    </div>
  </div>
}

function ListingCard({ t, entry, item, busy, balance, save, edit, quantityInput, choose }: Pick<Props, 't' | 'busy' | 'save'> & {
  quantityInput?: string; choose: (quantity?: string) => void
  entry: LedgerEntry; item: Listing; balance: number; edit: () => void
}) {
  const s = t.sales
  const { sold, remaining, net, done } = listingTotals(item)
  const [open, setOpen] = useState(false)
  const [quantity, setQuantity] = useState('')
  const [actual, setActual] = useState('')
  const [error, setError] = useState('')
  const count = integer(quantity)
  const guess = proceeds(item.price, count, item.rate)
  const payout = actual ? integer(actual) : guess
  const valid = count > 0 && count <= remaining && payout >= 0 && payout <= item.price * count
  async function change(next: Listing) {
    if (busy || !validListing(next)) return
    if (balance + listingTotals(next).net - net < 0) return setError(s.blocked)
    try {
      await save({ ...listingFields(next), server: entry.server, occurred_on: entry.occurred_on,
        account_id: entry.account_id, boss_name: entry.boss_name }, entry)
    } catch { setError(s.failure) }
  }
  const selected = quantityInput !== undefined
  const preview = selected && previewSale(item, integer(quantityInput), todayInputValue())
  return <article className={selected ? 'mvp-box batch-picked' : 'mvp-box'}>
    <div className="mvp-row"><label className="batch-check">
      {!done && <input type="checkbox" checked={selected} disabled={busy} aria-label={s.select + ' ' + entry.boss_name}
        onChange={e => { setOpen(false); choose(e.target.checked ? String(remaining) : undefined) }} />}
      <strong>{entry.boss_name}</strong></label><small>{item.closed ? s.closed : done ? s.finished : sold ? s.partial : s.active}</small></div>
    <small>{entry.occurred_on} · {s.unit} {num(item.price)}{t.units.raw} · {item.rate}%</small>
    <progress max={item.count} value={sold} />
    <div>{s.sold} {num(sold)} / {num(item.count)}{s.count} · {s.left} {num(remaining)}{s.count}</div>
    {!done && <span>{s.gross} {money(item.price * remaining, t)} ({s.left})</span>}
    {(!selected || sold > 0) && <strong>{s.received} {money(net, t)}</strong>}
    {selected && !done && <div className="batch-input">
      <label>{s.batch} (≤ {num(remaining)})<input type="number" inputMode="numeric" min="1" max={remaining} disabled={busy}
        value={quantityInput} aria-invalid={!preview} onChange={e => choose(e.target.value)} /></label>
      {preview ? <span>{s.left} {preview.left}{s.count}<strong>+{money(preview.net, t)}</strong></span> : <span role="alert">{s.check}</span>}
    </div>}
    {sold > 0 && <details><summary>{s.log}</summary>{item.sales.map((sale, i) =>
      <p key={i}>{sale.date} · {num(sale.price)} × {sale.count} · {sale.rate}% → {num(sale.net)}{t.units.raw}</p>)}
      <button disabled={busy || selected} onClick={() => window.confirm(s.undoAsk) && void change({ ...item, sales: item.sales.slice(0, -1) })}>{s.undo}</button>
    </details>}
    {open && !selected && !done && <form className="balance-calc" onSubmit={e => {
      e.preventDefault()
      if (valid) void change({ ...item, sales: [...item.sales, { count, date: todayInputValue(), price: item.price, rate: item.rate, net: payout }] })
    }}>
      <label>{s.batch}<input required type="number" min="1" max={remaining} value={quantity}
        onChange={e => { setQuantity(e.target.value); setActual('') }} /></label>
      <button type="button" onClick={() => { setQuantity(String(remaining)); setActual('') }}>{s.all}</button>
      <label>{s.actual}<input type="number" min="0" placeholder={String(guess)} value={actual} onChange={e => setActual(e.target.value)} /></label>
      {valid && <span>{s.gross} {money(item.price * count, t)} · {s.fee} {money(item.price * count - payout, t)}</span>}
      {valid && <strong>{s.received} +{money(payout, t)} · {s.left} {remaining - count}{s.count}</strong>}
      <button className="primary-button" disabled={!valid || busy}>{s.confirm}</button>
    </form>}
    {error && <p role="alert">{error}</p>}
    {!selected && <div className="mvp-row">
      {!done && <button disabled={busy} aria-pressed={open} onClick={() => setOpen(!open)}>{open ? t.form.cancel : s.settle}</button>}
      {!done && <button disabled={busy} onClick={edit}>{s.edit}</button>}
      {remaining > 0 && <button disabled={busy} onClick={() => {
        if (item.closed || window.confirm(s.closeAsk)) void change({ ...item, closed: !item.closed })
      }}>{item.closed ? s.reopen : s.close}</button>}
    </div>}
  </article>
}

export function ConsignmentCash(props: Shared & { save: (draft: CashEntryDraft) => Promise<void> }) {
  const { t, balances, busy, save } = props
  const s = t.sales
  const [server, setServer] = useState(props.initial)
  const [sold, setSold] = useState(blank)
  const [portion, setPortion] = useState(blank)
  const [cash, setCash] = useState('')
  const [date, setDate] = useState(todayInputValue())
  const [currency, setCurrency] = useState<CashCurrency>('KRW')
  const [error, setError] = useState('')
  const [id, setId] = useState(() => crypto.randomUUID())
  const split = cashSplit(balances[server], value(sold), integer(cash), portion.some(Boolean) ? value(portion) : undefined)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!split) return setError(s.invalidCash)
    try {
      await save({ ...heldDeposit(date, server, currency, value(sold), integer(cash), split, s.cashTitle), id })
      setSold(blank); setPortion(blank); setCash(''); setError(''); setId(crypto.randomUUID())
    } catch { setError(s.failure) }
  }
  return <details className="mvp-panel">
    <summary>{s.cashTitle}</summary>
    <p>{s.cashHint}</p>
    <Wallet {...props} server={server} change={world => { setServer(world); setSold(blank); setCash(''); setPortion(blank); setError('') }} />
    <form className="mvp-box" onSubmit={submit}>
      <label>{t.finance.date}<input required type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
      <Amount t={t} label={s.soldTotal} parts={sold} set={setSold} />
      <div className="mvp-row">
        <label>{s.cashTotal}<input required type="number" min="1" value={cash} onChange={e => setCash(e.target.value)} /></label>
        <label>{t.finance.currency}<select value={currency} onChange={e => setCurrency(e.target.value as CashCurrency)}>
          <option>KRW</option><option>JPY</option></select></label>
      </div>
      <Amount t={t} label={s.portion} parts={portion} set={setPortion} />
      <small>{s.auto}</small>
      {split && <div className="balance-calc" aria-live="polite">
        <span>{s.portion} {money(split.portion, t)}</span>
        <strong>{s.deposit} {formatCash(split.deposit, currency, { KRW: t.finance.won, JPY: t.finance.yen })}</strong>
        <span>{s.after} {money(split.after, t)}</span>
      </div>}
      {error && <p role="alert">{error}</p>}
      <button className="primary-button" disabled={busy}>{s.deposit}</button>
    </form>
  </details>
}
