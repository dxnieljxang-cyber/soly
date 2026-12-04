import { isAddress, isSignature, type Address } from '@solana/kit'
import type { TradeReceipt } from '../settlement/trade'

const tradePrefix = (owner: Address) => `soly:devnet:v1:${owner}:trade:`

function isTradeReceipt(value: unknown): value is TradeReceipt {
  if (typeof value !== 'object' || value === null) return false
  const receipt = value as Partial<TradeReceipt>
  return typeof receipt.signature === 'string' && isSignature(receipt.signature) &&
    typeof receipt.mint === 'string' && isAddress(receipt.mint) &&
    (receipt.direction === 'buy' || receipt.direction === 'sell') &&
    (receipt.executionTokensAfter === undefined || (typeof receipt.executionTokensAfter === 'string' && /^\d+$/.test(receipt.executionTokensAfter))) &&
    [receipt.slot, receipt.solAmount, receipt.tokenAmount, receipt.fee].every(item => typeof item === 'string' && /^\d+$/.test(item))
}

export function readTrades(storage: Storage, owner: Address) {
  const prefix = tradePrefix(owner)
  const receipts: TradeReceipt[] = []
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index)
    if (!key?.startsWith(prefix)) continue
    const value = storage.getItem(key)
    if (value === null) continue
    const receipt: unknown = JSON.parse(value)
    if (isTradeReceipt(receipt) && key === prefix + receipt.signature) receipts.push(receipt)
  }
  return receipts.sort((left, right) => BigInt(left.slot) === BigInt(right.slot) ? 0 : BigInt(left.slot) > BigInt(right.slot) ? -1 : 1)
}

export function saveTrade(storage: Storage, owner: Address, receipt: TradeReceipt) {
  storage.setItem(tradePrefix(owner) + receipt.signature, JSON.stringify(receipt))
}
