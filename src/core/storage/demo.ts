import { isAddress, type Address } from '@solana/kit'

const demoKey = (owner: Address) => `soly:devnet:v1:${owner}:demo-mints`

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
