# Soly — MVP Product Requirements Document

Version 1.9 | Classroom prototype | Backend-first implementation

## 1. Objective and scope
Soly is a browser-based Solana devnet token deployment and asset management prototype. Demonstrate discovery of a synthetic Twitter trend, assisted deployment of a real SPL token, a dynamic simulated market, and real devnet asset exchanges at simulated prices. The MVP supports Level 1 (assisted deployment) only. Prioritize a reliable demonstration over production readiness.

## 2. Architecture and constraints
- React, TypeScript, Vite; GitHub repository and GitHub Pages static hosting. No dedicated backend, database, custom smart contract, paid API, or mainnet integration.
- Separate independently testable core modules (wallet, blockchain, deployment, settlement, trends, market, holdings, storage) from UI. Build a minimal browser test console first; defer visual styling.
- Use compatible Solana SDKs and standard SPL Token instructions; verify actual dependency compatibility during setup. All RPC calls and explorer links must use devnet. Fail closed if network configuration is wrong.
- Browser-local accounts keyed by connected Phantom public address. Wallet keys persist in unencrypted LocalStorage, solely for disposable devnet keypairs. Never commit keys, expose keys in logs, or request the user's Phantom private key. This is explicitly not suitable for real funds. No import feature.
- Real transaction records, wallet credentials, settings and basic local token identity records may persist. Synthetic trade histories, charts and market state are session-only. No cross-device sync. Do not silently fabricate confirmed blockchain activity.

## 3. Authentication and wallets
- Connect Phantom and request an initial signed message; verify ownership locally using the connected public key and a fresh challenge. No username/password or server authentication. Switching accounts must isolate local data and stop old account activity.
- Generate or retrieve a separate execution keypair for each local account and one treasury keypair shared by that account's demo tokens. Treasury is omitted from ordinary dashboard but accessible through developer settings for funding. Both are real devnet wallets.
- Show execution public address, copy address, live SOL balance, deposit instructions, withdraw to a valid Solana address, export private key with warning, disconnect, and real transaction history with Explorer links.
- User funds execution wallet from Phantom during demo; treasury is prefunded by presenter. External Phantom connection, sign-in and deposits can require Phantom approval. Deployments, buys, sells and withdrawals sign programmatically with Soly keypairs, without Phantom popups.
- Validate balances, fees and destination addresses; disable repeated submission while pending. Display pending/confirmed/failed state; reconcile ambiguous confirmations before retrying.
- Proposed funding targets: 2 devnet SOL execution, 20 devnet SOL treasury, adjustable based on faucet availability and trade testing. Virtual reserves do not require matching real funding.

## 4. Monitor and assisted deployment
- Preload manually prepared Twitter trends on page load; no scheduled discovery events or scraping. Include title, timestamp, total tweet count, keyword-specific counts, hashtags, growth statistics and predefined name/ticker suggestions. No simulated individual tweets.
- Counts update periodically while app is open; growth derived consistently from baseline counts. Recent trends dropdown uses preloaded historical entries. All trends visible by default. Optional filters: minimum tweet count, keywords, minimum growth, time window. Filters genuinely work on synthetic data.
- Combined activity feed for monitoring and deployment status; simple start/stop for monitoring updates. Open both Monitor feeds at the newest entries at the bottom. Scroll up for older entries. Navigation must not restart engines.
- Each trend has Deploy action, opening a short menu with suggested names and corresponding ticker. Only name and ticker editable there. Show estimated cost and confirm action. Use creator allocation from Settings. Placeholder image.
- Prevent accidental duplicate submissions; no autonomous deployment. Show estimated account funding, Metaplex create fee and network fee before confirming. The receipt includes mint and metadata addresses, confirmed signature, supply, allocation, final deployment cost and devnet Explorer links.
- Show elapsed time from deployment confirmation through finalized mint verification. Save the duration with the verified deployment receipt.

