import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'maplestore-merge-'))
const originalNow = Date.now
const opening = Date.parse('2026-12-17T00:00:00+09:00')
try {
  for (const name of ['units', 'mapleServers', 'worldSettlement', 'calculations', 'mesoMarket']) {
    const source = await fs.readFile(new URL(`../src/lib/${name}.ts`, import.meta.url), 'utf8')
    const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
      .replace(/from '(\.\/[^']+)'/g, "from '$1.mjs'")
    await fs.writeFile(path.join(dir, `${name}.mjs`), js)
  }
  Date.now = () => opening - 1
  const closed = await import(pathToFileURL(path.join(dir, 'mapleServers.mjs')) + '?closed')
  assert.deepEqual(closed.MAPLE_SERVERS, ['scania'])
  Date.now = () => opening
  const { buildSummary, getSettlementInfo } = await import(pathToFileURL(path.join(dir, 'calculations.mjs')))
  const worlds = await import(pathToFileURL(path.join(dir, 'mapleServers.mjs')))
  assert.deepEqual(worlds.MAPLE_SERVERS, ['scania', 'challengers'])
  const created_at = '2026-09-01T00:00:00Z'
  const entry = (server, entry_type, amount_meso) => ({ server, entry_type, amount_meso, account_id: 'aya', occurred_on: '2026-09-15', created_at })
  const entries = [entry('scania', 'boss_income', 1_000_000_000), entry('challengers', 'boss_income', 600_000_000), entry('challengers', 'boss_cost_girlfriend', 200_000_000), entry('scania', 'repay_girlfriend', 50_000_000), entry('challengers', 'withdraw_my_share', 100_000_000)]
  const transfers = [{ from_server: 'scania', to_server: 'challengers', oppa_amount_meso: 100_000_000, oppa_fee_meso: 1_000_000, oppa_received_meso: 99_000_000, created_at }, { from_server: 'challengers', to_server: 'scania', oppa_amount_meso: 200_000_000, oppa_fee_meso: 2_000_000, oppa_received_meso: 198_000_000, created_at }]
  const before = JSON.stringify({ entries, transfers })
  for (const filter of ['all', 'scania']) {
    const summary = buildSummary(entries, [], 4, transfers, filter)
    assert.equal(summary.myClaimByServer.scania, 1_447_000_000)
    assert.equal(summary.myClaimOnGirlfriendAccount, 1_447_000_000)
    assert.equal(summary.debtByServer.scania, 150_000_000)
    assert.equal(summary.bossIncomeByServer.scania, 1_600_000_000)
    assert.equal(summary.transferFeeByServer.scania, 3_000_000)
    assert.equal(summary.myClaimByServer.challengers, 0)
    assert.equal(summary.debtByServer.challengers, 0)
  }
  assert.equal(JSON.stringify({ entries, transfers }), before, 'source records remain intact')
  const start = new Date(opening).toISOString()
  assert.equal(worlds.getEffectiveMapleServer('challengers', new Date(opening - 1).toISOString()), 'scania')
  assert.equal(worlds.getEffectiveMapleServer('challengers', start), 'challengers')
  assert.equal(worlds.getEffectiveMapleServer('challengers'), 'scania')
  const fresh = transfers.map(row => ({ ...row, created_at: start }))
  const income = { ...entry('challengers', 'boss_income', 300_000_000), created_at: start }
  const mixed = buildSummary([...entries, income], [], 4, [...transfers, ...fresh])
  assert.deepEqual(mixed.myClaimByServer, { scania: 1_545_000_000, challengers: 199_000_000 })
  assert.deepEqual(mixed.transferFeeByServer, { scania: 4_000_000, challengers: 2_000_000 })
  assert.equal(mixed.myClaimOnGirlfriendAccount, 1_744_000_000)
  const { settlementMemo, calculateSettlement, readSettlement } = await import(pathToFileURL(path.join(dir, 'worldSettlement.mjs')))
  const eok = 100_000_000
  const { marketTransfer, transferShare } = await import(pathToFileURL(path.join(dir, 'mesoMarket.mjs')))
  const market = marketTransfer(100 * eok, 40 * eok, 2000, 2100)
  assert.equal(market.points, 198000)
  assert.equal(market.pointFee, 2000)
  assert.equal(market.remainder, 600)
  assert.equal(market.received, 94 * eok)
  assert.equal(market.oppaReceived, 37.6 * eok)
  assert.equal(market.marketChange, -471_420_000)
  const moved = buildSummary([], [], 4, [{
    ...fresh[0], oppa_amount_meso: 40 * eok, oppa_fee_meso: market.oppaFee, oppa_received_meso: market.oppaReceived,
  }])
  assert.deepEqual(moved.myClaimByServer, { scania: -40 * eok, challengers: 37.6 * eok })
  assert.equal(marketTransfer(100 * eok, 100 * eok, 2100, 2000).oppaReceived, 103 * eok)
  assert.equal(marketTransfer(100 * eok, 0, 2000, 2100).oppaReceived, 0)
  assert.equal(marketTransfer(123 * eok, 123 * eok, 2406, 2431, 294264, 108).remainder, 31716)
  assert.equal(marketTransfer(100 * eok, 40 * eok, 2000, 2100, undefined, 95), null)
  assert.equal(marketTransfer(100 * eok, 40 * eok, 2000, 0), null)
  const auction = {
    kind: 'auction', original: 'shared', seller: 'shared', buyer: 'private',
    cost: 50 * eok, price: 70 * eok, feeRate: 5, paid: false, payer: 'mine',
  }
  const charge = { kind: 'points', wallet: 'private', payer: 'aya', amount: 7 * eok }
  const record = (input, server = 'challengers') => ({
    ...entry(server, 'adjustment', calculateSettlement(input, server).cost),
    memo: settlementMemo(input, ''), created_at: start,
  })
  const equipment = { kind: 'purchase', price: 10 * eok, wallet: 'shared' }
  for (const [includeDuty, payer, total, ayaCost] of [
    [false, 'mine', 10 * eok, 0],
    [false, 'joint', 10 * eok, 333_330_000],
    [true, 'mine', 11 * eok, 0],
    [true, 'joint', 11 * eok, 366_660_000],
  ]) {
    const purchase = { ...equipment, payer, includeDuty }
    const row = record(purchase)
    assert.equal(row.amount_meso, total)
    const restored = readSettlement(row).input
    assert.deepEqual(restored, purchase)
    assert.equal(record(restored).amount_meso, total)
    const summary = buildSummary([row], [], 4)
    assert.deepEqual(summary.myClaimByServer, { scania: 0, challengers: ayaCost - total })
    assert.equal(summary.netBossProfit, 0)
    assert.equal(getSettlementInfo(summary, 'aya', 'challengers').debt, total - ayaCost)
    const privateBuy = record({ ...purchase, wallet: 'private' }, 'scania')
    assert.equal(buildSummary([privateBuy], [], 4).myClaimByServer.scania, ayaCost)
  }
  console.log('PASS: equipment purchase duty and split combinations, edit, debt and private advance')
  const share = 16_977_640_000
  const settled = (overrides, include = true) =>
    marketTransfer(284 * eok, share, 2311, 2322, 649860, 250, include, overrides)
  assert.equal(settled().pointFee, 6464)
  assert.equal(settled().remainder, 69360)
  assert.equal(settled({ saleFee: 6564 }).oppaReceived, settled().oppaReceived)
  const confirmed = settled({ saleFee: 6564, remaining: 70153 })
  assert.equal(confirmed.pointFee, 6564)
  assert.equal(confirmed.points, 649860)
  assert.equal(confirmed.remainder, 70153)
  assert.equal(confirmed.received, 250 * eok)
  assert.equal(confirmed.credited, 28_021_230_000)
  assert.equal(confirmed.oppaReceived, 16_751_200_000)
  assert.equal(confirmed.credited - 284 * eok, confirmed.marketChange - confirmed.fee)
  assert.equal(settled({ remaining: 70153 }, false).credited, 250 * eok)
  assert.equal(settled({ remaining: 0, saleFee: 0 }).pointFee, 0)
  assert.equal(settled({ remaining: 0 }).credited, 250 * eok)
  assert.equal(settled({ remaining: 649861 }), null)
  assert.equal(settled({ saleFee: -1 }), null)
  assert.equal(settled({ remaining: 0.5 }), null)
  assert.equal(marketTransfer(100 * eok, share / 2, 2000, 2000, undefined, undefined, true,
    { saleFee: 1800, remaining: 18200 }).received, 90 * eok)
  console.log('PASS: manual and automatic sale fee, net receipt, actual remainder and ownership')
  assert.equal(transferShare(284 * eok, share), share)
  assert.equal(transferShare(100 * eok, share), 100 * eok)
  assert.equal(transferShare(284 * eok, -eok), 0)
  assert.equal(transferShare(284 * eok, share, 0), 0)
  assert.equal(transferShare(284 * eok, share, 10 * eok), 10 * eok)
  assert.equal(transferShare(284 * eok, mixed.myClaimByServer.challengers), 199_000_000)
  const sale = { ...auction, original: 'private', seller: 'private', buyer: 'shared',
    cost: 200 * eok, price: 250 * eok, includeDuty: true, originalPayer: 'joint' }
  const result = calculateSettlement(sale, 'challengers')
  assert.equal(result.received, 237.5 * eok)
  assert.equal(result.ayaOriginal, 6_666_660_000)
  assert.equal(result.ayaCost, result.ayaOriginal)
  assert.equal(result.cost - result.ayaCost, 17_083_340_000)
  assert.deepEqual(result.delta, { scania: 0, challengers: -20_833_340_000 })
  assert.equal(calculateSettlement({ ...sale, paid: true }, 'challengers').delta.challengers, -275 * eok)
  assert.equal(calculateSettlement({ ...sale, includeDuty: false }, 'challengers').delta.challengers, -18_333_340_000)
  const initial = entry('scania', 'boss_income', share)
  const transfer = { ...fresh[0], oppa_amount_meso: share, oppa_received_meso: share, oppa_fee_meso: 0 }
  const balance = (move, extra = []) => getSettlementInfo(
    buildSummary([initial, record(sale), ...extra], [], 4, [move]), 'aya', 'challengers')
  assert.equal(balance(transfer).claim, 0)
  assert.equal(balance(transfer).debt, 3_855_700_000)
  assert.equal(balance(transfer, [income]).debt, 3_555_700_000)
  assert.equal(balance(transfer, [{ ...income, amount_meso: 40 * eok }]).claim, 144_300_000)
  const partial = marketTransfer(284 * eok, share, 2000, 2000, undefined, 250, true)
  assert.equal(partial.received, 250 * eok)
  assert.equal(partial.pointValue, 3_116_000_000)
  assert.equal(partial.credited, 28_116_000_000)
  assert.equal(partial.oppaReceived, 16_807_860_000)
  assert.equal(balance({ ...transfer, oppa_received_meso: partial.oppaReceived }).debt, 4_025_480_000)
  assert.equal(marketTransfer(284 * eok, share, 2000, 2000, undefined, 0, true).oppaReceived, partial.oppaReceived)
  assert.equal(marketTransfer(284 * eok, share, 2000, 2000, undefined, 250, false).credited, 250 * eok)
  console.log('PASS: shared original only, tariff reserve, shortfall and automatic recovery')
  const trades = [record(auction), record({ ...auction, payer: 'aya' }), record(charge, 'scania')]
  const markedUp = { ...auction, price: 60 * eok, includeDuty: true }
  const myItem = record(markedUp)
  const ayaItem = record({ ...markedUp, payer: 'aya' })
  assert.equal(myItem.amount_meso, 59 * eok)
  assert.equal(buildSummary([myItem], [], 4).myClaimByServer.scania, 7 * eok)
  assert.equal(buildSummary([ayaItem], [], 4).myClaimByServer.scania, 66 * eok)
  assert.equal(buildSummary([myItem, ayaItem], [], 4).myClaimOnGirlfriendAccount, 73 * eok)
  const inbound = { ...markedUp, original: 'private', seller: 'private', buyer: 'shared', cost: 100 * eok, price: 110 * eok }
  assert.equal(record(inbound).amount_meso, 116.5 * eok)
  assert.deepEqual(buildSummary([record(inbound)], [], 4).myClaimByServer, { scania: 0, challengers: -121 * eok })
  const prepaid = record({ ...inbound, includeDuty: false })
  const points = record({ ...charge, wallet: 'shared', payer: 'mine', amount: 11 * eok })
  assert.equal(buildSummary([prepaid, points], [], 4).myClaimOnGirlfriendAccount, -121 * eok)
  const internal = record({ ...inbound, buyer: 'other' })
  assert.equal(buildSummary([internal], [], 4).myClaimOnGirlfriendAccount, 0)
  const settlement = buildSummary(trades, [], 4)
  assert.deepEqual(settlement.myClaimByServer, { scania: 93.5 * eok, challengers: 0 })
  assert.equal(settlement.netBossProfit, 0)
  assert.equal(settlement.debtToGirlfriend, 0)
  assert.equal(buildSummary([record({ ...auction, paid: true })], [], 4).myClaimByServer.scania, 66.5 * eok)
  const reverse = record({ ...auction, seller: 'private', buyer: 'shared', paid: true, payer: 'aya' })
  assert.equal(buildSummary([reverse], [], 4).myClaimByServer.scania, -66.5 * eok)
  const split = record({ ...auction, seller: 'private', buyer: 'shared', payer: 'joint', feeRate: 3 })
  const totals = buildSummary([split], [], 4)
  assert.equal(totals.myClaimByServer.challengers, -4_666_670_000)
  assert.equal(totals.myClaimOnGirlfriendAccount, -10_263_340_000)
  const topUp = record({ ...charge, wallet: 'shared', payer: 'mine', amount: 2 * eok })
  assert.equal(buildSummary([topUp], [], 4).myClaimByServer.challengers, -2 * eok)
  assert.equal(buildSummary([entry('scania', 'adjustment', eok)], [], 4).manualAdjustment, eok)
  console.log('PASS: points, auction, reverse sale, shared costs, prior purchases and legacy adjustments')
  console.log('PASS: merged claims, debt, both transfer directions, fees, original records, and season reopening')
} finally {
  Date.now = originalNow
  await fs.rm(dir, { recursive: true, force: true })
}
