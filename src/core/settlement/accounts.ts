import { SYSTEM_PROGRAM_ADDRESS } from '@solana-program/system'
import { AccountState, TOKEN_PROGRAM_ADDRESS, getTokenDecoder } from '@solana-program/token'
import { getBase64Encoder, type Address, type Base64EncodedDataResponse } from '@solana/kit'
import { assertDevnet, rpcOptions, WalletError, type DevnetRpc } from '../blockchain/network'
import type { CurveQuote } from '../market/curve'
import { formatSol } from '../wallet/amount'

export interface TradeAccounts {
  execution: Address
  treasury: Address
  mint: Address
  creatorToken: Address
  treasuryToken: Address
}

export interface TradeBalances {
  executionSol: bigint
  treasurySol: bigint
  executionTokens: bigint
  treasuryTokens: bigint
}

type RpcAccount = { owner: Address; executable: boolean; lamports: bigint; data: Base64EncodedDataResponse } | null

function walletBalance(account: RpcAccount) {
  if (!account) return 0n
  if (account.owner !== SYSTEM_PROGRAM_ADDRESS || account.executable || account.data[0] !== '') {
    throw new WalletError('A settlement wallet is not a standard SOL account.')
  }
  return account.lamports
}

function tokenBalance(account: RpcAccount, mint: Address, owner: Address) {
  if (!account || account.owner !== TOKEN_PROGRAM_ADDRESS || account.executable) {
    throw new WalletError('A required standard SPL token account is missing.')
  }
  const token = getTokenDecoder().decode(getBase64Encoder().encode(account.data[0]))
  if (token.mint !== mint || token.owner !== owner || token.state !== AccountState.Initialized) {
    throw new WalletError('A token account has the wrong mint, wallet owner, or state.')
  }
  return token.amount
}

export async function readTradeBalances(rpc: DevnetRpc, accounts: TradeAccounts): Promise<TradeBalances> {
  const { execution, treasury, mint, creatorToken, treasuryToken } = accounts
  const { value: [execSol, treasSol, execToken, treasToken] } = await rpc.getMultipleAccounts(
    [execution, treasury, creatorToken, treasuryToken], { commitment: 'confirmed', encoding: 'base64' },
  ).send(rpcOptions())
  return {
    executionSol: walletBalance(execSol),
    treasurySol: walletBalance(treasSol),
    executionTokens: tokenBalance(execToken, mint, execution),
    treasuryTokens: tokenBalance(treasToken, mint, treasury),
  }
}

export async function readExecutionHoldings(rpc: DevnetRpc, execution: Address, tokens: readonly Pick<TradeAccounts, 'mint' | 'creatorToken'>[]) {
  if (tokens.length === 0) return new Map<Address, bigint>()
  await assertDevnet(rpc)
  const balances = new Map<Address, bigint>()
  for (let start = 0; start < tokens.length; start += 100) {
    const batch = tokens.slice(start, start + 100)
    const { value } = await rpc.getMultipleAccounts(batch.map(token => token.creatorToken), {
      commitment: 'confirmed', encoding: 'base64',
    }).send(rpcOptions())
    batch.forEach(({ mint }, index) => {
      const account = value[index]
      if (account === undefined) throw new WalletError('Devnet returned incomplete token balances.')
      balances.set(mint, account === null ? 0n : tokenBalance(account, mint, execution))
    })
  }
  return balances
}

export function validateTradeFunds(balances: TradeBalances, quote: CurveQuote, fee: bigint, minimum: bigint) {
  const { direction, solAmount, tokenAmount } = quote
  const buying = direction === 'buy'
  if (balances.executionSol < fee + (buying ? solAmount : 0n)) {
    throw new WalletError(`The execution wallet needs enough devnet SOL to cover the trade and ${formatSol(fee)} SOL network fee.`)
  }
  if (!buying && balances.treasurySol < solAmount) throw new WalletError('The treasury has insufficient devnet SOL for this sale.')
  if (buying && balances.treasuryTokens < tokenAmount) throw new WalletError('The treasury has insufficient tokens for this buy.')
  if (!buying && balances.executionTokens < tokenAmount) throw new WalletError('The execution wallet has insufficient tokens for this sale.')
  const executionAfter = balances.executionSol - fee + (buying ? -solAmount : solAmount)
  const treasuryAfter = balances.treasurySol + (buying ? solAmount : -solAmount)
  if ([executionAfter, treasuryAfter].some(amount => amount > 0n && amount < minimum)) {
    throw new WalletError(`Each wallet’s SOL balance after settlement must be zero or at least ${formatSol(minimum)} SOL.`)
  }
}
