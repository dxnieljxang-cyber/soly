import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { Address } from '@solana/kit'
import { ActivityConsole } from './ActivityConsole'
import { CompactNumber } from './CompactNumber'
import { CreatorAllocationSetting } from './CreatorAllocationSetting'
import { DashboardLayout } from './DashboardLayout'
import { DeploymentConsole, type DeploymentSelection } from './DeploymentConsole'
import { HoldingsConsole } from './HoldingsConsole'
import { MonitorPreferences, TrendActivity, TrendMonitor } from './TrendMonitor'
import { DEVNET_RPC_URL, devnetExplorer, devnetRpc, WalletError } from './core/blockchain/network'
import { walletWriteLock } from './core/blockchain/transaction'
import { exportWallet, loadOrCreateAccount, readHistory, saveHistory, type LocalAccount, type WalletRecord } from './core/storage/account'
import { readCreatorPercent, readMonitorSettings, saveMonitorSettings } from './core/storage/settings'
import { readDeployments } from './core/storage/deployments'
import { readDemoMints, readWalletActivityReset, writeDemoMints, writeWalletActivityReset } from './core/storage/demo'
import { readTrades, saveTrade } from './core/storage/trades'
import { DEFAULT_CREATOR_PERCENT, type DeploymentReceipt } from './core/deployment/token'
import type { TradeReceipt } from './core/settlement/trade'
import { readBalances, readRecentActivity } from './core/wallet/activity'
import { formatSol } from './core/wallet/amount'
import { authenticatePhantom, getPhantom, requireCurrentAccount } from './core/wallet/phantom'
import { withdraw } from './core/wallet/withdrawal'
import { sessionMarkets } from './core/market/runtime'
import { trendFixtures } from './core/trends/fixture'
import { createTrendMonitor, DEFAULT_TREND_FILTERS, TREND_UPDATE_MS, type TrendFilters, type TrendMonitorRuntime, type TrendSelection } from './core/trends/monitor'

function errorText(error: unknown, fallback: string) {
  return error instanceof WalletError ? error.message : fallback
}

interface Session {
  account: LocalAccount
  requireCurrent: () => void
  monitor: TrendMonitorRuntime
}

interface DeploymentProps {
  selectedTrend?: DeploymentSelection
  setDeploymentBusy: (busy: boolean) => void
  deploymentBusy: boolean
}

const DEVNET_WARNING = 'Soly stores its disposable wallet keys unencrypted in this browser. Use only devnet SOL.'

