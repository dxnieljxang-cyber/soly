import { parseTransferSolInstruction, SYSTEM_PROGRAM_ADDRESS } from '@solana-program/system'
import { AccountState, getTokenEncoder, parseTransferCheckedInstruction, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'
import {
  blockhash, generateKeyPairSigner, getBase64Decoder, getBase64Encoder, getTransactionDecoder, signature,
  type Address,
} from '@solana/kit'
import { expect, test, vi } from 'vitest'
import { DEVNET_GENESIS_HASH, type DevnetRpc } from '../blockchain/network'
import { INITIAL_RESERVES, priceInSol, quoteCurve } from '../market/curve'
import { marketKey, sessionMarkets } from '../market/runtime'
import { validateTradeFunds } from './accounts'
import { prepareTrade, settleTrade, settlementInstructions, tradeAccounts, type PreparedTrade } from './trade'

const FEE = 10_000n
const MINIMUM = 890_880n
const starting = {
  executionSol: 100_000_000n, treasurySol: 100_000_000n,
  executionTokens: 50_000_000_000_000n, treasuryTokens: 950_000_000_000_000n,
}

async function fixture() {
  const generated = await Promise.all(Array.from({ length: 6 }, () => generateKeyPairSigner()))
  const [owner, execution, treasury, mint, creatorToken, treasuryToken] = generated
  const account = { owner: owner.address, execution: { signer: execution, seed: '' }, treasury: { signer: treasury, seed: '' } }
  const token = { mint: mint.address, creatorToken: creatorToken.address, treasuryToken: treasuryToken.address }
  const balances = { ...starting }
  const state = { height: 90n, failed: false, wrongTokenDelta: false }
  let prepared: PreparedTrade
  const response = <T>(value: T) => ({ send: async () => value })
  const sendTransaction = vi.fn((_wire: string) => ({
    send: async () => { throw new Error('RPC disconnected after submission') },
  }))
  const solAccount = (lamports: bigint) => ({ owner: SYSTEM_PROGRAM_ADDRESS, lamports, executable: false, data: ['', 'base64'] })
  const tokenAccount = (ownerAddress: Address, amount: bigint) => ({
    owner: TOKEN_PROGRAM_ADDRESS, lamports: MINIMUM, executable: false,
    data: [getBase64Decoder().decode(getTokenEncoder().encode({
      mint: mint.address, owner: ownerAddress, amount, delegate: null, state: AccountState.Initialized,
      isNative: null, delegatedAmount: 0n, closeAuthority: null,
    })), 'base64'],
  })
  const tokenMeta = (index: number, amount: bigint) => ({
    accountIndex: index, mint: mint.address, uiTokenAmount: { decimals: 6, amount: amount.toString() },
  })
  const getTransaction = () => {
    const { direction, tokenAmount, solAmount } = prepared.quote
    const sol = direction === 'buy' ? solAmount : -solAmount
    const amount = direction === 'buy' ? tokenAmount : -tokenAmount
    return response({
      slot: 90n,
      meta: {
        err: null, fee: FEE, preBalances: [balances.executionSol, balances.treasurySol],
        postBalances: [balances.executionSol - sol - FEE, balances.treasurySol + sol],
        preTokenBalances: [tokenMeta(2, balances.executionTokens), tokenMeta(3, balances.treasuryTokens)],
        postTokenBalances: [
          tokenMeta(2, balances.executionTokens + amount + (state.wrongTokenDelta ? 1n : 0n)),
          tokenMeta(3, balances.treasuryTokens - amount),
        ],
      },
      transaction: { message: { accountKeys: [
        { pubkey: execution.address, signer: true }, { pubkey: treasury.address, signer: true },
        { pubkey: creatorToken.address, signer: false }, { pubkey: treasuryToken.address, signer: false },
      ] } },
    })
  }
  const rpc = {
    getGenesisHash: () => response(DEVNET_GENESIS_HASH),
    getLatestBlockhash: () => response({ value: { blockhash: blockhash('11111111111111111111111111111111'), lastValidBlockHeight: 100n } }),
    getMinimumBalanceForRentExemption: () => response(MINIMUM),
    getBlockHeight: () => response(state.height),
    getFeeForMessage: () => response({ value: FEE }),
    getMultipleAccounts: () => response({ value: [
      solAccount(balances.executionSol), solAccount(balances.treasurySol),
      tokenAccount(execution.address, balances.executionTokens), tokenAccount(treasury.address, balances.treasuryTokens),
    ] }),
    sendTransaction, getTransaction,
    getSignatureStatuses: () => response({ value: [{ confirmationStatus: 'finalized', err: state.failed ? {} : null }] }),
  } as unknown as DevnetRpc
  let locked = false
  const locks = {
    async request(name: string, _options: LockOptions, callback: LockGrantedCallback<unknown>) {
      if (locked) return callback(null)
      locked = true
      try {
        return await callback({ name, mode: 'exclusive' })
      } finally {
        locked = false
      }
    },
  } as LockManager
  const review = async (direction: 'buy' | 'sell', percent = 25) => {
    prepared = await prepareTrade(rpc, account, token, direction === 'buy' ? { direction, sol: '0.01' } : { direction, percent })
    return prepared
  }
  return { rpc, locks, account, token, balances, state, sendTransaction, review }
}

test('buy and sell encode reciprocal SOL and checked SPL transfers', async () => {
  const { account, token } = await fixture()
  const accounts = tradeAccounts(account, token)
  for (const direction of ['buy', 'sell'] as const) {
    const quote = quoteCurve(INITIAL_RESERVES, direction, direction === 'buy' ? 10_000_000n : 1_000_000_000_000n)
    const [sol, spl] = settlementInstructions(account, token, quote)
    const parsedSol = parseTransferSolInstruction(sol)
    const parsedSpl = parseTransferCheckedInstruction(spl)
    const buying = direction === 'buy'
    expect(parsedSol.accounts.source.address).toBe(buying ? accounts.execution : accounts.treasury)
    expect(parsedSol.accounts.destination.address).toBe(buying ? accounts.treasury : accounts.execution)
    expect(parsedSol.data.amount).toBe(quote.solAmount)
    expect(parsedSpl.accounts.authority.address).toBe(buying ? accounts.treasury : accounts.execution)
    expect(parsedSpl.accounts.source.address).toBe(buying ? accounts.treasuryToken : accounts.creatorToken)
    expect(parsedSpl.accounts.destination.address).toBe(buying ? accounts.creatorToken : accounts.treasuryToken)
    expect(parsedSpl.data).toMatchObject({ decimals: 6, amount: quote.tokenAmount })
  }
})

test('sell-all settles the full verified balance in one atomic transaction', async () => {
  const service = await fixture()
  service.balances.treasurySol = 500_000_000n
  const prepared = await service.review('sell', 100)
  const result = await settleTrade({ ...service, prepared, onPending: vi.fn(), requireCurrent: () => {} })
  expect(result.receipt.tokenAmount).toBe(starting.executionTokens.toString())
  expect(result.receipt.executionTokensAfter).toBe('0')
  expect(result.balances.executionTokens).toBe(0n)
  expect(result.balances.treasuryTokens).toBe(starting.executionTokens + starting.treasuryTokens)
  expect(service.sendTransaction).toHaveBeenCalledTimes(1)
})

test('funds checks enforce both SOL balances, token inventories, rent and execution-paid fees', () => {
  const buy = quoteCurve(INITIAL_RESERVES, 'buy', 10_000_000n)
  const sell = quoteCurve(INITIAL_RESERVES, 'sell', 1_000_000_000_000n)
  expect(() => validateTradeFunds({ ...starting, executionSol: buy.solAmount }, buy, FEE, MINIMUM)).toThrow('network fee')
  expect(() => validateTradeFunds({ ...starting, treasuryTokens: 0n }, buy, FEE, MINIMUM)).toThrow('insufficient tokens')
  expect(() => validateTradeFunds({ ...starting, treasurySol: 0n }, sell, FEE, MINIMUM)).toThrow('insufficient devnet SOL')
  expect(() => validateTradeFunds({ ...starting, executionTokens: 0n }, sell, FEE, MINIMUM)).toThrow('insufficient tokens')
  expect(() => validateTradeFunds({ ...starting, treasurySol: sell.solAmount + 1n }, sell, FEE, MINIMUM)).toThrow('after settlement')
  expect(() => validateTradeFunds(starting, buy, FEE, MINIMUM)).not.toThrow()
})

test('buy and sell each send one transaction signed by both wallets, and apply only verified finalized results', async () => {
  const service = await fixture()
  const key = marketKey(service.account.owner, service.token.mint)
  for (const direction of ['buy', 'sell'] as const) {
    const prepared = await service.review(direction)
    const onPending = vi.fn(() => expect(sessionMarkets.read(key)).toBe(prepared.quote.before))
    const request = { ...service, prepared, onPending, requireCurrent: () => {} }
    const first = settleTrade(request)
    await expect(settleTrade(request)).rejects.toThrow('already pending')
    const result = await first
    expect(onPending).toHaveBeenCalledExactlyOnceWith(result.receipt.signature)
    const [wire] = service.sendTransaction.mock.lastCall!
    const signed = getTransactionDecoder().decode(getBase64Encoder().encode(wire))
    expect(Object.keys(signed.signatures)).toEqual([prepared.accounts.execution, prepared.accounts.treasury])
    expect(sessionMarkets.read(key)).toBe(prepared.quote.after)
    expect(sessionMarkets.snapshot(key)?.events.at(-1)).toMatchObject({ source: 'settled', signature: result.receipt.signature, quote: prepared.quote })
    expect(result.receipt).toMatchObject({ direction, fee: FEE.toString() })
    const signedSol = direction === 'buy' ? prepared.quote.solAmount : -prepared.quote.solAmount
    expect(result.balances.executionSol).toBe(service.balances.executionSol - signedSol - FEE)
    expect(result.balances.treasurySol).toBe(service.balances.treasurySol + signedSol)
    Object.assign(service.balances, result.balances)
  }
  expect(service.sendTransaction).toHaveBeenCalledTimes(2)
})

test('failed transactions and mismatched finalized token deltas leave the virtual reserves unchanged', async () => {
  const service = await fixture()
  const prepared = await service.review('buy')
  const request = { ...service, prepared, onPending: vi.fn(), requireCurrent: () => {} }
  service.state.failed = true
  await expect(settleTrade(request)).rejects.toThrow('Neither asset moved')
  expect(sessionMarkets.read(prepared.key)).toBe(prepared.quote.before)
  expect(sessionMarkets.snapshot(prepared.key)?.events).toEqual([])
  service.state.failed = false
  service.state.wrongTokenDelta = true
  await expect(settleTrade(request)).rejects.toThrow('could not verify both transfers')
  expect(sessionMarkets.read(prepared.key)).toBe(prepared.quote.before)
  await expect(service.review('buy')).rejects.toThrow('could not be verified')
})

test('stale sell holdings, expired quotes, and insufficient funds never reach broadcast', async () => {
  const service = await fixture()
  const prepared = await service.review('sell')
  const request = { ...service, prepared, onPending: vi.fn(), requireCurrent: () => {} }
  service.state.height = 101n
  await expect(settleTrade(request)).rejects.toThrow('expired')
  service.state.height = 90n
  service.balances.executionTokens += 1n
  await expect(settleTrade(request)).rejects.toThrow('balance changed')
  service.balances.executionTokens -= 1n
  service.balances.treasurySol = 0n
  await expect(settleTrade(request)).rejects.toThrow('insufficient devnet SOL')
  expect(service.sendTransaction).not.toHaveBeenCalled()
})

test('custom sells use the verified token balance and real buys can cross the synthetic target', async () => {
  const service = await fixture()
  const key = sessionMarkets.register(service.account.owner, service.token.mint)
  const nearCap = quoteCurve(INITIAL_RESERVES, 'buy', 6_480_000_000n)
  sessionMarkets.applySettled(key, nearCap, signature('1'.repeat(64)))
  const aboveTarget = await service.review('buy')
  expect(aboveTarget.quote.solAmount).toBe(10_000_000n)
  expect(priceInSol(aboveTarget.quote.after)).toBeGreaterThan(priceInSol(INITIAL_RESERVES) * 10)
  expect(sessionMarkets.read(key)).toBe(nearCap.after)
  service.balances.treasurySol = 8_000_000_000n
  const sell = await prepareTrade(service.rpc, service.account, service.token, { direction: 'sell', percent: '37.25' })
  expect(sell.quote.tokenAmount).toBe(18_625_000_000_000n)
  expect(service.sendTransaction).not.toHaveBeenCalled()
})
