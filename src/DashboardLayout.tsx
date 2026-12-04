import { useEffect, useRef, useState, type ReactNode } from 'react'
import { version } from '../package.json'
import discordMark from './assets/discord.svg'
import telegramMark from './assets/telegram.svg'
import './dashboard.css'

const pages = ['Monitor', 'Holdings', 'Activity', 'Settings'] as const
type Page = typeof pages[number]
const navPaths: Record<Page, string> = {
  Monitor: 'M9 3 6 21M18 3l-3 18M4 9h17M3 15h17',
  Holdings: 'M3 20h18M6 16V9m0-4v1m6 10V6m0-3v1m6 12v-5m0-4v1',
  Activity: 'M3 12h4l3-6 4 12 3-6h4',
  Settings: 'M4 7h6m4 0h6M4 12h11m4 0h1M4 17h2m4 0h10M10 5v4m5 1v4m-9 1v4',
}
const mark = `${import.meta.env.BASE_URL}soly-mark.svg`

export function DashboardLayout({ wallet, panes, signedOut }: {
  wallet?: ReactNode
  panes?: Record<Page, ReactNode>
  signedOut?: ReactNode
}) {
  const [page, setPage] = useState<Page>('Monitor')
  const main = useRef<HTMLElement>(null)
  const navigationRequested = useRef(false)

  function navigate(next: Page) {
    if (next === page) return
    navigationRequested.current = true
    setPage(next)
  }

  useEffect(() => {
    if (!navigationRequested.current) return
    navigationRequested.current = false
    main.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [page])

  return (
    <div className="dashboard" data-signed-in={Boolean(panes)}>
      <a className="skip-link" href="#workspace">Skip to workspace</a>
      <header className="dashboard-header">
        <h1 className="brand" aria-label="SOLY">
          <img src={mark} width="26" height="26" alt="" />
          <svg className="brand-wordmark" width="69" height="22" viewBox="0 0 71 22" aria-hidden="true">
            <path d="M14 3H5L2 6v3l2 2h8l2 2v3l-3 3H2M22 3h8l3 3v10l-3 3h-8l-3-3V6zM39 3v16h12M56 3v4l6 6 6-6V3m-6 10v6" />
          </svg>
        </h1>
        <div className="dashboard-wallet">{panes ? wallet : <span className="network-badge">Solana devnet</span>}</div>
      </header>
      <nav className="dashboard-nav" aria-label="Dashboard">
        {pages.map(item => (
          <button type="button" key={item} disabled={!panes} aria-current={page === item ? 'page' : undefined}
            onClick={() => navigate(item)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={navPaths[item]} /></svg>
            {item}
          </button>
        ))}
        <div className="dashboard-footer">
          <div className="dashboard-socials" aria-hidden="true">
            <img src={discordMark} width="17" height="17" alt="" />
            <img src={telegramMark} width="16" height="16" alt="" />
          </div>
          <small className="dashboard-version">v{version} beta</small>
        </div>
      </nav>
      <main id="workspace" className="dashboard-content" ref={main} tabIndex={-1} aria-label={panes ? page : 'Sign in'}>
        {panes ? pages.map(item => <div key={item} hidden={item !== page}>{panes[item]}</div>) : signedOut}
      </main>
    </div>
  )
}
