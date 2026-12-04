import { getTransferSolInstruction } from '@solana-program/system'
import { getTransferCheckedInstruction } from '@solana-program/token'
import {
  appendTransactionMessageInstructions, createTransactionMessage, lamports,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners,
  type Address, type Signature,
} from '@solana/kit'
import { assertDevnet, rpcOptions, WalletError, type DevnetRpc } from '../blockchain/network'
import { checkTransaction, quoteFee, submitOnce, waitForRpc, walletWriteLock } from '../blockchain/transaction'
import { TOKEN_DECIMALS, type DeploymentReceipt } from '../deployment/token'
import { quoteCurve, sellAmount, type CurveQuote, type TradeDirection } from '../market/curve'
import { sessionMarkets } from '../market/runtime'
import type { LocalAccount } from '../storage/account'
import { fetchWalletTransaction } from '../wallet/activity'
import { parseSol } from '../wallet/amount'
import { readTradeBalances, validateTradeFunds, type TradeAccounts, type TradeBalances } from './accounts'

type TradeToken = Pick<DeploymentReceipt, 'mint' | 'creatorToken' | 'treasuryToken'>
export type TradeInput = { direction: 'buy'; sol: string } | { direction: 'sell'; percent: number | string }

export class SettlementVerificationError extends WalletError {}

const unverifiedMarkets = new Set<string>()

function requireVerifiedMarket(key: string) {
  if (unverifiedMarkets.has(key)) {
    throw new SettlementVerificationError('A finalized trade could not be verified. Check its Explorer receipt before trading again.')
  }
}

export function tradeAccounts(account: LocalAccount, token: TradeToken): TradeAccounts {
  return {
    execution: account.execution.signer.address,
    treasury: account.treasury.signer.address,
    mint: token.mint,
    creatorToken: token.creatorToken,
    treasuryToken: token.treasuryToken,
  }
}

export function settlementInstructions(account: LocalAccount, token: TradeToken, quote: CurveQuote) {
  const execution = account.execution.signer
  const treasury = account.treasury.signer
  const buying = quote.direction === 'buy'
  return [
    getTransferSolInstruction({
      source: buying ? execution : treasury,
      destination: buying ? treasury.address : execution.address,
      amount: lamports(quote.solAmount),
    }),
    getTransferCheckedInstruction({
      source: buying ? token.treasuryToken : token.creatorToken,
      destination: buying ? token.creatorToken : token.treasuryToken,
      mint: token.mint, decimals: TOKEN_DECIMALS,
      authority: buying ? treasury : execution, amount: quote.tokenAmount,
    }),
  ] as const
}

export async function prepareTrade(rpc: DevnetRpc, account: LocalAccount, token: TradeToken, input: TradeInput) {
  const key = sessionMarkets.register(account.owner, token.mint)
  requireVerifiedMarket(key)
  await assertDevnet(rpc)
  const accounts = tradeAccounts(account, token)
  const [balances, latest, minimum] = await Promise.all([
    readTradeBalances(rpc, accounts),
    rpc.getLatestBlockhash({ commitment: 'confirmed' }).send(rpcOptions()),
    rpc.getMinimumBalanceForRentExemption(0n, { commitment: 'confirmed' }).send(rpcOptions()),
  ])
  const sellBalance = input.direction === 'sell' ? balances.executionTokens : null
  const amount = input.direction === 'sell' ? sellAmount(balances.executionTokens, input.percent) : parseSol(input.sol)
  const quote = quoteCurve(sessionMarkets.read(key), input.direction, amount)
  const message = appendTransactionMessageInstructions(
    settlementInstructions(account, token, quote), setTransactionMessageLifetimeUsingBlockhash(
      latest.value, setTransactionMessageFeePayerSigner(account.execution.signer, createTransactionMessage({ version: 'legacy' })),
    ),
  )
  const fee = await quoteFee(rpc, message)
  if (fee === null) throw new WalletError('Devnet did not return a network fee. Review the trade again.')
  validateTradeFunds(balances, quote, fee, minimum)
  return { accounts, key, quote, message, sellBalance, fee, minimum, balances, lastValidBlockHeight: latest.value.lastValidBlockHeight }
}

export type PreparedTrade = Awaited<ReturnType<typeof prepareTrade>>
type ConfirmedTransaction = NonNullable<Awaited<ReturnType<typeof fetchWalletTransaction>>>

export interface TradeReceipt {
  signature: Signature
  mint: Address
  direction: TradeDirection
  slot: string
  solAmount: string
  tokenAmount: string
  fee: string
  executionTokensAfter?: string
}

