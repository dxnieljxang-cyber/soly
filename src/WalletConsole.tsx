import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CreatorAllocationSetting } from './CreatorAllocationSetting'
import { DeploymentConsole, type DeploymentSelection } from './DeploymentConsole'
import { TrendMonitor } from './TrendMonitor'
import { devnetExplorer, devnetRpc, WalletError } from './core/blockchain/network'
import { exportWallet, loadOrCreateAccount, readHistory, recordKey, saveHistory, type LocalAccount, type WalletRecord } from './core/storage/account'
import { readCreatorPercent } from './core/storage/settings'
import { DEFAULT_CREATOR_PERCENT } from './core/deployment/token'
import { readBalances, readRecentActivity } from './core/wallet/activity'
import { formatSol } from './core/wallet/amount'
import { authenticatePhantom, getPhantom, requireCurrentAccount } from './core/wallet/phantom'
import { withdraw } from './core/wallet/withdrawal'
import { sessionMarkets } from './core/market/runtime'
import { TREND_UPDATE_MS, trendMonitor, type TrendSelection } from './core/trends/monitor'

function errorText(error: unknown, fallback: string) {
  return error instanceof WalletError ? error.message : fallback
}

interface Session {
  account: LocalAccount
  requireCurrent: () => void
}

interface DeploymentProps {
  selectedTrend?: DeploymentSelection
  setDeploymentBusy: (busy: boolean) => void
}

