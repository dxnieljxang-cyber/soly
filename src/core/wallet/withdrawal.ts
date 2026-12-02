import { getTransferSolInstruction, SYSTEM_PROGRAM_ADDRESS } from '@solana-program/system'
import {
  address, appendTransactionMessageInstructions, compileTransaction, createTransactionMessage,
  getBase64Decoder, getBase64EncodedWireTransaction, getSignatureFromTransaction, isAddress,
  isOffCurveAddress, lamports, setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners,
  type Address, type Signature, type TransactionMessageBytesBase64,
} from '@solana/kit'
import { assertDevnet, rpcOptions, WalletError, type DevnetRpc } from '../blockchain/network'
import type { LocalAccount } from '../storage/account'
import { confirmedWalletRecord, fetchWalletTransaction } from './activity'
import { formatSol, parseSol } from './amount'

export function parseDestination(input: string, source: Address) {
  const value = input.trim()
  if (!isAddress(value) || isOffCurveAddress(value) || value === source || value === SYSTEM_PROGRAM_ADDRESS) {
    throw new WalletError('Enter a different Solana wallet address as the destination.')
  }
  return address(value)
}

export function validateWithdrawalFunds(balance: bigint, amount: bigint, fee: bigint, minimum: bigint, destinationBalance: bigint) {
  const remaining = balance - amount - fee
  if (remaining < 0n) throw new WalletError(`Insufficient devnet SOL for the amount and the ${formatSol(fee)} SOL network fee.`)
  if (destinationBalance + amount < minimum) {
    throw new WalletError(`The destination needs at least ${formatSol(minimum)} SOL after the transfer.`)
  }
  if (remaining > 0n && remaining < minimum) {
    throw new WalletError(`Leave at least ${formatSol(minimum)} SOL in the execution wallet or withdraw the balance minus the network fee.`)
  }
}

type CheckResult = 'pending' | 'expired' | 'failed' | 'confirmed'

export async function checkWithdrawal(
  rpc: Pick<DevnetRpc, 'getBlockHeight' | 'getSignatureStatuses'>, signature: Signature, lastValidBlockHeight: bigint,
): Promise<CheckResult> {
  const readStatus = async () => {
    const { value } = await rpc.getSignatureStatuses([signature], { searchTransactionHistory: true }).send(rpcOptions())
    return value[0]
  }
  const height = await rpc.getBlockHeight({ commitment: 'finalized' }).send(rpcOptions())
  const status = await readStatus()
  if (status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized') {
    return status.err === null ? 'confirmed' : 'failed'
  }
  // Only a finalized height past expiry and a historical lookup without the signature release the submission lock.
  return !status && height > lastValidBlockHeight ? 'expired' : 'pending'
}

interface WithdrawalRequest {
  rpc: DevnetRpc
  locks: LockManager
  account: LocalAccount
  destination: string
  amount: string
  requireCurrent: () => void
  onPending: (signature: Signature) => void
}

export async function withdraw(request: WithdrawalRequest) {
  const { account, locks, rpc, requireCurrent } = request
  const payer = account.execution.signer
  const destination = parseDestination(request.destination, payer.address)
  const amount = parseSol(request.amount)

  return locks.request(`soly:devnet:withdraw:${payer.address}`, { ifAvailable: true }, async lock => {
    if (!lock) throw new WalletError('A withdrawal is already pending for this execution wallet.')
    requireCurrent()
    await assertDevnet(rpc)
    const [source, recipient, minimum, latest] = await Promise.all([
      rpc.getBalance(payer.address, { commitment: 'confirmed' }).send(rpcOptions()),
      rpc.getAccountInfo(destination, { commitment: 'confirmed', encoding: 'base64' }).send(rpcOptions()),
      rpc.getMinimumBalanceForRentExemption(0n, { commitment: 'confirmed' }).send(rpcOptions()),
      rpc.getLatestBlockhash({ commitment: 'confirmed' }).send(rpcOptions()),
    ])
    if (recipient.value && (recipient.value.owner !== SYSTEM_PROGRAM_ADDRESS || recipient.value.executable)) {
      throw new WalletError('The destination must be a Solana wallet account.')
    }

    const transfer = getTransferSolInstruction({ source: payer, destination, amount: lamports(amount) })
    const message = appendTransactionMessageInstructions([transfer], setTransactionMessageLifetimeUsingBlockhash(
      latest.value, setTransactionMessageFeePayerSigner(payer, createTransactionMessage({ version: 'legacy' })),
    ))
    const messageBase64 = getBase64Decoder().decode(compileTransaction(message).messageBytes) as TransactionMessageBytesBase64
    const { value: fee } = await rpc.getFeeForMessage(messageBase64, { commitment: 'confirmed' }).send(rpcOptions())
    if (fee === null) throw new WalletError('The network fee could not be verified. No withdrawal was submitted.')
    validateWithdrawalFunds(source.value, amount, fee, minimum, recipient.value?.lamports ?? 0n)

    requireCurrent()
    const transaction = await signTransactionMessageWithSigners(message)
    const signature = getSignatureFromTransaction(transaction)
    requireCurrent()
    request.onPending(signature)
    // The signature is known before sending. Even an RPC timeout can mean the transaction was submitted.
    await rpc.sendTransaction(getBase64EncodedWireTransaction(transaction), {
      encoding: 'base64', maxRetries: 0n, preflightCommitment: 'confirmed', skipPreflight: false,
    }).send(rpcOptions()).catch(() => undefined)

    while (true) {
      const result = await checkWithdrawal(rpc, signature, latest.value.lastValidBlockHeight).catch(() => 'pending')
      if (result === 'failed') throw new WalletError('Devnet confirmed the withdrawal failed. A network fee may have been charged.')
      if (result === 'expired') throw new WalletError('The withdrawal expired without confirmation. Refresh balances before trying again.')
      if (result === 'confirmed') {
        const details = await fetchWalletTransaction(rpc, signature).catch(() => null)
        const record = confirmedWalletRecord(details, payer.address, signature)
        if (record) return record
      }
      await new Promise(resolve => setTimeout(resolve, 4_000))
    }
  })
}
