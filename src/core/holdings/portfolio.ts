import { INITIAL_RESERVES, type Reserves } from '../market/curve'
import type { TradeReceipt } from '../settlement/trade'

export function referenceValue(tokens: bigint, reserves: Reserves) {
  return tokens * reserves.sol / reserves.tokens
}

export function positionPerformance(creatorTokens: bigint, confirmedTokens: bigint | undefined, reserves: Reserves, trades: readonly TradeReceipt[]) {
  let trackedTokens = creatorTokens
  let basis = referenceValue(creatorTokens, INITIAL_RESERVES)
  let realized = 0n
  let cashFlow = 0n
  let complete = true

  const ordered = [...trades].sort((left, right) => {
    const delta = BigInt(left.slot) - BigInt(right.slot)
    return delta < 0n ? -1 : delta > 0n ? 1 : 0
  })
  for (const trade of ordered) {
    const tokens = BigInt(trade.tokenAmount)
    const sol = BigInt(trade.solAmount)
    const fee = BigInt(trade.fee)
    if (trade.direction === 'buy') {
      trackedTokens += tokens
      basis += sol + fee
      cashFlow -= sol + fee
    } else {
      const proceeds = sol - fee
      cashFlow += proceeds
      if (tokens > trackedTokens) {
        complete = false
        continue
      }
      const soldBasis = trackedTokens === 0n ? 0n : basis * tokens / trackedTokens
      basis -= soldBasis
      trackedTokens -= tokens
      realized += proceeds - soldBasis
    }
  }

  const value = confirmedTokens === undefined ? null : referenceValue(confirmedTokens, reserves)
  const reconciled = complete && confirmedTokens === trackedTokens
  const lastTrade = ordered.at(-1)
  const closed = confirmedTokens === 0n && lastTrade?.direction === 'sell' &&
    (lastTrade.executionTokensAfter === undefined ? reconciled : lastTrade.executionTokensAfter === '0')
  return {
    value,
    closed,
    basis: reconciled ? basis : null,
    realized: reconciled ? realized : null,
    unrealized: reconciled && value !== null ? value - basis : null,
    cashFlow,
  }
}