## 5. Token creation
- Standard SPL token; fixed supply 1,000,000,000; 6 decimals. Creator allocation editable in Settings (proposed default 5%); remainder goes to treasury. Validate allocation and maintain adequate inventory for trading. Mint authority revoked after minting; freeze authority disabled. No automatic initial purchase or liquidity contribution.
- Create mint and required token accounts, mint correct integer base units to execution and treasury accounts, revoke authority, confirm and verify balances. Use atomic deployment where practical; otherwise track each confirmed step and do not blindly retry partial deployments.
- Write the name (up to 32 UTF-8 bytes) and ticker (up to 10 letters or digits) as immutable on-chain metadata using the standard Metaplex Token Metadata program on devnet. Write metadata in the mint transaction before revoking mint authority and verify it on finalization. Leave the metadata URI empty. The placeholder image and receipt stay browser-local. Earlier mints retain their names and tickers in Soly's local receipts.

## 6. Market simulation
- Single browser engine with independent per-token states. On deployment randomly assign bullish, stagnant or declining directional profile; for demo diversity optionally shuffle profiles without replacement for first three tokens. Initial strong buy bias lasts a randomized 60–120 seconds. Then profile influences buy/sell probability, sizes and frequency. Never hardcode price trajectories.
- Generate synthetic trades with randomized timing and amounts. Derive prices, reserves, volume, market cap, the trade feed and candlesticks from the same accepted events. The high-resolution chart labels time and price in SOL per token. It offers 1-second, 5-second, 15-second and 1-minute intervals with zoom, panning and OHLC inspection. Keep chart history in memory for roughly 30 minutes. Use constant-product-style virtual reserves with 3 SOL and 1 billion tokens at launch. The SOL-denominated spot price is virtual SOL reserves divided by virtual token reserves. Synthetic buy sizes taper near a soft target of 10× launch price. A token's first approach to that target reduces later synthetic buy pressure at elevated prices. Executable quotes follow the reserve curve and the existing funding and inventory limits. Implied fully diluted market cap is price times total supply. Graduation triggers once at 6 net virtual SOL raised above baseline and progress stays at 100% thereafter.
- Graduation changes no real assets or contracts; increase synthetic transaction frequency noticeably (proposed 3–5x), without guaranteeing price increases. No AMM migration. Display progress bar and graduation notification.
- Actual user trades also feed the same market engine only after confirmed settlement. Use reserve-consistent executable quotes with price impact, integer rounding, and limits; serialize state updates while a trade is pending to avoid inconsistent quotes. Track virtual liquidity separately from treasury balances and actual token inventory. Reject trades exceeding either relevant reserve constraints or real available funds/inventory.
- Market simulations continue across dashboard navigation while the site is open. Keep a demo token in Holdings through negligible or zero simulated values. A position closes when confirmed sales empty its token balance, and its market then stops. Keep confirmed sales visible in that demo until reset. Synthetic market histories remain in memory.

## 7. Real treasury settlement and holdings
- Buy: execution sends devnet SOL to treasury; treasury sends quoted SPL tokens to execution. Sell: reverse transfers. Bundle both legs in one atomic Solana transaction signed by both local keypairs. Execution pays network fees. No custom program or real AMM. No trading fee beyond network costs.
- Use Buy and Sell tabs. Buy accepts a custom SOL amount and quick presets. Sell accepts 0.01% to 100% of real holdings with up to two decimal places, plus 25%, 50%, 75% and 100% presets. Show estimated output and fee. Reject insufficient SOL, tokens or treasury funds. Confirm and refresh actual balances before updating positions. Actual user trades have real Explorer signatures. Synthetic third-party trades do not move real assets.
- Holdings shows a compact list of active token balances, values and reference open P&L. The selected token has the live candlestick chart, price, implied market cap, virtual liquidity, volume, bonding progress, trade feed and trading controls. Distinguish real user trades from synthetic events.
- Portfolio: real available SOL balance, estimated token value, combined reference portfolio valuation, realized/unrealized P&L, active position count and graduated count. Show P&L in SOL and as signed percentages with gain/loss colors. Use average cost accounting. Creator allocation has no actual purchase cost, so use its launch value as the labelled reference basis for simulated performance. Distinguish reference P&L from actual net SOL cash flows and omit a percent when its cost basis is zero or unavailable. Session-only performance is acceptable.
- Post-graduation edit dropdown is visual-only: image, description, X/Twitter, Telegram, website and save control. No image processing, persistent edits or metadata update transactions.

