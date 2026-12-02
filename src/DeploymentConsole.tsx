import { useEffect, useRef, useState, type FormEvent } from 'react'
import { TradeConsole } from './TradeConsole'
import { devnetExplorer, devnetRpc, WalletError } from './core/blockchain/network'
import {
  deployToken, quoteDeployment, TOKEN_DECIMALS, TOKEN_SUPPLY, validateTokenDraft,
  type DeploymentQuote, type DeploymentReceipt,
} from './core/deployment/token'
import type { LocalAccount } from './core/storage/account'
import { readDeployments, saveDeployment } from './core/storage/deployments'
import { sessionMarkets } from './core/market/runtime'
import { trendMonitor, type TrendSelection } from './core/trends/monitor'
import { formatSol } from './core/wallet/amount'

function displayTokens(amount: bigint) {
  return (amount / 10n ** BigInt(TOKEN_DECIMALS)).toLocaleString('en-US')
}

function displayDuration(durationMs: number) {
  return `${(durationMs / 1_000).toFixed(1)} s`
}

function DeploymentTimer({ startedAt }: { startedAt: number }) {
  const [elapsedMs, setElapsedMs] = useState(0)

  useEffect(() => {
    const update = () => setElapsedMs(performance.now() - startedAt)
    update()
    const interval = window.setInterval(update, 100)
    return () => window.clearInterval(interval)
  }, [startedAt])

  return <p>Deployment elapsed time {displayDuration(elapsedMs)}</p>
}

export interface DeploymentSelection extends TrendSelection {
  revision: number
}

interface WalletProps {
  account: LocalAccount
  requireCurrent: () => void
  refreshWallet: () => Promise<void>
  creatorPercent: string
  setDeploymentBusy: (busy: boolean) => void
}

export function DeploymentConsole({ selectedTrend, ...wallet }: WalletProps & { selectedTrend?: DeploymentSelection }) {
  const { account, requireCurrent, refreshWallet } = wallet
  const [receipts, setReceipts] = useState<DeploymentReceipt[]>([])
  const [readError, setReadError] = useState('')

  useEffect(() => {
    try {
      setReceipts(readDeployments(window.localStorage, account.owner))
    } catch {
      setReadError('Soly could not read this account’s saved deployment receipts.')
    }
  }, [account.owner])

  useEffect(() => {
    for (const receipt of receipts) sessionMarkets.register(account.owner, receipt.mint)
  }, [account.owner, receipts])

  return (
    <section id="assisted-deployment" aria-labelledby="deployment-title">
      <h2 id="deployment-title">Assisted SPL deployment</h2>
      {selectedTrend
        ? <AssistedDeploymentForm key={selectedTrend.revision} {...wallet} trend={selectedTrend}
            onDeployed={receipt => setReceipts(previous => [receipt, ...previous])} />
        : <p>Choose <strong>Deploy</strong> on a trend in Monitor to get started.</p>}
      {readError && <p role="status">{readError}</p>}
      {receipts.length > 0 && <h3>Deployment receipts</h3>}
      {receipts.map(receipt => (
        <article key={receipt.mint}>
          <h4>{receipt.name} ({receipt.ticker})</h4>
          <dl>
            <dt>Mint address</dt>
            <dd><a href={devnetExplorer('address', receipt.mint)} target="_blank" rel="noreferrer">{receipt.mint}</a></dd>
            {receipt.metadata && <>
              <dt>On-chain name and ticker</dt>
              <dd><a href={devnetExplorer('address', receipt.metadata)} target="_blank" rel="noreferrer">Verified metadata account</a></dd>
            </>}
            <dt>Creator allocation</dt>
            <dd><a href={devnetExplorer('address', receipt.creatorToken)} target="_blank" rel="noreferrer">{displayTokens(BigInt(receipt.creatorAmount))} tokens</a></dd>
            <dt>Treasury allocation</dt>
            <dd><a href={devnetExplorer('address', receipt.treasuryToken)} target="_blank" rel="noreferrer">{displayTokens(BigInt(receipt.treasuryAmount))} tokens</a></dd>
            <dt>Verified supply</dt>
            <dd>{displayTokens(TOKEN_SUPPLY)} tokens · {TOKEN_DECIMALS} decimals</dd>
            <dt>Verified authorities</dt>
            <dd>Mint authority revoked · Freeze authority disabled</dd>
            {receipt.durationMs !== undefined && <>
              <dt>Deployment time</dt>
              <dd>{displayDuration(receipt.durationMs)}</dd>
            </>}
            <dt>Network fee</dt>
            <dd>{formatSol(BigInt(receipt.fee))} SOL</dd>
            {receipt.totalCost && <>
              <dt>Total deployment cost</dt>
              <dd>{formatSol(BigInt(receipt.totalCost))} devnet SOL</dd>
            </>}
          </dl>
          <p><a href={devnetExplorer('tx', receipt.signature)} target="_blank" rel="noreferrer">View confirmed deployment signature</a></p>
        </article>
      ))}
      {receipts.length > 0 && <TradeConsole tokens={receipts} account={account} requireCurrent={requireCurrent} refreshWallet={refreshWallet} />}
    </section>
  )
}

