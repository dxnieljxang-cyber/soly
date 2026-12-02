import { parseCreateAccountInstruction } from '@solana-program/system'
import {
  AccountState, AuthorityType, TOKEN_PROGRAM_ADDRESS, getMintEncoder, getTokenEncoder,
  parseCreateAssociatedTokenIdempotentInstruction, parseInitializeMint2Instruction,
  parseMintToCheckedInstruction, parseSetAuthorityInstruction,
} from '@solana-program/token'
import {
  blockhash, generateKeyPairSigner, getBase64Decoder, getBase64Encoder, getTransactionDecoder,
  type Base64EncodedDataResponse,
} from '@solana/kit'
import { expect, test, vi } from 'vitest'
import { DEVNET_GENESIS_HASH, type DevnetRpc } from '../blockchain/network'
import { walletWriteLock } from '../blockchain/transaction'
import { TOKEN_DECIMALS, TOKEN_SUPPLY, deployToken, quoteDeployment, validateTokenDraft, verifyMintAccounts } from './token'

async function fixture() {
  const [owner, execution, treasury] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner(), generateKeyPairSigner()])
  const account = { owner: owner.address, execution: { signer: execution, seed: '' }, treasury: { signer: treasury, seed: '' } }
  const response = <T>(value: T) => ({ send: async () => value })
  const encoded = (data: Parameters<ReturnType<typeof getBase64Decoder>['decode']>[0]) => ({
    owner: TOKEN_PROGRAM_ADDRESS,
    data: [getBase64Decoder().decode(data), 'base64'] as Base64EncodedDataResponse,
  })
  const sendTransaction = vi.fn((_wire: string) => ({
    send: async () => { throw new Error('Response timed out after transmission') },
  }))
  const conditions = { balance: 100_000_000n, height: 90n }
  const rpc = {
    getGenesisHash: () => response(DEVNET_GENESIS_HASH),
    getMinimumBalanceForRentExemption: (size: bigint) => response(size === 0n ? 890_880n : 2_000_000n),
    getLatestBlockhash: () => response({ value: { blockhash: blockhash('11111111111111111111111111111111'), lastValidBlockHeight: 100n } }),
    getFeeForMessage: () => response({ value: 10_000n }),
    getBlockHeight: () => response(conditions.height),
    getBalance: () => response({ value: conditions.balance }),
    sendTransaction,
    getSignatureStatuses: () => response({ value: [{ confirmationStatus: 'finalized', err: null }] }),
    getTransaction: () => response({ slot: 90n, meta: { err: null, fee: 10_000n } }),
    getMultipleAccounts: () => response({ value: accounts }),
  } as unknown as DevnetRpc
  const quote = await quoteDeployment(rpc, account, validateTokenDraft('Campus Demo', 'camp', '5'))
  const mint = {
    mintAuthority: null, supply: TOKEN_SUPPLY, decimals: TOKEN_DECIMALS, isInitialized: true, freezeAuthority: null,
  }
  const creator = {
    mint: quote.plan.mint, owner: execution.address, amount: quote.plan.creatorAmount, delegate: null,
    state: AccountState.Initialized, isNative: null, delegatedAmount: 0n, closeAuthority: null,
  }
  const accounts = [
    encoded(getMintEncoder().encode(mint)),
    encoded(getTokenEncoder().encode(creator)),
    encoded(getTokenEncoder().encode({ ...creator, owner: treasury.address, amount: quote.plan.treasuryAmount })),
  ]
  let activeLock: string | undefined
  const locks = {
    async request(name: string, _options: LockOptions, callback: LockGrantedCallback<unknown>) {
      if (activeLock === name) return callback(null)
      activeLock = name
      try {
        return await callback({ name, mode: 'exclusive' })
      } finally {
        activeLock = undefined
      }
    },
  } as LockManager
  return { rpc, locks, quote, account, conditions, accounts, encoded, mint, creator, sendTransaction }
}

test('token draft normalizes local metadata and splits one billion tokens exactly', () => {
  const draft = validateTokenDraft(' Campus ', 'camp', '5.13')
  expect(draft).toMatchObject({ name: 'Campus', ticker: 'CAMP', creatorAmount: 51_300_000_000_000n })
  expect(draft.creatorAmount + draft.treasuryAmount).toBe(1_000_000_000_000_000n)
  expect(() => validateTokenDraft(' ', 'CAMP', '5')).toThrow('token name')
  expect(() => validateTokenDraft('Campus', '#camp', '5')).toThrow('ticker')
  for (const percent of ['0', '100', '-1', '5.123', '101']) {
    expect(() => validateTokenDraft('Campus', 'CAMP', percent)).toThrow('allocation')
  }
})