export function verifySettlement(transaction: ConfirmedTransaction, accounts: TradeAccounts, quote: CurveQuote) {
  const { meta } = transaction
  if (!meta || meta.err !== null) return null
  const { accountKeys } = transaction.transaction.message
  const signers = accountKeys.filter(key => key.signer).map(key => key.pubkey)
  if (signers.length !== 2 || signers[0] !== accounts.execution || signers[1] !== accounts.treasury) return null
  const executionIndex = accountKeys.findIndex(key => key.pubkey === accounts.execution)
  const treasuryIndex = accountKeys.findIndex(key => key.pubkey === accounts.treasury)
  const creatorTokenIndex = accountKeys.findIndex(key => key.pubkey === accounts.creatorToken)
  const treasuryTokenIndex = accountKeys.findIndex(key => key.pubkey === accounts.treasuryToken)
  if ([executionIndex, treasuryIndex, creatorTokenIndex, treasuryTokenIndex].includes(-1)) return null
  const executionBefore = meta.preBalances[executionIndex]
  const executionAfter = meta.postBalances[executionIndex]
  const treasuryBefore = meta.preBalances[treasuryIndex]
  const treasuryAfter = meta.postBalances[treasuryIndex]
  if (executionBefore === undefined || executionAfter === undefined || treasuryBefore === undefined || treasuryAfter === undefined) return null
  const tokenAmount = (balances: typeof meta.preTokenBalances, index: number) => {
    const entry = balances?.find(balance => balance.accountIndex === index && balance.mint === accounts.mint &&
      balance.uiTokenAmount.decimals === TOKEN_DECIMALS)
    return entry ? BigInt(entry.uiTokenAmount.amount) : undefined
  }
  const creatorBefore = tokenAmount(meta.preTokenBalances, creatorTokenIndex)
  const creatorAfter = tokenAmount(meta.postTokenBalances, creatorTokenIndex)
  const inventoryBefore = tokenAmount(meta.preTokenBalances, treasuryTokenIndex)
  const inventoryAfter = tokenAmount(meta.postTokenBalances, treasuryTokenIndex)
  if (creatorBefore === undefined || creatorAfter === undefined || inventoryBefore === undefined || inventoryAfter === undefined) return null
  const buying = quote.direction === 'buy'
  const sol = buying ? quote.solAmount : -quote.solAmount
  const tokens = buying ? quote.tokenAmount : -quote.tokenAmount
  if (executionBefore - executionAfter !== sol + meta.fee || treasuryAfter - treasuryBefore !== sol ||
      creatorAfter - creatorBefore !== tokens || inventoryBefore - inventoryAfter !== tokens) return null
  return {
    fee: meta.fee,
    balances: { executionSol: executionAfter, treasurySol: treasuryAfter, executionTokens: creatorAfter, treasuryTokens: inventoryAfter },
  }
}

interface SettleRequest {
  rpc: DevnetRpc
  locks: LockManager
  prepared: PreparedTrade
  requireCurrent: () => void
  onPending: (signature: Signature) => void
}

export async function settleTrade(request: SettleRequest) {
  const { locks, prepared, requireCurrent } = request
  return locks.request(walletWriteLock(prepared.accounts.execution), { ifAvailable: true }, async lock => {
    if (!lock) throw new WalletError('A transaction is already pending for this execution wallet.')
    requireCurrent()
    requireVerifiedMarket(prepared.key)
    const releaseMarket = sessionMarkets.hold(prepared.key)
    try {
      return await settlePreparedTrade(request)
    } finally {
      releaseMarket()
    }
  })
}

async function settlePreparedTrade({ rpc, prepared, requireCurrent, onPending }: SettleRequest): Promise<{
  receipt: TradeReceipt; balances: TradeBalances
}> {
  const { accounts, key, quote, message, fee, minimum, sellBalance, lastValidBlockHeight } = prepared
  sessionMarkets.assertCurrent(key, quote)
  await assertDevnet(rpc)
  const [balances, height, currentFee] = await Promise.all([
    readTradeBalances(rpc, accounts),
    rpc.getBlockHeight({ commitment: 'confirmed' }).send(rpcOptions()),
    quoteFee(rpc, message),
  ])
  if (height > lastValidBlockHeight || currentFee !== fee) throw new WalletError('The trade quote expired. Review the trade again.')
  if (sellBalance !== null && balances.executionTokens !== sellBalance) {
    throw new WalletError('The execution token balance changed. Review the sale again.')
  }
  validateTradeFunds(balances, quote, fee, minimum)

  requireCurrent()
  const signed = await signTransactionMessageWithSigners(message)
  requireCurrent()
  const signature = await submitOnce(rpc, signed, onPending)

  while (true) {
    const result = await checkTransaction(rpc, signature, lastValidBlockHeight, 'finalized').catch(() => 'pending')
    if (result === 'failed') throw new WalletError('Devnet finalized a failed trade. Neither asset moved. A network fee may have been charged.')
    if (result === 'expired') throw new WalletError('The trade expired without confirmation. Review a new quote to try again.')
    if (result === 'confirmed') break
    await waitForRpc()
  }
  while (true) {
    const details = await fetchWalletTransaction(rpc, signature, 'finalized').catch(() => null)
    if (details?.meta) {
      const verified = verifySettlement(details, accounts, quote)
      if (!verified) {
        unverifiedMarkets.add(key)
        throw new SettlementVerificationError('The trade finalized, but Soly could not verify both transfers. Check the Explorer receipt before trading again.')
      }
      sessionMarkets.applySettled(key, quote, signature)
      sessionMarkets.setPositionClosed(key, verified.balances.executionTokens === 0n)
      return {
        balances: verified.balances,
        receipt: {
          signature, mint: accounts.mint, direction: quote.direction, slot: details.slot.toString(),
          solAmount: quote.solAmount.toString(), tokenAmount: quote.tokenAmount.toString(), fee: verified.fee.toString(),
          executionTokensAfter: verified.balances.executionTokens.toString(),
        },
      }
    }
    await waitForRpc()
  }
}
