import { useEffect, useRef, useState, type ReactNode } from 'react'
import { version } from '../package.json'
import discordMark from './assets/discord.svg'
import solyWordmark from './assets/soly-dot-matrix.svg'
import telegramMark from './assets/telegram.svg'
import { DashboardThemeContext, dashboardThemes, readDashboardTheme, saveDashboardTheme } from './dashboardTheme'
import './dashboardThemes.css'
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

export function DashboardLayout({ wallet, panes, signedOut, onNavigate }: {
  wallet?: ReactNode
  panes?: Record<Page, ReactNode>
  signedOut?: ReactNode
  onNavigate?: (page: Page) => void
}) {
  const [page, setPage] = useState<Page>('Monitor')
  const [theme, setTheme] = useState(readDashboardTheme)
  const main = useRef<HTMLElement>(null)
  const navigationRequested = useRef(false)

  function navigate(next: Page) {
    if (next === page) return
    navigationRequested.current = true
    setPage(next)
    onNavigate?.(next)
  }

  function changeTheme(value: string) {
    const selectedTheme = dashboardThemes.find(option => option === value)
    if (!selectedTheme) return
    setTheme(selectedTheme)
    saveDashboardTheme(selectedTheme)
  }

  useEffect(() => {
    if (!navigationRequested.current) return
    navigationRequested.current = false
    main.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [page])

  return (
    <DashboardThemeContext.Provider value={theme}>
      <div className="dashboard" data-signed-in={Boolean(panes)} data-theme={theme}>
        <a className="skip-link" href="#workspace">Skip to workspace</a>
        <header className="dashboard-header">
          <h1 className="brand" aria-label="SOLY">
            <img className="brand-mark" src={mark} width="26" height="26" alt="" />
            <img className="brand-wordmark" src={solyWordmark} width="76" height="23" alt="" />
          </h1>
          <div className="dashboard-wallet">
            <label className="theme-picker">
              <span>Theme</span>
              <select aria-label="Color theme" value={theme} onChange={event => changeTheme(event.target.value)}>
                {dashboardThemes.map(option => <option key={option}>{option}</option>)}
              </select>
            </label>
            {panes ? wallet : <span className="network-badge">Solana devnet</span>}
          </div>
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
    </DashboardThemeContext.Provider>
  )
}
