import type { LedgerEntry, MapleServer } from '../types'
import { floorToMan } from './units'

export type Payer = 'mine' | 'aya' | 'joint'
export type Wallet = 'private' | 'shared' | 'other'
export type Settlement =
  | { kind: 'points'; wallet: Wallet; payer: Payer; amount: number }
  | { kind: 'auction'; original: Wallet; seller: Wallet; buyer: Wallet; payer: Payer
      cost: number; price: number; feeRate: 3 | 5; paid: boolean }

// Private accounts settle advances on Scania. Shared wallet purchases use the actual world.
export function calculateSettlement(input: Settlement, server: MapleServer) {
  const delta = { scania: 0, challengers: 0 }
  function spend(wallet: Wallet, amount: number, world: MapleServer) {
    const aya = input.payer === 'aya' ? amount : input.payer === 'joint' ? floorToMan(amount / 3) : 0
    delta[world] += wallet === 'shared' ? aya - amount : aya
  }
  if (input.kind === 'points') {
    spend(input.wallet, input.amount, server)
    return { delta, fee: 0, received: 0, cost: input.amount }
  }
  const fee = floorToMan(input.price * input.feeRate / 100)
  const received = input.price - fee
  if (!input.paid) spend(input.original, input.cost, 'scania')
  spend(input.buyer, input.price, input.buyer === 'shared' ? server : 'scania')
  // Reverse the same ownership split on receipt, including the original rounding.
  const ayaReceipt = input.payer === 'aya' ? received : input.payer === 'joint' ? floorToMan(input.price / 3) - floorToMan(fee / 3) : 0
  delta.scania += input.seller === 'shared' ? received - ayaReceipt : -ayaReceipt
  return { delta, fee, received, cost: input.cost + fee }
}

// A versioned adjustment keeps both world legs atomic in the existing ledger and backups.
const prefix = 'MapleStore:settlement:v1:'
export function settlementMemo(input: Settlement, note: string) {
  return prefix + JSON.stringify({ input, note })
}

export function readSettlement(entry: LedgerEntry): { input: Settlement; note: string } | null {
  if (entry.entry_type !== 'adjustment' || !entry.memo?.startsWith(prefix)) return null
  try {
    const { input, note } = JSON.parse(entry.memo.slice(prefix.length))
    const wallet = (value: string) => ['shared', 'private', 'other'].includes(value)
    const valid = (amount: number) => Number.isSafeInteger(amount) && amount > 0 && amount % 10000 === 0
    if (typeof note !== 'string' || !['mine', 'aya', 'joint'].includes(input.payer)) return null
    if (input.kind === 'points' && wallet(input.wallet) && valid(input.amount)) return { input, note }
    if (input.kind === 'auction' && valid(input.cost) && valid(input.price) && [3, 5].includes(input.feeRate)
      && typeof input.paid === 'boolean' && [input.original, input.seller, input.buyer].every(wallet)
      && input.seller !== input.buyer) return { input, note }
  } catch {
    return null
  }
  return null
}
