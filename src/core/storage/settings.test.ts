import { address } from '@solana/kit'
import { expect, test } from 'vitest'
import { DEFAULT_TREND_FILTERS } from '../trends/monitor'
import { readMonitorSettings, saveMonitorSettings } from './settings'

test('saved monitoring controls and filters are isolated by Phantom account', () => {
  const records = new Map<string, string>()
  const storage = {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => { records.set(key, value) },
  }
  const first = address('11111111111111111111111111111111')
  const second = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
  const settings = { filters: { ...DEFAULT_TREND_FILTERS, keywords: 'campus', minTweets: 25, ageMinutes: 60 }, monitoring: false }
  saveMonitorSettings(storage, first, settings)
  expect(readMonitorSettings(storage, first)).toEqual(settings)
  expect(readMonitorSettings(storage, second)).toEqual({ filters: DEFAULT_TREND_FILTERS, monitoring: true })
  expect(() => saveMonitorSettings(storage, first, { ...settings, filters: { ...settings.filters, ageMinutes: -1 } })).toThrow('valid Monitor filter values')
  expect(readMonitorSettings(storage, first)).toEqual(settings)
})
