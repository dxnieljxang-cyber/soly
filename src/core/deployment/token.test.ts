import {
  getMetadataEncoder, MPL_TOKEN_METADATA_PROGRAM_ADDRESS, parseCreateV1Instruction, TokenStandard,
} from '@metaplex-foundation/mpl-token-metadata-kit'
import { parseCreateAccountInstruction } from '@solana-program/system'
import {
  AccountState, AuthorityType, TOKEN_PROGRAM_ADDRESS, getMintEncoder, getTokenEncoder,
  parseCreateAssociatedTokenIdempotentInstruction, parseInitializeMint2Instruction,
  parseMintToCheckedInstruction, parseSetAuthorityInstruction,
} from '@solana-program/token'
import {
  blockhash, generateKeyPairSigner, getBase64Decoder, getBase64Encoder, getTransactionDecoder,
  type Address, type Base64EncodedDataResponse,
} from '@solana/kit'
import { expect, test, vi } from 'vitest'
import { DEVNET_GENESIS_HASH, type DevnetRpc } from '../blockchain/network'
import { walletWriteLock } from '../blockchain/transaction'
import { METADATA_ACCOUNT_SIZE, METADATA_CREATE_FEE } from './metadata'
import { TOKEN_DECIMALS, TOKEN_SUPPLY, deployToken, quoteDeployment, validateTokenDraft, verifyMintAccounts } from './token'

