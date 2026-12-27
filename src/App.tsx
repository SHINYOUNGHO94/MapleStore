import { ConsignmentCash, ConsignmentPanel } from './components/ConsignmentPanel'
import { readListing, heldBalances } from './lib/consignment'
import { loadCashEntries } from './lib/financeStore'
import { loadLedgerEntries } from './lib/ledgerStore'
import JobApplicationsPanel from './components/JobApplicationsPanel'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRightLeft, BriefcaseBusiness, BookOpen, CircleDollarSign, Database, Home, Plus, Settings, Swords } from 'lucide-react'
import './App.css'
import './home.css'
import { useLedger } from './hooks/useLedger'
import { useAccounts } from './hooks/useAccounts'
import { useCashLedger } from './hooks/useCashLedger'
import { useLostArkLedger } from './hooks/useLostArkLedger'
import { useServerTransfers } from './hooks/useServerTransfers'
import { buildSummary, DEFAULT_RESET_DAY, getWeekStartDate, todayInputValue } from './lib/calculations'
import { buildCashSummary } from './lib/financeCalculations'
import { isSupabaseConfigured } from './lib/supabase'
import { formatMesoT, getT, type Lang } from './lib/i18n'
import { CHALLENGERS_ENABLED, DEFAULT_MAPLE_SERVER, getEffectiveMapleServer, getMapleServerLabel } from './lib/mapleServers'
import type { CashEntryDraft, LedgerEntry, LedgerEntryDraft, LostArkEntryDraft, MapleServerFilter, ServerTransferDraft } from './types'
import Dashboard from './components/Dashboard'
import EntryForm from './components/EntryForm'
import { LedgerInput } from './components/SettlementForm'
import { readSettlement } from './lib/worldSettlement'
import LedgerList from './components/LedgerList'
import SettingsPanel from './components/SettingsPanel'
import EditModal from './components/EditModal'
import CashBankPanel from './components/CashBankPanel'
import LostArkPanel from './components/LostArkPanel'
import MobileApp from './components/MobileApp'
import ServerTransferPanel from './components/ServerTransferPanel'

type Tab = 'sales' | 'jobs' | 'dashboard' | 'add' | 'transfer' | 'cash' | 'lostark' | 'ledger' | 'settings'

