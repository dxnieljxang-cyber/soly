import { getTransferSolInstruction, SYSTEM_PROGRAM_ADDRESS } from '@solana-program/system'
import {
  address, appendTransactionMessageInstructions, createTransactionMessage, isAddress,
  isOffCurveAddress, lamports, setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners,
  type Address, type Signature,
} from '@solana/kit'
import { assertDevnet, rpcOptions, WalletError, type DevnetRpc } from '../blockchain/network'
import { checkTransaction, quoteFee, submitOnce, waitForRpc, walletWriteLock } from '../blockchain/transaction'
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

  return locks.request(walletWriteLock(payer.address), { ifAvailable: true }, async lock => {
    if (!lock) throw new WalletError('A transaction is already pending for this execution wallet.')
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
    const fee = await quoteFee(rpc, message)
    if (fee === null) throw new WalletError('The network fee could not be verified. No withdrawal was submitted.')
    validateWithdrawalFunds(source.value, amount, fee, minimum, recipient.value?.lamports ?? 0n)

    requireCurrent()
    const transaction = await signTransactionMessageWithSigners(message)
    requireCurrent()
    const signature = await submitOnce(rpc, transaction, request.onPending)

    while (true) {
      const result = await checkTransaction(rpc, signature, latest.value.lastValidBlockHeight).catch(() => 'pending')
      if (result === 'failed') throw new WalletError('Devnet confirmed the withdrawal failed. A network fee may have been charged.')
      if (result === 'expired') throw new WalletError('The withdrawal expired without confirmation. Refresh balances before trying again.')
      if (result === 'confirmed') {
        const details = await fetchWalletTransaction(rpc, signature).catch(() => null)
        const record = confirmedWalletRecord(details, payer.address, signature)
        if (record) return record
      }
      await waitForRpc()
    }
  })
}
