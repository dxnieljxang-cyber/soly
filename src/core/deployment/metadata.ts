import {
  findMetadataPda, getCreateV1InstructionAsync, getMetadataDecoder, Key, MPL_TOKEN_METADATA_PROGRAM_ADDRESS, TokenStandard,
} from '@metaplex-foundation/mpl-token-metadata-kit'
import { TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'
import { getBase64Encoder, none, type Address, type Base64EncodedDataResponse, type KeyPairSigner } from '@solana/kit'

// Metaplex CreateV1 funds a 607-byte metadata account and charges the published create fee.
export const METADATA_ACCOUNT_SIZE = 607n
export const METADATA_CREATE_FEE = 10_000_000n
export const METADATA_NAME_BYTES = 32
export const METADATA_TICKER_LENGTH = 10

interface TokenIdentity {
  name: string
  ticker: string
}

export async function createTokenMetadata(payer: KeyPairSigner, mint: Address, identity: TokenIdentity) {
  const [metadata] = await findMetadataPda({ mint })
  const instruction = await getCreateV1InstructionAsync({
    metadata, mint, authority: payer, payer, updateAuthority: payer.address,
    splTokenProgram: TOKEN_PROGRAM_ADDRESS,
    name: identity.name, symbol: identity.ticker, uri: '',
    sellerFeeBasisPoints: 0, creators: none(), isMutable: false, tokenStandard: TokenStandard.Fungible,
  })
  return { metadata, instruction }
}

export function verifyTokenMetadata(
  expected: TokenIdentity & { mint: Address; execution: Address },
  account: { owner: Address; data: Base64EncodedDataResponse } | null | undefined,
) {
  if (account?.owner !== MPL_TOKEN_METADATA_PROGRAM_ADDRESS) return false
  try {
    const data = getMetadataDecoder().decode(getBase64Encoder().encode(account.data[0]))
    const unpad = (value: string) => value.replace(/\0+$/, '')
    return data.key === Key.MetadataV1 && data.mint === expected.mint && data.updateAuthority === expected.execution &&
      unpad(data.name) === expected.name && unpad(data.symbol) === expected.ticker && unpad(data.uri) === '' &&
      data.sellerFeeBasisPoints === 0 && data.creators.__option === 'None' && !data.isMutable &&
      data.tokenStandard.__option === 'Some' && data.tokenStandard.value === TokenStandard.Fungible
  } catch {
    return false
  }
}
