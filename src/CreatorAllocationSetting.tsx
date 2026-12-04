import { useState, type FormEvent } from 'react'
import type { Address } from '@solana/kit'
import { WalletError } from './core/blockchain/network'
import { saveCreatorPercent } from './core/storage/settings'

export function CreatorAllocationSetting({ owner, value, requireCurrent, onSave }: {
  owner: Address
  value: string
  requireCurrent: () => void
  onSave: (value: string) => void
}) {
  const [draft, setDraft] = useState(value)
  const [status, setStatus] = useState('')

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      requireCurrent()
      const saved = saveCreatorPercent(window.localStorage, owner, draft)
      setDraft(saved)
      onSave(saved)
      setStatus(`Creator allocation saved at ${saved}%.`)
    } catch (error) {
      setStatus(error instanceof WalletError ? error.message : 'This browser could not save the creator allocation.')
    }
  }

  return (
    <form onSubmit={save}>
      <div className="allocation-controls">
        <label>Creator allocation (%) <input required inputMode="decimal" value={draft} onChange={event => setDraft(event.target.value)} /></label>
        <button type="submit" className="button-primary">Save allocation</button>
      </div>
      {status && <p role="status">{status}</p>}
    </form>
  )
}
