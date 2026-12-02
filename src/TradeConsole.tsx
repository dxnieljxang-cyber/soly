import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MarketPreview } from './MarketPreview'
import { assertDevnet, devnetExplorer, devnetRpc, WalletError } from './core/blockchain/network'
import type { DeploymentReceipt } from './core/deployment/token'
import { formatTokens, type TradeDirection } from './core/market/curve'
import { marketKey, sessionMarkets } from './core/market/runtime'
import { readTradeBalances, type TradeBalances } from './core/settlement/accounts'
import {
  prepareTrade, settleTrade, SettlementVerificationError, tradeAccounts,
  type PreparedTrade, type TradeReceipt,
} from './core/settlement/trade'
import type { LocalAccount } from './core/storage/account'
import { readTrades, saveTrade } from './core/storage/trades'
import { formatSol } from './core/wallet/amount'

const QUOTE_REVIEW_MS = 30_000

interface Props {
  tokens: DeploymentReceipt[]
  account: LocalAccount
  requireCurrent: () => void
  refreshWallet: () => Promise<void>
}

export function TradeConsole({ tokens, account, requireCurrent, refreshWallet }: Props) {
  const [mint, setMint] = useState(tokens[0].mint)
  const [busy, setBusy] = useState(false)
  const selected = tokens.find(token => token.mint === mint) ?? tokens[0]
  return (
    <section aria-labelledby="trade-title">
      <h2 id="trade-title">Trade on devnet</h2>
      <p>Quotes use virtual reserves. Each confirmed trade exchanges real devnet SOL and SPL tokens with the treasury.</p>
      <label>Token <select value={selected.mint} disabled={busy} onChange={event => setMint(tokens.find(token => token.mint === event.target.value)?.mint ?? selected.mint)}>
        {tokens.map(token => <option value={token.mint} key={token.mint}>{token.name} ({token.ticker}) · {token.mint.slice(0, 8)}</option>)}
      </select></label>
      <MarketPreview market={marketKey(account.owner, selected.mint)} ticker={selected.ticker} />
      <TradePanel key={selected.mint} token={selected} account={account} requireCurrent={requireCurrent} refreshWallet={refreshWallet} busy={busy} setBusy={setBusy} />
    </section>
  )
}

interface PanelProps {
  token: DeploymentReceipt
  account: LocalAccount
  requireCurrent: () => void
  refreshWallet: () => Promise<void>
  busy: boolean
  setBusy: (busy: boolean) => void
}