function AssistedDeploymentForm({
  account, requireCurrent, refreshWallet, creatorPercent, setDeploymentBusy, trend, onDeployed,
}: WalletProps & { trend: TrendSelection; onDeployed: (receipt: DeploymentReceipt) => void }) {
  const [option, setOption] = useState(0)
  const [name, setName] = useState(trend.suggestions[0].name)
  const [ticker, setTicker] = useState(trend.suggestions[0].ticker)
  const [quote, setQuote] = useState<DeploymentQuote>()
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [signature, setSignature] = useState('')
  const [completed, setCompleted] = useState(false)
  const [deploymentStartedAt, setDeploymentStartedAt] = useState<number>()
  const inFlight = useRef(false)

  function chooseSuggestion(index: number) {
    const selected = trend.suggestions[index]
    if (!selected) return
    setOption(index)
    setName(selected.name)
    setTicker(selected.ticker)
  }

  async function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setDeploymentBusy(true)
    setStatus('Checking devnet account funding and fees…')
    try {
      requireCurrent()
      const draft = validateTokenDraft(name, ticker, creatorPercent)
      const result = await quoteDeployment(devnetRpc, account, draft)
      requireCurrent()
      setQuote(result)
      setStatus('')
      trendMonitor.logDeployment(`Quote ready for ${draft.name} (${draft.ticker}).`)
    } catch (error) {
      setStatus(error instanceof WalletError ? error.message : 'Soly could not estimate the deployment cost. Try again.')
    } finally {
      inFlight.current = false
      setBusy(false)
      setDeploymentBusy(false)
    }
  }

  async function confirmDeployment() {
    if (inFlight.current || completed || !quote) return
    const startedAt = performance.now()
    inFlight.current = true
    setBusy(true)
    setDeploymentBusy(true)
    setDeploymentStartedAt(startedAt)
    setSignature('')
    setStatus('Checking the execution balance and deployment quote…')
    const preventReload = (event: BeforeUnloadEvent) => event.preventDefault()
    let submitted = false
    try {
      const verified = await deployToken({
        rpc: devnetRpc, locks: navigator.locks, quote, requireCurrent,
        onPending: value => {
          submitted = true
          window.addEventListener('beforeunload', preventReload)
          setSignature(value)
          setStatus('Deployment pending. Keep this tab open while Soly verifies the mint, allocations and metadata.')
          trendMonitor.logDeployment(`${quote.plan.name} (${quote.plan.ticker}) is pending on devnet.`)
        },
      })
      const receipt = { ...verified, durationMs: Math.round(performance.now() - startedAt) }
      setCompleted(true)
      onDeployed(receipt)
      trendMonitor.logDeployment(`${receipt.name} (${receipt.ticker}) finalized and was verified on devnet.`)
      try {
        saveDeployment(window.localStorage, account.owner, receipt)
        setStatus('Deployment finalized. Soly verified the mint, authorities, token balances, name and ticker.')
      } catch {
        setStatus('Deployment finalized and verified. Soly could not save the receipt in this browser. Copy its Explorer link.')
      }
    } catch (error) {
      const fallback = submitted
        ? 'Soly could not verify the deployment. Check the Explorer signature before deploying again.'
        : 'Soly could not prepare the deployment. Check devnet connectivity and review the quote again.'
      const message = error instanceof WalletError ? error.message : fallback
      setStatus(message)
      trendMonitor.logDeployment(message)
    } finally {
      window.removeEventListener('beforeunload', preventReload)
      setDeploymentStartedAt(undefined)
      setQuote(undefined)
      if (submitted) await refreshWallet()
      inFlight.current = false
      setBusy(false)
      setDeploymentBusy(false)
    }
  }

  return (
    <>
      <h3>Deploy from {trend.title}</h3>
      {quote ? (
        <>
          <p><strong>{quote.plan.name} ({quote.plan.ticker})</strong></p>
          <p>Creator allocation {displayTokens(quote.plan.creatorAmount)} tokens. Treasury allocation {displayTokens(quote.plan.treasuryAmount)} tokens. Supply {displayTokens(TOKEN_SUPPLY)} tokens with {TOKEN_DECIMALS} decimals.</p>
          <p>Estimated cost {formatSol(quote.totalCost)} devnet SOL.</p>
          <p>Account funding {formatSol(quote.accountFunding)} SOL · Metaplex fee {formatSol(quote.metadataFee)} SOL · Network fee {formatSol(quote.fee)} SOL</p>
          <button type="button" onClick={confirmDeployment} disabled={busy}>Confirm devnet deployment</button>
          {' '}<button type="button" onClick={() => setQuote(undefined)} disabled={busy}>Edit details</button>
        </>
      ) : !completed && (
        <form onSubmit={review}>
          <p><label>Suggested identity <select value={option} onChange={event => chooseSuggestion(Number(event.target.value))} disabled={busy}>
            {trend.suggestions.map((suggestion, index) => <option key={index} value={index}>{suggestion.name} ({suggestion.ticker})</option>)}
          </select></label></p>
          <p><label>Token name <input required value={name} maxLength={32} onChange={event => setName(event.target.value)} disabled={busy} /></label></p>
          <p><label>Ticker <input required value={ticker} maxLength={10} onChange={event => setTicker(event.target.value)} disabled={busy} /></label></p>
          <p>Creator allocation from Developer settings is {creatorPercent}%.</p>
          <button type="submit" disabled={busy}>Review deployment</button>
        </form>
      )}
      <p>Name and ticker are published on devnet at deployment and are permanent. Soly uses a local placeholder image.</p>
      {status && <p role="status">{status}</p>}
      {deploymentStartedAt !== undefined && <DeploymentTimer startedAt={deploymentStartedAt} />}
      {signature && !completed &&
        <p><a href={devnetExplorer('tx', signature)} target="_blank" rel="noreferrer">View deployment transaction on devnet</a></p>}
    </>
  )
}
