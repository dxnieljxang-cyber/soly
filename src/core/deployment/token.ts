import { getCreateAccountInstruction } from '@solana-program/system'
import {
  AccountState, AuthorityType, TOKEN_PROGRAM_ADDRESS, findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction, getInitializeMint2Instruction, getMintDecoder,
  getMintSize, getMintToCheckedInstruction, getSetAuthorityInstruction, getTokenDecoder, getTokenSize,
} from '@solana-program/token'
import {
  appendTransactionMessageInstructions, createTransactionMessage, generateKeyPairSigner, getBase64Encoder,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners,
  type Address, type Base64EncodedDataResponse, type KeyPairSigner, type Signature, type Slot,
} from '@solana/kit'
import { assertDevnet, rpcOptions, WalletError, type DevnetRpc } from '../blockchain/network'
import { checkTransaction, quoteFee, submitOnce, waitForRpc, walletWriteLock } from '../blockchain/transaction'
import type { LocalAccount } from '../storage/account'
import { fetchWalletTransaction } from '../wallet/activity'
import { formatSol } from '../wallet/amount'

export const TOKEN_DECIMALS = 6
export const TOKEN_SUPPLY = 1_000_000_000n * 10n ** BigInt(TOKEN_DECIMALS)
export const DEFAULT_CREATOR_PERCENT = '5'

export function parseCreatorAllocation(percentInput: string) {
  const percent = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(percentInput.trim())
  if (!percent) throw new WalletError('Enter a creator allocation percentage with up to two decimal places.')
  const allocation = BigInt(percent[1]) * 100n + BigInt((percent[2] ?? '').padEnd(2, '0'))
  if (allocation <= 0n || allocation >= 10_000n) {
    throw new WalletError('Creator allocation must be above 0% and below 100%.')
  }
  return allocation
}

export function validateTokenDraft(nameInput: string, tickerInput: string, percentInput: string) {
  const name = nameInput.trim()
  const ticker = tickerInput.trim().toUpperCase()
  if (!name || name.length > 32) throw new WalletError('Enter a token name between 1 and 32 characters.')
  if (!/^[A-Z0-9]{1,10}$/.test(ticker)) throw new WalletError('Enter a ticker with 1 to 10 letters or digits.')
  const allocation = parseCreatorAllocation(percentInput)
  const creatorAmount = TOKEN_SUPPLY * allocation / 10_000n
  return { name, ticker, creatorAmount, treasuryAmount: TOKEN_SUPPLY - creatorAmount }
}

type TokenDraft = ReturnType<typeof validateTokenDraft>

export async function buildMintPlan(payer: KeyPairSigner, treasury: Address, newMint: KeyPairSigner, mintRent: bigint, draft: TokenDraft) {
  const mint = newMint.address
  const [[creatorToken], [treasuryToken]] = await Promise.all([
    findAssociatedTokenPda({ owner: payer.address, tokenProgram: TOKEN_PROGRAM_ADDRESS, mint }),
    findAssociatedTokenPda({ owner: treasury, tokenProgram: TOKEN_PROGRAM_ADDRESS, mint }),
  ])
  const instructions = [
    getCreateAccountInstruction({ payer, newAccount: newMint, lamports: mintRent, space: getMintSize(), programAddress: TOKEN_PROGRAM_ADDRESS }),
    getInitializeMint2Instruction({ mint, decimals: TOKEN_DECIMALS, mintAuthority: payer.address, freezeAuthority: null }),
    getCreateAssociatedTokenIdempotentInstruction({ payer, ata: creatorToken, owner: payer.address, mint }),
    getCreateAssociatedTokenIdempotentInstruction({ payer, ata: treasuryToken, owner: treasury, mint }),
    getMintToCheckedInstruction({ mint, token: creatorToken, mintAuthority: payer, amount: draft.creatorAmount, decimals: TOKEN_DECIMALS }),
    getMintToCheckedInstruction({ mint, token: treasuryToken, mintAuthority: payer, amount: draft.treasuryAmount, decimals: TOKEN_DECIMALS }),
    getSetAuthorityInstruction({ owned: mint, owner: payer, authorityType: AuthorityType.MintTokens, newAuthority: null }),
  ] as const
  return { ...draft, mint, execution: payer.address, treasury, creatorToken, treasuryToken, instructions }
}

type MintPlan = Awaited<ReturnType<typeof buildMintPlan>>

export async function quoteDeployment(rpc: DevnetRpc, account: LocalAccount, draft: TokenDraft) {
  await assertDevnet(rpc)
  const payer = account.execution.signer
  const [newMint, mintRent, tokenRent, minimum, latest] = await Promise.all([
    generateKeyPairSigner(),
    rpc.getMinimumBalanceForRentExemption(BigInt(getMintSize()), { commitment: 'confirmed' }).send(rpcOptions()),
    rpc.getMinimumBalanceForRentExemption(BigInt(getTokenSize()), { commitment: 'confirmed' }).send(rpcOptions()),
    rpc.getMinimumBalanceForRentExemption(0n, { commitment: 'confirmed' }).send(rpcOptions()),
    rpc.getLatestBlockhash({ commitment: 'confirmed' }).send(rpcOptions()),
  ])
  const plan = await buildMintPlan(payer, account.treasury.signer.address, newMint, mintRent, draft)
  const message = appendTransactionMessageInstructions(plan.instructions, setTransactionMessageLifetimeUsingBlockhash(
    latest.value, setTransactionMessageFeePayerSigner(payer, createTransactionMessage({ version: 'legacy' })),
  ))
  const fee = await quoteFee(rpc, message)
  if (fee === null) throw new WalletError('Devnet did not return a deployment fee. Review the deployment again.')
  return { plan, message, fee, rent: mintRent + 2n * tokenRent, minimum, lastValidBlockHeight: latest.value.lastValidBlockHeight }
}

