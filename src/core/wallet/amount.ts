import { WalletError } from '../blockchain/network'

const LAMPORTS_PER_SOL = 1_000_000_000n
const U64_MAX = (1n << 64n) - 1n

export function parseSol(input: string) {
  const value = input.trim().replace(/\s+SOL$/i, '')
  const match = /^(\d{1,20})?(?:\.(\d{1,9}))?$/.exec(value)
  if (!match || (!match[1] && !match[2])) {
    throw new WalletError('Enter an amount like 0.01. Use a decimal point and up to nine decimal places.')
  }
  const amount = BigInt(match[1] ?? '0') * LAMPORTS_PER_SOL + BigInt((match[2] ?? '').padEnd(9, '0'))
  if (amount <= 0n || amount > U64_MAX) throw new WalletError('Enter a positive SOL amount within the supported range.')
  return amount
}

export function formatSol(lamports: bigint) {
  const absolute = lamports < 0n ? -lamports : lamports
  const fraction = (absolute % LAMPORTS_PER_SOL).toString().padStart(9, '0').replace(/0+$/, '')
  return `${lamports < 0n ? '-' : ''}${absolute / LAMPORTS_PER_SOL}${fraction ? `.${fraction}` : ''}`
}
