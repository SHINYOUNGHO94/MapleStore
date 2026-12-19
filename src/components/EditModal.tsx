import EntryForm from './EntryForm'
import { SettlementForm } from './SettlementForm'
import { readSettlement } from '../lib/worldSettlement'
import type { T } from '../lib/i18n'
import type { Account, LedgerEntry, LedgerEntryDraft } from '../types'

type Props = {
  t: T
  entry: LedgerEntry
  accounts: Account[]
  saving: boolean
  onSave: (draft: LedgerEntryDraft) => Promise<void>
  onClose: () => void
}

export default function EditModal({ t, entry, accounts, saving, onSave, onClose }: Props) {
  const settlement = readSettlement(entry)
  return (
    <div
      className="modal-overlay"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="modal-card">
        {settlement && settlement.input.kind !== 'purchase' ? (
          <SettlementForm t={t} kind={settlement.input.kind} entry={entry} accounts={accounts} saving={saving} onSave={onSave} onCancel={onClose} />
        ) : <EntryForm
          t={t}
          accounts={accounts}
          initialEntry={entry}
          saving={saving}
          onSave={onSave}
          onCancel={onClose}
        />}
      </div>
    </div>
  )
}
