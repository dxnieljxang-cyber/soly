import { address } from '@solana/kit'
import { expect, test } from 'vitest'
import { readDemoMints, readWalletActivityReset, writeDemoMints, writeWalletActivityReset } from './demo'

function tabStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
    removeItem: (key: string) => { data.delete(key) },
  }
}

test('demo mints stay in the current tab and Phantom account until reset', () => {
  const tab = tabStorage()
  const owner = address('11111111111111111111111111111111')
  const mint = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
  const mints = new Set([mint])
  writeDemoMints(tab, owner, mints)
  expect(readDemoMints(tab, owner)).toEqual(mints)
  expect(readDemoMints(tab, mint).size).toBe(0)
  expect(readDemoMints(tabStorage(), owner).size).toBe(0)
  writeDemoMints(tab, owner, new Set())
  expect(readDemoMints(tab, owner).size).toBe(0)
})

test('wallet activity reset time belongs to the current tab and account', () => {
  const tab = tabStorage()
  const owner = address('11111111111111111111111111111111')
  const otherOwner = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
  expect(readWalletActivityReset(tab, owner)).toBeUndefined()
  writeWalletActivityReset(tab, owner, 1_800_000_000)
  expect(readWalletActivityReset(tab, owner)).toBe(1_800_000_000)
  expect(readWalletActivityReset(tab, otherOwner)).toBeUndefined()
  expect(readWalletActivityReset(tabStorage(), owner)).toBeUndefined()
})