## 8. Dashboard and settings
- Persistent navigation inspired by Discord and Notion: Monitor (landing), Holdings, Activity, Settings. No separate Deploy page. Use a geometric terminal-style SOLY wordmark, white three-square logo, terminal monospace typography and navy surfaces with pink and blue gradient accents. Show the beta version in the desktop sidebar. The global Wallet menu uses a white Solana mark.
- Fill the desktop Monitor workspace with the trend and activity feeds. Separate trend rows visually, color gains and losses, and load older activity automatically while scrolling up. Activity history covers the current session.
- Put the selected token's chart and market tape in the wide Holdings column. Use keyboard-accessible tabs for active deployed tokens and synchronize them with Positions below Buy/Sell. Show **Bond graduated** above the chart when the selected token graduates. The tape uses generated participant aliases and remains separate from confirmed trades. Show available SOL when buying and available tokens when selling.
- Activity shows confirmed trade receipts and wallet balance movements in separate sections. Each trade receipt shows the token amount, SOL exchanged, network fee, net proceeds or total paid, and the transaction link. Default to the current session's receipts and provide an explicit view of saved receipts.
- Explain the demo data and devnet environment in Settings. Retain the network and funding instructions where the user connects or moves assets with Wallet. Keep treasury funding details in Developer settings.
- Settings: basic functional inputs/toggles/save for filters, creator allocation and monitoring control; developer treasury public address/balance and funding instructions; reset demo. No advanced spending controls or agency selector required.
- Reset: stop active simulations, resolve pending operations, clear active holdings display and synthetic data, restore preloaded trend dataset, begin new session. Preserve wallet keys, real balances, settings and real transaction records. Do not reverse transfers, burn tokens or pretend old assets disappeared on-chain. Warn that old assets remain and funds may need topping up.
- The active demo is scoped to the browser tab and Phantom account. A new tab starts with an empty demo. Reset clears the visible deployment list, holdings and confirmed trades for the demo. Keep confirmed records separately in browser-local storage.
- Display long decimals with four regular digits and a subscript fifth digit. For tiny values, use a subscript to count leading zeros followed by up to four significant digits. Hovering over a shortened amount reveals the full value. Quotes and settlement retain the underlying precision.

## 9. Out of scope / roadmap
Level 0 manual and Level 2 autonomous deployment; autosell; liquidity contributions/LP positions; initial buys; advanced spending controls; private key import; historical positions dashboard; real Twitter APIs/scraping; AI generation; automated social creation; real bonding curve/AMM/migration; production wallet security; server-side automation; mainnet.

## 10. Acceptance criteria
- On a fresh browser, connect a burner Phantom, generate wallets, fund treasury and transfer devnet SOL to execution; balances update.
- Filter preloaded trends and deploy via name/ticker confirmation without Phantom transaction popup; verify mint, supply, creator/treasury distribution, authority settings and on-chain name/ticker on devnet. Open the new mint's Explorer link and check the displayed name and ticker.
- Deploy 2–3 tokens and observe dynamically different transaction-driven charts, initial momentum, bonding progress and post-graduation activity; no hardcoded price paths.
- Buy and sell via treasury without Phantom popups; verify atomic asset changes and real signatures; insufficient funds and double-click attempts handled safely.
- Verify portfolio/P&L and navigation continuity; sell all to remove active position; visual metadata menu unlocks at graduation.
- Reset clears demo state without changing on-chain balances; real history remains. Test hosted GitHub Pages separately: local development wallets will not carry across origins and need fresh funding.
- Explain generated market and trend data, participant aliases, and devnet treasury settlement in Settings. Keep confirmed trades distinct from the market tape. No suggestion of a real AMM or actual USD value for devnet SOL.

## 11. Open implementation details
Funding targets, exact reference USD rate, trade frequency/size distributions, filter semantics, and SDK versions are implementation defaults to tune during tests. Keep scope fixed; use a temporary test console before final dashboard. Development checkpoints and Git workflow will be specified separately in AGENTS.md.
