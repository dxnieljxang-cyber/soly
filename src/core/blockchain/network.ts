import { createSolanaRpc } from '@solana/kit'

export const DEVNET_RPC_URL = 'https://api.devnet.solana.com'
export const DEVNET_GENESIS_HASH = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'

export const devnetRpc = createSolanaRpc(DEVNET_RPC_URL)
export type DevnetRpc = typeof devnetRpc

export function rpcOptions() {
  return { abortSignal: AbortSignal.timeout(10_000) }
}

export class WalletError extends Error {}

export async function assertDevnet(rpc: Pick<DevnetRpc, 'getGenesisHash'>) {
  const genesisHash = await rpc.getGenesisHash().send(rpcOptions())
  if (genesisHash !== DEVNET_GENESIS_HASH) {
    throw new WalletError('The RPC network could not be verified as Solana devnet.')
  }
}

export function devnetExplorer(kind: 'address' | 'tx', value: string) {
  return `https://explorer.solana.com/${kind}/${encodeURIComponent(value)}?cluster=devnet`
}
