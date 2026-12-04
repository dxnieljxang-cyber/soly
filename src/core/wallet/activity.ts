import type { Address, Signature } from '@solana/kit'
import { assertDevnet, rpcOptions, type DevnetRpc } from '../blockchain/network'
import { recordKey, type LocalAccount, type WalletRecord } from '../storage/account'

export async function readBalances(rpc: DevnetRpc, account: LocalAccount) {
  await assertDevnet(rpc)
  const [execution, treasury] = await Promise.all([
    rpc.getBalance(account.execution.signer.address, { commitment: 'confirmed' }).send(rpcOptions()),
    rpc.getBalance(account.treasury.signer.address, { commitment: 'confirmed' }).send(rpcOptions()),
  ])
  return { execution: execution.value, treasury: treasury.value }
}

export function confirmedWalletRecord(
  transaction: Awaited<ReturnType<typeof fetchWalletTransaction>>,
  wallet: Address,
  signature: Signature,
): WalletRecord | null {
  const meta = transaction?.meta
  if (!transaction || !meta || meta.err !== null) return null
  const index = transaction.transaction.message.accountKeys.findIndex(key => key.pubkey === wallet)
  const before = meta.preBalances[index]
  const after = meta.postBalances[index]
  if (before === undefined || after === undefined || before === after) return null
  return {
    signature, wallet,
    slot: transaction.slot.toString(),
    blockTime: transaction.blockTime === null ? null : Number(transaction.blockTime),
    change: (after - before).toString(),
    fee: index === 0 ? meta.fee.toString() : '0',
  }
}

export async function readRecentActivity(rpc: DevnetRpc, account: LocalAccount, known: WalletRecord[], requireCurrent: () => void) {
  await assertDevnet(rpc)
  const seen = new Set(known.map(recordKey))
  const additions: WalletRecord[] = []
  let incomplete = false
  for (const wallet of [account.execution.signer.address, account.treasury.signer.address]) {
    requireCurrent()
    const entries = await rpc.getSignaturesForAddress(wallet, { limit: 10, commitment: 'confirmed' }).send(rpcOptions())
      .catch(() => {
        incomplete = true
        return []
      })
    for (const entry of entries) {
      if (entry.err !== null || seen.has(recordKey({ wallet, signature: entry.signature }))) continue
      requireCurrent()
      const transaction = await fetchWalletTransaction(rpc, entry.signature).catch(() => null)
      if (!transaction) {
        incomplete = true
        continue
      }
      const record = confirmedWalletRecord(transaction, wallet, entry.signature)
      if (record) {
        additions.push(record)
        seen.add(recordKey(record))
      }
    }
  }
  requireCurrent()
  return { additions, incomplete }
}

export function fetchWalletTransaction(rpc: DevnetRpc, signature: Signature, commitment: 'confirmed' | 'finalized' = 'confirmed') {
  return rpc.getTransaction(signature, {
    encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment,
  }).send(rpcOptions())
}
