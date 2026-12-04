# Soly development progress

## Phase 1 checkpoint · 2026-12-01

Phase 1 exit gate passed on branch `codex/phase-1`. The console shows the configured Solana devnet endpoint. React components live in `src/` and core modules in `src/core/`. The Vite build uses the `/soly/` base path for this GitHub repository.

Solana Kit 8.6.0 satisfies the `^8.5.0` peer requirement of both generated program clients. The dependency smoke test loads the System and standard SPL Token clients offline.

## Verification

Windows with Node.js 24.22.3, npm 11.21.3, and Git 2.56.0.windows.4.

| Check | Result |
| --- | --- |
| `npm install --cache .npm --fetch-retries=0 --fetch-timeout=20000` | Installed 94 packages and generated the lockfile. npm reported zero vulnerabilities. |
| `npm ci --offline --cache .npm` | Clean install from the lockfile passed after stopping the preview, which held a Vite native binary open on Windows. |
| `npm run typecheck` | Passed. |
| `npm test` | 2 tests passed in 2 files. |
| `npm run build` | Passed. Build output is in `dist/`. |
| `npm run dev -- --host localhost --port 5173 --strictPort` | Started at `http://localhost:5173/soly/`. |
| `npm run preview -- --host localhost --port 4173 --strictPort` | Preview HTML and its JavaScript bundle returned HTTP 200. Headless Chrome rendered the console and devnet label. |

## Local browser follow-up · 2026-12-01

The user manually verified that the Soly Test Console renders in Chrome through the local Vite development server.

- `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` served the console at `http://127.0.0.1:5173/soly/`. The React entry script returned HTTP 200 as JavaScript. Headless Chrome rendered the console and logged no app errors.
- Opening `index.html` directly reproduced the blank screen. Chrome blocked the module load from the file URL. The page now shows startup instructions until React mounts, and the README points to the URL printed by Vite.
- `npm run typecheck`, `npm test` (2 passed), and `npm run build` passed after the change. The built HTML still references the bundle under `/soly/assets/`.

## Phase 2 checkpoint · 2026-12-01

Phase 2 passed on `codex/phase-2`. The console supports signed Phantom authentication, per-account execution and treasury wallets, devnet balances and deposit instructions, execution key export, withdrawal with fee checks and signature reconciliation, and confirmed wallet history. The app verifies the official RPC's full devnet genesis hash before reading balances or preparing a withdrawal.

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | 12 tests passed in 4 files. Withdrawal sends and confirmation outcomes were mocked. |
| `npm run build` | Passed with asset paths under `/soly/`. |
| Local Vite in headless Chrome | A mock Phantom provider signed a real local challenge with a disposable key. Chrome generated separate wallets, read both zero balances from live devnet, and reused the same wallets on reconnect. |
| Live RPC identity | The official devnet endpoint returned the pinned genesis hash. |

## Live Chrome and devnet verification