async function fixture() {
  const [owner, execution, treasury] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner(), generateKeyPairSigner()])
  const account = { owner: owner.address, execution: { signer: execution, seed: '' }, treasury: { signer: treasury, seed: '' } }
  const response = <T>(value: T) => ({ send: async () => value })
  const encoded = (data: Parameters<ReturnType<typeof getBase64Decoder>['decode']>[0], owner: Address = TOKEN_PROGRAM_ADDRESS) => ({
    owner,
    data: [getBase64Decoder().decode(data), 'base64'] as Base64EncodedDataResponse,
  })
  const sendTransaction = vi.fn((_wire: string) => ({
    send: async () => { throw new Error('Response timed out after transmission') },
  }))
  const conditions = { balance: 100_000_000n, height: 90n }
  const rpc = {
    getGenesisHash: () => response(DEVNET_GENESIS_HASH),
    getMinimumBalanceForRentExemption: (size: bigint) => response(
      size === 0n ? 890_880n : size === METADATA_ACCOUNT_SIZE ? 4_000_000n : 2_000_000n,
    ),
    getLatestBlockhash: () => response({ value: { blockhash: blockhash('11111111111111111111111111111111'), lastValidBlockHeight: 100n } }),
    getFeeForMessage: () => response({ value: 10_000n }),
    getBlockHeight: () => response(conditions.height),
    getBalance: () => response({ value: conditions.balance }),
    sendTransaction,
    getSignatureStatuses: () => response({ value: [{ confirmationStatus: 'finalized', err: null }] }),
    getTransaction: () => response({
      slot: 90n, meta: { err: null, fee: 10_000n, preBalances: [100_000_000n], postBalances: [79_990_000n] },
    }),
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
  const metadata = {
    mint: quote.plan.mint, updateAuthority: execution.address, name: 'Campus Demo\0', symbol: 'CAMP\0', uri: '\0',
    sellerFeeBasisPoints: 0, isMutable: false, creators: null, primarySaleHappened: false, editionNonce: null,
    tokenStandard: TokenStandard.Fungible, collection: null, uses: null, collectionDetails: null, programmableConfig: null,
  }
  const encodeMetadata = (value = metadata) => encoded(getMetadataEncoder().encode(value), MPL_TOKEN_METADATA_PROGRAM_ADDRESS)
  const accounts = [
    encoded(getMintEncoder().encode(mint)),
    encoded(getTokenEncoder().encode(creator)),
    encoded(getTokenEncoder().encode({ ...creator, owner: treasury.address, amount: quote.plan.treasuryAmount })),
    encodeMetadata(),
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
  return { rpc, locks, quote, account, conditions, accounts, encoded, mint, creator, metadata, encodeMetadata, sendTransaction }
}

test('token draft normalizes on-chain identity, validates UTF-8 length and splits supply exactly', () => {
  const draft = validateTokenDraft(' Campus ', 'camp', '5.13')
  expect(draft).toMatchObject({ name: 'Campus', ticker: 'CAMP', creatorAmount: 51_300_000_000_000n })
  expect(draft.creatorAmount + draft.treasuryAmount).toBe(1_000_000_000_000_000n)
  expect(() => validateTokenDraft(' ', 'CAMP', '5')).toThrow('token name')
  expect(() => validateTokenDraft('Campus\0', 'CAMP', '5')).toThrow('token name')
  expect(() => validateTokenDraft('Campus\uD800', 'CAMP', '5')).toThrow('token name')
  expect(validateTokenDraft('Campus 🌱', 'CAMP', '5').name).toBe('Campus 🌱')
  expect(validateTokenDraft('é'.repeat(16), 'CAMP', '5').name).toHaveLength(16)
  expect(() => validateTokenDraft('é'.repeat(17), 'CAMP', '5')).toThrow('32 bytes')
  expect(() => validateTokenDraft('Campus', '#camp', '5')).toThrow('ticker')
  for (const percent of ['0', '100', '-1', '5.123', '101']) {
    expect(() => validateTokenDraft('Campus', 'CAMP', percent)).toThrow('allocation')
  }
})

test('deployment creates name and ticker metadata atomically before revoking mint authority', async () => {
  const { quote, account } = await fixture()
  const { instructions, mint, creatorToken, treasuryToken } = quote.plan
  const [create, initialize, creatorAta, treasuryAta, creatorMint, treasuryMint, writeMetadata, revoke] = instructions
  expect(instructions).toHaveLength(8)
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
  expect(writeMetadata.programAddress).toBe(MPL_TOKEN_METADATA_PROGRAM_ADDRESS)
  const metadata = parseCreateV1Instruction(writeMetadata)
  expect(metadata.accounts.metadata.address).toBe(quote.plan.metadata)
  expect(metadata.accounts.mint.address).toBe(mint)
  expect(metadata.data).toMatchObject({
    name: 'Campus Demo', symbol: 'CAMP', uri: '', isMutable: false, tokenStandard: TokenStandard.Fungible,
    sellerFeeBasisPoints: 0, creators: { __option: 'None' },
  })
  expect(parseSetAuthorityInstruction(revoke).data).toMatchObject({
    authorityType: AuthorityType.MintTokens, newAuthority: { __option: 'None' },
  })
})

test('deployment verifies supply, authorities, both allocations and on-chain identity', async () => {
  const { quote, accounts, mint, creator, encoded, metadata, encodeMetadata } = await fixture()
  expect(verifyMintAccounts(quote.plan, accounts)).toBe(true)
  expect(verifyMintAccounts(quote.plan, [encoded(getMintEncoder().encode({ ...mint, supply: 1n })), ...accounts.slice(1)])).toBe(false)
  expect(verifyMintAccounts(quote.plan, [encoded(getMintEncoder().encode({ ...mint, freezeAuthority: creator.owner })), ...accounts.slice(1)])).toBe(false)
  expect(verifyMintAccounts(quote.plan, [accounts[0], accounts[2], accounts[1], accounts[3]])).toBe(false)
  expect(verifyMintAccounts(quote.plan, [accounts[0], encoded(getTokenEncoder().encode({ ...creator, amount: 1n })), ...accounts.slice(2)])).toBe(false)
  expect(verifyMintAccounts(quote.plan, [...accounts.slice(0, 3), encodeMetadata({ ...metadata, symbol: 'OTHER' })])).toBe(false)
  expect(verifyMintAccounts(quote.plan, [...accounts.slice(0, 3), encodeMetadata({ ...metadata, isMutable: true })])).toBe(false)
  expect(verifyMintAccounts(quote.plan, accounts.slice(0, 3))).toBe(false)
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
  expect(receipt).toMatchObject({
    mint: service.quote.plan.mint, metadata: service.quote.plan.metadata, fee: '10000', totalCost: '20010000', image: 'placeholder',
  })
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
  expect(service.quote).toMatchObject({
    accountFunding: 10_000_000n, metadataFee: METADATA_CREATE_FEE, fee: 10_000n, totalCost: 20_010_000n,
  })
  service.conditions.balance = service.quote.totalCost - 1n
  await expect(deployToken(request)).rejects.toThrow('execution wallet needs')
  await service.locks.request(walletWriteLock(service.quote.plan.execution), { ifAvailable: true }, async () => {
    await expect(deployToken(request)).rejects.toThrow('already pending')
  })
  expect(service.sendTransaction).not.toHaveBeenCalled()
})