export type DeploymentQuote = Awaited<ReturnType<typeof quoteDeployment>>

export interface DeploymentReceipt {
  name: string
  ticker: string
  mint: Address
  creatorToken: Address
  treasuryToken: Address
  creatorAmount: string
  treasuryAmount: string
  signature: Signature
  fee: string
  image: 'placeholder'
}

type MintAccount = { owner: Address; data: Base64EncodedDataResponse } | null

export function verifyMintAccounts(plan: MintPlan, accounts: readonly MintAccount[]) {
  const [mint, creator, treasury] = accounts
  if (mint?.owner !== TOKEN_PROGRAM_ADDRESS || creator?.owner !== TOKEN_PROGRAM_ADDRESS ||
      treasury?.owner !== TOKEN_PROGRAM_ADDRESS) return false
  const decoder = getBase64Encoder()
  const mintData = getMintDecoder().decode(decoder.encode(mint.data[0]))
  const creatorData = getTokenDecoder().decode(decoder.encode(creator.data[0]))
  const treasuryData = getTokenDecoder().decode(decoder.encode(treasury.data[0]))
  return mintData.isInitialized && mintData.supply === TOKEN_SUPPLY && mintData.decimals === TOKEN_DECIMALS &&
    mintData.mintAuthority.__option === 'None' && mintData.freezeAuthority.__option === 'None' &&
    creatorData.mint === plan.mint && creatorData.owner === plan.execution &&
    creatorData.state === AccountState.Initialized && creatorData.amount === plan.creatorAmount &&
    treasuryData.mint === plan.mint && treasuryData.owner === plan.treasury &&
    treasuryData.state === AccountState.Initialized && treasuryData.amount === plan.treasuryAmount
}

function readMintAccounts(rpc: DevnetRpc, plan: MintPlan, slot: Slot) {
  return rpc.getMultipleAccounts([plan.mint, plan.creatorToken, plan.treasuryToken], {
    commitment: 'finalized', encoding: 'base64', minContextSlot: slot,
  }).send(rpcOptions())
}

interface DeployRequest {
  rpc: DevnetRpc
  locks: LockManager
  quote: DeploymentQuote
  requireCurrent: () => void
  onPending: (signature: Signature) => void
}

export async function deployToken({ rpc, locks, quote, requireCurrent, onPending }: DeployRequest): Promise<DeploymentReceipt> {
  const { plan, message, lastValidBlockHeight } = quote
  return locks.request(walletWriteLock(plan.execution), { ifAvailable: true }, async lock => {
    if (!lock) throw new WalletError('A transaction is already pending for this execution wallet.')
    requireCurrent()
    await assertDevnet(rpc)
    const [height, balance, fee] = await Promise.all([
      rpc.getBlockHeight({ commitment: 'confirmed' }).send(rpcOptions()),
      rpc.getBalance(plan.execution, { commitment: 'confirmed' }).send(rpcOptions()),
      quoteFee(rpc, message),
    ])
    if (height > lastValidBlockHeight || fee !== quote.fee) {
      throw new WalletError('The deployment quote expired. Review the deployment again.')
    }
    const cost = quote.rent + quote.fee
    const remaining = balance.value - cost
    if (remaining < 0n || (remaining > 0n && remaining < quote.minimum)) {
      throw new WalletError(`The execution wallet needs ${formatSol(cost)} SOL for deployment, plus enough for any remaining balance to stay rent exempt.`)
    }

    requireCurrent()
    const signed = await signTransactionMessageWithSigners(message)
    requireCurrent()
    const signature = await submitOnce(rpc, signed, onPending)

    while (true) {
      const result = await checkTransaction(rpc, signature, lastValidBlockHeight, 'finalized').catch(() => 'pending')
      if (result === 'failed') throw new WalletError('Devnet finalized a failed deployment. No mint was created. A network fee may have been charged.')
      if (result === 'expired') throw new WalletError('The deployment expired without confirmation. Review a new quote to try again.')
      if (result === 'confirmed') break
      await waitForRpc()
    }

    while (true) {
      const details = await fetchWalletTransaction(rpc, signature, 'finalized').catch(() => null)
      if (details?.meta) {
        if (details.meta.err !== null) throw new WalletError('Devnet finalized a failed deployment. No mint was created.')
        const accounts = await readMintAccounts(rpc, plan, details.slot).catch(() => null)
        if (accounts) {
          if (!verifyMintAccounts(plan, accounts.value)) {
            throw new WalletError('The transaction finalized, but Soly could not verify the mint and allocations. Check the Explorer receipt before deploying again.')
          }
          return {
            name: plan.name, ticker: plan.ticker, mint: plan.mint, signature, image: 'placeholder',
            creatorToken: plan.creatorToken, treasuryToken: plan.treasuryToken,
            creatorAmount: plan.creatorAmount.toString(), treasuryAmount: plan.treasuryAmount.toString(),
            fee: details.meta.fee.toString(),
          }
        }
      }
      await waitForRpc()
    }
  })
}