export function WalletConsole() {
  const [session, setSession] = useState<Session>()
  const [selectedTrend, setSelectedTrend] = useState<DeploymentSelection>()
  const [deploymentBusy, setDeploymentBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const epoch = useRef(0)
  const busyRef = useRef(false)
  const unbind = useRef<() => void>(undefined)
  const activeOwner = session?.account.owner

  useEffect(() => () => {
    epoch.current += 1
    unbind.current?.()
  }, [])

  useEffect(() => {
    if (!activeOwner) return
    const deactivate = sessionMarkets.activate(activeOwner)
    const marketTimer = window.setInterval(sessionMarkets.tick, 100)
    const monitorTimer = window.setInterval(trendMonitor.tick, TREND_UPDATE_MS)
    return () => {
      deactivate()
      window.clearInterval(marketTimer)
      window.clearInterval(monitorTimer)
    }
  }, [activeOwner])

  useEffect(() => {
    if (selectedTrend && activeOwner) {
      document.getElementById('assisted-deployment')?.scrollIntoView({ block: 'nearest' })
    }
  }, [selectedTrend, activeOwner])

  function selectTrend(trend: TrendSelection) {
    setSelectedTrend(previous => ({
      id: trend.id, title: trend.title, suggestions: trend.suggestions, revision: (previous?.revision ?? 0) + 1,
    }))
    trendMonitor.logDeployment(`Selected ${trend.title} for deployment.`)
  }

  function endSession(notice: string) {
    epoch.current += 1
    setSession(undefined)
    setSelectedTrend(undefined)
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
      setSession({ account, requireCurrent })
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

  return (
    <>
      {session && <TrendMonitor onDeploy={selectTrend} deploymentBusy={deploymentBusy} />}
      <section aria-labelledby="wallet-title">
        <h2 id="wallet-title">Wallet</h2>
        <p><strong>Devnet only.</strong> Soly stores its disposable execution and treasury private keys unencrypted in this browser. Use only devnet SOL.</p>
        {message && <p role="status">{message}</p>}
        {session
          ? <AccountWallets session={session} disconnect={disconnect} selectedTrend={selectedTrend} setDeploymentBusy={setDeploymentBusy} />
          : <button type="button" onClick={signIn} disabled={busy}>Connect Phantom</button>}
      </section>
    </>
  )
}

function AccountWallets({
  session, disconnect, selectedTrend, setDeploymentBusy,
}: DeploymentProps & { session: Session; disconnect: () => void }) {
  const { account, requireCurrent } = session
  const [creatorPercent, setCreatorPercent] = useState(() => {
    try {
      return readCreatorPercent(window.localStorage, account.owner)
    } catch {
      return DEFAULT_CREATOR_PERCENT
    }
  })
  const [balances, setBalances] = useState<Awaited<ReturnType<typeof readBalances>>>()
  const [history, setHistory] = useState<WalletRecord[]>([])
  const [balanceError, setBalanceError] = useState('')
  const [historyError, setHistoryError] = useState('')
  const [notice, setNotice] = useState('')
  const [signature, setSignature] = useState('')
  const [pending, setPending] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [destination, setDestination] = useState('')
  const [amount, setAmount] = useState('')
  const fetchingBalances = useRef(false)
  const fetchingHistory = useRef(false)
  const withdrawing = useRef(false)
  const executionAddress = account.execution.signer.address
  const treasuryAddress = account.treasury.signer.address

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
    try {
      requireCurrent()
      const stored = readHistory(window.localStorage, account)
      setHistory(stored)
      const additions = await readRecentActivity(devnetRpc, account, stored, requireCurrent)
      requireCurrent()
      setHistory(await saveHistory(window.localStorage, navigator.locks, account, additions))
      setHistoryError('')
    } catch (error) {
      setHistoryError(errorText(error, 'Recent devnet activity could not be loaded. Try refreshing again.'))
    } finally {
      fetchingHistory.current = false
    }
  }

  async function refresh() {
    setRefreshing(true)
    await Promise.all([refreshBalances(), refreshHistory()])
    setRefreshing(false)
  }

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => void refreshBalances(), 15_000)
    return () => window.clearInterval(timer)
  }, [session])

  async function copyAddress(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setNotice('Public address copied.')
    } catch {
      setNotice('Select the public address and copy it manually.')
    }
  }

  function downloadExecutionKey() {
    try {
      requireCurrent()
    } catch {
      setNotice('Sign in again before exporting the execution key.')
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
        setHistoryError('Withdrawal confirmed. Local history could not be saved. Use the Explorer link to verify it.')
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

  return (
    <>
      <p>Signed in as <code>{account.owner}</code> <button type="button" onClick={disconnect}>Disconnect</button></p>
      <h3>Execution wallet · {balances ? `${formatSol(balances.execution)} SOL` : 'Balance unavailable'}</h3>
      <p><a href={devnetExplorer('address', executionAddress)} target="_blank" rel="noreferrer">{executionAddress}</a></p>
      <button type="button" onClick={() => copyAddress(executionAddress)}>Copy execution address</button>
      <p>To deposit, switch Phantom to Solana Devnet and send devnet SOL to this address. Then refresh to load the confirmed deposit.</p>
      <details>
        <summary>Developer settings</summary>
        <CreatorAllocationSetting owner={account.owner} value={creatorPercent} requireCurrent={requireCurrent} onSave={setCreatorPercent} />
        <h3>Treasury wallet · {balances ? `${formatSol(balances.treasury)} SOL` : 'Balance unavailable'}</h3>
        <p><a href={devnetExplorer('address', treasuryAddress)} target="_blank" rel="noreferrer">{treasuryAddress}</a></p>
        <button type="button" onClick={() => copyAddress(treasuryAddress)}>Copy treasury address</button>
        <p>The presenter can fund this address with devnet SOL separately.</p>
        <button type="button" onClick={downloadExecutionKey}>Export execution private key</button>
      </details>
      <p><button type="button" disabled={refreshing} onClick={refresh}>Refresh balances and history</button></p>
      {balanceError && <p role="status">{balanceError}</p>}
      <form onSubmit={submitWithdrawal}>
        <h3>Withdraw devnet SOL</h3>
        <p><label>Destination address <input required value={destination} onChange={event => setDestination(event.target.value)} disabled={pending} /></label></p>
        <p><label>Amount in SOL <input required inputMode="decimal" placeholder="0.01" value={amount} onChange={event => setAmount(event.target.value)} disabled={pending} /></label></p>
        <button type="submit" disabled={pending}>Withdraw from execution wallet</button>
      </form>
      {notice && <p role="status">{notice}</p>}
      {signature && <p><a href={devnetExplorer('tx', signature)} target="_blank" rel="noreferrer">View withdrawal on devnet Explorer</a></p>}
      <h3>Confirmed wallet activity</h3>
      {historyError && <p role="status">{historyError}</p>}
      {history.length === 0 ? <p>No confirmed SOL balance changes loaded.</p> : (
        <ul>{history.map(record => (
          <li key={recordKey(record)}>
            {record.wallet === executionAddress ? 'Execution' : 'Treasury'} · {formatSol(BigInt(record.change))} SOL net
            {record.fee !== '0' && ` · ${formatSol(BigInt(record.fee))} SOL network fee included`}
            {' · '}<a href={devnetExplorer('tx', record.signature)} target="_blank" rel="noreferrer">View transaction</a>
          </li>
        ))}</ul>
      )}
      <DeploymentConsole account={account} requireCurrent={requireCurrent} refreshWallet={refresh} selectedTrend={selectedTrend}
        creatorPercent={creatorPercent} setDeploymentBusy={setDeploymentBusy} />
    </>
  )
}
