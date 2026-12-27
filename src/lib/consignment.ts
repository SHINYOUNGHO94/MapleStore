import { getEffectiveMapleServer } from './mapleServers'
import type { CashEntry, CashEntryDraft, LedgerEntry, MapleServer } from '../types'

export type Sale = { date: string; count: number; price: number; rate: 3 | 5; net: number }
export type Listing = {
  count: number
  price: number
  rate: 3 | 5
  sales: Sale[]
  closed: boolean
}

const prefix = 'MapleStore:consignment:v1:'
const positive = (n: number) => Number.isSafeInteger(n) && n > 0

export function proceeds(price: number, count: number, rate: number) {
  const total = price * count
  return Number.isSafeInteger(total) ? Number(BigInt(total) * BigInt(100 - rate) / 100n) : 0
}

export function listingTotals(item: Listing) {
  const sold = item.sales.reduce((sum, sale) => sum + sale.count, 0)
  const net = item.sales.reduce((sum, sale) => sum + sale.net, 0)
  const remaining = item.count - sold
  return { sold, net, remaining, done: item.closed || remaining === 0 }
}

export function previewSale(item: Listing, count: number, date: string) {
  const { done, remaining } = listingTotals(item)
  if (done || !positive(count) || count > remaining) return null
  const { price, rate } = item
  const net = proceeds(price, count, rate)
  const next = { ...item, sales: [...item.sales, { price, rate, date, count, net }] }
  return validListing(next) ? { next, net, left: remaining - count } : null
}

export function validListing(item: Listing) {
  if (!positive(item.count) || !positive(item.price) || !positive(item.count * item.price)
    || ![3, 5].includes(item.rate) || typeof item.closed !== 'boolean' || !Array.isArray(item.sales)) return false
  for (const sale of item.sales) {
    if (!positive(sale.count) || !positive(sale.price) || !positive(sale.price * sale.count)
      || ![3, 5].includes(sale.rate) || typeof sale.date !== 'string'
      || !Number.isSafeInteger(sale.net) || sale.net < 0 || sale.net > sale.price * sale.count) return false
  }
  const { net, remaining } = listingTotals(item)
  return remaining >= 0 && Number.isSafeInteger(net)
}

export function listingFields(item: Listing) {
  if (!validListing(item)) throw new Error('Invalid listing')
  return { entry_type: 'adjustment' as const, amount_meso: listingTotals(item).net,
    memo: prefix + crypto.randomUUID() + ':' + JSON.stringify(item) }
}

// Match only the revision in PostgREST URLs, even for long sales histories.
export function listingRevision(memo: string) {
  const revision = memo.slice(prefix.length, prefix.length + 36)
  return memo.startsWith(prefix) && /^[0-9a-f-]{36}$/.test(revision) ? prefix + revision + ':' : null
}

export function readListing(entry: LedgerEntry): Listing | null {
  if (entry.entry_type !== 'adjustment' || !entry.memo?.startsWith(prefix)) return null
  try {
    const revision = listingRevision(entry.memo)
    if (!revision) return null
    const item = JSON.parse(entry.memo.slice(revision.length))
    return validListing(item) ? item : null
  } catch {
    return null
  }
}

const cashTag = '[Aya/MVP] '

export function isHeldSale(entry: Partial<CashEntry>) {
  return entry.game === 'maple' && entry.owner === 'aya' && entry.direction === 'deposit'
    && entry.memo?.startsWith(cashTag) && !!entry.maple_server
}

export function heldBalances(entries: LedgerEntry[], cash: CashEntry[]) {
  const held = { scania: 0, challengers: 0 }
  for (const entry of entries) {
    const item = readListing(entry)
    if (item) held[getEffectiveMapleServer(entry.server, entry.created_at)] += listingTotals(item).net
  }
  for (const entry of cash) {
    if (isHeldSale(entry)) held[getEffectiveMapleServer(entry.maple_server, entry.created_at)] -= Number(entry.sold_meso)
  }
  return held
}

export function cashSplit(held: number, sold: number, cash: number, manual?: number) {
  const portion = manual ?? Math.min(held, sold)
  if (![held, sold, cash, portion].every(positive) || portion > held || portion > sold) return null
  const deposit = Number(BigInt(cash) * BigInt(portion) / BigInt(sold))
  if (!deposit) return null
  return { portion, deposit, after: held - portion }
}

export function heldDeposit(date: string, server: MapleServer, currency: CashEntry['currency'],
  sold: number, cash: number, split: NonNullable<ReturnType<typeof cashSplit>>, note: string): CashEntryDraft {
  return {
    owner: 'aya', game: 'maple', direction: 'deposit', currency, occurred_on: date, maple_server: server,
    amount_cash: split.deposit, sold_meso: split.portion, linked_ledger_entry_id: null,
    memo: cashTag + split.portion.toLocaleString() + ' / ' + sold.toLocaleString() + ' × ' +
      cash.toLocaleString() + ' ' + currency + (note ? ' · ' + note : ''),
  }
}