export function WalletConsole() {
  const [session, setSession] = useState<Session>()
  const [selectedTrend, setSelectedTrend] = useState<DeploymentSelection>()
  const [deploymentBusy, setDeploymentBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [filters, setFilters] = useState(DEFAULT_TREND_FILTERS)
  const epoch = useRef(0)
  const busyRef = useRef(false)
  const unbind = useRef<() => void>(undefined)
  const activeOwner = session?.account.owner

  useEffect(() => () => {
    epoch.current += 1
    unbind.current?.()
  }, [])

  useEffect(() => {
    if (!session) return
    const deactivate = sessionMarkets.activate(session.account.owner)
    const marketTimer = window.setInterval(sessionMarkets.tick, 100)
    const monitorTimer = window.setInterval(session.monitor.tick, TREND_UPDATE_MS)
    return () => {
      deactivate()
      window.clearInterval(marketTimer)
      window.clearInterval(monitorTimer)
    }
  }, [session])

  useEffect(() => {
    if (selectedTrend && activeOwner) {
      const deployment = document.getElementById('assisted-deployment')
      deployment?.scrollIntoView({ block: 'nearest' })
      deployment?.focus({ preventScroll: true })
    }
  }, [selectedTrend, activeOwner])

  function selectTrend(trend: TrendSelection) {
    setSelectedTrend(previous => ({
      id: trend.id, title: trend.title, suggestions: trend.suggestions, revision: (previous?.revision ?? 0) + 1,
    }))
    session?.monitor.logDeployment(`Selected ${trend.title} for deployment.`)
  }

  function resetDemo() {
    if (!session) return
    const { account, monitor } = session
    setSelectedTrend(undefined)
    sessionMarkets.reset(account.owner)
    monitor.reset()
  }

  function endSession(notice: string) {
    epoch.current += 1
    setSession(undefined)
    setSelectedTrend(undefined)
    setDeploymentBusy(false)
    setMessage(notice)
  }

  async function signIn() {
    if (busyRef.current) return
    const provider = getPhantom()
    if (!provider) {
      setMessage('Open this page in Chrome with the Phantom extension enabled, then try again.')
      return
    }
    if (!window.isSecureContext || !navigator.locks) {
      setMessage('Open Soly over HTTPS or its local Vite URL in Chrome.')
      return
    }
    unbind.current?.()
    const invalidate = () => endSession('Phantom disconnected or switched accounts. Sign in to continue.')
    provider.on('accountChanged', invalidate)
    provider.on('disconnect', invalidate)
    unbind.current = () => {
      provider.off('accountChanged', invalidate)
      provider.off('disconnect', invalidate)
    }
    const attempt = ++epoch.current
    busyRef.current = true
    setBusy(true)
    setMessage('Approve the connection and sign-in message in Phantom.')
    try {
      const owner = await authenticatePhantom(provider, window.location.origin)
      const requireCurrent = () => {
        if (attempt !== epoch.current) throw new WalletError('This Soly sign-in session ended.')
        requireCurrentAccount(provider, owner)
      }
      requireCurrent()
      const account = await loadOrCreateAccount(window.localStorage, navigator.locks, owner)
      requireCurrent()
      const settings = readMonitorSettings(window.localStorage, owner)
      setFilters(settings.filters)
      const monitor = createTrendMonitor(trendFixtures, Date.now, Math.random, settings.monitoring)
      setSession({ account, requireCurrent, monitor })
      setMessage('')
    } catch (error) {
      if (epoch.current === attempt) setMessage(errorText(error, 'Phantom sign-in did not finish. Open Phantom and try again.'))
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  async function disconnect() {
    unbind.current?.()
    unbind.current = undefined
    endSession('Disconnected from Soly.')
    busyRef.current = true
    setBusy(true)
    try {
      await getPhantom()?.disconnect()
    } catch {
      setMessage('Soly signed out. You can also disconnect Soly from Phantom’s connected sites list.')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return session
    ? <AccountWallets key={session.account.owner} session={session} disconnect={disconnect} selectedTrend={selectedTrend}
        setDeploymentBusy={setDeploymentBusy} deploymentBusy={deploymentBusy} filters={filters} setFilters={setFilters}
        onTrendSelect={selectTrend} onReset={resetDemo} />
    : <DashboardLayout signedOut={
        <section className="panel connect-panel" aria-labelledby="connect-title">
          <img className="connect-mark" src={`${import.meta.env.BASE_URL}soly-mark.svg`} width="40" height="40" alt="" />
          <h2 id="connect-title">Connect your wallet</h2>
          <p>Sign in with Phantom to open your SOLY workspace.</p>
          <button type="button" className="button-primary" onClick={signIn} disabled={busy}>Connect Phantom</button>
          <p className="connect-warning">{DEVNET_WARNING}</p>
          {message && <p role="status">{message}</p>}
        </section>
      } />
}

function AccountWallets({
  session, disconnect, selectedTrend, setDeploymentBusy, deploymentBusy, filters, setFilters, onTrendSelect, onReset,
}: DeploymentProps & {
  session: Session
  disconnect: () => void
  filters: TrendFilters
  setFilters: (filters: TrendFilters) => void
  onTrendSelect: (trend: TrendSelection) => void
  onReset: () => void
}) {
  const { account, requireCurrent, monitor } = session
  const [creatorPercent, setCreatorPercent] = useState(() => {
    try {
      return readCreatorPercent(window.localStorage, account.owner)
    } catch {
      return DEFAULT_CREATOR_PERCENT
    }
  })
  const [balances, setBalances] = useState<Awaited<ReturnType<typeof readBalances>>>()
  const [history, setHistory] = useState<WalletRecord[]>([])
  const [walletResetTime, setWalletResetTime] = useState(() => {
    try {
      return readWalletActivityReset(window.sessionStorage, account.owner)
    } catch {
      return undefined
    }
  })
  const [trades, setTrades] = useState<TradeReceipt[]>([])
  const [tradesLoaded, setTradesLoaded] = useState(false)
  const [tradeError, setTradeError] = useState('')
  const [balanceError, setBalanceError] = useState('')
  const [historyError, setHistoryError] = useState('')
  const [notice, setNotice] = useState('')
  const [depositNotice, setDepositNotice] = useState('')
  const [developerNotice, setDeveloperNotice] = useState('')
  const [signature, setSignature] = useState('')
  const [pending, setPending] = useState(false)
  const [trading, setTrading] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [showResetReview, setShowResetReview] = useState(false)
  const [settingsStatus, setSettingsStatus] = useState('')
  const [deployments, setDeployments] = useState<DeploymentReceipt[]>([])
  const [demoMints, setDemoMints] = useState(() => {
    try {
      return readDemoMints(window.sessionStorage, account.owner)
    } catch {
      return new Set<Address>()
    }
  })
  const [deploymentError, setDeploymentError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [refreshingHistory, setRefreshingHistory] = useState(false)
  const [destination, setDestination] = useState('')
  const [amount, setAmount] = useState('')
  const fetchingBalances = useRef(false)
  const fetchingHistory = useRef(false)
  const viewingActivity = useRef(false)
  const withdrawing = useRef(false)
  const resettingRef = useRef(false)
  const walletMenu = useRef<HTMLDetailsElement>(null)
  const executionAddress = account.execution.signer.address
  const treasuryAddress = account.treasury.signer.address
  const demoTokens = useMemo(() => deployments.filter(token => demoMints.has(token.mint)), [deployments, demoMints])
  const demoVersion = sessionMarkets.resetVersion(account.owner)

  useEffect(() => {
    try {
      setDeployments(readDeployments(window.localStorage, account.owner))
    } catch {
      setDeploymentError('Soly could not read this account’s saved deployment receipts.')
    }
    try {
      setTrades(readTrades(window.localStorage, account.owner))
      setTradesLoaded(true)
    } catch {
      setTradeError('Soly could not load the saved trades for this wallet.')
    }
  }, [account.owner])

  useEffect(() => {
    function closeWalletOnOutsideClick(event: PointerEvent) {
      const menu = walletMenu.current
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false
    }

    document.addEventListener('pointerdown', closeWalletOnOutsideClick, true)
    return () => document.removeEventListener('pointerdown', closeWalletOnOutsideClick, true)
  }, [])

  function recordTrade(receipt: TradeReceipt) {
    setTrades(previous => [receipt, ...previous.filter(trade => trade.signature !== receipt.signature)])
    try {
      saveTrade(window.localStorage, account.owner, receipt)
    } catch {
      setTradeError('The trade finalized, but this browser could not save its receipt. Keep the transaction link.')
    }
  }

  function recordDeployment(receipt: DeploymentReceipt) {
    setDeployments(previous => [receipt, ...previous.filter(item => item.mint !== receipt.mint)])
    const mints = new Set(demoMints).add(receipt.mint)
    setDemoMints(mints)
    try {
      writeDemoMints(window.sessionStorage, account.owner, mints)
    } catch {
      setDeploymentError('This browser could not keep the token list across refreshes.')
    }
  }

  async function refreshBalances() {
    if (fetchingBalances.current) return
    fetchingBalances.current = true
    try {
      requireCurrent()
      const current = await readBalances(devnetRpc, account)
      requireCurrent()
      setBalances(current)
      setBalanceError('')
    } catch (error) {
      setBalanceError(errorText(error, 'Devnet balances could not be refreshed. Try again in a moment.'))
    } finally {
      fetchingBalances.current = false
    }
  }

  async function refreshHistory() {
    if (fetchingHistory.current) return
    fetchingHistory.current = true
    setRefreshingHistory(true)
    try {
      requireCurrent()
      const stored = readHistory(window.localStorage, account)
      setHistory(stored)
      const { additions, incomplete } = await readRecentActivity(devnetRpc, account, stored, requireCurrent)
      requireCurrent()
      setHistory(await saveHistory(window.localStorage, navigator.locks, account, additions))
      setHistoryError(incomplete ? 'Some recent devnet activity could not be loaded. Try refreshing again.' : '')
    } catch (error) {
      setHistoryError(errorText(error, 'Recent devnet activity could not be loaded. Try refreshing again.'))
    } finally {
      fetchingHistory.current = false
      setRefreshingHistory(false)
    }
  }

  async function refresh() {
    setRefreshing(true)
    await Promise.all([refreshBalances(), refreshHistory()])
    setRefreshing(false)
  }

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => {
      void refreshBalances()
      if (viewingActivity.current && document.visibilityState === 'visible') void refreshHistory()
    }, 15_000)
    return () => window.clearInterval(timer)
  }, [session])

  async function copyAddress(value: string, report: (message: string) => void) {
    try {
      await navigator.clipboard.writeText(value)
      report('Public address copied.')
    } catch {
      report('Select the public address and copy it manually.')
    }
  }

  function downloadExecutionKey() {
    try {
      requireCurrent()
    } catch {
      setDeveloperNotice('Sign in again before exporting the execution key.')
      return
    }
    if (!window.confirm('Export the disposable execution wallet private key? Anyone with this file can spend its funds.')) return
    const blob = new Blob([exportWallet(account.execution)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'soly-devnet-execution-key.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
  }

  async function submitWithdrawal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (withdrawing.current) return
    withdrawing.current = true
    setPending(true)
    setSignature('')
    setNotice('Checking the destination, balance and network fee…')
    const preventReload = (reloadEvent: BeforeUnloadEvent) => reloadEvent.preventDefault()
    try {
      const record = await withdraw({
        rpc: devnetRpc, locks: navigator.locks, account, destination, amount, requireCurrent,
        onPending: pendingSignature => {
          window.addEventListener('beforeunload', preventReload)
          setSignature(pendingSignature)
          setNotice('Withdrawal pending. Soly is checking the original signature. Keep this tab open.')
          setAmount('')
        },
      })
      setNotice('Withdrawal confirmed on devnet.')
      try {
        setHistory(await saveHistory(window.localStorage, navigator.locks, account, [record]))
      } catch {
        const warning = 'Withdrawal confirmed. Local history could not be saved. Use the Explorer link to verify it.'
        setNotice(warning)
        setHistoryError(warning)
      }
    } catch (error) {
      setNotice(errorText(error, 'The withdrawal could not be prepared. Check devnet connectivity and your inputs.'))
    } finally {
      window.removeEventListener('beforeunload', preventReload)
      await refreshBalances()
      withdrawing.current = false
      setPending(false)
    }
  }

  function saveMonitorPreferences() {
    try {
      requireCurrent()
      saveMonitorSettings(window.localStorage, account.owner, { filters, monitoring: monitor.snapshot().monitoring })
      setSettingsStatus('Monitor preferences saved for this wallet.')
    } catch (error) {
      setSettingsStatus(errorText(error, 'Soly could not save the Monitor preferences in this browser.'))
    }
  }

  async function confirmReset() {
    if (resettingRef.current || withdrawing.current || deploymentBusy || trading) return
    resettingRef.current = true
    setResetting(true)
    try {
      await navigator.locks.request(walletWriteLock(executionAddress), { ifAvailable: true }, lock => {
        if (!lock) throw new WalletError('Wait for the pending wallet transaction to finish, then try resetting again.')
        requireCurrent()
        const empty = new Set<Address>()
        const resetTime = Math.floor(Date.now() / 1_000)
        writeWalletActivityReset(window.sessionStorage, account.owner, resetTime)
        writeDemoMints(window.sessionStorage, account.owner, empty)
        setDemoMints(empty)
        setWalletResetTime(resetTime)
        onReset()
      })
      setShowResetReview(false)
      setSettingsStatus('Demo reset. Your wallets, settings, balances and confirmed history are preserved.')
    } catch (error) {
      setSettingsStatus(errorText(error, 'Soly could not reset the demo. Try again.'))
    } finally {
      resettingRef.current = false
      setResetting(false)
    }
  }

  const resetDisabled = resetting || pending || deploymentBusy || trading

  const wallet = (
    <details className="wallet-menu" ref={walletMenu} onKeyDown={event => {
      if (event.key !== 'Escape' || !event.currentTarget.open) return
      event.preventDefault()
      event.currentTarget.open = false
      event.currentTarget.querySelector('summary')?.focus()
    }}>
      <summary>
        <svg className="wallet-solana" width="16" height="16" viewBox="0 0 32 27" aria-hidden="true">
          <path fill="#fff" d="M6 1h25l-5 5H1zm-5 10h25l5 5H6zm5 10h25l-5 5H1z" />
        </svg>
        <span className="wallet-label">Wallet</span><span className="wallet-balance">{balances ? <><CompactNumber value={formatSol(balances.execution)} /> SOL</> : 'Balance unavailable'}</span>
      </summary>
      <section className="wallet-sheet" aria-labelledby="wallet-title">
        <header className="wallet-sheet-header">
          <h2 id="wallet-title">Wallet</h2>
          <button type="button" onClick={disconnect}>Disconnect</button>
        </header>
        <section className="wallet-section" aria-labelledby="execution-wallet-title">
          <h3 id="execution-wallet-title">Execution wallet</h3>
          <p className="wallet-deposit-title">Deposit test SOL</p>
          <p>In Phantom, select <strong>Solana Devnet</strong> and send test SOL to the address below. After the transfer confirms, select <strong>Refresh balance</strong>.</p>
          <a className="wallet-deposit-address" href={devnetExplorer('address', executionAddress)} target="_blank" rel="noreferrer">{executionAddress}</a>
          <div className="wallet-actions">
            <button type="button" className="button-primary" onClick={() => copyAddress(executionAddress, setDepositNotice)}>Copy execution address</button>
            <button type="button" disabled={refreshing} onClick={refresh}>Refresh balance</button>
          </div>
          {depositNotice && <p role="status">{depositNotice}</p>}
          {balanceError && <p role="status">{balanceError}</p>}
          <p className="wallet-note">{DEVNET_WARNING}</p>
        </section>
        <form className="wallet-section wallet-withdrawal" onSubmit={submitWithdrawal}>
          <h3>Withdraw devnet SOL</h3>
          <label>Destination address <input required value={destination} onChange={event => setDestination(event.target.value)} disabled={pending} /></label>
          <label>Amount in SOL <input required inputMode="decimal" placeholder="0.01" value={amount} onChange={event => setAmount(event.target.value)} disabled={pending} /></label>
          <button type="submit" disabled={pending}>Withdraw from execution wallet</button>
          {notice && <p role="status">{notice}</p>}
          {signature && <p><a href={devnetExplorer('tx', signature)} target="_blank" rel="noreferrer">View withdrawal on devnet Explorer</a></p>}
        </form>
        <footer className="wallet-account">
          <span>Phantom account</span>
          <code>{account.owner}</code>
        </footer>
      </section>
    </details>
  )

  return (
    <DashboardLayout wallet={wallet} onNavigate={page => {
      viewingActivity.current = page === 'Activity'
      if (viewingActivity.current) void refreshHistory()
    }} panes={{
      Monitor: <div className="monitor-grid">
        <TrendMonitor key={demoVersion} monitor={monitor} filters={filters} setFilters={setFilters} onDeploy={onTrendSelect} deploymentBusy={deploymentBusy} />
        <div className="monitor-side">
          <DeploymentConsole account={account} requireCurrent={requireCurrent} refreshWallet={refresh} selectedTrend={selectedTrend}
            creatorPercent={creatorPercent} setDeploymentBusy={setDeploymentBusy} monitor={monitor}
            receipts={demoTokens} readError={deploymentError} onDeployed={recordDeployment} />
          <TrendActivity key={demoVersion} monitor={monitor} />
        </div>
      </div>,
      Holdings: <HoldingsConsole account={account} tokens={demoTokens} trades={trades} historyLoaded={tradesLoaded} executionSol={balances?.execution}
        requireCurrent={requireCurrent} refreshWallet={refresh} onTradeBusy={setTrading} onTradeSettled={recordTrade} />,
      Activity: <ActivityConsole key={demoVersion} trades={trades} deployments={deployments} sessionMints={demoMints}
        walletHistory={history} walletResetTime={walletResetTime} executionAddress={executionAddress}
        tradeError={tradeError} walletError={historyError} refreshing={refreshing || refreshingHistory} onRefresh={refresh} />,
      Settings: <section aria-labelledby="settings-title">
        <h2 id="settings-title" className="workspace-title">Settings</h2>
        {settingsStatus && <p role="status">{settingsStatus}</p>}
        <div className="settings-grid">
          <div className="panel-stack">
            <MonitorPreferences monitor={monitor} filters={filters} setFilters={setFilters} save={saveMonitorPreferences} />
            <section className="panel" aria-labelledby="deployment-settings-title">
              <h3 id="deployment-settings-title">Deployment</h3>
              <CreatorAllocationSetting owner={account.owner} value={creatorPercent} requireCurrent={requireCurrent} onSave={setCreatorPercent} />
            </section>
          </div>
          <div className="panel-stack">
            <section className="panel" aria-labelledby="environment-title">
              <h3 id="environment-title">Beta environment</h3>
              <dl className="settings-data">
                <div><dt>Network</dt><dd>Solana devnet</dd></div>
                <div><dt>Market and trends</dt><dd>Simulated</dd></div>
              </dl>
              <p>Market tape participants are illustrative. Confirmed trades transfer devnet SOL and tokens between your execution wallet and the treasury.</p>
            </section>
            <details className="panel developer-settings">
              <summary>Developer settings</summary>
              <dl className="settings-data">
                <div><dt>Treasury balance</dt><dd>{balances ? <><CompactNumber value={formatSol(balances.treasury)} /> SOL</> : 'Unavailable'}</dd></div>
                <div><dt>Treasury address</dt><dd><a href={devnetExplorer('address', treasuryAddress)} target="_blank" rel="noreferrer">{treasuryAddress}</a></dd></div>
                <div><dt>RPC endpoint</dt><dd><code>{DEVNET_RPC_URL}</code></dd></div>
              </dl>
              <p>Fund the treasury with devnet SOL so it can pay out sales.</p>
              <div className="settings-actions">
                <button type="button" onClick={() => copyAddress(treasuryAddress, setDeveloperNotice)}>Copy treasury address</button>
                <button type="button" onClick={downloadExecutionKey}>Export execution private key</button>
              </div>
              {developerNotice && <p role="status">{developerNotice}</p>}
            </details>
            <section className="panel" aria-labelledby="reset-title">
              <h3 id="reset-title">Demo session</h3>
              <p>Clear the current session’s positions, deployment list and Monitor activity. Saved receipts and devnet assets are preserved.</p>
              {showResetReview ? <div className="settings-actions">
                <button type="button" className="button-danger" disabled={resetDisabled} onClick={() => void confirmReset()}>Confirm demo reset</button>
                <button type="button" disabled={resetting} onClick={() => setShowResetReview(false)}>Cancel reset</button>
              </div> : <button type="button" disabled={resetDisabled} onClick={() => setShowResetReview(true)}>Reset demo</button>}
            </section>
          </div>
        </div>
      </section>,
    }} />
  )
}
