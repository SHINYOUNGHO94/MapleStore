import type { LedgerEntry, MapleServer } from '../types'
import { floorToMan } from './units'

export type Payer = 'mine' | 'aya' | 'joint'
export type Wallet = 'private' | 'shared' | 'other'
export type Purchase = {
  kind: 'purchase'
  price: number
  includeDuty: boolean
  payer: 'mine' | 'joint'
  wallet: 'shared' | 'private'
}
export type PurchaseOptions = Pick<Purchase, 'includeDuty' | 'payer'>
export const defaultPurchase: PurchaseOptions = { includeDuty: false, payer: 'mine' }

export type Settlement =
  | Purchase
  | { kind: 'points'; wallet: Wallet; payer: Payer; amount: number }
  | { kind: 'auction'; original: Wallet; seller: Wallet; buyer: Wallet; payer: Payer
      originalPayer?: Payer; cost: number; price: number; feeRate: 3 | 5; paid: boolean; includeDuty?: boolean }

function ayaShare(payer: Payer, amount: number) {
  return payer === 'aya' ? amount : payer === 'joint' ? floorToMan(amount / 3) : 0
}

// Legacy auctions assigned all private advances to Scania.
export function calculateSettlement(input: Settlement, server: MapleServer) {
  const delta = { scania: 0, challengers: 0 }
  function spend(wallet: Wallet, amount: number, world: MapleServer, payer = input.payer) {
    const aya = ayaShare(payer, amount)
    delta[world] += wallet === 'shared' ? aya - amount : aya
  }
  if (input.kind === 'purchase') {
    const duty = input.includeDuty ? floorToMan(input.price / 10) : 0
    const cost = input.price + duty
    const ayaCost = ayaShare(input.payer, cost)
    spend(input.wallet, cost, server)
    return { delta, duty, cost, ayaCost, fee: 0, received: 0 }
  }
  if (input.kind === 'points') {
    spend(input.wallet, input.amount, server)
    return { delta, fee: 0, received: 0, duty: 0, cost: input.amount }
  }
  const fee = floorToMan(input.price * input.feeRate / 100)
  const received = input.price - fee
  const duty = floorToMan(input.price / 10)
  // Older records settle points separately. Never add a second charge on reload.
  const chargedDuty = input.includeDuty ? duty : 0
  const buyerWorld = input.buyer === 'shared' ? server : 'scania'
  // Offset private advances and receipts where the shared account pays.
  const offsetWorld = input.originalPayer ? buyerWorld : 'scania'
  const originalPayer = input.originalPayer ?? input.payer
  if (!input.paid) spend(input.original, input.cost, input.original === 'shared' ? 'scania' : offsetWorld, originalPayer)
  spend(input.buyer, input.price, buyerWorld)
  spend(input.buyer, chargedDuty, buyerWorld)
  // Reverse the same ownership split on receipt, including the original rounding.
  const ayaReceipt = ayaShare(input.payer, input.price) - ayaShare(input.payer, fee)
  if (input.seller === 'shared') delta.scania += received - ayaReceipt
  else delta[offsetWorld] -= ayaReceipt
  const ayaOriginal = ayaShare(originalPayer, input.cost)
  const ayaCost = ayaOriginal + ayaShare(input.payer, fee) + ayaShare(input.payer, chargedDuty)
  return { delta, fee, received, duty, ayaOriginal, ayaCost, cost: input.cost + fee + chargedDuty }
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
    if (input.kind === 'purchase' && valid(input.price) && typeof input.includeDuty === 'boolean'
      && ['shared', 'private'].includes(input.wallet) && input.payer !== 'aya') return { input, note }
    if (input.kind === 'points' && wallet(input.wallet) && valid(input.amount)) return { input, note }
    if (input.kind === 'auction' && valid(input.cost) && valid(input.price) && [3, 5].includes(input.feeRate)
      && (input.originalPayer === undefined || ['mine', 'aya', 'joint'].includes(input.originalPayer))
      && typeof input.paid === 'boolean' && [input.original, input.seller, input.buyer].every(wallet)
      && (input.includeDuty === undefined || typeof input.includeDuty === 'boolean')
      && input.seller !== input.buyer) return { input, note }
  } catch {
    return null
  }
  return null
}