export default function App() {
  const [classic, setClassic] = useState(() => localStorage.getItem('maplestore-home-style') === 'classic')
  const homeStyle = { classic, toggle: () => {
    localStorage.setItem('maplestore-home-style', classic ? 'peach' : 'classic')
    setClassic(!classic)
  } }
  const [activeTab, setActiveTab] = useState<Tab>('dashboard')
  const [lang, setLang] = useState<Lang>(() => {
    const saved = window.localStorage.getItem('maplestore-lang')
    return (saved === 'ko' || saved === 'ja') ? saved : 'ko'
  })
  const [resetDay, setResetDay] = useState(() => {
    const saved = window.localStorage.getItem('maplestore-reset-day')
    return saved ? Number(saved) : DEFAULT_RESET_DAY
  })
  const [editingEntry, setEditingEntry] = useState<LedgerEntry | null>(null)
  const [serverFilter, setServerFilter] = useState<MapleServerFilter>('all')
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState('')
  const importRef = useRef<HTMLInputElement | null>(null)

  const t = getT(lang)
  const { entries: storedEntries, loading, error, refresh, add, addMany, update, remove, importEntries } = useLedger()
  const allEntries = useMemo(() => storedEntries.map(entry => ({ ...entry, server: getEffectiveMapleServer(entry.server, entry.created_at) })), [storedEntries])
  const {
    accounts,
    loading: accountsLoading,
    error: accountsError,
    add: addAccount,
    rename: renameAccount,
    remove: removeAccount,
  } = useAccounts()
  const {
    entries: storedCashEntries,
    loading: cashLoading,
    error: cashError,
    refresh: refreshCash,
    add: addCash,
    remove: removeCash,
  } = useCashLedger()
  const cashEntries = useMemo(() => storedCashEntries.map(entry => ({ ...entry, maple_server: entry.game === 'maple' ? getEffectiveMapleServer(entry.maple_server, entry.created_at) : entry.maple_server })), [storedCashEntries])
  const {
    entries: lostArkEntries,
    loading: lostArkLoading,
    error: lostArkError,
    add: addLostArk,
    remove: removeLostArk,
  } = useLostArkLedger()
  const {
    entries: transferEntries,
    loading: transferLoading,
    error: transferError,
    add: addTransfer,
    remove: removeTransfer,
  } = useServerTransfers()

  const entries = useMemo(() => allEntries.filter(entry => !readListing(entry)), [allEntries])
  const fullSummary = useMemo(
    () => buildSummary(allEntries, accounts, resetDay, transferEntries, 'all', cashEntries),
    [allEntries, accounts, resetDay, transferEntries, cashEntries],
  )
  const cashSummary = useMemo(() => buildCashSummary(cashEntries), [cashEntries])
  const weekStart = getWeekStartDate(todayInputValue(), resetDay)
  const tabs = [
    { id: 'dashboard' as const, icon: <Home size={20} />, label: t.tabs.home },
    { id: 'add' as const, icon: <Plus size={20} />, label: t.tabs.add },
    ...(CHALLENGERS_ENABLED ? [{ id: 'transfer' as const, icon: <ArrowRightLeft size={20} />, label: t.tabs.transfer }] : []),
    { id: 'cash' as const, icon: <CircleDollarSign size={20} />, label: t.tabs.cash },
    { id: 'lostark' as const, icon: <Swords size={20} />, label: t.tabs.lostark },
    { id: 'ledger' as const, icon: <BookOpen size={20} />, label: t.tabs.ledger },
    { id: 'jobs' as const, icon: <BriefcaseBusiness size={20} />, label: t.jobs.title },
    { id: 'settings' as const, icon: <Settings size={20} />, label: t.tabs.settings },
  ]
  const navTab = activeTab === 'sales' ? 'add' : activeTab
  const activeTabLabel = tabs.find(tab => tab.id === navTab)?.label ?? t.tabs.home
  const activeError = error || cashError || lostArkError || transferError
  const mobileMode = useMobileAppMode()

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(''), 2500)
  }

  function handleLangChange(next: Lang) {
    setLang(next)
    window.localStorage.setItem('maplestore-lang', next)
  }

  function handleResetDayChange(day: number) {
    setResetDay(day)
    window.localStorage.setItem('maplestore-reset-day', String(day))
  }

  async function handleAdd(draft: LedgerEntryDraft, propagate = false) {
    setSaving(true)
    try {
      await add(draft)
      showToast(t.toast.saved)
      setActiveTab('dashboard')
    } catch (e) {
      showToast(e instanceof Error ? e.message : t.toast.saveError)
      if (propagate) throw e
    } finally {
      setSaving(false)
    }
  }

  async function handleAddMany(drafts: LedgerEntryDraft[]) {
    setSaving(true)
    try {
      await addMany(drafts)
      showToast(t.toast.saved)
      setActiveTab('dashboard')
    } catch (e) {
      showToast(e instanceof Error ? e.message : t.toast.saveError)
    } finally {
      setSaving(false)
    }
  }

  async function handleAddCash(draft: CashEntryDraft) {
    setSaving(true)
    try {
      const soldMeso = Number(draft.sold_meso ?? 0)
      const shouldWithdrawOppaGold = draft.owner === 'oppa'
        && draft.game === 'maple'
        && draft.direction === 'deposit'
        && soldMeso > 0

      if (shouldWithdrawOppaGold) {
        const girlfriendAccountId = accounts.find(account => !account.is_mine)?.id ?? accounts[0]?.id
        if (!girlfriendAccountId) throw new Error(t.form.accountError)

        const linkedLedgerEntryId = createClientId()
        const mapleServer = draft.maple_server ?? DEFAULT_MAPLE_SERVER
        const createdCash = await addCash({
          ...draft,
          linked_ledger_entry_id: linkedLedgerEntryId,
        })

        try {
          await add({
            id: linkedLedgerEntryId,
            occurred_on: draft.occurred_on,
            server: mapleServer,
            entry_type: 'withdraw_my_share',
            account_id: girlfriendAccountId,
            amount_meso: soldMeso,
            boss_name: null,
            memo: [
              `${t.finance.ownerOppa} Maple ${t.finance.cashBadge}`,
              getMapleServerLabel(t, mapleServer),
              formatMesoT(soldMeso, t.units),
              draft.memo,
            ].filter(Boolean).join(' / '),
          })
        } catch (e) {
          await removeCash(createdCash.id)
          throw e
        }
      } else {
        await addCash(draft)
      }
      showToast(t.toast.saved)
    } catch (e) {
      showToast(e instanceof Error ? e.message : t.toast.saveError)
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteCash(id: string) {
    try {
      const cashEntry = cashEntries.find(entry => entry.id === id)
      if (cashEntry?.linked_ledger_entry_id) {
        await remove(cashEntry.linked_ledger_entry_id)
      }
      await removeCash(id)
      showToast(t.toast.deleted)
    } catch (e) {
      showToast(e instanceof Error ? e.message : t.toast.deleteError)
    }
  }

  async function handleAddLostArk(draft: LostArkEntryDraft) {
    setSaving(true)
    try {
      await addLostArk(draft)
      showToast(t.toast.saved)
    } catch (e) {
      showToast(e instanceof Error ? e.message : t.toast.saveError)
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteLostArk(id: string) {
    try {
      await removeLostArk(id)
      showToast(t.toast.deleted)
    } catch (e) {
      showToast(e instanceof Error ? e.message : t.toast.deleteError)
    }
  }

  async function handleAddTransfer(draft: ServerTransferDraft) {
    setSaving(true)
    try {
      await addTransfer(draft)
      showToast(t.toast.saved)
      return true
    } catch (e) {
      showToast(e instanceof Error ? e.message : t.toast.saveError)
      return false
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteTransfer(id: string) {
    try {
      await removeTransfer(id)
      showToast(t.toast.deleted)
    } catch (e) {
      showToast(e instanceof Error ? e.message : t.toast.deleteError)
    }
  }

  async function handleUpdate(id: string, draft: LedgerEntryDraft) {
    setSaving(true)
    try {
      await update(id, draft)
      setEditingEntry(null)
      showToast(t.toast.updated)
    } catch (e) {
      showToast(e instanceof Error ? e.message : t.toast.updateError)
      if (editingEntry && readSettlement(editingEntry)) throw e
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(id: string) {
    try {
      await remove(id)
      showToast(t.toast.deleted)
    } catch (e) {
      showToast(e instanceof Error ? e.message : t.toast.deleteError)
    }
  }

  async function handleAddAccount(name: string, isMine: boolean) {
    try {
      await addAccount({ name, is_mine: isMine })
      showToast(t.toast.saved)
    } catch (e) {
      showToast(e instanceof Error ? e.message : t.toast.saveError)
    }
  }

  async function handleRenameAccount(id: string, name: string) {
    try {
      await renameAccount(id, name)
      showToast(t.toast.updated)
    } catch (e) {
      showToast(e instanceof Error ? e.message : t.toast.updateError)
    }
  }

  async function handleDeleteAccount(id: string) {
    if (accounts.length <= 1) {
      showToast(t.settings.accountLastError)
      return
    }
    if (allEntries.some(e => e.account_id === id)) {
      showToast(t.settings.accountInUse)
      return
    }
    try {
      await removeAccount(id)
      showToast(t.toast.deleted)
    } catch (e) {
      showToast(e instanceof Error ? e.message : t.toast.deleteError)
    }
  }

  function handleExport() {
    const payload = JSON.stringify({ version: 1, entries: storedEntries }, null, 2)
    const blob = new Blob([payload], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `maplestore-${todayInputValue()}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  async function handleImport(file: File | undefined) {
    if (!file) return
    try {
      const text = await file.text()
      const payload = JSON.parse(text) as { entries?: LedgerEntry[] } | LedgerEntry[]
      const imported = Array.isArray(payload) ? payload : payload.entries
      if (!Array.isArray(imported)) throw new Error(t.toast.noImportData)
      await importEntries(imported)
      showToast(t.toast.imported)
    } catch (e) {
      showToast(e instanceof Error ? e.message : t.toast.importError)
    } finally {
      if (importRef.current) importRef.current.value = ''
    }
  }

  const salesProps = {
    t, balances: fullSummary.ayaHeld,
    initial: serverFilter === 'all' ? DEFAULT_MAPLE_SERVER : serverFilter,
    busy: saving || loading || accountsLoading || cashLoading,
    refresh: () => { void refresh(); void refreshCash() },
  }
  async function saveSale(operation: () => Promise<unknown>) {
    setSaving(true)
    try {
      await operation()
      showToast(t.toast.saved)
    } finally {
      setSaving(false)
    }
  }
  async function verifyBalance(world: LedgerEntry['server']) {
    const [ledger, cash] = await Promise.all([loadLedgerEntries(), loadCashEntries()])
    if (heldBalances(ledger, cash)[world] !== fullSummary.ayaHeld[world]) {
      salesProps.refresh()
      throw new Error(t.sales.failure)
    }
  }
  const salesPanel = <ConsignmentPanel {...salesProps} entries={allEntries}
    account={(accounts.find(a => a.is_mine) ?? accounts[0])?.id}
    collect={async rows => {
      setSaving(true)
      try {
        const failed: string[] = []
        // Keep each listing's revision check and limit concurrent writes.
        for (let i = 0; i < rows.length; i += 5) {
          const group = rows.slice(i, i + 5)
          const results = await Promise.allSettled(group.map(({ entry, draft }) =>
            update(entry.id, draft, entry.memo!)))
          results.forEach((result, index) => {
            if (result.status === 'rejected') failed.push(group[index].entry.id)
          })
        }
        if (failed.length) await refresh()
        return failed
      } finally {
        setSaving(false)
      }
    }}
    save={(draft, entry) => saveSale(async () => {
      if (!entry) return add(draft)
      if (draft.amount_meso < entry.amount_meso) await verifyBalance(draft.server)
      return update(entry.id, draft, entry.memo!)
    })} />
  const heldCashPanel = <ConsignmentCash {...salesProps} save={draft => saveSale(async () => {
    await verifyBalance(draft.maple_server!)
    await addCash(draft)
  })} />

  const transferPanel = CHALLENGERS_ENABLED && (
    <ServerTransferPanel
      t={t}
      entries={transferEntries}
      claims={fullSummary.myClaimByServer}
      loading={transferLoading || loading || accountsLoading}
      balanceError={error || accountsError || transferError}
      saving={saving}
      onSave={handleAddTransfer}
      onDelete={id => void handleDeleteTransfer(id)}
    />
  )

  if (mobileMode) {
    return (
      <MobileApp
        homeStyle={homeStyle}
        transferPanel={transferPanel}
        salesPanel={salesPanel}
        heldCashPanel={heldCashPanel}
        t={t}
        lang={lang}
        fullSummary={fullSummary}
        accounts={accounts}
        entries={entries}
        cashEntries={cashEntries}
        cashSummary={cashSummary}
        serverFilter={serverFilter}
        weekStart={weekStart}
        loading={loading}
        saving={saving}
        status={activeError || toast}
        onLangChange={handleLangChange}
        onSaveLedger={draft => handleAdd(draft)}
        onSaveBosses={handleAddMany}
        onSaveSettlement={draft => handleAdd(draft, true)}
        onSaveCash={draft => handleAddCash(draft)}
        onServerFilterChange={setServerFilter}
      />
    )
  }

  return (
    <main className={`app-shell ${CHALLENGERS_ENABLED ? '' : 'single-world'}`}>
      <aside className="app-sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark">
            <img src="/assets/ipch/app-icon.png" alt="" />
          </div>
          <div>
            <p className="eyebrow">{t.header.brand}</p>
            <strong>{t.header.appTitle}</strong>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="desktop nav">
          {tabs.map(tab => (
            <TabButton
              key={tab.id}
              active={navTab === tab.id}
              icon={tab.icon}
              label={tab.label}
              onClick={() => setActiveTab(tab.id)}
            />
          ))}
        </nav>

        <div className="sidebar-cheer-card">
          <div>
            <strong>{t.header.cheer.split('\n').map((line, index) => (
              <span key={line}>
                {index > 0 && <br />}
                {line}
              </span>
            ))}</strong>
            <span>♥</span>
          </div>
          <img src="/assets/ipch/sidebar-cheer.png" alt="" />
        </div>

        <div className="sidebar-footer">
          <div className="lang-toggle">
            <button
              className={lang === 'ko' ? 'active' : ''}
              type="button"
              onClick={() => handleLangChange('ko')}
            >
              KR
            </button>
            <button
              className={lang === 'ja' ? 'active' : ''}
              type="button"
              onClick={() => handleLangChange('ja')}
            >
              JP
            </button>
          </div>
          <div className={`sync-pill ${isSupabaseConfigured ? 'online' : ''}`}>
            <Database size={15} aria-hidden="true" />
            {isSupabaseConfigured ? t.misc.supabase : t.misc.local}
          </div>
        </div>
      </aside>

      <div className={`app-main tab-${activeTab}`}>
        <header className="app-header">
          <div>
            <p className="eyebrow">{t.header.eyebrow}</p>
            <h1>{activeTabLabel}</h1>
          </div>
          <div className="header-right">
            <div className="lang-toggle">
              <button
                className={lang === 'ko' ? 'active' : ''}
                type="button"
                onClick={() => handleLangChange('ko')}
              >
                KR
              </button>
              <button
                className={lang === 'ja' ? 'active' : ''}
                type="button"
                onClick={() => handleLangChange('ja')}
              >
                JP
              </button>
            </div>
            <div className={`sync-pill ${isSupabaseConfigured ? 'online' : ''}`}>
              <Database size={15} aria-hidden="true" />
              {isSupabaseConfigured ? t.misc.supabase : t.misc.local}
            </div>
          </div>
        </header>

        {(toast || activeError) && (
          <div className={`status-line ${activeError ? 'error' : ''}`}>{activeError || toast}</div>
        )}

        <section className="content-area">
          {activeTab === 'jobs' && <JobApplicationsPanel t={t} />}
          {activeTab === 'dashboard' && (
            <Dashboard
              homeStyle={homeStyle}
              onSales={server => { setServerFilter(server); setActiveTab('sales'); window.scrollTo(0, 0) }}
              t={t}
              fullSummary={fullSummary}
              cashSummary={cashSummary}
              serverFilter={serverFilter}
              accounts={accounts}
              entries={entries}
              weekStart={weekStart}
              loading={loading}
              onAdd={() => setActiveTab('add')}
              onLedger={() => setActiveTab('ledger')}
              onEdit={setEditingEntry}
              onServerFilterChange={setServerFilter}
            />
          )}
          {(activeTab === 'add' || activeTab === 'sales') && (
            <LedgerInput key={activeTab} startSales={activeTab === 'sales'} salesPanel={salesPanel} summary={fullSummary} t={t} accounts={accounts} saving={saving} serverFilter={serverFilter} onSave={draft => handleAdd(draft, true)}>
            <EntryForm
              t={t}
              accounts={accounts}
              saving={saving}
              summary={fullSummary}
              serverFilter={serverFilter}
              onSave={draft => handleAdd(draft)}
              onSaveMany={drafts => handleAddMany(drafts)}
            />
            </LedgerInput>
          )}
          {activeTab === 'transfer' && transferPanel}
          {activeTab === 'cash' && heldCashPanel}
          {activeTab === 'cash' && (
            <CashBankPanel
              t={t}
              entries={cashEntries}
              summary={fullSummary}
              loading={cashLoading}
              saving={saving}
              onSave={draft => handleAddCash(draft)}
              onDelete={id => void handleDeleteCash(id)}
            />
          )}
          {activeTab === 'lostark' && (
            <LostArkPanel
              t={t}
              entries={lostArkEntries}
              loading={lostArkLoading}
              saving={saving}
              onSave={draft => handleAddLostArk(draft)}
              onDelete={id => void handleDeleteLostArk(id)}
            />
          )}
          {activeTab === 'ledger' && (
            <LedgerList
              t={t}
              entries={entries}
              cashEntries={cashEntries}
              lostArkEntries={lostArkEntries}
              transferEntries={transferEntries}
              accounts={accounts}
              loading={loading}
              cashLoading={cashLoading}
              lostArkLoading={lostArkLoading}
              resetDay={resetDay}
              serverFilter={serverFilter}
              onServerFilterChange={setServerFilter}
              onEdit={setEditingEntry}
              onDelete={id => void handleDelete(id)}
              onDeleteCash={id => void handleDeleteCash(id)}
              onDeleteLostArk={id => void handleDeleteLostArk(id)}
            />
          )}
          {activeTab === 'settings' && (
            <SettingsPanel
              t={t}
              resetDay={resetDay}
              onResetDayChange={handleResetDayChange}
              onExport={handleExport}
              onImport={() => importRef.current?.click()}
              onRefresh={() => void refresh()}
              accounts={accounts}
              accountsLoading={accountsLoading}
              accountsError={accountsError}
              onAddAccount={(name, isMine) => void handleAddAccount(name, isMine)}
              onRenameAccount={(id, name) => void handleRenameAccount(id, name)}
              onDeleteAccount={id => void handleDeleteAccount(id)}
            />
          )}
        </section>
      </div>

      {editingEntry && (
        <EditModal
          t={t}
          entry={editingEntry}
          accounts={accounts}
          saving={saving}
          onSave={draft => handleUpdate(editingEntry.id, draft)}
          onClose={() => setEditingEntry(null)}
        />
      )}

      <input
        ref={importRef}
        className="file-input"
        type="file"
        accept="application/json"
        onChange={e => void handleImport(e.target.files?.[0])}
      />

      <nav className="tab-bar" aria-label="nav">
        {tabs.map(tab => (
          <TabButton
            key={tab.id}
            active={navTab === tab.id}
            icon={tab.icon}
            label={tab.label}
            onClick={() => setActiveTab(tab.id)}
          />
        ))}
      </nav>
      <div className="app-footer-wave" aria-hidden="true" />
    </main>
  )
}

function useMobileAppMode() {
  const getMatches = () => {
    const standaloneNavigator = navigator as Navigator & { standalone?: boolean }
    return window.matchMedia('(max-width: 760px)').matches
      || window.matchMedia('(display-mode: standalone)').matches
      || Boolean(standaloneNavigator.standalone)
  }

  const [matches, setMatches] = useState(getMatches)

  useEffect(() => {
    const widthQuery = window.matchMedia('(max-width: 760px)')
    const standaloneQuery = window.matchMedia('(display-mode: standalone)')
    const sync = () => setMatches(getMatches())
    widthQuery.addEventListener('change', sync)
    standaloneQuery.addEventListener('change', sync)
    return () => {
      widthQuery.removeEventListener('change', sync)
      standaloneQuery.removeEventListener('change', sync)
    }
  }, [])

  return matches
}

function TabButton({
  active, icon, label, onClick,
}: {
  active: boolean
  icon: React.ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <button className={active ? 'active' : ''} type="button" onClick={onClick}>
      {icon}
      <span>{label}</span>
    </button>
  )
}

function createClientId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID()

  return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, char =>
    (Number(char) ^ (Math.random() * 16 >> Number(char) / 4)).toString(16),
  )
}