function TradePanel({ token, account, requireCurrent, refreshWallet, busy, setBusy }: PanelProps) {
  const [direction, setDirection] = useState<TradeDirection>('buy')
  const [amount, setAmount] = useState('0.01')
  const [percent, setPercent] = useState(25)
  const [balances, setBalances] = useState<TradeBalances>()
  const [prepared, setPrepared] = useState<PreparedTrade>()
  const [status, setStatus] = useState('')
  const [balanceError, setBalanceError] = useState('')
  const [signature, setSignature] = useState('')
  const [receipts, setReceipts] = useState<TradeReceipt[]>([])
  const [historyError, setHistoryError] = useState('')
  const [blocked, setBlocked] = useState(false)
  const pending = useRef(false)
  const releaseReview = useRef<() => void>(undefined)

  async function refreshBalances() {
    try {
      requireCurrent()
      await assertDevnet(devnetRpc)
      const current = await readTradeBalances(devnetRpc, tradeAccounts(account, token))
      requireCurrent()
      setBalances(current)
      setBalanceError('')
    } catch (error) {
      setBalanceError(error instanceof WalletError ? error.message : 'Devnet balances could not be loaded.')
    }
  }

  useEffect(() => {
    void refreshBalances()
    try {
      setReceipts(readTrades(window.localStorage, account.owner).filter(receipt => receipt.mint === token.mint))
    } catch {
      setHistoryError('Soly could not load this token’s saved trades.')
    }
  }, [account, token])

  function clearReview() {
    releaseReview.current?.()
    releaseReview.current = undefined
    setPrepared(undefined)
  }

  useEffect(() => () => releaseReview.current?.(), [])

  useEffect(() => {
    if (!prepared) return
    const timeout = window.setTimeout(() => {
      if (pending.current) return
      clearReview()
      setStatus('The quote review expired. Review a fresh quote.')
    }, QUOTE_REVIEW_MS)
    return () => window.clearTimeout(timeout)
  }, [prepared])

  async function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || blocked) return
    pending.current = true
    setBusy(true)
    setStatus('Checking real balances and the network fee…')
    try {
      requireCurrent()
      releaseReview.current = sessionMarkets.hold(sessionMarkets.register(account.owner, token.mint))
      const result = await prepareTrade(devnetRpc, account, token, direction === 'buy' ? { direction, sol: amount } : { direction, percent })
      requireCurrent()
      setBalances(result.balances)
      setPrepared(result)
      setStatus('')
    } catch (error) {
      clearReview()
      if (error instanceof SettlementVerificationError) setBlocked(true)
      setStatus(error instanceof WalletError ? error.message : 'Soly could not prepare the quote. Try again.')
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  async function confirmTrade() {
    if (pending.current || blocked || !prepared) return
    pending.current = true
    setBusy(true)
    setStatus('Rechecking balances and quote…')
    setSignature('')
    const preventReload = (event: BeforeUnloadEvent) => event.preventDefault()
    let submitted = false
    try {
      const result = await settleTrade({
        rpc: devnetRpc, locks: navigator.locks, prepared, requireCurrent,
        onPending: value => {
          submitted = true
          window.addEventListener('beforeunload', preventReload)
          setSignature(value)
          setStatus('Trade pending. Keep this tab open while Soly checks both transfers.')
        },
      })
      setBalances(result.balances)
      setReceipts(previous => [result.receipt, ...previous])
      setStatus('Trade finalized. Soly verified both transfers and the network fee.')
      try {
        saveTrade(window.localStorage, account.owner, result.receipt)
      } catch {
        setHistoryError('Soly could not save this trade in this browser. Copy its Explorer link.')
      }
    } catch (error) {
      if (error instanceof SettlementVerificationError) setBlocked(true)
      const fallback = submitted ? 'Review the Explorer transaction before trading again.' : 'Soly could not prepare this trade. Review the quote again.'
      setStatus(error instanceof WalletError ? error.message : fallback)
    } finally {
      window.removeEventListener('beforeunload', preventReload)
      clearReview()
      if (submitted) await refreshWallet()
      pending.current = false
      setBusy(false)
    }
  }

  return (
    <>
      <dl>
        <dt>Execution balance</dt>
        <dd>{balances ? `${formatSol(balances.executionSol)} SOL · ${formatTokens(balances.executionTokens)} ${token.ticker}` : 'Unavailable'}</dd>
        <dt>Treasury balance</dt>
        <dd>{balances ? `${formatSol(balances.treasurySol)} SOL · ${formatTokens(balances.treasuryTokens)} ${token.ticker}` : 'Unavailable'}</dd>
      </dl>
      {balanceError && <p role="status">{balanceError}</p>}
      <p><button type="button" disabled={busy || !!prepared} onClick={refreshBalances}>Refresh trade balances</button></p>
      {prepared ? (
        <>
          <p>{prepared.quote.direction === 'buy'
            ? `Pay ${formatSol(prepared.quote.solAmount)} SOL and receive ${formatTokens(prepared.quote.tokenAmount)} ${token.ticker}.`
            : `Sell ${formatTokens(prepared.quote.tokenAmount)} ${token.ticker} and receive ${formatSol(prepared.quote.solAmount)} SOL.`}</p>
          <p>Network fee {formatSol(prepared.fee)} SOL · Estimated price impact {(Number(prepared.quote.priceImpactBps) / 100).toFixed(2)}%</p>
          <p>Quote held for 30 seconds.</p>
          <button type="button" onClick={confirmTrade} disabled={busy || blocked}>Confirm {prepared.quote.direction}</button>
          {' '}<button type="button" onClick={clearReview} disabled={busy}>Cancel quote</button>
        </>
      ) : (
        <form onSubmit={review}>
          <label>Trade direction <select value={direction} disabled={busy || blocked} onChange={event => setDirection(event.target.value === 'sell' ? 'sell' : 'buy')}>
            <option value="buy">Buy</option><option value="sell">Sell</option>
          </select></label>
          {direction === 'buy' ? (
            <p><label>Buy amount (SOL) <input required inputMode="decimal" value={amount} disabled={busy || blocked} onChange={event => setAmount(event.target.value)} /></label>
              {' '}{['0.01', '0.02', '0.05'].map(value => (
                <button key={value} type="button" disabled={busy || blocked} onClick={() => setAmount(value)}>{value} SOL</button>
              ))}</p>
          ) : (
            <p><label>Share of execution token balance <select value={percent} disabled={busy || blocked} onChange={event => setPercent(Number(event.target.value))}>
              {[25, 50, 75, 100].map(value => <option key={value} value={value}>{value}%</option>)}
            </select></label></p>
          )}
          <p><button type="submit" disabled={busy || blocked}>Review {direction}</button></p>
        </form>
      )}
      {status && <p role="status">{status}</p>}
      {signature && !receipts.some(receipt => receipt.signature === signature) &&
        <p><a href={devnetExplorer('tx', signature)} target="_blank" rel="noreferrer">View trade on devnet Explorer</a></p>}
      {historyError && <p role="status">{historyError}</p>}
      {receipts.length > 0 && <>
        <h3>Confirmed trades</h3>
        <ul>{receipts.map(receipt => <li key={receipt.signature}>
          {receipt.direction === 'buy' ? 'Buy' : 'Sell'} · {formatTokens(BigInt(receipt.tokenAmount))} {token.ticker} · {formatSol(BigInt(receipt.solAmount))} SOL
          {' · '}Fee {formatSol(BigInt(receipt.fee))} SOL · <a href={devnetExplorer('tx', receipt.signature)} target="_blank" rel="noreferrer">Transaction</a>
        </li>)}</ul>
      </>}
    </>
  )
}
