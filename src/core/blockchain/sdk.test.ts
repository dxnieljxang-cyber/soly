import { SYSTEM_PROGRAM_ADDRESS } from '@solana-program/system'
import { TOKEN_PROGRAM_ADDRESS } from '@solana-program/token'
import { address } from '@solana/kit'
import { expect, test } from 'vitest'

test('loads the Kit clients for the standard System and SPL Token programs', () => {
  expect(SYSTEM_PROGRAM_ADDRESS).toBe(address('11111111111111111111111111111111'))
  expect(TOKEN_PROGRAM_ADDRESS).toBe(address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'))
})
