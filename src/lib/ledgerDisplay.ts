import type { LedgerEntry, MapleServerFilter } from '../types'
import { formatMesoT, type T } from './i18n'
import { getMapleServerLabel, MAPLE_SERVERS } from './mapleServers'
import { calculateSettlement, readSettlement } from './worldSettlement'

export function matchesWorld(entry: LedgerEntry, filter: MapleServerFilter) {
  return filter === 'all' || entry.server === filter ||
    (filter === 'scania' && readSettlement(entry)?.input.kind === 'auction')
}

export function ledgerLabel(entry: LedgerEntry, t: T) {
  const details = readSettlement(entry)
  return details ? t.settlement[details.input.kind] : t.entryTypes[entry.entry_type] ?? entry.entry_type
}

export function ledgerNote(entry: LedgerEntry, t: T) {
  const details = readSettlement(entry)
  if (!details) return entry.memo
  const { input, note } = details
  const { delta, duty } = calculateSettlement(input, entry.server)
  const s = t.settlement
  const changes = MAPLE_SERVERS.filter(world => delta[world] !== 0).map(world =>
    `${getMapleServerLabel(t, world)} ${delta[world] > 0 ? '+' : ''}${formatMesoT(delta[world], t.units)}`)
  if (input.kind === 'purchase') {
    const fmt = (amount: number) => formatMesoT(amount, t.units)
    return [entry.boss_name, s[input.wallet], s.purchasePrice + ' ' + fmt(input.price),
      input.includeDuty && s.purchaseDuty + ' ' + fmt(duty), input.payer === 'joint' && s.purchaseJoint,
      changes.join(' / ') || '±0', note].filter(Boolean).join(' · ')
  }
  const route = input.kind === 'points' ? s[input.wallet] :
    input.seller !== 'shared' && input.buyer !== 'shared' ? s.internal : `${s[input.seller]} → ${s[input.buyer]}`
  const charge = input.kind === 'auction' && (input.includeDuty ? `${s.duty} ${formatMesoT(duty, t.units)}` : s.separate)
  const split = input.kind === 'auction' && input.originalPayer
    ? [input.paid ? s.paid : s.originalPayer + ' ' + s[input.originalPayer], s.movePayer + ' ' + s[input.payer]].join(' / ')
    : s[input.payer]
  return [entry.boss_name, route, split, changes.join(' / ') || '±0', charge, note].filter(Boolean).join(' · ')
}
