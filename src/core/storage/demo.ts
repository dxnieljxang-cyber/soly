import { isAddress, type Address } from '@solana/kit'

const demoKey = (owner: Address) => `soly:devnet:v1:${owner}:demo-mints`
const walletResetKey = (owner: Address) => `soly:devnet:v1:${owner}:wallet-activity-reset`

export function readDemoMints(storage: Pick<Storage, 'getItem'>, owner: Address): ReadonlySet<Address> {
  try {
    const saved: unknown = JSON.parse(storage.getItem(demoKey(owner)) ?? '[]')
    return new Set(Array.isArray(saved) ? saved.filter(value => typeof value === 'string' && isAddress(value)) : [])
  } catch {
    return new Set()
  }
}

export function writeDemoMints(storage: Pick<Storage, 'setItem' | 'removeItem'>, owner: Address, mints: ReadonlySet<Address>) {
  if (mints.size === 0) storage.removeItem(demoKey(owner))
  else storage.setItem(demoKey(owner), JSON.stringify([...mints]))
}

export function readWalletActivityReset(storage: Pick<Storage, 'getItem'>, owner: Address): number | undefined {
  try {
    const saved = Number(storage.getItem(walletResetKey(owner)))
    if (Number.isSafeInteger(saved) && saved > 0) return saved
  } catch {
    return undefined
  }
}

export function writeWalletActivityReset(storage: Pick<Storage, 'setItem'>, owner: Address, resetTime: number) {
  storage.setItem(walletResetKey(owner), String(resetTime))
}
