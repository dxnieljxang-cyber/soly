import { address, getPublicKeyFromAddress, type Address } from '@solana/kit'
import { WalletError } from '../blockchain/network'

type PhantomKey = { toString(): string }
type PhantomEvent = 'accountChanged' | 'disconnect'

export interface PhantomProvider {
  isPhantom: boolean
  publicKey: PhantomKey | null
  connect(): Promise<{ publicKey: PhantomKey }>
  signMessage(message: Uint8Array, display: 'utf8'): Promise<{ publicKey: PhantomKey; signature: Uint8Array }>
  disconnect(): Promise<void>
  on(event: PhantomEvent, listener: () => void): void
  off(event: PhantomEvent, listener: () => void): void
}

export function getPhantom() {
  const provider = (window as Window & { phantom?: { solana?: PhantomProvider } }).phantom?.solana
  return provider?.isPhantom ? provider : undefined
}

export function requireCurrentAccount(provider: PhantomProvider, owner: Address) {
  if (provider.publicKey?.toString() !== owner) {
    throw new WalletError('The Phantom account changed. Sign in again.')
  }
}

export async function authenticatePhantom(provider: PhantomProvider, origin: string): Promise<Address> {
  const connection = await provider.connect()
  const owner = address(connection.publicKey.toString())
  requireCurrentAccount(provider, owner)

  const issued = Date.now()
  const message = new TextEncoder().encode([
    'Sign in to Soly for this browser session on Solana devnet.',
    `Site: ${origin}`,
    `Wallet: ${owner}`,
    `Nonce: ${crypto.randomUUID()}`,
    `Issued at: ${new Date(issued).toISOString()}`,
  ].join('\n'))

  // Keep the verification copy local even if the injected provider mutates its input.
  const answer = await provider.signMessage(message.slice(), 'utf8')
  requireCurrentAccount(provider, owner)
  const verificationKey = await getPublicKeyFromAddress(owner)
  if (Date.now() - issued > 5 * 60_000 || answer.publicKey.toString() !== owner ||
      !await crypto.subtle.verify('Ed25519', verificationKey, Uint8Array.from(answer.signature), message)) {
    throw new WalletError('Phantom sign-in could not be verified. Try signing in again.')
  }
  requireCurrentAccount(provider, owner)
  return owner
}