- During the live check, the withdrawal form reported an amount format error. The parser now accepts shorthand such as `.01` and pasted values such as `0.01 SOL`, with exact lamport conversion. The user confirmed the fix. TypeScript, all 12 tests, and the production build passed again.
- Solana devnet finalized the **0.1 SOL** deposit from Phantom into the execution wallet. [Deposit receipt](https://explorer.solana.com/tx/3w99Kc3ZhJ4fRRAipKwHM7uEeAkQXnVdZACMq93c7As1wQwX7BVb3njD4FYTmDqHmy4ZivsxGCrS6Pi2rT22k1xm?cluster=devnet)
- The user confirmed that Soly showed the withdrawal as confirmed with no Phantom withdrawal prompt. The public devnet RPC verified a finalized **0.01 SOL** return transfer and a **0.000005 SOL** network fee paid by the execution wallet. [Withdrawal receipt](https://explorer.solana.com/tx/3ETs6UWA6FNAuNnnwCKvbvnctiFrAbBjEqrxDC1gMn3vYqFxyVzfbbo2PbZnUGj3Xy3SPZKBqSEcRLNa87wQtXxt?cluster=devnet)

## Phase 3 checkpoint · 2026-12-01

Phase 3 passed on `codex/phase-3`. The test console reviews the name, ticker, allocation and cost before sending one atomic transaction. The transaction creates the standard SPL mint and both token accounts, distributes the fixed supply, and revokes mint authority. Soly checks the finalized on-chain accounts before saving the local receipt.

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | 17 tests passed in 5 files. Deployment tests decoded the instruction plan, verified the signed message and account data, and mocked submission and finality. |
| `npm run build` | Passed. |
| Headless Chrome with mocked Phantom | Received a live devnet estimate of 0.0020597 SOL including a 0.00001 SOL network fee, rendered the default 5%/95% split, and blocked an unfunded deployment before broadcast. |

## Live SPL deployment verification

- The public Solana devnet RPC verified the user's successful, finalized deployment at slot 528525304. One transaction created the mint and both token accounts, minted both allocations, and revoked mint authority. The execution wallet and the new mint were the two signers. The network fee was 0.00001 SOL. [Deployment receipt](https://explorer.solana.com/tx/581EqzAMuuzxkRaExpaocaovACumQMSvyXTLYxXmBzLyNwKzDcPuqocFhr4Tx7kifD7YF4tVhSYgRN4KvM4Jbm1H?cluster=devnet)
- The finalized SPL mint has **1 billion tokens** with **6 decimals**. Mint and freeze authorities are both unset. The creator account has **50 million** tokens and the treasury account has **950 million**. [Mint](https://explorer.solana.com/address/9etpxgcfAsypceexu6jhKZR3pQUUzmuDWU9HGswpQJYw?cluster=devnet)

## Phase 4 checkpoint · 2026-12-01

Phase 4 passed on `codex/phase-4`. The test console quotes buys and sells from virtual reserves using integer base units. Both real transfers use one transaction signed by execution and treasury. Soly verifies both finalized balance changes and the fee before advancing the virtual reserves and saving a receipt.

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | 26 tests passed in 7 files, covering reserve math, rounding, fee and inventory limits, stale quotes, duplicate submissions, and confirmed or failed results. |
| `npm run build` | Passed. |
| Headless Chrome | Reviewed a 0.01 SOL buy and a 25% sale with mock account balances and live devnet fee quotes. No trade was submitted. |
| Read-only devnet simulation | The verified Phase 3 mint simulated a 0.01 SOL buy successfully. Both simulated SOL and SPL balances matched the quote, including the 0.00001 SOL fee. The treasury had 0 devnet SOL, so the sale was blocked before simulation. |

## Live treasury settlement verification

The public Solana devnet RPC verified both finalized trades. Each transaction contains one SOL transfer and one checked SPL transfer, signed by the execution and treasury wallets. The execution wallet paid a 0.00001 SOL fee on each trade. The transfer amounts match the reserve formula in both directions.

- Buy at slot 528531411. The execution wallet paid 0.01 SOL and received 3,322,259.136212 tokens. It then held 53,322,259.136212 tokens, including the original 50 million creator tokens. [Buy receipt](https://explorer.solana.com/tx/3p584R9whhwdokwprDJJaEXaFm3V191JhxMze6Mzqs1tK5AgL6uQZi6Yu7hhJtURu2ec6kiHciJs6g4ctajFgMFK?cluster=devnet)
- Sell at slot 528531518. The execution wallet sold 25% of its full holding, or 13,330,564.784053 tokens, for 0.039727396 SOL from the treasury. After both trades and fees, the execution wallet had 0.029707396 SOL more and 10,008,305.647841 fewer tokens than before the buy. [Sell receipt](https://explorer.solana.com/tx/2yh5vutnBUb31UnFBaKe5z1gafvKPsTZVXq7pzvJmUoiNvgoJizBpRdophbDDkquKfTgkX2CKoQmXNdsB3geMRiE?cluster=devnet)

## Phase 5 checkpoint · 2026-12-01

Phase 5 passed on `codex/phase-5`. Each mint runs independently with a randomly assigned directional profile, an initial buy bias lasting 60–120 seconds, and randomized trade timing and size. One session-only engine produces reserves, price, volume, implied market cap, virtual liquidity, the chart and the feed. Simulated graduation occurs once, at 8.5 SOL of net virtual inflow above the 3 SOL starting reserve, and increases the scheduled trade frequency fourfold.

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | 31 tests passed in 8 files. Seeded RNG and fake clocks verified profile behavior, independent markets, coherent event-derived metrics, the one-time graduation threshold and faster scheduling, and quote holds. Settlement regression tests verified that only finalized trades enter the market feed. |
| `npm run build` | Passed. |
| Headless Chrome at `http://127.0.0.1:5173/soly/` | With a mock Phantom provider and two fixture mints, Chrome rendered the live canvas price line. It verified that both markets kept their counts when switching tokens and that reviewing a quote paused only that mint. The check submitted no transaction. |

No manual action is required for this phase. Phase 6 adds preloaded trends, filters and assisted deployment and awaits approval.

### Volatility adjustment · 2026-12-01

Simulated order sizes now scale with virtual liquidity, with a cap based on 30 virtual SOL. A 28% chance of a larger order applies to both buys and sells. Seeded tests verify sharp upward and downward price changes before and after graduation, along with the sizing cap. All 34 tests, TypeScript checks and the production build passed.

### Chart cadence adjustment · 2026-12-01

Before graduation, the three profiles now schedule simulated trades 1.8–2.2 seconds apart with randomized timing. The chart updates from each accepted trade. Graduation applies the existing fourfold speed increase. Headless Chrome observed two updates in about 3.8 seconds. All 35 tests and the type-checked production build passed.

### One-second candlesticks · 2026-12-02

The user's candlestick request supersedes the PRD's line chart format. Soly builds one-second open, high, low and close values from the same accepted trades as the reserves and feed. The chart leaves intervals without trades empty. The larger simulated order chance is now 34%, with a 16–36% sizing range applied to both directions and the existing liquidity cap.

All 37 tests and the type-checked production build passed. Tests covered candle boundaries, retention, and sharper moves before and after graduation. Headless Chrome rendered both green and red candles, verified token switching and quote holds, and observed two pre-graduation updates in about 3.8 seconds.

## Phase 6 checkpoint · 2026-12-02

Phase 6 passed on `codex/phase-6`. Monitor preloads six replaceable sample trends, derives growth from baseline counts, and periodically updates totals and keyword counts. Filters cover tweet count, keywords, growth and recency. The recent trends dropdown and combined activity feed use the same monitor data. Deploying from a trend offers paired name and ticker suggestions, accepts edits, reads the saved per-account creator allocation from Developer settings, and reuses the verified atomic SPL deployment engine.

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | 42 tests passed in 10 files, including combined filters, count and keyword updates, fixture suggestions, monitoring controls, allocation isolation and deployment regressions. |
| `npm run build` | Passed. |
| Headless Chrome at `http://127.0.0.1:5173/soly/` | Verified all four filters, recent trend options, stop/start behavior, selecting a trend before signing in, editable name/ticker, and a saved 7.5% allocation after reconnect. The live quote showed 0.0020597 SOL total. The unfunded execution wallet was blocked before broadcast. Existing markets and quote holds also passed. |

Phase 7 covers holdings, portfolio and P&L, settings, and reset.

### Manufactured trend dataset · 2026-12-02

Replaced the six classroom examples with all 13 rows from `soly_trends.csv`. The fixture preserves the source fields and timestamp gaps, anchoring the newest row to page load for repeatable recency tests. With user approval, the full AMLO trend title was kept and its token suggestion shortened to **AMLO Masacres (AMLO)**. An extra comparison checked every imported field against the CSV. All 42 tests and the type-checked production build passed, and Vite served the updated fixture.

The user reported that Monitor appeared while signed out. Monitor now opens after Phantom signature verification and local wallet loading, and its timer stops when the session ends. Headless Chrome verified the hidden state before and during sign-in, all 13 trends and assisted deployment selection after sign-in, and the hidden state after disconnect. All 43 tests and the type-checked production build passed.

### On-chain token name and ticker · 2026-12-02

With user approval, PRD 1.2 adds immutable Metaplex name and ticker metadata to new devnet deployments. The atomic mint transaction writes metadata before revoking mint authority. The URI is empty and the placeholder image stays local. The quote itemizes account funding, the Metaplex create fee and the network fee. Soly verifies the metadata and token accounts after finalization before saving a receipt with the actual debit. Earlier receipts still load with their local identities.

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | 43 tests passed in 10 files. Coverage includes metadata instruction order, UTF-8 limits, account verification and insufficient funds. |
| `npm run build` | Passed. Vite warned that the JavaScript chunk exceeds 500 kB. |
| Read-only devnet simulation | The transaction produced verified `Soly Metadata Check` (`SMC`) metadata, fixed supply, allocations and revoked authorities. The simulated debit matched the quote of 0.013952325 devnet SOL (0.003942325 account funding, 0.01 Metaplex, 0.00001 network). No transaction was broadcast. |
| Headless Chrome at `http://127.0.0.1:5173/soly/` | Rendered the name and ticker and itemized quote. An unfunded disposable wallet was blocked before broadcast. No browser runtime errors were observed. |

Checkpoint branch is `codex/token-metadata`.

The public devnet RPC verified the finalized Gilla (`GILLA`) deployment. The mint's Metaplex account contained the name and ticker. The transaction credited the execution wallet with 50,000,000 GILLA and the treasury with 950,000,000 GILLA. The execution wallet still held its full allocation at the time of the check. [Deployment transaction](https://explorer.solana.com/tx/5sBgpmjqDTk4hK12EAW5CJHgb9atiYvSM1gLUxKqt8ASJpJFieKA7FjsdiEXZQhyMfirJBi4stW2hcXcTWSz5K7G?cluster=devnet)

### Deployment timer · 2026-12-02

The assisted deployment form counts elapsed time from **Confirm devnet deployment** through final verification. Verified receipts save the duration and display it to the nearest tenth of a second. If deployment fails, the timer clears without saving a receipt. Older receipts remain readable without a duration.

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | 43 tests passed in 10 files. |
| `npm run build` | Passed with the existing Vite warning for a JavaScript chunk over 500 kB. |
| Headless Chrome at `http://127.0.0.1:5173/soly/` | Mocked deployments verified that the timer stays hidden during quote review, advances after confirmation, clears on failure, and saves a fixed duration that persists across reconnect. No transaction was sent or browser exception observed. |

The timer can be observed on the next live deployment. Phase 7 awaits approval.

## Phase 7 checkpoint · 2026-12-02

Holdings, portfolio, account settings and reset are implemented on `codex/phase-7`. Live devnet token balances determine active positions. The market stops for zero and negligible holdings at the one-cent cutoff, using a fixed $100/SOL reference rate. The portfolio uses average cost, launch value for the creator allocation, verified trade amounts and network fees. Actual trade cash flow is shown separately. Soly leaves reference P&L unavailable if saved records and live holdings do not reconcile.

Settings can save the Monitor filters and start/stop preference per Phantom account. The reset action acquires the wallet transaction lock, clears the account's simulated markets and active demo holdings, restores the sample trends, and preserves settings, wallets, chain assets and confirmed records. Reset applies within the current page, including reconnecting. Reloading starts a fresh simulation from existing balances and receipts.

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | 51 tests passed in 12 files. Tests include average cost, fee handling, the archive threshold, sell-all settlement, settings isolation, and owner-scoped market and trend reset. |
| `npm run build` | Passed with the existing Vite JavaScript chunk size warning. |
| Headless Chrome at `http://127.0.0.1:5173/soly/` | Mocked two positions, verified pending and finalized sell-all behavior, checked reference P&L against actual cash flow, and checked reset against a held wallet lock. After reset and reconnect, the mock SOL balance, Monitor preferences, creator allocation, and wallet, deployment and trade records remained available. No broadcast or browser exception occurred. |
| Read-only devnet sell-all simulation | Resolved the actual 50,000,000 GILLA holding. With eight synthetic sells to reach an affordable quote, both simulated transfers matched the plan. The simulated execution token balance reached zero and the payout was 0.053474055 devnet SOL with a 0.00001 SOL fee. Live wallet and token balances were unchanged after the simulation and local reset. |
| Live disposable wallet test | The official devnet faucet returned HTTP 410 when asked to fund a separate test wallet. The test spent no existing funds and did not submit a trade. |

The remaining live gate is a confirmed 100% sale and reset in the funded browser. Follow the Phase 7 steps in the README, then share the sale's public Explorer link and whether reset kept balances and confirmed records visible.

## Phase 8 dashboard checkpoint · 2026-12-02

The user briefly tested Phase 7 and approved a bare-bones dashboard to continue testing. The work on `codex/phase-8` adds a persistent Monitor, Holdings and Settings sidebar and a global devnet SOL balance and Wallet menu. Monitor puts deployment and activity beside the trend list. Holdings groups portfolio metrics above the position list and selected token's chart and controls. Settings groups monitoring and deployment preferences, treasury funding and reset. The panes stack at narrow widths.

Dashboard navigation keeps the workspace mounted, including selections, drafts, trade reviews, pending confirmations and live market activity. A graduated token reveals a disabled metadata preview. The implementation uses the existing wallet, settlement, deployment and storage paths.

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | 51 tests passed in 12 files. |
| `npm run build` | Passed with the existing Vite JavaScript chunk size warning. |
| Headless Chrome at `http://127.0.0.1:5173/soly/` | Visually inspected desktop and mobile layouts and verified the sidebar, global Wallet, Phantom gating, shared preferences, deployment draft and quote, selected token and continuing markets across navigation. Tested the disabled graduated metadata preview, mocked sell-all across views, reset and retained records. No transaction was broadcast. |

Manual testing with the funded Phantom account remains open for the dashboard, including the Phase 7 live sale and reset. Phase 9 visual styling and hosting are deferred.

### Demo lifetime and dashboard layout · 2026-12-03

The current demo is scoped to the tab and Phantom account. Manual reset clears its deployment list, positions, markets and Monitor activity. A fresh tab opens an empty demo. Reloading the same tab keeps its deployment list, and a browser-restored tab can resume the original session. Confirmed receipts, transactions, wallets, preferences and on-chain balances are preserved.

Monitor now opens its trend and activity feeds at the newest entries at the bottom. Scroll up to read older entries or use **Jump to latest**. New activity records say **Updated 13 monitored trends** for the current dataset. Holdings uses a compact numeric list with estimated value and open P&L, beside a single chart for the selected token.

`npm run typecheck`, `npm test` (52 passed in 13 files), and `npm run build` passed. Vite retains its existing bundle size warning. Isolated Chrome verified exact activity text, scroll anchoring while reading older entries, one chart when switching between two positions, reset hiding receipts while retaining the records, a mocked deployment, same-tab refresh, and an actual tab close followed by a fresh tab with the same wallet. No transaction was broadcast. The funded dashboard check remains open.

### Trade history, price cap and chart controls · 2026-12-03

Holdings shows only confirmed trades for the current demo. Sellout receipts stay visible until reset, with all saved receipts retained. A token stays in Positions through a price collapse or a balance change outside Soly. Confirmed sales close a position when they exhaust its token balance. New trade receipts record the verified post-trade token balance. Older receipts can reconcile against the creator allocation and saved trades.

The reserve engine caps the SOL spot price at 10× launch across all profiles. Synthetic buys fit within the cap and executable buys above it fail at quote review. Graduation moved to 6 net virtual SOL because the 3 SOL starting reserve reaches 10× at roughly 6.49 net virtual SOL. The chart shows 1s, 5s, 15s and 1m candles with hover OHLC, drag and keyboard panning, and a return to live data. Approximately 30 minutes of candles stay in memory.

`npm run typecheck`, `npm test` (57 passed in 13 files), and `npm run build` passed. Vite retains its existing bundle size warning. Isolated Chrome verified chart intervals, mouse panning, return to live, a 99.99% simulated drawdown retaining a position, mocked sellout closure, and current-demo trade filtering across reset and a fresh tab. No live transaction was submitted.

### Gradual price peak and terminal controls · 2026-12-03

The user replaced the 10× hard cap with a soft target. Synthetic buys taper as prices climb and elevated prices attract less simulated buying after the first near-peak. Quotes use the original reserve curve with the existing balance and inventory checks. Ten seeded bullish runs peaked between 9.57× and 9.85× launch price over ten simulated minutes.

The chart uses device pixel density, narrower candles, labeled time and SOL price axes, pointer-centered wheel zoom, zoom buttons and drag panning. Positions and reference portfolio P&L show signed percentages with gain and loss colors. Buy and Sell use keyboard-accessible tabs. The Sell tab offers 25%, 50%, 75% and 100% presets and accepts custom percentages to two decimal places.

`npm run typecheck`, `npm test` (59 passed in 13 files), and `npm run build` passed. Vite retains its existing bundle size warning. Isolated Chrome at 2× density verified the canvas resolution, thin bars, axis labels, wheel zoom in both directions, interval changes, drag panning, green/red P&L, tab keyboard navigation, and a 37.25% sell quote. It also verified the 100% preset with mocked settlement and reset. The funded dashboard check remains open.

### Compact decimals · 2026-12-03

Long amounts use four regular decimal places and a subscript fifth digit. Tiny prices and amounts show a leading-zero count and up to four significant digits. The formatting applies to chart labels, price readouts, holdings, wallet figures and trade/deployment amounts. Shortened HTML values reveal the full number on hover. Quote and settlement precision is preserved.

`npm run typecheck`, `npm test` (62 passed in 14 files), and `npm run build` passed. Isolated Chrome verified the wallet example `305.6928₃`, launch price `0.0₈3`, compact chart axes and candle readouts, and the exact fee tooltip while reviewing a mocked trade. The funded dashboard check remains open.

## Phase 9 visual checkpoint · 2026-12-03

The user supplied design direction for the visual pass. On `codex/phase-9`, SOLY uses the supplied navy `#1A2738`, a white three-square logo, and a responsive terminal layout. Monitor retains its newest-at-bottom feeds. Holdings puts one selected-token chart next to the order ticket on desktops and above it on narrow screens. Buy shows available SOL, Sell shows available tokens, and the shared header identifies Solana devnet. Treasury funding stays in Developer settings.

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | 62 tests passed in 14 files. |
| `npm run build` | Passed with the existing Vite JavaScript chunk size warning. |
| Vite development server and isolated Chrome | Visually checked sign-in, Monitor, Holdings, Settings and Wallet. Checked the 1440px desktop layout and responsive layouts at 390px and 320px. Verified chart intervals, pan and zoom, trade balance labels, custom sell review, mocked sale and deployment, and reset followed by a fresh tab. No browser exception or transaction broadcast. |
| Local production preview | Chrome rendered at `http://127.0.0.1:4173/soly/`. The logo, JavaScript and stylesheet returned HTTP 200 under `/soly/`. |

The UI checkpoint is local. GitHub Pages publishing awaits approval. The funded sell-all and reset check and a separate hosted demo verification remain open.

### Terminal layout refinements · 2026-12-03

SOLY now uses monospace type, blue and dark pink gradient accents, a sidebar beta version, and the Solana mark on Wallet. Monitor fills the desktop workspace. Negative growth is red, trend cards have their own spacing, and the activity feed loads older entries as the user scrolls up. The activity history lasts for the current session.

Holdings gives the chart the wider column and places Positions below Trade. The selected position has a brighter card. The scrollable market tape uses green buys, red sells, and generated participant aliases. Confirmed trades remain a separate list. Settings explains the devnet environment and generated data. Wallet retains network-specific funding instructions.

`npm run typecheck`, `npm test` (63 tests in 14 files), and `npm run build` passed. Vite retains its existing chunk-size warning. Isolated Chrome verified the aligned feed bottoms, the negative growth style, loading all 83 test activity items in batches while preserving the scroll position, the wider chart, the highlighted position, and both trade colors. Responsive checks covered widths of 1440, 390 and 320 pixels. Mocked deployment, trades and reset passed without broadcasting a transaction.

### Token tabs and wallet activity · 2026-12-03

Holdings has a tab strip for active deployed tokens. Tabs, Positions, the selected chart, and the trade ticket share the same selection. Graduated tokens show **Bond graduated** above their chart. The wallet uses a white inline Solana mark and a scrollable confirmed activity list with signed SOL changes, fees, and Explorer links. Monitor uses flatter rows and lighter text weights. The SOLY wordmark uses the dashboard's monospace font.

`npm run typecheck`, `npm test` (63 tests in 14 files), and `npm run build` passed. The existing chunk-size warning remains. Isolated Chrome verified pointer and arrow-key tab switching, synchronized Positions, removal of a tab after full settlement, the graduation badge at 100%, the white Wallet mark, and scrolling through 16 fixture wallet entries. Desktop and mobile layouts and the local production preview rendered. Deployment, settlement and reset used mocked data, with no transactions broadcast.

### Activity, Settings and wordmark · 2026-12-04

Activity sits between Holdings and Settings. It shows confirmed trade receipts and wallet movements, including token and SOL amounts, network fees, net proceeds or total paid, and Explorer links. The trade list defaults to **This session**. **All saved** shows receipts retained across resets. Settings groups Monitor and deployment preferences separately from the environment, developer funding and reset. The three-square icon now sits beside a custom geometric SOLY wordmark.

`npm run typecheck`, `npm test` (63 tests in 14 files), and `npm run build` passed. Vite retains its existing chunk-size warning. Isolated Chrome verified Activity on desktop and at 320px, the trade receipt and net SOL after a mocked sellout, wallet movement timestamps and links, the saved receipt filter, reset, a fresh tab, saving creator allocation, developer funding controls and the production preview. No transaction was broadcast. The live funded check and GitHub Pages publishing remain open.

### Holdings tab polish · 2026-12-04

The token strip uses evenly sized, rounded tabs, a deeper background, and a selected tab that connects visually to the chart. Tickers have separate labels and long names truncate within the tab. TypeScript, all 63 tests, and the production build passed. Isolated Chrome checked spacing at 1440px, long-name truncation and horizontal scrolling at 320px, and that keyboard selection brings the active tab into view. No transaction was broadcast.

### Monitor feed grouping · 2026-12-04

Trends are spaced as individual messages with subtle backgrounds and timestamps beside their titles. TypeScript, all 63 tests, and the production build passed. Isolated Chrome verified desktop and mobile spacing, newest-at-bottom scrolling, Jump to latest, and the trend's assisted deployment action with mocked data.

### Wallet, chart and Activity refinements · 2026-12-04

Wallet separates execution wallet funding from withdrawals and puts the Solana Devnet deposit instructions beside the public address and refresh controls. Static Discord and Telegram marks sit above the desktop beta label. Holdings has a taller chart with the usage hint beside its header. Activity aligns both histories at the bottom of the desktop workspace, with separate scroll regions for receipts and wallet movements. Recent trends now scrolls within the trend feed and keeps the requested entry in view during count updates.

`npm run typecheck`, `npm test` (63 tests in 14 files), and `npm run build` passed. The existing Vite chunk warning remains. Isolated Chrome verified the Wallet copy action, both icons, chart height and controls, independent scrolling with 16 wallet movements and 17 saved trades, and repeated jumps to the same older trend across an update. The check used mocked transactions and broadcast nothing.

### Wordmark, color themes and chart readout · 2026-12-04

The header uses the chosen dot-matrix SOLY wordmark. Its theme picker applies Navy, Graphite, Plum or Evergreen to the dashboard and chart and saves the choice in the browser. Wallet closes on outside clicks and Escape. The time range and OHLC readout sit beside the chart instructions above a taller plot.

`npm run typecheck`, `npm test` (63 tests in 14 files), and `npm run build` passed. The existing Vite chunk warning remains. Isolated Chrome verified all four palettes, persistence across sign-in and reload, the production wordmark asset, Wallet dismissal, the larger desktop and phone chart, and the relocated readout during zoom and panning. Theme changes preserved the selected chart and market data. No transaction was broadcast.

### GitHub Pages attempt · 2026-12-04

Source `e700008` was pushed to `codex/phase-9` and its verified static build `c1f3cda` to `gh-pages`. GitHub rejected Pages activation with HTTP 422 because the current plan does not support Pages for this private repository. The intended URL returned HTTP 404. Publishing was then paused at the user's request. Repository visibility and `main` remain unchanged. Hosted validation is pending.

### Wallet movements refresh and reset · 2026-12-04

Activity checks for confirmed devnet wallet balance changes on entry and every 15 seconds while visible. A temporary lookup failure no longer discards confirmed movements from other successful lookups. Reset defaults the wallet feed to **Since reset** in the current tab and Phantom account. **All saved** still displays earlier confirmed records.

`npm run typecheck`, `npm test` (65 tests in 14 files), and `npm run build` passed. The existing Vite chunk-size warning remains. Isolated Chrome with mocked devnet RPC verified new deposits on Activity entry, automatic refresh, reset filtering, **All saved**, and a deposit arriving after reset. Reloading and signing in again in the same tab preserved the reset cutoff. No browser errors or live transactions occurred.

### Market startup during balance lookup failures · 2026-12-04

Markets now start from the current demo's verified deployment receipts. A stalled devnet holdings lookup previously left both the chart and market tape waiting. Holdings still reports unavailable balances, and real trades still require successful devnet balance checks. Reset clears active charts and markets.

`npm run typecheck`, `npm test` (65 tests in 14 files), and `npm run build` passed. The existing Vite chunk-size warning remains. An isolated Chrome check reproduced the stall before the fix. After the fix, mocked devnet balance failures left the chart drawing candles and the tape updating. The check also verified navigation, the 5-second chart, quote rejection during the outage, balance recovery, and reset. No browser errors or live transactions occurred. Publishing remains paused.

### Dashboard regression and chart hover · 2026-12-04

Chrome reproduced a 22 px chart jump when the cursor crossed between candles and empty intervals at 390 px. The chart now keeps its range, timestamp, and OHLC cells in a stable layout. Pointer tests found no chart geometry changes at 320, 390, 540, 1024, and 1440 px.

- `npm run typecheck`, `npm test` (65 tests in 14 files), and `npm run build` passed. The production preview rendered under `/soly/`. The existing Vite chunk-size warning remains.
- Isolated Chrome covered Phantom gating and reconnect, execution and treasury address copy, key export confirmation, withdrawal validation and mocked confirmation, trend filters and activity scrolling, saved monitoring and creator allocation, deployment review and timer success and failure, token selection, chart intervals and navigation, market activity during a balance outage, simulated graduation, buy and sell-all, P&L, transaction receipts, wallet movement refresh, reset, tab isolation, desktop and mobile layouts, and saved themes. No real transaction was broadcast in these checks.
- Live devnet returned the previously shared withdrawal, mint, buy, and sell as finalized. Unsigned simulations passed for metadata deployment, buy, and sell. The first sell simulation request was rate limited and passed on retry. A fresh funded run was blocked by HTTP 410 from the public devnet faucet. GitHub Pages publishing remains paused.

### GitHub release checkpoint · 2026-12-04

Application commit `a292566` includes the stable chart hover, wallet movement refresh and reset filter, and independent market startup. The release source branch is `codex/phase-9`. The matching deployment branch commit is `9e61fff` on `gh-pages`.

`npm run typecheck`, `npm test` (65 in 14 files), and `npm run build` passed. The production preview returned HTTP 200 for the HTML, JavaScript, CSS, and logo under `/soly/`. GitHub reports a private repository with Pages disabled. To publish on an eligible plan or with a public repository, select **Deploy from a branch**, `gh-pages`, **/(root)** under Settings → Pages.
