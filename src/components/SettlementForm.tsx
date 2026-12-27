import { useState, type ReactNode } from 'react'
import { todayInputValue, walletBalance, type Summary } from '../lib/calculations'
import { formatMesoT, type T } from '../lib/i18n'
import { CHALLENGERS_ENABLED, getMapleServerLabel, MAPLE_SERVERS } from '../lib/mapleServers'
import { fromMeso, toMeso } from '../lib/units'
import { calculateSettlement, readSettlement, settlementMemo, type Payer, type Settlement, type Wallet } from '../lib/worldSettlement'
import type { Account, LedgerEntry, LedgerEntryDraft, MapleServer, MapleServerFilter } from '../types'
import GoldAmountFields from './GoldAmountFields'

type Props = {
  t: T
  accounts: Account[]
  summary?: Summary
  saving: boolean
  serverFilter?: MapleServerFilter
  onSave: (draft: LedgerEntryDraft) => Promise<void>
}

export function LedgerInput({ children, salesPanel, startSales, ...props }: Props & { startSales?: boolean; children: ReactNode; salesPanel: ReactNode }) {
  const [mode, setMode] = useState<'regular' | 'sales' | Exclude<Settlement['kind'], 'purchase'>>(startSales ? 'sales' : 'regular')
  const modes = ['regular', 'points', 'auction', 'sales'] as const
  return <div className="screen-stack">
    <div className="segmented-grid settlement-tabs">
      {modes.map(value => (
        <button key={value} type="button" className={value === mode ? 'selected' : ''} onClick={() => setMode(value)}>
          {value === 'sales' ? props.t.sales.tab : props.t.settlement[value]}
        </button>
      ))}
    </div>
    {mode === 'sales' ? salesPanel : mode === 'regular' ? children : <SettlementForm key={mode} {...props} kind={mode} />}
  </div>
}

type Amount = ReturnType<typeof fromMeso>
function valueOf({ eok, man }: Amount) {
  const valid = [eok, man].every(part => !part.trim() || /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(part.trim()))
  const amount = toMeso(eok, man)
  return valid && Number.isSafeInteger(amount) && amount > 0 && amount % 10000 === 0 ? amount : 0
}

