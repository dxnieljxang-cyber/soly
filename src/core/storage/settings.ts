import type { Address } from '@solana/kit'
import { DEFAULT_CREATOR_PERCENT, parseCreatorAllocation } from '../deployment/token'
import { WalletError } from '../blockchain/network'

const creatorAllocationKey = (owner: Address) => `soly:devnet:v1:${owner}:creator-allocation`

export function readCreatorPercent(storage: Storage, owner: Address) {
  const value = storage.getItem(creatorAllocationKey(owner))
  if (value === null) return DEFAULT_CREATOR_PERCENT
  try {
    parseCreatorAllocation(value)
    return value
  } catch (error) {
    if (!(error instanceof WalletError)) throw error
    return DEFAULT_CREATOR_PERCENT
  }
}

export function saveCreatorPercent(storage: Storage, owner: Address, input: string) {
  const value = input.trim()
  parseCreatorAllocation(value)
  storage.setItem(creatorAllocationKey(owner), value)
  return value
}
