import { useEffect, useRef, useState, type FormEvent } from 'react'
import { TradeConsole } from './TradeConsole'
import { devnetExplorer, devnetRpc, WalletError } from './core/blockchain/network'
import {
  DEFAULT_CREATOR_PERCENT, deployToken, quoteDeployment, TOKEN_DECIMALS, TOKEN_SUPPLY, validateTokenDraft,
  type DeploymentQuote, type DeploymentReceipt,
} from './core/deployment/token'
import type { LocalAccount } from './core/storage/account'
import { readDeployments, saveDeployment } from './core/storage/deployments'
import { sessionMarkets } from './core/market/runtime'
import { formatSol } from './core/wallet/amount'

function displayTokens(amount: bigint) {
  return (amount / 10n ** BigInt(TOKEN_DECIMALS)).toLocaleString('en-US')
}

interface Props {
  account: LocalAccount
  requireCurrent: () => void
  refreshWallet: () => Promise<void>
}

export function DeploymentConsole({ account, requireCurrent, refreshWallet }: Props) {
  const [name, setName] = useState('')
  const [ticker, setTicker] = useState('')
  const [percent, setPercent] = useState(DEFAULT_CREATOR_PERCENT)
  const [quote, setQuote] = useState<DeploymentQuote>()
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [signature, setSignature] = useState('')
  const [receipts, setReceipts] = useState<DeploymentReceipt[]>([])
  const inFlight = useRef(false)

  useEffect(() => {
    try {
      setReceipts(readDeployments(window.localStorage, account.owner))
    } catch {
      setStatus('Soly could not read this account’s saved deployment receipts.')
    }
  }, [account.owner])

  useEffect(() => {
    for (const receipt of receipts) sessionMarkets.register(account.owner, receipt.mint)
  }, [account.owner, receipts])

  async function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setStatus('Checking devnet account funding and fees…')
    try {
      requireCurrent()
      const draft = validateTokenDraft(name, ticker, percent)
      const result = await quoteDeployment(devnetRpc, account, draft)
      requireCurrent()
      setQuote(result)
      setStatus('')
    } catch (error) {
      setStatus(error instanceof WalletError ? error.message : 'Soly could not estimate the deployment cost. Try again.')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  async function confirmDeployment() {
    if (inFlight.current || !quote) return
    inFlight.current = true
    setBusy(true)
    setSignature('')
    setStatus('Checking the execution balance and deployment quote…')
    const preventReload = (event: BeforeUnloadEvent) => event.preventDefault()
    let submitted = false
    try {
      const receipt = await deployToken({
        rpc: devnetRpc, locks: navigator.locks, quote, requireCurrent,
        onPending: value => {
          submitted = true
          window.addEventListener('beforeunload', preventReload)
          setSignature(value)
          setStatus('Deployment pending. Keep this tab open while Soly verifies the mint and allocations.')
        },
      })
      setReceipts(previous => [receipt, ...previous])
      setName('')
      setTicker('')
      try {
        saveDeployment(window.localStorage, account.owner, receipt)
        setStatus('Deployment finalized. Soly verified the mint, authorities and both token balances.')
      } catch {
        setStatus('Deployment finalized and verified. Soly could not save the receipt in this browser. Copy its Explorer link.')
      }
    } catch (error) {
      const fallback = submitted
        ? 'Soly could not verify the deployment. Check the Explorer signature before deploying again.'
        : 'Soly could not prepare the deployment. Check devnet connectivity and review the quote again.'
      setStatus(error instanceof WalletError ? error.message : fallback)
    } finally {
      window.removeEventListener('beforeunload', preventReload)
      setQuote(undefined)
      if (submitted) await refreshWallet()
      inFlight.current = false
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="deployment-title">
      <h2 id="deployment-title">Deploy SPL token</h2>
      <p>Fixed supply of {displayTokens(TOKEN_SUPPLY)} tokens with {TOKEN_DECIMALS} decimals. The execution wallet pays the account funding and network fee.</p>
      {quote ? (
        <>
          <p><strong>{quote.plan.name} ({quote.plan.ticker})</strong></p>
          <p>Creator allocation {displayTokens(quote.plan.creatorAmount)} tokens. Treasury allocation {displayTokens(quote.plan.treasuryAmount)} tokens.</p>
          <p>Estimated cost {formatSol(quote.rent + quote.fee)} SOL, including {formatSol(quote.fee)} SOL network fee.</p>
          <button type="button" onClick={confirmDeployment} disabled={busy}>Confirm devnet deployment</button>
          {' '}<button type="button" onClick={() => setQuote(undefined)} disabled={busy}>Edit details</button>
        </>
      ) : (
        <form onSubmit={review}>
          <p><label>Token name <input required value={name} placeholder="Campus Demo" maxLength={32} onChange={event => setName(event.target.value)} disabled={busy} /></label></p>
          <p><label>Ticker <input required value={ticker} placeholder="CAMP" maxLength={10} onChange={event => setTicker(event.target.value)} disabled={busy} /></label></p>
          <p><label>Creator allocation (%) <input required inputMode="decimal" value={percent} onChange={event => setPercent(event.target.value)} disabled={busy} /></label></p>
          <button type="submit" disabled={busy}>Review deployment</button>
        </form>
      )}
      <p>Name and ticker are stored locally with a placeholder image.</p>
      {status && <p role="status">{status}</p>}
      {signature && !receipts.some(receipt => receipt.signature === signature) &&
        <p><a href={devnetExplorer('tx', signature)} target="_blank" rel="noreferrer">View deployment transaction on devnet</a></p>}
      {receipts.length > 0 && <h3>Deployment receipts</h3>}
      {receipts.map(receipt => (
        <article key={receipt.mint}>
          <h4>{receipt.name} ({receipt.ticker})</h4>
          <dl>
            <dt>Mint address</dt>
            <dd><a href={devnetExplorer('address', receipt.mint)} target="_blank" rel="noreferrer">{receipt.mint}</a></dd>
            <dt>Creator allocation</dt>
            <dd><a href={devnetExplorer('address', receipt.creatorToken)} target="_blank" rel="noreferrer">{displayTokens(BigInt(receipt.creatorAmount))} tokens</a></dd>
            <dt>Treasury allocation</dt>
            <dd><a href={devnetExplorer('address', receipt.treasuryToken)} target="_blank" rel="noreferrer">{displayTokens(BigInt(receipt.treasuryAmount))} tokens</a></dd>
            <dt>Verified supply</dt>
            <dd>{displayTokens(TOKEN_SUPPLY)} tokens · {TOKEN_DECIMALS} decimals</dd>
            <dt>Verified authorities</dt>
            <dd>Mint authority revoked · Freeze authority disabled</dd>
            <dt>Network fee</dt>
            <dd>{formatSol(BigInt(receipt.fee))} SOL</dd>
          </dl>
          <p><a href={devnetExplorer('tx', receipt.signature)} target="_blank" rel="noreferrer">View confirmed deployment signature</a></p>
        </article>
      ))}
      {receipts.length > 0 && <TradeConsole tokens={receipts} account={account} requireCurrent={requireCurrent} refreshWallet={refreshWallet} />}
    </section>
  )
}
