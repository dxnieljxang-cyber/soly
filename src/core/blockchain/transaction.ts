import {
  assertIsTransactionWithinSizeLimit, compileTransaction, getBase64Decoder, getBase64EncodedWireTransaction,
  getSignatureFromTransaction, type Address, type Signature, type Transaction,
  type TransactionMessageBytesBase64,
} from '@solana/kit'
import { rpcOptions, type DevnetRpc } from './network'

export const walletWriteLock = (wallet: Address) => `soly:devnet:write:${wallet}`

export async function quoteFee(rpc: DevnetRpc, message: Parameters<typeof compileTransaction>[0]) {
  const bytes = compileTransaction(message).messageBytes
  const encoded = getBase64Decoder().decode(bytes) as TransactionMessageBytesBase64
  const { value } = await rpc.getFeeForMessage(encoded, { commitment: 'confirmed' }).send(rpcOptions())
  return value
}

type CheckResult = 'pending' | 'expired' | 'failed' | 'confirmed'

export async function checkTransaction(
  rpc: Pick<DevnetRpc, 'getBlockHeight' | 'getSignatureStatuses'>, signature: Signature,
  lastValidBlockHeight: bigint, commitment: 'confirmed' | 'finalized' = 'confirmed',
): Promise<CheckResult> {
  const height = await rpc.getBlockHeight({ commitment: 'finalized' }).send(rpcOptions())
  const { value: [status] } = await rpc.getSignatureStatuses([signature], { searchTransactionHistory: true }).send(rpcOptions())
  if (status?.confirmationStatus === 'finalized' ||
      (commitment === 'confirmed' && status?.confirmationStatus === 'confirmed')) {
    return status.err === null ? 'confirmed' : 'failed'
  }
  // Check historical status before declaring any past-blockhash transaction expired.
  return !status && height > lastValidBlockHeight ? 'expired' : 'pending'
}

export async function submitOnce(rpc: DevnetRpc, transaction: Transaction, onPending: (signature: Signature) => void) {
  assertIsTransactionWithinSizeLimit(transaction)
  const signature = getSignatureFromTransaction(transaction)
  onPending(signature)
  // An RPC timeout can mean the transaction was submitted. Always reconcile its original signature.
  await rpc.sendTransaction(getBase64EncodedWireTransaction(transaction), {
    encoding: 'base64', maxRetries: 0n, preflightCommitment: 'confirmed', skipPreflight: false,
  }).send(rpcOptions()).catch(() => undefined)
  return signature
}

export const waitForRpc = () => new Promise<void>(resolve => setTimeout(resolve, 4_000))
