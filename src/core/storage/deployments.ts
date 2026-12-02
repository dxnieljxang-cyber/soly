import { isAddress, isSignature, type Address } from '@solana/kit'
import type { DeploymentReceipt } from '../deployment/token'

const deploymentPrefix = (owner: Address) => `soly:devnet:v1:${owner}:mint:`

function isReceipt(value: unknown): value is DeploymentReceipt {
  if (typeof value !== 'object' || value === null) return false
  const receipt = value as Partial<DeploymentReceipt>
  return typeof receipt.name === 'string' && typeof receipt.ticker === 'string' &&
    receipt.image === 'placeholder' &&
    [receipt.mint, receipt.creatorToken, receipt.treasuryToken].every(value => typeof value === 'string' && isAddress(value)) &&
    [receipt.creatorAmount, receipt.treasuryAmount, receipt.fee].every(value => typeof value === 'string' && /^\d+$/.test(value)) &&
    (receipt.metadata === undefined || (typeof receipt.metadata === 'string' && isAddress(receipt.metadata))) &&
    (receipt.totalCost === undefined || (typeof receipt.totalCost === 'string' && /^\d+$/.test(receipt.totalCost))) &&
    (receipt.durationMs === undefined || (Number.isSafeInteger(receipt.durationMs) && receipt.durationMs >= 0)) &&
    typeof receipt.signature === 'string' && isSignature(receipt.signature)
}

export function readDeployments(storage: Storage, owner: Address) {
  const prefix = deploymentPrefix(owner)
  const receipts: DeploymentReceipt[] = []
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index)
    if (!key?.startsWith(prefix)) continue
    const value = storage.getItem(key)
    if (value === null) continue
    const receipt: unknown = JSON.parse(value)
    if (isReceipt(receipt) && key === prefix + receipt.mint) receipts.push(receipt)
  }
  return receipts
}

export function saveDeployment(storage: Storage, owner: Address, receipt: DeploymentReceipt) {
  storage.setItem(deploymentPrefix(owner) + receipt.mint, JSON.stringify(receipt))
}
