import { useEffect, useState } from 'react'
import { Save, X } from 'lucide-react'
import { getSettlementInfo, todayInputValue, type Summary } from '../lib/calculations'
import { equipmentSaleSettlement, floorToMan, fromMeso, toMeso } from '../lib/units'
import PurchaseFields from './PurchaseFields'
import { calculateSettlement, defaultPurchase, type PurchaseOptions, readSettlement, settlementMemo, type Purchase } from '../lib/worldSettlement'
import BossPicker from './BossPicker'
import GoldAmountFields from './GoldAmountFields'
import ItemPicker from './ItemPicker'
import type { Account, EntryType, LedgerEntry, LedgerEntryDraft, MapleServerFilter } from '../types'
import { formatMesoT, type T } from '../lib/i18n'
import { CHALLENGERS_ENABLED, MAPLE_SERVERS, DEFAULT_MAPLE_SERVER, getMapleServerLabel } from '../lib/mapleServers'

type FormEntryType = EntryType | 'purchase'
type FormState = {
  options: PurchaseOptions
  occurred_on: string
  server: LedgerEntryDraft['server']
  entry_type: FormEntryType
  account_id: string
  amountEok: string
  amountMan: string
  boss_name: string
  memo: string
}

type ShareSplit = {
  total: number
  borrowed: number
  contribution: number
}

type TypeGroup = {
  labelKey: 'typeGroupIncome' | 'typeGroupCost' | 'typeGroupSettle'
  tone: 'income' | 'debt' | 'neutral'
  types: FormEntryType[]
}

const TYPE_GROUPS: TypeGroup[] = [
  { labelKey: 'typeGroupIncome', tone: 'income', types: ['boss_income', 'equipment_sale_my_share', 'purchase'] },
  { labelKey: 'typeGroupCost', tone: 'debt', types: ['boss_cost_my', 'boss_cost_girlfriend'] },
  { labelKey: 'typeGroupSettle', tone: 'neutral', types: ['repay_girlfriend', 'withdraw_my_share', 'adjustment'] },
]

const CONTRIBUTION_EDIT_GROUP: TypeGroup = {
  labelKey: 'typeGroupSettle',
  tone: 'neutral',
  types: ['girlfriend_contribution'],
}

function buildInitialForm(accounts: Account[], entry?: LedgerEntry, serverFilter: MapleServerFilter = 'all'): FormState {
  const fallbackAccountId = accounts.find(a => !a.is_mine)?.id ?? accounts[0]?.id ?? ''
  if (entry) {
    const saved = readSettlement(entry)
    const purchase = saved?.input.kind === 'purchase' ? saved.input : undefined
    const { eok, man } = fromMeso(purchase?.price ?? Number(entry.amount_meso))
    return {
      occurred_on: entry.occurred_on,
      server: entry.server,
      entry_type: purchase ? 'purchase' : entry.entry_type,
      options: purchase ? { includeDuty: purchase.includeDuty, payer: purchase.payer } : defaultPurchase,
      account_id: entry.account_id,
      amountEok: eok,
      amountMan: man,
      boss_name: entry.boss_name ?? '',
      memo: saved?.note ?? entry.memo ?? '',
    }
  }
  return {
    occurred_on: todayInputValue(),
    server: serverFilter === 'all' ? DEFAULT_MAPLE_SERVER : serverFilter,
    entry_type: 'boss_income',
    options: defaultPurchase,
    account_id: fallbackAccountId,
    amountEok: '',
    amountMan: '',
    boss_name: '',
    memo: '',
  }
}

type Props = {
  t: T
  accounts: Account[]
  initialEntry?: LedgerEntry
  serverFilter?: MapleServerFilter
  saving: boolean
  summary?: Summary
  onSave: (draft: LedgerEntryDraft) => Promise<void>
  onSaveMany?: (drafts: LedgerEntryDraft[]) => Promise<void>
  onCancel?: () => void
}

