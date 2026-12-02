import { useEffect, useRef, useState, type ReactNode } from 'react'
import './dashboard.css'

const pages = ['Monitor', 'Holdings', 'Settings'] as const
type Page = typeof pages[number]

export function DashboardLayout({ wallet, panes, signedOut }: {
  wallet: ReactNode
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
    <div className="dashboard">
      <header className="dashboard-header">
        <h1>Soly</h1>
        <div className="dashboard-wallet"><span>Solana devnet</span>{wallet}</div>
      </header>
      <nav className="dashboard-nav" aria-label="Dashboard">
        {pages.map(item => (
          <button type="button" key={item} disabled={!panes} aria-current={page === item ? 'page' : undefined}
            onClick={() => navigate(item)}>{item}</button>
        ))}
      </nav>
      <main className="dashboard-content" ref={main} tabIndex={-1} aria-label={page}>
        {panes ? pages.map(item => <div key={item} hidden={item !== page}>{panes[item]}</div>) : signedOut}
      </main>
    </div>
  )
}
