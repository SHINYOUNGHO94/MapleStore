import { useState, type ReactNode } from 'react'
import { todayInputValue } from '../lib/calculations'
import { formatMesoT, type T } from '../lib/i18n'
import { CHALLENGERS_ENABLED, getMapleServerLabel, MAPLE_SERVERS } from '../lib/mapleServers'
import { fromMeso, toMeso } from '../lib/units'
import { calculateSettlement, readSettlement, settlementMemo, type Payer, type Settlement, type Wallet } from '../lib/worldSettlement'
import type { Account, LedgerEntry, LedgerEntryDraft, MapleServer, MapleServerFilter } from '../types'
import GoldAmountFields from './GoldAmountFields'

type Props = {
  t: T
  accounts: Account[]
  saving: boolean
  serverFilter?: MapleServerFilter
  onSave: (draft: LedgerEntryDraft) => Promise<void>
}

export function LedgerInput({ children, ...props }: Props & { children: ReactNode }) {
  const [mode, setMode] = useState<'regular' | Settlement['kind']>('regular')
  const modes = ['regular', 'points', 'auction'] as const
  return <div className="screen-stack">
    <div className="segmented-grid settlement-tabs">
      {modes.map(value => (
        <button key={value} type="button" className={value === mode ? 'selected' : ''} onClick={() => setMode(value)}>
          {props.t.settlement[value]}
        </button>
      ))}
    </div>
    {mode === 'regular' ? children : <SettlementForm key={mode} {...props} kind={mode} />}
  </div>
}

type Amount = ReturnType<typeof fromMeso>
function valueOf({ eok, man }: Amount) {
  const valid = [eok, man].every(part => !part.trim() || /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(part.trim()))
  const amount = toMeso(eok, man)
  return valid && Number.isSafeInteger(amount) && amount > 0 && amount % 10000 === 0 ? amount : 0
}

export function SettlementForm({ t, accounts, saving, serverFilter, onSave, kind, entry, onCancel }: Props & {
  kind: Settlement['kind']; entry?: LedgerEntry; onCancel?: () => void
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
  const [wallet, setWallet] = useState<Wallet>(old?.kind === 'points' ? old.wallet : auction?.original ?? 'shared')
  const [seller, setSeller] = useState<Wallet>(auction?.seller ?? 'shared')
  const [buyer, setBuyer] = useState<Wallet>(auction?.buyer ?? 'private')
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
    : { kind, original: wallet, payer, seller, buyer, feeRate: rate, paid, cost: valueOf(first), price: valueOf(listing) }
  const result = calculateSettlement(input, server)
  const fmt = (value: number) => formatMesoT(value, t.units)
  const wallets = ['private', 'shared', 'other'] as const
  function selectWallet(label: string, value: Wallet, change: (value: Wallet) => void) {
    return <label className="field"><span>{label}</span>
      <select value={value} onChange={e => change(e.target.value as Wallet)}>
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
    if (kind === 'auction' && seller === buyer) return setError(s.same)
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
    <div className="field"><span>{s.payer}</span>
      <div className="segmented-grid settlement-tabs">
        {(['mine','aya','joint'] as const).map(id => <button key={id} type="button" className={payer === id ? 'selected' : ''} onClick={() => setPayer(id)}>{s[id]}</button>)}
      </div>
    </div>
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
      {selectWallet(s.seller, seller, setSeller)}
      {selectWallet(s.buyer, buyer, setBuyer)}
      {amountFields(s.price, listing, setListing)}
      <label className="field"><span>{s.fee}</span>
        <select value={rate} onChange={e => setRate(e.target.value === '3' ? 3 : 5)}><option value="5">5%</option><option value="3">3%</option></select>
      </label>
      <small>{s.hint}</small>
    </>}
    <label className="field"><span>{t.form.memo}</span><input value={note} onChange={e => setNote(e.target.value)} /></label>
    <div className="balance-calc" aria-live="polite">
      {kind === 'auction' && <>
        <span>{s.fee} {fmt(result.fee)} · {s.received} {fmt(result.received)}</span>
        <span>{s.total} {fmt(result.cost)}</span>
      </>}
      <strong>{s.delta}</strong>
      {(['scania', 'challengers'] as const).filter(world => previewOnly || MAPLE_SERVERS.includes(world)).map(world =>
        <span key={world}>{getMapleServerLabel(t, world)} {result.delta[world] > 0 ? '+' : ''}{fmt(result.delta[world])}</span>)}
    </div>
    {error && <div role="alert" className="form-error">{error}</div>}
    {previewOnly && <small>{s.preview}</small>}
    <button type="submit" className="primary-button" disabled={saving || previewOnly}>{saving ? t.form.saving : entry ? t.form.save : t.form.add}</button>
  </form>
}
