# Soly

Soly is a classroom prototype for assisted SPL token deployment and simulated markets on Solana devnet. The test console covers sample trend discovery, Phantom sign-in, disposable devnet wallets, SPL deployment, treasury settlement and live simulated markets.

## Run locally

1. Install Node.js 24 LTS, which includes npm.
2. In a terminal opened in the Soly folder, run `npm ci`.
3. Run `npm run dev` and keep the terminal open. Open the **Local** URL Vite prints in Chrome, usually [http://localhost:5173/soly/](http://localhost:5173/soly/).
4. Press Ctrl+C in the terminal to stop Vite when you're done.

If you see a loading message after opening `index.html` directly, use the **Local** URL from step 3 so Vite can serve the React entry script.

In Windows PowerShell, use `npm.cmd` in place of `npm` if script execution is blocked. If npm is missing from PATH and Node.js is installed in the default location, open a new terminal or run `$env:Path = 'C:\Program Files\nodejs;' + $env:Path` in the current session.

## Checks

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Check TypeScript. |
| `npm test` | Run the console, wallet, deployment, market and settlement tests offline. |
| `npm run build` | Type-check and build static files in `dist/` for the GitHub Pages project path `/soly/`. |
| `npm run preview` | Serve the build at [the local preview URL](http://localhost:4173/soly/). Run the build first. |

## Phase 2 live check

1. In Chrome, open Phantom. Under **Settings → Developer Settings**, enable **Testnet Mode** and choose **Solana Devnet**. Use a disposable Phantom account. [Phantom's testnet instructions](https://help.phantom.com/articles/5997313271699)
2. Open the local Vite URL and click **Connect Phantom**. Approve the connection and sign the Soly sign-in message. Open **Wallet** in the header to find the execution address, and go to **Settings → Developer settings** for the treasury address.
3. Under **Wallet → Execution wallet**, use **Copy execution address** and send a small amount from Phantom using **Solana Devnet**. For the live check, **0.02 devnet SOL** is enough for the deposit and withdrawal. Click **Refresh balance** after the transfer confirms. Find its transaction under **Activity → Wallet movements**.
4. In Soly, enter your disposable Phantom public address as the withdrawal destination and **0.01 SOL** as the amount. Verify there is no Phantom withdrawal prompt. Keep the tab open while it is pending, then confirm that the balance and the devnet Explorer transaction reflect the transfer and network fee.
5. Disconnect and sign in again with the same Phantom account. Verify the public addresses and confirmed history are still present. If testing with a second Phantom account, sign in again and verify that its addresses and history are separate.

The proposed classroom demo targets are 2 devnet SOL for execution and 20 devnet SOL for treasury, subject to funding availability. Send devnet SOL to the treasury's public address under **Settings → Developer settings** to fund it separately. Treasury funding is unnecessary for the withdrawal check.

Wallets are stored per browser origin and Phantom account. Keep using the same local URL to access funded wallets. Soly's local wallet keys are unencrypted and intended only for disposable devnet wallets. If a pending withdrawal tab closes, check its devnet Explorer signature and refresh activity before trying again. Refresh imports recent confirmed wallet activity and keeps previously recorded changes in this browser.

## Phase 3 live check

1. Open [the same local console used in Phase 2](http://127.0.0.1:5173/soly/) and sign in with the same Phantom account so the funded execution wallet is available.
2. Choose **Deploy** on a sample trend in Monitor. In **Assisted SPL deployment**, enter a name such as `Campus Demo` and ticker `CAMP`. With creator allocation set to **5%** in **Settings**, click **Review deployment** and check that the execution balance covers the estimate.
3. Click **Confirm deployment** once and keep the tab open. Soly signs with its execution and mint keys. Phantom approval is only needed for sign-in.
4. Wait for **Deployment finalized**. The receipt should show a supply of **1 billion** with **6 decimals**, **50 million** tokens in the creator account, **950 million** in the treasury account, revoked mint authority, disabled freeze authority and verified on-chain name and ticker. Open the **Mint address** link to check the name and ticker in devnet Explorer. Share the public deployment signature link for an independent check.

The execution wallet funds the mint, both token accounts and the metadata account, and pays the Metaplex create fee and network fee in devnet SOL. The treasury only receives tokens during deployment. The token name and ticker are permanent on new mints. The metadata URI is empty, so the placeholder image stays browser-local along with the receipt. Earlier mints retain their display names and tickers in Soly's saved receipts.

## Phase 4 live check

1. Refresh [the local dashboard](http://127.0.0.1:5173/soly/) and sign in with the same Phantom account used for the Phase 3 mint. Under **Settings → Developer settings**, copy the treasury address and send it **0.1 devnet SOL** from Phantom. Use **Refresh trade balances** in Holdings to verify funding.
2. In **Holdings**, select the Phase 3 token. Under **Trade**, review a **0.01 SOL** buy, check the token output and fee, then click **Confirm buy** once. Wait for **Trade finalized**.
3. Switch to **Sell**, leave **25%** selected, and review and confirm the sale. Wait for **Trade finalized**, then open **Activity** and share both public **Transaction** links from **Trade receipts**. Each trade should settle without a Phantom transaction prompt.

The execution wallet pays the network fee. The treasury needs real devnet SOL for sales and real SPL inventory for buys. The sale quote changes with the market and may require more treasury funding. Keep the tab open while a trade is pending.

## Phase 5 market demo

1. Sign in with the Phantom account used for deployment and find the **Price chart** in **Holdings**. The chart defaults to **1s** and also offers **5s**, **15s** and **1m** candles. Scroll over the chart or use **+** and **−** to zoom. Drag to pan, hover for OHLC, and use **Back to live** to follow new candles.
2. Select a different mint if you have more than one. Each mint has an independent directional profile and keeps running while you view another mint. Opening a trade review pauses that mint for up to 30 seconds or through settlement if you confirm.
3. Synthetic buys get smaller as the price approaches **10×** launch. After the first near-peak, synthetic buying pressure drops at high prices. Graduation triggers at **6 net virtual SOL raised** above the **3 SOL** starting reserve and stays complete.

Long decimals show four regular digits and a small fifth digit. A tiny price such as `0.000000003123` appears as `0.0₈3123`, where the subscript counts leading zeros after the decimal point. Hover a shortened amount to see its full value.

Market history lives in the current browser session. Reloading starts fresh markets and keeps confirmed trades in local history. **Activity** links settled trades to devnet Explorer.

## Phase 6 assisted deployment demo

1. Click **Connect Phantom** and approve the sign-in message. Once Soly opens your local wallets, **Monitor** shows all 13 manufactured trends. Try entering `toy soldiers` as keywords, or filter by tweet count, growth or time window. **Recent trends** jumps to an entry in the filtered list. **Stop monitoring** pauses the simulated count updates.
2. Click **Deploy** on a trend, then select a suggested name and ticker or edit them in the assisted deployment form. Set the allocation under **Settings**.
3. Click **Review deployment** to see the allocations and live fee estimate. **Confirm deployment** submits the atomic mint transaction. The Monitor activity feed shows the deployment status and the console shows the finalized receipt.

The timer starts when you click **Confirm deployment** and stops after Soly verifies the finalized mint. **Deployment time** on the receipt shows that duration, including the devnet confirmation wait.

The editable dataset is in [fixture.ts](src/core/trends/fixture.ts). Soly anchors the newest trend to page load and keeps the original time gaps for recency testing. The displayed growth percentage uses each trend's baseline tweet count. Multiple keyword terms must all match the trend's title, hashtags or keywords.

## Phase 7 holdings and reset check

1. Sign in with the same Phantom account. Under **Holdings**, check the active token balances, reference portfolio value, and real available devnet SOL. Reference P&L shows SOL and a percentage using average cost with a launch-value basis for creator tokens. **Actual net SOL from confirmed trades** reports trade proceeds and costs after fees.
2. Choose a demo token in **Holdings** and open the **Sell** tab under **Trade**. Pick **25%**, **50%**, **75%** or **100%**, or type a custom percentage such as `37.25`. Review the payout and fee. The treasury needs enough devnet SOL to cover the payout. Once a sale empties the position, its receipt and public transaction link stay visible in **Activity**.
3. To save your current filters and start/stop choice, click **Save Monitor preferences** under **Settings**. Click **Reset demo**, then **Confirm demo reset**. Check that the demo's active positions, deployment list and **This session** receipts clear. Wallet balances, settings and **All saved** receipts are preserved.

Reset clears the tab’s positions, deployment list and visible confirmed trades. Closing the Soly tab and opening a new one starts an empty demo. Refreshing the same tab keeps its active deployment list and restarts the simulations. Browser session restore can bring back the original tab. Wallets, balances, preferences and confirmed records persist. A price drop leaves the position visible until confirmed sales empty it.

## SOLY dashboard

- **Monitor** opens after Phantom sign-in. The feeds show the latest entries at the bottom. Scroll up to load older entries from this session or use **Jump to latest**. Choose **Deploy** on a trend to use the adjacent deployment pane. Expand a current-demo token under **Deployment receipts** for its Explorer links.
- **Holdings** lets you switch tokens using the tabs above the chart or the Positions list. Use the arrow keys to switch between focused token tabs. **Bond graduated** appears above the selected token's chart after graduation. The **Buy** tab shows available SOL and the **Sell** tab shows available tokens. The tape uses generated participant aliases.
- **Activity** shows trade receipts and confirmed wallet movements in separately scrollable panels. Opening Activity refreshes wallet movements, which update every 15 seconds while visible. After a demo reset, the wallet feed shows **Since reset**. Select **All saved** to inspect earlier wallet movements or trade receipts.
- **Settings** groups Monitor and deployment preferences separately from the environment, developer funding and demo reset. Use **Wallet** in the header for deposit instructions, withdrawals and disconnect.
- Use the header's **Theme** dropdown to choose Navy, Graphite, Plum or Evergreen. Soly saves the theme for this browser.

The workspace keeps quotes, drafts, and market activity in the same browser session while you navigate. Each trade quote still expires after 30 seconds.

See [PROGRESS.md](PROGRESS.md) for the checkpoint and remaining validation.
