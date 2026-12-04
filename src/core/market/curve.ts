import { WalletError } from '../blockchain/network'
import { TOKEN_DECIMALS, TOKEN_SUPPLY } from '../deployment/token'

export type TradeDirection = 'buy' | 'sell'

export interface Reserves {
  readonly sol: bigint
  readonly tokens: bigint
}

export const INITIAL_RESERVES: Reserves = Object.freeze({ sol: 3_000_000_000n, tokens: TOKEN_SUPPLY })
const TOKEN_SCALE = 10n ** BigInt(TOKEN_DECIMALS)
const U64_MAX = (1n << 64n) - 1n
const BPS = 10_000n

export function quoteCurve(before: Reserves, direction: TradeDirection, input: bigint) {
  if (before.sol <= 0n || before.tokens <= 0n) throw new WalletError('Virtual reserves must be positive.')
  if (input <= 0n || input > U64_MAX) throw new WalletError('Trade amount must be positive and within the supported range.')
  const buying = direction === 'buy'
  const [inputReserve, outputReserve] = buying ? [before.sol, before.tokens] : [before.tokens, before.sol]
  // Round output down in its native base units. This keeps both reserves positive and k nondecreasing.
  const output = input * outputReserve / (inputReserve + input)
  if (output === 0n || output > U64_MAX) throw new WalletError('This trade has no executable output at the current price.')
  const after: Reserves = Object.freeze(buying
    ? { sol: before.sol + input, tokens: before.tokens - output }
    : { sol: before.sol - output, tokens: before.tokens + input })
  const idealNumerator = input * outputReserve
  const priceImpactBps = (idealNumerator - output * inputReserve) * BPS / idealNumerator
  return Object.freeze({
    before, after, direction, priceImpactBps,
    solAmount: buying ? input : output, tokenAmount: buying ? output : input,
  })
}

export type CurveQuote = ReturnType<typeof quoteCurve>

export function sellAmount(balance: bigint, percent: number | string) {
  const value = String(percent).trim().replace(/\s*%$/, '')
  const match = /^(\d{1,3})?(?:\.(\d{1,2}))?$/.exec(value)
  const rate = match ? BigInt(match[1] ?? '0') * 100n + BigInt((match[2] ?? '').padEnd(2, '0')) : 0n
  if (rate <= 0n || rate > BPS) throw new WalletError('Enter a sell percentage from 0.01% to 100%, with up to two decimal places.')
  const amount = balance * rate / BPS
  if (amount <= 0n) throw new WalletError('There are not enough tokens for that sell percentage.')
  return amount
}

export function formatTokens(amount: bigint) {
  const whole = (amount / TOKEN_SCALE).toLocaleString('en-US')
  const fraction = (amount % TOKEN_SCALE).toString().padStart(TOKEN_DECIMALS, '0').replace(/0+$/, '')
  return fraction ? `${whole}.${fraction}` : whole
}

export function priceInSol(reserves: Reserves) {
  // Only prices drawn on the chart use floating point. Executable amounts use quoteCurve.
  return Number(reserves.sol) / 1_000_000_000 / (Number(reserves.tokens) / Number(TOKEN_SCALE))
}

export function formatPrice(price: number) {
  return price < 1e-12 ? price.toExponential(3) : price.toLocaleString('en-US', { maximumFractionDigits: 12 })
}