export function SettlementForm({ t, accounts, summary, saving, serverFilter, onSave, kind, entry, onCancel }: Props & {
  kind: Exclude<Settlement['kind'], 'purchase'>; entry?: LedgerEntry; onCancel?: () => void
}) {
  const s = t.settlement
  const saved = entry && readSettlement(entry)
  const old = saved?.input
  const auction = old?.kind === 'auction' ? old : undefined
  const shared = accounts.filter(a => !a.is_mine)
  const [account, setAccount] = useState(entry?.account_id ?? '')
  const accountId = account || shared[0]?.id
  const [date, setDate] = useState(entry?.occurred_on ?? todayInputValue())
  const [source, setSource] = useState<MapleServer>(entry?.server ?? (serverFilter === 'challengers' ? 'challengers' : 'scania'))
  const [payer, setPayer] = useState<Payer>(old?.payer ?? 'mine')
  const [originalPayer, setOriginalPayer] = useState<Payer | undefined>(auction?.originalPayer)
  const [legacy, setLegacy] = useState(Boolean(auction && !auction.originalPayer))
  const [wallet, setWallet] = useState<Wallet>(old?.kind === 'points' ? old.wallet : auction?.original ?? 'shared')
  const [direction, setDirection] = useState(!auction || auction.seller === 'shared' ? 'out' : auction.buyer === 'shared' ? 'in' : 'internal')
  const seller = direction === 'out' ? 'shared' : 'private'
  const buyer = direction === 'in' ? 'shared' : direction === 'internal' ? 'other' : 'private'
  const [includeDuty, setIncludeDuty] = useState(auction ? Boolean(auction.includeDuty) : true)
  const [rate, setRate] = useState<3 | 5>(auction?.feeRate ?? 5)
  const [paid, setPaid] = useState(auction?.paid ?? false)
  const [item, setItem] = useState(entry?.boss_name ?? '')
  const [note, setNote] = useState(saved?.note ?? '')
  const [first, setFirst] = useState(fromMeso(old?.kind === 'points' ? old.amount : auction?.cost ?? 0))
  const [listing, setListing] = useState(fromMeso(auction?.price ?? 0))
  const [error, setError] = useState('')
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const server = kind === 'points' ? source : entry?.server ?? 'challengers'
  const previewOnly = kind === 'auction' && !entry && !CHALLENGERS_ENABLED
  const input: Settlement = kind === 'points'
    ? { kind, wallet, payer, amount: valueOf(first) }
    : { kind, original: wallet, originalPayer: legacy ? undefined : originalPayer ?? payer, payer, seller, buyer, feeRate: rate, paid, includeDuty, cost: valueOf(first), price: valueOf(listing) }
  const result = calculateSettlement(input, server)
  const fmt = (value: number) => formatMesoT(value, t.units)
  const signed = (value: number) => (value > 0 ? '+' : '') + fmt(value)
  const wallets = ['shared', 'private'] as const
  function selectPayer(label: string, value: Payer, change: (id: Payer) => void) {
    return <div className="field"><span>{label}</span>
      <div className="segmented-grid settlement-tabs">
        {(['mine', 'aya', 'joint'] as const).map(id =>
          <button key={id} type="button" aria-pressed={value === id} className={value === id ? 'selected' : ''}
            onClick={() => change(id)}>{s[id]}</button>)}
      </div>
    </div>
  }
  function selectWallet(label: string, value: Wallet, change: (value: Wallet) => void) {
    return <label className="field"><span>{label}</span>
      <select value={value === 'other' ? 'private' : value} onChange={e => change(e.target.value as Wallet)}>
        {wallets.map(id => <option key={id} value={id}>{s[id]}</option>)}
      </select>
    </label>
  }
  function amountFields(label: string, value: Amount, change: (value: Amount) => void) {
    return <div className="field"><span>{label}</span>
      <GoldAmountFields t={t} {...value} onEokChange={eok => change({ ...value, eok })} onManChange={man => change({ ...value, man })} />
    </div>
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (previewOnly || saving) return
    if (!shared.some(a => a.id === accountId)) return setError(s.missing)
    if (!valueOf(first) || (kind === 'auction' && !valueOf(listing))) return setError(s.invalid)
    setError('')
    try {
      await onSave({
        ...(!entry && { id: requestId }), occurred_on: date, server, account_id: accountId,
        entry_type: 'adjustment', amount_meso: result.cost, boss_name: item.trim() || null,
        memo: settlementMemo(input, note.trim()),
      })
      setRequestId(crypto.randomUUID())
      setFirst(fromMeso(0))
      setListing(fromMeso(0))
      setItem('')
      setNote('')
      setPaid(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : t.toast.saveError)
    }
  }
  return <form className="entry-form settlement-form" onSubmit={submit}>
    <div className="section-heading"><h2>{s[kind]}</h2>
      {onCancel && <button type="button" className="secondary-button" onClick={onCancel}>{t.form.cancel}</button>}
    </div>
    <label className="field"><span>{t.form.date}</span><input type="date" required value={date} onChange={e => setDate(e.target.value)} /></label>
    {shared.length > 1 && <label className="field"><span>{s.shared}</span>
      <select value={accountId} onChange={e => setAccount(e.target.value)}>
        {shared.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
    </label>}
    {selectPayer(kind === 'points' || legacy ? s.payer : s.movePayer, payer, setPayer)}
    {kind === 'points' ? <>
      {selectWallet(s.wallet, wallet, setWallet)}
      <label className="field"><span>{s.source}</span>
        <select value={source} onChange={e => setSource(e.target.value as MapleServer)}>
          {MAPLE_SERVERS.map(id => <option key={id} value={id}>{getMapleServerLabel(t, id)}</option>)}
        </select>
      </label>
      {amountFields(s.amount, first, setFirst)}
      <small>{s.pointsHint}</small>
    </> : <>
      <strong>{s.route}</strong>
      <label className="field"><span>{s.item}</span><input required value={item} onChange={e => setItem(e.target.value)} /></label>
      {selectWallet(s.original, wallet, setWallet)}
      {amountFields(s.cost, first, setFirst)}
      <label className="account-mine-check"><input type="checkbox" checked={paid} onChange={e => setPaid(e.target.checked)} />{s.paid}</label>
      {auction && !auction.originalPayer && <label className="account-mine-check">
        <input type="checkbox" checked={legacy} onChange={e => setLegacy(e.target.checked)} />{s.legacy}
      </label>}
      {!legacy && !paid && selectPayer(s.originalPayer, originalPayer ?? payer, setOriginalPayer)}
      <label className="field"><span>{s.direction}</span>
        <select value={direction} onChange={e => setDirection(e.target.value)}>
          <option value="out">{s.shared} → {s.private}</option>
          <option value="in">{s.private} → {s.shared}</option>
          <option value="internal">{s.internal}</option>
        </select>
      </label>
      {amountFields(s.price, listing, setListing)}
      <label className="field"><span>{s.fee}</span>
        <select value={rate} onChange={e => setRate(e.target.value === '3' ? 3 : 5)}><option value="5">5%</option><option value="3">3%</option></select>
      </label>
      <label className="account-mine-check">
        <input type="checkbox" checked={includeDuty} onChange={e => setIncludeDuty(e.target.checked)} />
        {s.includeDuty}
      </label>
      <small>{s.hint}</small>
    </>}
    <label className="field"><span>{t.form.memo}</span><input value={note} onChange={e => setNote(e.target.value)} /></label>
    <div className="balance-calc" aria-live="polite">
      {input.kind === 'auction' && <>
        {!paid && result.ayaOriginal !== undefined && <span>{s.ayaOriginal} {fmt(result.ayaOriginal)}</span>}
        <span>{s.difference} {signed(input.price - input.cost)}</span>
        <span>{s.fee} {fmt(result.fee)} · {s.received} {fmt(result.received)}</span>
        <span>{s.duty} {fmt(result.duty)} {includeDuty ? '' : `(${s.separate})`}</span>
        {input.buyer === 'shared' && <span>{s.spent} {fmt(input.price + (includeDuty ? result.duty : 0))}</span>}
        <strong>{includeDuty ? s.allIn : s.total} {fmt(result.cost)}</strong>
        {!paid && result.ayaCost !== undefined && <span>{s.mine} {fmt(result.cost - result.ayaCost)} · {s.aya} {fmt(result.ayaCost)}</span>}
      </>}
      <strong>{s.delta}</strong>
      {(['scania', 'challengers'] as const).filter(world => previewOnly || MAPLE_SERVERS.includes(world)).map(world =>
        <span key={world}>{getMapleServerLabel(t, world)} {signed(result.delta[world])}</span>)}
      {kind === 'auction' && <strong>{s.net} {signed(result.delta.scania + result.delta.challengers)}</strong>}
      {summary && !entry && MAPLE_SERVERS.map(world => {
        if (!result.delta[world]) return null
        const after = walletBalance(summary.myClaimByServer[world] + result.delta[world], summary.debtByServer[world])
        return <span key={world}>{getMapleServerLabel(t, world)} {s.after} {fmt(after.claim)} · {t.dashboard.debtToGf} {fmt(after.debt)}</span>
      })}
      {summary && !entry && <small>{s.shortfall}</small>}
    </div>
    {error && <div role="alert" className="form-error">{error}</div>}
    {previewOnly && <small>{s.preview}</small>}
    <button type="submit" className="primary-button" disabled={saving || previewOnly}>{saving ? t.form.saving : entry ? t.form.save : t.form.add}</button>
  </form>
}
