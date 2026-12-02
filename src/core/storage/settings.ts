import type { Address } from '@solana/kit'
import { DEFAULT_CREATOR_PERCENT, parseCreatorAllocation } from '../deployment/token'
import { WalletError } from '../blockchain/network'
import { DEFAULT_TREND_FILTERS, type TrendFilters } from '../trends/monitor'

const creatorAllocationKey = (owner: Address) => `soly:devnet:v1:${owner}:creator-allocation`
const monitorSettingsKey = (owner: Address) => `soly:devnet:v1:${owner}:monitor-settings`

interface MonitorSettings {
  filters: TrendFilters
  monitoring: boolean
}

const defaultMonitorSettings: MonitorSettings = { filters: DEFAULT_TREND_FILTERS, monitoring: true }

function validMonitorSettings(value: unknown): value is MonitorSettings {
  if (typeof value !== 'object' || value === null) return false
  const { filters, monitoring } = value as Partial<MonitorSettings>
  if (typeof monitoring !== 'boolean' || !filters || typeof filters !== 'object') return false
  const { minTweets, keywords, minGrowth, ageMinutes } = filters
  return (minTweets === null || (Number.isSafeInteger(minTweets) && minTweets >= 0)) &&
    typeof keywords === 'string' &&
    (minGrowth === null || (Number.isFinite(minGrowth) && minGrowth >= -100)) &&
    (ageMinutes === null || [60, 1440, 10_080].includes(ageMinutes))
}

export function readMonitorSettings(storage: Pick<Storage, 'getItem'>, owner: Address): MonitorSettings {
  try {
    const value: unknown = JSON.parse(storage.getItem(monitorSettingsKey(owner)) ?? 'null')
    return validMonitorSettings(value) ? value : defaultMonitorSettings
  } catch {
    return defaultMonitorSettings
  }
}

export function saveMonitorSettings(storage: Pick<Storage, 'setItem'>, owner: Address, settings: MonitorSettings) {
  if (!validMonitorSettings(settings)) throw new WalletError('Enter valid Monitor filter values before saving.')
  storage.setItem(monitorSettingsKey(owner), JSON.stringify(settings))
}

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
