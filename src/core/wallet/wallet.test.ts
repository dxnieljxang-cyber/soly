import { createKeyPairSignerFromBytes, generateKeyPairSigner, getBase58Decoder, signBytes, type Address, type Signature } from '@solana/kit'
import { expect, test, vi } from 'vitest'
import { assertDevnet, DEVNET_GENESIS_HASH, type DevnetRpc } from '../blockchain/network'
import { exportWallet, loadOrCreateAccount, readHistory, saveHistory } from '../storage/account'
import { readCreatorPercent, saveCreatorPercent } from '../storage/settings'
import { readRecentActivity } from './activity'
import { formatSol, parseSol } from './amount'
import { authenticatePhantom, type PhantomProvider } from './phantom'
import { parseDestination, validateWithdrawalFunds } from './withdrawal'

function storageFixture(): Storage {
  const entries = new Map<string, string>()
  return {
    get length() { return entries.size },
    clear: () => entries.clear(),
    getItem: key => entries.get(key) ?? null,
    key: index => [...entries.keys()][index] ?? null,
    removeItem: key => { entries.delete(key) },
    setItem: (key, value) => { entries.set(key, value) },
  }
}

const locks = {
  request: (_name: string, callback: LockGrantedCallback<unknown>) => callback({} as Lock),
} as LockManager

function phantomFixture(owner: Address, signMessage: PhantomProvider['signMessage']): PhantomProvider {
  return {
    isPhantom: true, publicKey: owner,
    connect: async () => ({ publicKey: owner }),
    disconnect: async () => {},
    signMessage, on: () => {}, off: () => {},
  }
}

test('accepts the verified devnet genesis hash and rejects a different cluster', async () => {
  const rpc = (hash: string) => ({ getGenesisHash: () => ({ send: async () => hash }) })
  await expect(assertDevnet(rpc(DEVNET_GENESIS_HASH) as Parameters<typeof assertDevnet>[0])).resolves.toBeUndefined()
  await expect(assertDevnet(rpc('different cluster') as Parameters<typeof assertDevnet>[0])).rejects.toThrow('RPC network')
})

test('Phantom sign-in verifies the signed challenge and rejects replay', async () => {
  const signer = await generateKeyPairSigner()
  const signMessage = vi.fn(async (message: Uint8Array) => ({
    publicKey: signer.address,
    signature: Uint8Array.from(await signBytes(signer.keyPair.privateKey, message)),
  }))
  const provider = phantomFixture(signer.address, signMessage)
  const origin = 'http://127.0.0.1:5173'
  await expect(authenticatePhantom(provider, origin)).resolves.toBe(signer.address)
  const signed = await signMessage.mock.results[0].value
  signMessage.mockResolvedValueOnce(signed)
  await expect(authenticatePhantom(provider, origin)).rejects.toThrow('could not be verified')
  expect(new TextDecoder().decode(signMessage.mock.calls[0][0])).toContain(origin)
})

test('Phantom sign-in rejects an account change during approval', async () => {
  const first = await generateKeyPairSigner()
  const second = await generateKeyPairSigner()
  const provider = phantomFixture(first.address, async message => {
    provider.publicKey = second.address
    return { publicKey: first.address, signature: Uint8Array.from(await signBytes(first.keyPair.privateKey, message)) }
  })
  await expect(authenticatePhantom(provider, 'http://127.0.0.1:5173')).rejects.toThrow('account changed')
})

test('wallets and confirmed history persist separately for each Phantom account', async () => {
  const storage = storageFixture()
  const first = await generateKeyPairSigner()
  const second = await generateKeyPairSigner()
  const a = await loadOrCreateAccount(storage, locks, first.address)
  const b = await loadOrCreateAccount(storage, locks, second.address)
  const reopened = await loadOrCreateAccount(storage, locks, first.address)

  expect(new Set([a.execution, a.treasury, b.execution, b.treasury].map(wallet => wallet.signer.address)).size).toBe(4)
  expect(reopened.execution.signer.address).toBe(a.execution.signer.address)
  expect(reopened.treasury.signer.address).toBe(a.treasury.signer.address)
  const exported = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(exportWallet(a.execution))))
  expect(exported.address).toBe(a.execution.signer.address)

  const signature = getBase58Decoder().decode(await signBytes(first.keyPair.privateKey, new Uint8Array([1])))
  const record = { signature, wallet: a.execution.signer.address, slot: '8', blockTime: null, change: '1000', fee: '0' }
  await saveHistory(storage, locks, a, [record, record])
  expect(readHistory(storage, reopened)).toEqual([record])
  expect(readHistory(storage, b)).toEqual([])
})

