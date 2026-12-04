import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CompactNumber } from './CompactNumber'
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
import { formatSol } from './core/wallet/amount'

const QUOTE_REVIEW_MS = 30_000
const BUY_PRESETS = ['0.01', '0.02', '0.05']
const SELL_PRESETS = ['25', '50', '75', '100']
const tradeSides = ['buy', 'sell'] as const

interface Props {
  token?: DeploymentReceipt
  positions: ReactNode
  account: LocalAccount
  requireCurrent: () => void
  refreshWallet: () => Promise<void>
  onBusy: (busy: boolean) => void
  onSettled: (receipt: TradeReceipt, tokens: bigint) => void
}

export function TradeConsole({ token, account, requireCurrent, refreshWallet, onBusy, onSettled, positions }: Props) {
  const [lockedToken, setLockedToken] = useState<DeploymentReceipt>()
  const selected = lockedToken ?? token
  if (!selected) return positions
  const busy = lockedToken !== undefined

  function setBusy(active: boolean) {
    setLockedToken(active ? selected : undefined)
    onBusy(active)
  }

  return (
    <section className="panel token-panel" aria-labelledby="selected-token-title">
      <header className="token-header">
        <h3 id="selected-token-title">{selected.name} <span className="token-ticker">{selected.ticker}</span></h3>
        <a href={devnetExplorer('address', selected.mint)} target="_blank" rel="noreferrer">Mint address</a>
      </header>
      <MarketPreview market={marketKey(account.owner, selected.mint)} ticker={selected.ticker}>
        <div className="trade-rail panel-stack">
          <section className="trade-ticket" aria-labelledby="trade-title">
            <h4 id="trade-title">Trade</h4>
            <TradePanel key={selected.mint} token={selected} account={account} requireCurrent={requireCurrent} refreshWallet={refreshWallet}
              busy={busy} setBusy={setBusy} onSettled={onSettled} />
          </section>
          {positions}
        </div>
      </MarketPreview>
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
  onSettled: Props['onSettled']
}

function TradePanel({ token, account, requireCurrent, refreshWallet, busy, setBusy, onSettled }: PanelProps) {
  const [direction, setDirection] = useState<TradeDirection>('buy')
  const [amount, setAmount] = useState('0.01')
  const [percent, setPercent] = useState('25')
  const [balances, setBalances] = useState<TradeBalances>()
  const [prepared, setPrepared] = useState<PreparedTrade>()
  const [status, setStatus] = useState('')
  const [balanceError, setBalanceError] = useState('')
  const [signature, setSignature] = useState('')
  const [blocked, setBlocked] = useState(false)
  const pending = useRef(false)
  const releaseReview = useRef<() => void>(undefined)
  const tabId = useId()
  const tabRefs = useRef<Partial<Record<TradeDirection, HTMLButtonElement>>>({})
  const balanceLabel = direction === 'buy' ? 'SOL' : token.ticker
  const available = balances && (direction === 'buy' ? formatSol(balances.executionSol) : formatTokens(balances.executionTokens))

  async function refreshBalances() {
    try {
      requireCurrent()
      await assertDevnet(devnetRpc)
      const current = await readTradeBalances(devnetRpc, tradeAccounts(account, token))
      requireCurrent()
      setBalances(current)
      setBalanceError('')
    } catch (error) {
      setBalanceError(error instanceof WalletError ? error.message : 'Balances could not be loaded.')
    }
  }

  useEffect(() => {
    void refreshBalances()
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
      setSignature('')
      setStatus('')
      onSettled(result.receipt, result.balances.executionTokens)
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
      <div className="trade-tabs" role="tablist" aria-label="Trade direction">
        {tradeSides.map(side => (
          <button key={side} type="button" role="tab" id={`${tabId}-${side}`} aria-controls={`${tabId}-order`}
            ref={element => { tabRefs.current[side] = element ?? undefined }}
            aria-selected={direction === side} tabIndex={direction === side ? 0 : -1} disabled={busy || blocked || !!prepared}
            onClick={() => setDirection(side)} onKeyDown={event => {
              const next = event.key === 'Home' ? 'buy' : event.key === 'End' ? 'sell'
                : ['ArrowLeft', 'ArrowRight'].includes(event.key) ? side === 'buy' ? 'sell' : 'buy' : undefined
              if (!next) return
              event.preventDefault()
              setDirection(next)
              tabRefs.current[next]?.focus()
            }}>{side === 'buy' ? 'Buy' : 'Sell'}</button>
        ))}
      </div>
      <div className="trade-order" data-direction={direction} role="tabpanel" id={`${tabId}-order`} aria-labelledby={`${tabId}-${direction}`}>
        <div className="trade-availability">
          <dl><dt>Available {balanceLabel}</dt>
            <dd>{available === undefined ? 'Unavailable' : <CompactNumber value={available} />}</dd></dl>
          <button type="button" className="button-quiet" aria-label="Refresh trade balances" disabled={busy || !!prepared} onClick={refreshBalances}>Refresh</button>
        </div>
        {balanceError && <p role="status">{balanceError}</p>}
        {prepared ? (
          <>
            {prepared.quote.direction === 'buy' ? (
              <p>Pay <CompactNumber value={formatSol(prepared.quote.solAmount)} /> SOL and receive <CompactNumber value={formatTokens(prepared.quote.tokenAmount)} /> {token.ticker}.</p>
            ) : (
              <p>Sell <CompactNumber value={formatTokens(prepared.quote.tokenAmount)} /> {token.ticker} and receive <CompactNumber value={formatSol(prepared.quote.solAmount)} /> SOL.</p>
            )}
            <p>Network fee <CompactNumber value={formatSol(prepared.fee)} /> SOL · Estimated price impact {(Number(prepared.quote.priceImpactBps) / 100).toFixed(2)}%</p>
            <p>Quote held for 30 seconds.</p>
            <div className="trade-actions">
              <button type="button" className="order-action" onClick={confirmTrade} disabled={busy || blocked}>Confirm {prepared.quote.direction}</button>
              <button type="button" onClick={clearReview} disabled={busy}>Cancel quote</button>
            </div>
          </>
        ) : (
          <form onSubmit={review}>
            {direction === 'buy' ? (
              <>
                <label className="trade-amount">Buy amount (SOL)
                  <input required inputMode="decimal" value={amount} disabled={busy || blocked} onChange={event => setAmount(event.target.value)} />
                </label>
                <div className="trade-presets" role="group" aria-label="Quick buy amounts">{BUY_PRESETS.map(value => (
                  <button key={value} type="button" aria-pressed={value === amount} disabled={busy || blocked} onClick={() => setAmount(value)}>{value} SOL</button>
                ))}</div>
              </>
            ) : (
              <>
                <label className="trade-amount">Sell amount (%)
                  <input required inputMode="decimal" value={percent} disabled={busy || blocked} onChange={event => setPercent(event.target.value)} />
                </label>
                <div className="trade-presets" role="group" aria-label="Quick sell percentages">{SELL_PRESETS.map(value => (
                  <button key={value} type="button" aria-pressed={value === percent} disabled={busy || blocked} onClick={() => setPercent(value)}>{value}%</button>
                ))}</div>
              </>
            )}
            <button type="submit" className="order-action" disabled={busy || blocked}>Review {direction}</button>
          </form>
        )}
      </div>
      {status && <p role="status">{status}</p>}
      {signature &&
        <p><a href={devnetExplorer('tx', signature)} target="_blank" rel="noreferrer">View transaction</a></p>}
    </>
  )
}
