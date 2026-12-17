import { useMemo, useState } from 'react'
import { ArrowRightLeft, Plus, Trash2 } from 'lucide-react'
import { todayInputValue } from '../lib/calculations'
import { formatMesoT, type T } from '../lib/i18n'
import { getEffectiveMapleServer, getMapleServerLabel, MAPLE_SERVERS } from '../lib/mapleServers'
import { floorToMan, toMeso } from '../lib/units'
import type { MapleServer, ServerTransfer, ServerTransferDraft } from '../types'
import GoldAmountFields from './GoldAmountFields'
import { marketTransfer, transferShare } from '../lib/mesoMarket'

type Props = {
  t: T
  entries: ServerTransfer[]
  claims: Record<MapleServer, number>
  balanceError: string | null
  loading: boolean
  saving: boolean
  onSave: (draft: ServerTransferDraft) => Promise<boolean>
  onDelete: (id: string) => void
}

export default function ServerTransferPanel({ t, entries, claims, balanceError, loading, saving, onSave, onDelete }: Props) {
  const [occurredOn, setOccurredOn] = useState(todayInputValue())
  const [fromServer, setFromServer] = useState<MapleServer>('scania')
  const [toServer, setToServer] = useState<MapleServer>('challengers')
  const [amountEok, setAmountEok] = useState('')
  const [oppaAmountEok, setOppaAmountEok] = useState('')
  const [oppaAmountMan, setOppaAmountMan] = useState('')
  const [memo, setMemo] = useState('')
  const [error, setError] = useState('')
  const amount = toMeso(amountEok, '')
  const hasShare = Boolean(oppaAmountEok.trim() || oppaAmountMan.trim())
  const pendingShare = !hasShare && (loading || Boolean(balanceError))
  const oppaAmount = transferShare(amount, claims[fromServer],
    hasShare ? floorToMan(toMeso(oppaAmountEok, oppaAmountMan)) : undefined)
  const [sell, setSell] = useState('')
  const [buy, setBuy] = useState('')
  const [actual, setActual] = useState('')
  const [saleFee, setSaleFee] = useState('')
  const [remaining, setRemaining] = useState('')
  const [purchased, setPurchased] = useState('')
  const [includePoints, setIncludePoints] = useState(true)
  const market = pendingShare ? null : marketTransfer(amount, oppaAmount, Number(sell), Number(buy),
    actual ? Number(actual) : undefined, purchased ? Number(purchased) : undefined, includePoints, {
      saleFee: saleFee ? Number(saleFee) : undefined,
      remaining: remaining ? Number(remaining) : undefined,
    })
  const fmt = (value: number) => formatMesoT(value, t.units)
  const signed = (value: number) => (value > 0 ? '+' : '') + fmt(value)
  const points = (value: number) => value.toLocaleString('ko-KR') + 'P'
  const recentEntries = entries.slice(0, 10)

  const totals = useMemo(() => entries.reduce((acc, entry) => {
    if (getEffectiveMapleServer(entry.from_server, entry.created_at) === getEffectiveMapleServer(entry.to_server, entry.created_at)) return acc
    acc.amount += Number(entry.amount_meso) || 0
    acc.fee += Number(entry.fee_meso) || 0
    acc.received += Number(entry.received_meso) || 0
    acc.oppaAmount += Number(entry.oppa_amount_meso) || 0
    acc.oppaFee += Number(entry.oppa_fee_meso) || 0
    acc.oppaReceived += Number(entry.oppa_received_meso) || 0
    return acc
  }, { amount: 0, fee: 0, received: 0, oppaAmount: 0, oppaFee: 0, oppaReceived: 0 }), [entries])

  function flipServers() {
    setFromServer(toServer)
    setToServer(fromServer)
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pendingShare || saving) return
    if (fromServer === toServer) {
      setError(t.server.sameError)
      return
    }
    const validPart = (part: string) => !part.trim() || /^([0-9]+|[0-9]{1,3}(,[0-9]{3})+)(\.[0-9]+)?$/.test(part.trim())
    if (!validPart(amountEok) || !Number.isSafeInteger(amount) || amount <= 0) {
      setError(t.server.amountError)
      return
    }
    if (![oppaAmountEok, oppaAmountMan].every(validPart) || oppaAmount > amount) {
      setError(t.server.oppaAmountError)
      return
    }
    if (!market || !market.credited) {
      setError(t.server.rateError)
      return
    }

    setError('')
    const { fee, received, oppaFee, oppaReceived } = market
    const details = [
      `${points(Number(sell))} → ${points(Number(buy))} / 1${t.units.eok}`,
      `${t.server.fee} ${points(market.pointFee)}`,
      `${t.server.points} ${points(market.points)}`,
      `${t.server.received} ${fmt(received)}`,
      `${t.server.remainder} ${points(market.remainder)}`,
      includePoints && `${t.server.includePoints} ${fmt(market.pointValue)}`,
      `${t.server.marketChange} ${signed(market.marketChange)}`,
    ]
    const saved = await onSave({
      occurred_on: occurredOn,
      from_server: fromServer,
      to_server: toServer,
      amount_meso: amount,
      fee_meso: fee,
      received_meso: market.credited,
      oppa_amount_meso: oppaAmount,
      oppa_fee_meso: oppaFee,
      oppa_received_meso: oppaReceived,
      memo: [...details, memo.trim()].filter(Boolean).join(' · '),
    })
    if (!saved) return
    setAmountEok('')
    setOppaAmountEok('')
    setOppaAmountMan('')
    setSell('')
    setBuy('')
    setActual('')
    setSaleFee('')
    setRemaining('')
    setPurchased('')
    setMemo('')
  }

  return (
    <div className="screen-stack transfer-screen">
      <section className="finance-hero transfer-hero">
        <div>
          <p className="eyebrow">Server Transfer</p>
          <h2>{t.server.title}</h2>
          <p>{t.server.desc}</p>
        </div>
        <div className="finance-hero-mark">
          <ArrowRightLeft size={34} />
        </div>
      </section>

      <section className="summary-grid finance-summary-grid">
        <SummaryCard label={t.server.amount} value={fmt(totals.amount)} />
        <SummaryCard label={t.server.oppaAmount} value={fmt(totals.oppaAmount)} />
        <SummaryCard label={t.server.oppaReceived} value={fmt(totals.oppaReceived)} />
        <SummaryCard label={t.server.feeRate} value="1%" />
      </section>

      <section className="finance-grid">
        <form className="entry-form finance-form" onSubmit={event => void submit(event)}>
          <div className="section-heading">
            <h2>{t.server.title}</h2>
          </div>

          {error && <div className="form-error">{error}</div>}

          <label className="field">
            <span>{t.finance.date}</span>
            <input type="date" value={occurredOn} onChange={event => setOccurredOn(event.target.value)} />
          </label>

          <div className="transfer-server-grid">
            <label className="field">
              <span>{t.server.from}</span>
              <select value={fromServer} onChange={event => setFromServer(event.target.value as MapleServer)}>
                {MAPLE_SERVERS.map(server => (
                  <option key={server} value={server}>{getMapleServerLabel(t, server)}</option>
                ))}
              </select>
            </label>
            <button className="icon-button transfer-flip-button" type="button" onClick={flipServers} title={t.server.title}>
              <ArrowRightLeft size={18} />
            </button>
            <label className="field">
              <span>{t.server.to}</span>
              <select value={toServer} onChange={event => setToServer(event.target.value as MapleServer)}>
                {MAPLE_SERVERS.map(server => (
                  <option key={server} value={server}>{getMapleServerLabel(t, server)}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="field">
            <span>{t.server.amount} ({t.units.eok})</span>
            <input type="number" inputMode="numeric" required min="1" value={amountEok} onChange={e => setAmountEok(e.target.value)} />
          </label>

          <div className="field">
            <span>{t.server.oppaAmount}</span>
            <small className="field-hint">{t.server.shareHint}</small>
            <GoldAmountFields
              t={t}
              eok={oppaAmountEok}
              man={oppaAmountMan}
              onEokChange={setOppaAmountEok}
              onManChange={setOppaAmountMan}
            />
            {!hasShare && <strong aria-live="polite">
              {pendingShare ? balanceError || t.finance.loading :
                `${getMapleServerLabel(t, fromServer)} · ${t.server.autoShare} ${fmt(oppaAmount)}`}
            </strong>}
          </div>

          <label className="field"><span>{t.server.sellRate}</span>
            <input type="number" inputMode="numeric" required min="1" placeholder="2000" value={sell} onChange={e => setSell(e.target.value)} />
          </label>
          <label className="field"><span>{t.server.buyRate}</span>
            <input type="number" inputMode="numeric" required min="1" placeholder="2100" value={buy} onChange={e => setBuy(e.target.value)} />
          </label>
          <label className="field"><span>{t.server.saleFee}</span>
            <input type="number" inputMode="numeric" min="0" placeholder={market?.pointFee.toString()} value={saleFee} onChange={e => setSaleFee(e.target.value)} />
          </label>
          <label className="field"><span>{t.server.actual}</span>
            <input type="number" inputMode="numeric" min="1" value={actual} onChange={e => setActual(e.target.value)} />
          </label>
          <label className="field"><span>{t.server.purchased}</span>
            <input type="number" inputMode="numeric" min="0" placeholder={market?.maxEok.toString()} value={purchased} onChange={e => setPurchased(e.target.value)} />
          </label>
          <label className="field"><span>{t.server.remaining}</span>
            <input type="number" inputMode="numeric" min="0" placeholder={market?.remainder.toString()} value={remaining} onChange={e => setRemaining(e.target.value)} />
          </label>
          <small className="field-hint">{t.server.actualHint}</small>
          <label className="account-mine-check">
            <input type="checkbox" checked={includePoints} onChange={e => setIncludePoints(e.target.checked)} />
            {t.server.includePoints}
          </label>
          <small className="field-hint">{t.server.shareRule}</small>
          {market && <div className="transfer-preview" aria-live="polite">
            <div><span>{t.server.fee}</span><strong>{points(market.pointFee)}</strong></div>
            <div><span>{t.server.points}</span><strong>{points(market.points)}</strong></div>
            <div><span>{t.server.received}</span><strong>{fmt(market.received)}</strong></div>
            <div><span>{t.server.remainder}</span><strong>{points(market.remainder)}</strong></div>
            {includePoints && <div><span>{t.server.credited}</span><strong>{fmt(market.credited)}</strong></div>}
            <div><span>{t.server.marketChange}</span><strong>{signed(market.marketChange)}</strong></div>
            <div><span>{t.server.myChange}</span><strong>{signed(market.oppaReceived - oppaAmount)}</strong></div>
            <div><span>{t.server.oppaFee}</span><strong>{fmt(market.oppaFee)}</strong></div>
            <div><span>{t.server.oppaReceived}</span><strong>{fmt(market.oppaReceived)}</strong></div>
          </div>}

          <label className="field">
            <span>{t.finance.memo}</span>
            <textarea placeholder={t.finance.cashMemoPlaceholder} value={memo} onChange={event => setMemo(event.target.value)} />
          </label>

          <button className="primary-button" type="submit" disabled={saving || pendingShare}>
            <Plus size={18} aria-hidden="true" />
            {saving ? t.finance.saving : t.server.save}
          </button>
        </form>

        <section className="records-panel finance-records-panel">
          <div className="section-heading">
            <h2>{t.server.recent}</h2>
            <span className="count-pill">{entries.length}{t.misc.records}</span>
          </div>
          {loading ? (
            <div className="empty-state">{t.finance.loading}</div>
          ) : recentEntries.length === 0 ? (
            <div className="empty-state mascot-empty">{t.server.noRecord}</div>
          ) : (
            <div className="entry-list">
              {recentEntries.map(entry => (
                <TransferRow key={entry.id} t={t} entry={entry} onDelete={onDelete} />
              ))}
            </div>
          )}
        </section>
      </section>
    </div>
  )
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <article className="summary-card accent">
      <div className="summary-icon"><ArrowRightLeft size={20} /></div>
      <p>{label}</p>
      <strong>{value}</strong>
    </article>
  )
}

function TransferRow({ t, entry, onDelete }: { t: T; entry: ServerTransfer; onDelete: (id: string) => void }) {
  const fmt = (value: number) => formatMesoT(value, t.units)
  return (
    <article className="entry-item finance-entry-item">
      <div className="entry-main">
        <span className="entry-badge neutral">
          {getMapleServerLabel(t, entry.from_server)} → {getMapleServerLabel(t, entry.to_server)}
        </span>
        <strong>{fmt(entry.oppa_received_meso)}</strong>
        <p>
          {entry.occurred_on} · {t.server.amount} {fmt(entry.amount_meso)} · {t.server.oppaAmount} {fmt(entry.oppa_amount_meso)}
        </p>
        <p>
          {t.server.fee} {fmt(entry.fee_meso)} · {t.server.oppaReceived} {fmt(entry.oppa_received_meso)}
        </p>
        {entry.memo && <p className="memo">{entry.memo}</p>}
      </div>
      <div className="entry-actions">
        <button className="icon-button danger" type="button" onClick={() => onDelete(entry.id)} title={t.finance.delete}>
          <Trash2 size={16} />
        </button>
      </div>
    </article>
  )
}
