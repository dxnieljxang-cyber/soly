import { address } from '@solana/kit'
import { expect, test } from 'vitest'
import { readDemoMints, writeDemoMints } from './demo'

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