test('wallet refresh returns available confirmations and retries a missing transaction', async () => {
  const storage = storageFixture()
  const owner = await generateKeyPairSigner()
  const account = await loadOrCreateAccount(storage, locks, owner.address)
  const execution = account.execution.signer.address
  const treasury = account.treasury.signer.address
  const signatures = await Promise.all([1, 2].map(async value =>
    getBase58Decoder().decode(await signBytes(owner.keyPair.privateKey, Uint8Array.of(value))) as Signature,
  ))
  const [later, available] = signatures
  let detailAvailable = false
  const getTransaction = vi.fn((signature: Signature) => ({
    send: async () => {
      if (signature === later && !detailAvailable) throw new Error('Devnet RPC temporarily unavailable')
      return {
        slot: signature === later ? 81n : 80n,
        blockTime: 1n,
        meta: { err: null, fee: 5000n, preBalances: [50_000n, 0n], postBalances: [35_000n, 10_000n] },
        transaction: { message: { accountKeys: [{ pubkey: owner.address }, { pubkey: signature === later ? execution : treasury }] } },
      }
    },
  }))
  const rpc = {
    getGenesisHash: () => ({ send: async () => DEVNET_GENESIS_HASH }),
    getSignaturesForAddress: (wallet: Address) => ({
      send: async () => [{ signature: wallet === execution ? later : available, err: null }],
    }),
    getTransaction,
  } as unknown as DevnetRpc

  const first = await readRecentActivity(rpc, account, [], () => {})
  expect(first.incomplete).toBe(true)
  expect(first.additions).toEqual([expect.objectContaining({ signature: available, wallet: treasury, change: '10000' })])
  await saveHistory(storage, locks, account, first.additions)

  detailAvailable = true
  const second = await readRecentActivity(rpc, account, readHistory(storage, account), () => {})
  expect(second.incomplete).toBe(false)
  expect(second.additions).toEqual([expect.objectContaining({ signature: later, wallet: execution, change: '10000' })])
  const merged = await saveHistory(storage, locks, account, second.additions)
  expect(merged.map(record => record.signature)).toEqual([later, available])
  expect(getTransaction.mock.calls.map(([signature]) => signature)).toEqual([later, available, later])
})

test('creator allocation defaults to five percent and saves independently per account', async () => {
  const storage = storageFixture()
  const first = (await generateKeyPairSigner()).address
  const second = (await generateKeyPairSigner()).address
  expect(readCreatorPercent(storage, first)).toBe('5')
  expect(saveCreatorPercent(storage, first, ' 7.5 ')).toBe('7.5')
  expect(() => saveCreatorPercent(storage, first, '100')).toThrow('allocation')
  expect(readCreatorPercent(storage, first)).toBe('7.5')
  expect(readCreatorPercent(storage, second)).toBe('5')
})

test('invalid stored keys fail closed before creating replacement funding addresses', async () => {
  const storage = storageFixture()
  const owner = (await generateKeyPairSigner()).address
  storage.setItem(`soly:devnet:v1:${owner}:wallets`, '{}')
  await expect(loadOrCreateAccount(storage, locks, owner)).rejects.toThrow('local wallet storage')
  expect(storage.getItem(`soly:devnet:v1:${owner}:wallets`)).toBe('{}')
})

test('SOL amounts are converted exactly and validate fees and rent thresholds', () => {
  expect(parseSol('1.000000001')).toBe(1_000_000_001n)
  expect(parseSol('.01')).toBe(10_000_000n)
  expect(parseSol(' 0.01 SOL ')).toBe(10_000_000n)
  expect(formatSol(-1n)).toBe('-0.000000001')
  for (const invalid of ['', '.', '0', '-1', '1e-3', '0,01', '0.0000000001', '18446744073.709551616']) {
    expect(() => parseSol(invalid)).toThrow()
  }
  expect(() => validateWithdrawalFunds(0n, 1000n, 10n, 100n, 0n)).toThrow('Insufficient')
  expect(() => validateWithdrawalFunds(1000n, 50n, 10n, 100n, 0n)).toThrow('destination')
  expect(() => validateWithdrawalFunds(1000n, 980n, 10n, 100n, 0n)).toThrow('Leave at least')
  expect(() => validateWithdrawalFunds(1000n, 990n, 10n, 100n, 0n)).not.toThrow()
})

test('withdrawal validates the destination address', async () => {
  const source = (await generateKeyPairSigner()).address
  const target = (await generateKeyPairSigner()).address
  expect(parseDestination(target, source)).toBe(target)
  expect(() => parseDestination(source, source)).toThrow('different Solana wallet')
  expect(() => parseDestination('invalid', source)).toThrow('different Solana wallet')
})
