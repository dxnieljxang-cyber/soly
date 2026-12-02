import {
  createKeyPairSignerFromPrivateKeyBytes, generateKeyPairSigner, getBase58Encoder,
  isAddress, isSignature, type Address, type KeyPairSigner,
} from '@solana/kit'
import { WalletError } from '../blockchain/network'

export interface LocalWallet {
  signer: KeyPairSigner
  seed: string
}

export interface LocalAccount {
  owner: Address
  execution: LocalWallet
  treasury: LocalWallet
}

export interface WalletRecord {
  signature: string
  wallet: Address
  slot: string
  blockTime: number | null
  change: string
  fee: string
}

const accountKey = (owner: Address) => `soly:devnet:v1:${owner}:wallets`
const historyKey = (owner: Address) => `soly:devnet:v1:${owner}:history`

function decodeSeed(seed: string) {
  return Uint8Array.from(atob(seed.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0))
}

async function restoreWallet(seed: string): Promise<LocalWallet> {
  if (typeof seed !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(seed)) {
    throw new Error('Invalid wallet seed.')
  }
  return { seed, signer: await createKeyPairSignerFromPrivateKeyBytes(decodeSeed(seed)) }
}

async function generateWallet(): Promise<LocalWallet> {
  const generated = await generateKeyPairSigner(true)
  const jwk = await crypto.subtle.exportKey('jwk', generated.keyPair.privateKey)
  if (!jwk.d) throw new Error('Wallet generation failed.')
  return restoreWallet(jwk.d)
}

export async function loadOrCreateAccount(storage: Storage, locks: LockManager, owner: Address): Promise<LocalAccount> {
  return locks.request(accountKey(owner), async () => {
    try {
      const stored = storage.getItem(accountKey(owner))
      if (stored !== null) {
        const { execution, treasury } = JSON.parse(stored)
        const [executionWallet, treasuryWallet] = await Promise.all([restoreWallet(execution), restoreWallet(treasury)])
        if (executionWallet.signer.address === treasuryWallet.signer.address) throw new Error('Duplicate wallets.')
        return { owner, execution: executionWallet, treasury: treasuryWallet }
      }

      const [execution, treasury] = await Promise.all([generateWallet(), generateWallet()])
      storage.setItem(accountKey(owner), JSON.stringify({ execution: execution.seed, treasury: treasury.seed }))
      return { owner, execution, treasury }
    } catch {
      throw new WalletError('Soly could not open its local wallet storage. Check site storage permissions before trying again.')
    }
  })
}

export function exportWallet(wallet: LocalWallet) {
  const seed = decodeSeed(wallet.seed)
  const publicKey = getBase58Encoder().encode(wallet.signer.address)
  return JSON.stringify([...seed, ...publicKey])
}

function isWalletRecord(record: unknown): record is WalletRecord {
  if (typeof record !== 'object' || record === null) return false
  const { signature, wallet, slot, blockTime, change, fee } = record as Partial<WalletRecord>
  return typeof signature === 'string' && isSignature(signature) &&
    typeof wallet === 'string' && isAddress(wallet) &&
    typeof slot === 'string' && /^\d+$/.test(slot) &&
    (blockTime === null || Number.isSafeInteger(blockTime)) &&
    typeof change === 'string' && /^-?\d+$/.test(change) &&
    typeof fee === 'string' && /^\d+$/.test(fee)
}

export function readHistory(storage: Storage, account: LocalAccount): WalletRecord[] {
  const stored = storage.getItem(historyKey(account.owner))
  if (stored === null) return []
  const records: unknown = JSON.parse(stored)
  if (!Array.isArray(records)) throw new WalletError('Soly could not read the local transaction history.')
  return records.filter(isWalletRecord).filter(record =>
    record.wallet === account.execution.signer.address || record.wallet === account.treasury.signer.address)
}

export const recordKey = (record: Pick<WalletRecord, 'wallet' | 'signature'>) => `${record.wallet}:${record.signature}`

export async function saveHistory(storage: Storage, locks: LockManager, account: LocalAccount, records: WalletRecord[]) {
  return locks.request(historyKey(account.owner), () => {
    const merged = new Map(readHistory(storage, account).map(record => [recordKey(record), record]))
    for (const record of records) merged.set(recordKey(record), record)
    const result = [...merged.values()].sort((first, second) => {
      const difference = BigInt(second.slot) - BigInt(first.slot)
      return difference > 0n ? 1 : difference < 0n ? -1 : 0
    })
    if (records.length > 0) storage.setItem(historyKey(account.owner), JSON.stringify(result))
    return result
  })
}