test('deployment builds an atomic standard SPL mint and revokes mint authority last', async () => {
  const { quote, account } = await fixture()
  const { instructions, mint, creatorToken, treasuryToken } = quote.plan
  const [create, initialize, creatorAta, treasuryAta, creatorMint, treasuryMint, revoke] = instructions
  expect(instructions).toHaveLength(7)
  expect(parseCreateAccountInstruction(create).data).toMatchObject({ space: 82n, programAddress: TOKEN_PROGRAM_ADDRESS })
  expect(parseInitializeMint2Instruction(initialize).data).toMatchObject({
    decimals: 6, mintAuthority: account.execution.signer.address, freezeAuthority: { __option: 'None' },
  })
  expect(parseCreateAssociatedTokenIdempotentInstruction(creatorAta).accounts.ata.address).toBe(creatorToken)
  expect(parseCreateAssociatedTokenIdempotentInstruction(treasuryAta).accounts.ata.address).toBe(treasuryToken)
  const creator = parseMintToCheckedInstruction(creatorMint)
  expect(creator.accounts.mint.address).toBe(mint)
  expect(creator.accounts.token.address).toBe(creatorToken)
  expect(creator.data.amount).toBe(50_000_000_000_000n)
  expect(parseMintToCheckedInstruction(treasuryMint).data.amount).toBe(950_000_000_000_000n)
  expect(parseSetAuthorityInstruction(revoke).data).toMatchObject({
    authorityType: AuthorityType.MintTokens, newAuthority: { __option: 'None' },
  })
})

test('deployment validates supply, revoked authorities and the actual SPL account owners and balances', async () => {
  const { quote, accounts, mint, creator, encoded } = await fixture()
  expect(verifyMintAccounts(quote.plan, accounts)).toBe(true)
  expect(verifyMintAccounts(quote.plan, [encoded(getMintEncoder().encode({ ...mint, supply: 1n })), accounts[1], accounts[2]])).toBe(false)
  expect(verifyMintAccounts(quote.plan, [encoded(getMintEncoder().encode({ ...mint, freezeAuthority: creator.owner })), accounts[1], accounts[2]])).toBe(false)
  expect(verifyMintAccounts(quote.plan, [accounts[0], accounts[2], accounts[1]])).toBe(false)
  expect(verifyMintAccounts(quote.plan, [accounts[0], encoded(getTokenEncoder().encode({ ...creator, amount: 1n })), accounts[2]])).toBe(false)
})

test('deployment signs with the execution and mint keys, submits once and verifies the finalized receipt', async () => {
  const service = await fixture()
  const onPending = vi.fn()
  const request = { ...service, onPending, requireCurrent: () => {} }
  const first = deployToken(request)
  await expect(deployToken(request)).rejects.toThrow('already pending')
  const receipt = await first
  expect(service.sendTransaction).toHaveBeenCalledTimes(1)
  expect(onPending).toHaveBeenCalledExactlyOnceWith(receipt.signature)
  expect(receipt).toMatchObject({ mint: service.quote.plan.mint, fee: '10000', image: 'placeholder' })
  const wire = service.sendTransaction.mock.calls[0][0]
  const bytes = getBase64Encoder().encode(wire)
  const signed = getTransactionDecoder().decode(bytes)
  expect(Object.keys(signed.signatures)).toEqual([service.quote.plan.execution, receipt.mint])
  expect(bytes.length).toBeLessThanOrEqual(1232)
})

test('deployment blocks an expired quote, insufficient funds and a competing wallet operation before sending', async () => {
  const service = await fixture()
  const request = { ...service, requireCurrent: () => {}, onPending: vi.fn() }
  service.conditions.height = 101n
  await expect(deployToken(request)).rejects.toThrow('expired')
  service.conditions.height = 90n
  service.conditions.balance = 0n
  await expect(deployToken(request)).rejects.toThrow('execution wallet needs')
  await service.locks.request(walletWriteLock(service.quote.plan.execution), { ifAvailable: true }, async () => {
    await expect(deployToken(request)).rejects.toThrow('already pending')
  })
  expect(service.sendTransaction).not.toHaveBeenCalled()
})
