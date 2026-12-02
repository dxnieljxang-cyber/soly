import { blockhash, generateKeyPairSigner, type Signature } from '@solana/kit'
import { expect, test, vi } from 'vitest'
import { DEVNET_GENESIS_HASH, type DevnetRpc } from '../blockchain/network'
import { checkTransaction } from '../blockchain/transaction'
import { withdraw } from './withdrawal'

async function withdrawalFixture() {
  const execution = await generateKeyPairSigner()
  const treasury = await generateKeyPairSigner()
  const destination = (await generateKeyPairSigner()).address
  const account = { owner: execution.address, execution: { signer: execution, seed: '' }, treasury: { signer: treasury, seed: '' } }
  const response = <T>(value: T) => ({ send: async () => value })
  const send = vi.fn(async () => { throw new Error('RPC timed out after broadcast') })
  const getSignatureStatuses = vi.fn(() => response({ value: [{ confirmationStatus: 'confirmed', err: null }] }))
  const rpc = {
    getGenesisHash: () => response(DEVNET_GENESIS_HASH),
    getBalance: () => response({ value: 100_000_000n }),
    getAccountInfo: () => response({ value: null }),
    getMinimumBalanceForRentExemption: () => response(890_880n),
    getLatestBlockhash: () => response({ value: { blockhash: blockhash('11111111111111111111111111111111'), lastValidBlockHeight: 100n } }),
    getFeeForMessage: () => response({ value: 5000n }),
    sendTransaction: () => ({ send }),
    getBlockHeight: () => response(90n),
    getSignatureStatuses,
    getTransaction: () => response({
      slot: 80n, blockTime: 1n,
      meta: { err: null, fee: 5000n, preBalances: [100_000_000n, 0n], postBalances: [89_995_000n, 10_000_000n] },
      transaction: { message: { accountKeys: [{ pubkey: execution.address }, { pubkey: destination }] } },
    }),
  } as unknown as DevnetRpc
  let locked = false
  const locks = {
    async request(_name: string, _options: LockOptions, callback: LockGrantedCallback<unknown>) {
      if (locked) return callback(null)
      locked = true
      try {
        return await callback({} as Lock)
      } finally {
        locked = false
      }
    },
  } as LockManager
  return { rpc, locks, account, destination, send, getSignatureStatuses }
}

test('withdrawal sends only once, reconciles a timeout and records the confirmed net change and fee', async () => {
  const fixture = await withdrawalFixture()
  const onPending = vi.fn()
  const request = { ...fixture, amount: '0.01', requireCurrent: () => {}, onPending }
  const first = withdraw(request)
  await expect(withdraw(request)).rejects.toThrow('already pending')
  const record = await first
  expect(fixture.send).toHaveBeenCalledTimes(1)
  expect(onPending).toHaveBeenCalledExactlyOnceWith(record.signature)
  expect(fixture.getSignatureStatuses).toHaveBeenCalledWith([record.signature], { searchTransactionHistory: true })
  expect(record.change).toBe('-10005000')
  expect(record.fee).toBe('5000')
})

test('withdrawal cannot broadcast after switching accounts during preparation', async () => {
  const fixture = await withdrawalFixture()
  const requireCurrent = vi.fn()
    .mockImplementationOnce(() => {})
    .mockImplementationOnce(() => { throw new Error('Account changed') })
  await expect(withdraw({ ...fixture, amount: '0.01', requireCurrent, onPending: vi.fn() })).rejects.toThrow('Account changed')
  expect(fixture.send).not.toHaveBeenCalled()
})

test('confirmation distinguishes pending, failed, expired and confirmed outcomes', async () => {
  const check = (height: bigint, status: unknown) => checkTransaction({
    getBlockHeight: () => ({ send: async () => height }),
    getSignatureStatuses: () => ({ send: async () => ({ value: [status] }) }),
  } as unknown as Parameters<typeof checkTransaction>[0], 'test' as Signature, 100n)
  await expect(check(100n, null)).resolves.toBe('pending')
  await expect(check(101n, { confirmationStatus: 'processed', err: null })).resolves.toBe('pending')
  await expect(check(101n, null)).resolves.toBe('expired')
  await expect(check(90n, { confirmationStatus: 'confirmed', err: {} })).resolves.toBe('failed')
  await expect(check(101n, { confirmationStatus: 'finalized', err: null })).resolves.toBe('confirmed')
})
