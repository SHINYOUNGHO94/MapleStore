import { formatMesoT, type T } from '../lib/i18n'
import { calculateSettlement, type Purchase, type PurchaseOptions } from '../lib/worldSettlement'
import type { MapleServer } from '../types'

export default function PurchaseFields({ t, input, server, onChange }: {
  t: T
  input: Purchase
  server: MapleServer
  onChange: (options: PurchaseOptions) => void
}) {
  const s = t.settlement
  const { duty, cost, ayaCost = 0, delta } = calculateSettlement(input, server)
  const fmt = (amount: number) => formatMesoT(amount, t.units)
  return <>
    <label className="account-mine-check mobile-auction-fee">
      <input type="checkbox" checked={input.includeDuty}
        onChange={e => onChange({ payer: input.payer, includeDuty: e.target.checked })} />
      {s.purchaseDuty}
    </label>
    <label className="account-mine-check mobile-auction-fee">
      <input type="checkbox" checked={input.payer === 'joint'}
        onChange={e => onChange({ includeDuty: input.includeDuty, payer: e.target.checked ? 'joint' : 'mine' })} />
      {s.purchaseJoint}
    </label>
    <div className="balance-calc" aria-live="polite">
      {input.includeDuty && <span>{s.purchaseDuty} {fmt(duty)}</span>}
      <strong>{s.purchaseTotal} {fmt(cost)}</strong>
      <span>{s.mine} {fmt(cost - ayaCost)} · {s.aya} {fmt(ayaCost)}</span>
      <strong>{s.delta} {delta[server] > 0 ? '+' : ''}{fmt(delta[server])}</strong>
    </div>
  </>
}
