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
  const { delta } = calculateSettlement(input, entry.server)
  const s = t.settlement
  const changes = MAPLE_SERVERS.filter(world => delta[world] !== 0).map(world =>
    `${getMapleServerLabel(t, world)} ${delta[world] > 0 ? '+' : ''}${formatMesoT(delta[world], t.units)}`)
  const route = input.kind === 'points' ? s[input.wallet] : `${s[input.seller]} → ${s[input.buyer]}`
  return [entry.boss_name, route, s[input.payer], changes.join(' / ') || '±0', note].filter(Boolean).join(' · ')
}