export default function EntryForm({ t, accounts, initialEntry, serverFilter = 'all', saving, summary, onSave, onSaveMany, onCancel }: Props) {
  const [form, setForm] = useState<FormState>(() => buildInitialForm(accounts, initialEntry, serverFilter))
  const [error, setError] = useState('')
  const [beforeEok, setBeforeEok] = useState('')
  const [beforeMan, setBeforeMan] = useState('')
  const [afterEok, setAfterEok] = useState('')
  const [afterMan, setAfterMan] = useState('')
  const [calcError, setCalcError] = useState('')
  const [bossMode, setBossMode] = useState<'preset' | 'manual'>('preset')
  const [costMode, setCostMode] = useState<'items' | 'manual'>('items')
  const [shareSplit, setShareSplit] = useState<ShareSplit | null>(null)
  const [deductAuctionFee, setDeductAuctionFee] = useState(false)

  useEffect(() => {
    setForm(buildInitialForm(accounts, initialEntry, serverFilter))
    setError('')
    setBeforeEok('')
    setBeforeMan('')
    setAfterEok('')
    setAfterMan('')
    setCalcError('')
    setCostMode('items')
    setShareSplit(null)
    setDeductAuctionFee(false)
  }, [initialEntry, accounts, serverFilter])

  const isBorrowedCost = form.entry_type === 'boss_cost_girlfriend'
  const showBalanceCalc = isBorrowedCost
  const isBossIncome = form.entry_type === 'boss_income'
  const isEquipmentSale = form.entry_type === 'equipment_sale_my_share'
  const splitEquipmentSale = isEquipmentSale && initialEntry?.entry_type !== 'equipment_sale_my_share'
  const enteredAmount = toMeso(form.amountEok, form.amountMan)
  const sale = equipmentSaleSettlement(enteredAmount, deductAuctionFee)
  const purchase: Purchase | null = form.entry_type === 'purchase' ? {
    kind: 'purchase', price: enteredAmount, ...form.options,
    wallet: accounts.find(a => a.id === form.account_id)?.is_mine ? 'private' : 'shared',
  } : null
  const savedAmount = purchase ? calculateSettlement(purchase, form.server).cost : splitEquipmentSale ? sale.myShare : enteredAmount
  const showBossPicker = isBossIncome && !initialEntry && bossMode === 'preset' && Boolean(onSaveMany)
  const showCostModes = isBorrowedCost && !initialEntry && Boolean(onSaveMany)
  const showItemPicker = showCostModes && costMode === 'items' && Boolean(onSaveMany)
  const showPresetPicker = showBossPicker || showItemPicker
  const showBossNameField = form.entry_type === 'boss_income'
  const showItemNameField = purchase || isEquipmentSale || form.entry_type === 'boss_cost_my' || isBorrowedCost || form.entry_type === 'girlfriend_contribution'
  const isRepay = form.entry_type === 'repay_girlfriend'
  const isWithdraw = form.entry_type === 'withdraw_my_share'
  const settlement = summary ? getSettlementInfo(summary, form.account_id, form.server) : null
  const typeGroups = initialEntry?.entry_type === 'girlfriend_contribution'
    ? [...TYPE_GROUPS, CONTRIBUTION_EDIT_GROUP]
    : TYPE_GROUPS

  function handleCalcDiff() {
    setCalcError('')
    const before = toMeso(beforeEok, beforeMan)
    const after = toMeso(afterEok, afterMan)
    const diff = before - after
    if (diff <= 0) {
      setCalcError(t.form.calcNotPositiveError)
      return
    }
    const { eok, man } = fromMeso(diff)
    setForm(prev => ({ ...prev, amountEok: eok, amountMan: man }))
    setShareSplit(null)
  }

  function handleApplyShare() {
    setError('')
    const total = toMeso(form.amountEok, form.amountMan)
    if (total <= 0) {
      setError(t.form.shareCostError)
      return
    }
    const contribution = floorToMan(total / 3)
    const borrowed = total - contribution
    const { eok, man } = fromMeso(borrowed)
    setForm(prev => ({ ...prev, amountEok: eok, amountMan: man }))
    setShareSplit({ total, borrowed, contribution })
  }

  function setAmountEok(value: string) {
    setShareSplit(null)
    setForm(prev => ({ ...prev, amountEok: value }))
  }

  function setAmountMan(value: string) {
    setShareSplit(null)
    setForm(prev => ({ ...prev, amountMan: value }))
  }

  function setAmountFromMeso(amount: number) {
    const { eok, man } = fromMeso(amount)
    setShareSplit(null)
    setForm(prev => ({ ...prev, amountEok: eok, amountMan: man }))
  }

  function handleAutoFillSettlement(kind: 'repay' | 'withdraw') {
    const amount = kind === 'repay' ? settlement?.repayable ?? 0 : settlement?.withdrawable ?? 0
    if (amount <= 0) {
      setError(t.form.autoFillUnavailable)
      return
    }
    setError('')
    setAmountFromMeso(amount)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (showPresetPicker) return
    setError('')
    const amount_meso = savedAmount
    if (!Number.isSafeInteger(amount_meso) || amount_meso <= 0) {
      setError(t.form.amountError)
      return
    }
    if (purchase && (!Number.isSafeInteger(enteredAmount) || enteredAmount % 10000 !== 0)) {
      setError(t.settlement.invalid)
      return
    }
    if (!form.account_id) {
      setError(t.form.accountError)
      return
    }
    const draft: LedgerEntryDraft = {
      occurred_on: form.occurred_on,
      server: form.server,
      entry_type: form.entry_type === 'purchase' ? 'adjustment' : form.entry_type,
      account_id: form.account_id,
      amount_meso,
      boss_name: form.boss_name.trim() || null,
      memo: purchase ? settlementMemo(purchase, form.memo.trim()) : form.memo.trim() || null,
    }
    if (shareSplit && isBorrowedCost && onSaveMany && !initialEntry) {
      const itemName = form.boss_name.trim() || t.form.itemName
      await onSaveMany([
        {
          ...draft,
          amount_meso: shareSplit.borrowed,
          memo: [draft.memo, t.form.shareCostApplied].filter(Boolean).join(' / ') || null,
        },
        {
          ...draft,
          entry_type: 'girlfriend_contribution',
          amount_meso: shareSplit.contribution,
          boss_name: itemName,
          memo: `${t.form.shareCostTotal} ${formatMesoT(shareSplit.total, t.units)}`,
        },
      ])
      return
    }
    await onSave(draft)
  }

  return (
    <form className="entry-form" onSubmit={e => void handleSubmit(e)}>
      <div className="section-heading">
        <h2>{initialEntry ? t.form.editTitle : t.form.addTitle}</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          {onCancel && (
            <button className="icon-button" type="button" onClick={onCancel} title={t.form.cancel}>
              <X size={18} />
            </button>
          )}
          {!showPresetPicker && (
            <button className="primary-button" type="submit" disabled={saving}>
              <Save size={18} aria-hidden="true" />
              {initialEntry
                ? (saving ? t.form.saving : t.form.save)
                : (saving ? t.form.adding : t.form.add)}
            </button>
          )}
        </div>
      </div>

      {error && <div className="form-error">{error}</div>}

      <label className="field">
        <span>{t.form.date}</span>
        <input
          type="date"
          value={form.occurred_on}
          onChange={e => setForm(prev => ({ ...prev, occurred_on: e.target.value }))}
        />
      </label>

      {CHALLENGERS_ENABLED && (<label className="field">
        <span>{t.server.field}</span>
        <select value={form.server} onChange={e => setForm(prev => ({ ...prev, server: e.target.value as LedgerEntryDraft['server'] }))}>
          {MAPLE_SERVERS.map(server => (
            <option key={server} value={server}>{getMapleServerLabel(t, server)}</option>
          ))}
        </select>
      </label>)}

      <div className="field">
        <span>{t.form.type}</span>
        <div className="type-groups">
          {typeGroups.map(group => (
            <div key={group.labelKey} className={`type-group ${group.tone}`}>
              <span className="type-group-label">{t.form[group.labelKey]}</span>
              <div className="segmented-grid" style={{ gridTemplateColumns: `repeat(${group.types.length}, minmax(0, 1fr))` }}>
                {group.types.map(type => (
                  <button
                    key={type}
                    className={form.entry_type === type ? 'selected' : ''}
                    type="button"
                    onClick={() => {
                      setShareSplit(null)
                      setForm(prev => ({ ...prev, entry_type: type }))
                    }}
                  >
                    {type === 'purchase' ? t.settlement.purchase : t.entryTypes[type] ?? type}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="field">
        <span>{t.form.account}</span>
        <p className="field-hint">{t.form.accountHint}</p>
        <div className="segmented-grid">
          {accounts.map(account => (
            <button
              key={account.id}
              className={form.account_id === account.id ? 'selected' : ''}
              type="button"
              onClick={() => setForm(prev => ({ ...prev, account_id: account.id }))}
            >
              {account.name}
            </button>
          ))}
        </div>
      </div>

      {isBossIncome && onSaveMany && !initialEntry && (
        <div className="segmented-control">
          <button
            className={bossMode === 'preset' ? 'selected' : ''}
            type="button"
            onClick={() => setBossMode('preset')}
          >
            {t.form.bossPresetMode}
          </button>
          <button
            className={bossMode === 'manual' ? 'selected' : ''}
            type="button"
            onClick={() => setBossMode('manual')}
          >
            {t.form.bossManualMode}
          </button>
        </div>
      )}

      {showCostModes && (
        <div className="segmented-control">
          <button
            className={costMode === 'items' ? 'selected' : ''}
            type="button"
            onClick={() => setCostMode('items')}
          >
            {t.form.costItemMode}
          </button>
          <button
            className={costMode === 'manual' ? 'selected' : ''}
            type="button"
            onClick={() => setCostMode('manual')}
          >
            {t.form.costManualMode}
          </button>
        </div>
      )}

      {showBossPicker && onSaveMany ? (
        <BossPicker
          t={t}
          occurredOn={form.occurred_on}
          server={form.server}
          accountId={form.account_id}
          saving={saving}
          onSaveMany={onSaveMany}
        />
      ) : showItemPicker && onSaveMany ? (
        <ItemPicker
          t={t}
          occurredOn={form.occurred_on}
          server={form.server}
          accountId={form.account_id}
          saving={saving}
          onSaveMany={onSaveMany}
        />
      ) : (
        <>
          {showBalanceCalc && (
            <div className="balance-calc">
              <span className="balance-calc-title">{t.form.calcTitle}</span>
              <span className="balance-calc-sub">{t.form.beforeGold}</span>
              <GoldAmountFields t={t} eok={beforeEok} man={beforeMan} onEokChange={setBeforeEok} onManChange={setBeforeMan} />
              <span className="balance-calc-sub">{t.form.afterGold}</span>
              <GoldAmountFields t={t} eok={afterEok} man={afterMan} onEokChange={setAfterEok} onManChange={setAfterMan} />
              {calcError && <div className="form-error">{calcError}</div>}
              <button className="icon-text-button" type="button" onClick={handleCalcDiff}>
                {t.form.calcButton}
              </button>
            </div>
          )}

          <div className="field">
            <span>{purchase ? t.settlement.purchasePrice : splitEquipmentSale ? (deductAuctionFee ? t.form.salePrice : t.form.saleProceeds) : isEquipmentSale ? t.form.saleMyShare : t.form.amount}</span>
            <GoldAmountFields
              t={t}
              eok={form.amountEok}
              man={form.amountMan}
              onEokChange={setAmountEok}
              onManChange={setAmountMan}
            />
            {purchase && <PurchaseFields t={t} input={purchase} server={form.server}
              onChange={options => setForm(prev => ({ ...prev, options }))} />}
            {splitEquipmentSale && (
              <>
                <label className="account-mine-check">
                  <input type="checkbox" checked={deductAuctionFee} onChange={event => setDeductAuctionFee(event.target.checked)} />
                  {t.form.saleAuctionFee}
                </label>
                {deductAuctionFee && <p className="field-hint">{t.form.saleProceeds}: {formatShare(sale.received, t)}</p>}
                <p className="field-hint">{t.form.saleMyShare}: {formatShare(savedAmount, t)}</p>
              </>
            )}
            {isBorrowedCost && !initialEntry && onSaveMany && (
              <div className="share-cost-panel">
                <button className="icon-text-button" type="button" onClick={handleApplyShare}>
                  {t.form.shareCostButton}
                </button>
                {shareSplit && (
                  <div className="share-cost-summary">
                    <span>{t.form.shareCostApplied}</span>
                    <strong>{t.form.shareCostBorrowed}: {formatShare(shareSplit.borrowed, t)}</strong>
                    <strong>{t.form.shareCostContribution}: {formatShare(shareSplit.contribution, t)}</strong>
                  </div>
                )}
              </div>
            )}
            {settlement && (isRepay || isWithdraw) && !initialEntry && (
              <div className="settlement-fill-panel">
                <div className="settlement-fill-stats">
                  <span>{t.server.field}: <strong>{getMapleServerLabel(t, form.server)}</strong></span>
                  <span>{t.form.selectedAccountClaim}: <strong>{formatShare(settlement.claim, t)}</strong></span>
                  <span>{t.form.repayableAmount}: <strong>{formatShare(settlement.repayable, t)}</strong></span>
                  <span>{t.form.withdrawableAmount}: <strong>{formatShare(settlement.withdrawable, t)}</strong></span>
                </div>
                {isRepay && (
                  <button
                    className="icon-text-button"
                    type="button"
                    disabled={settlement.repayable <= 0}
                    onClick={() => handleAutoFillSettlement('repay')}
                  >
                    {t.form.autoFillRepay}
                  </button>
                )}
                {isWithdraw && (
                  <button
                    className="icon-text-button"
                    type="button"
                    disabled={settlement.withdrawable <= 0}
                    onClick={() => handleAutoFillSettlement('withdraw')}
                  >
                    {t.form.autoFillWithdraw}
                  </button>
                )}
              </div>
            )}
          </div>

          {showBossNameField && (
            <label className="field">
              <span>{t.form.boss}</span>
              <input
                placeholder={t.form.bossPlaceholder}
                value={form.boss_name}
                onChange={e => setForm(prev => ({ ...prev, boss_name: e.target.value }))}
              />
            </label>
          )}

          {showItemNameField && (
            <label className="field">
              <span>{t.form.itemName}</span>
              <input
                placeholder={t.form.itemNamePlaceholder}
                value={form.boss_name}
                onChange={e => setForm(prev => ({ ...prev, boss_name: e.target.value }))}
              />
            </label>
          )}

          <label className="field">
            <span>{t.form.memo}</span>
            <textarea
              rows={2}
              placeholder={t.form.memoPlaceholder}
              value={form.memo}
              onChange={e => setForm(prev => ({ ...prev, memo: e.target.value }))}
            />
          </label>
        </>
      )}
    </form>
  )
}

function formatShare(value: number, t: T) {
  return formatMesoT(value, t.units)
}
