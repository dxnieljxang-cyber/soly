# Soly

Soly is a classroom prototype for assisted SPL token deployment and simulated markets on Solana devnet. Phase 1 provides a minimal test console and the project setup.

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
| `npm test` | Run the console and Solana SDK smoke tests offline. |
| `npm run build` | Type-check and build static files in `dist/` for the GitHub Pages project path `/soly/`. |
| `npm run preview` | Serve the build at [the local preview URL](http://localhost:4173/soly/). Run the build first. |

## Demo funding

Phase 1 requires no Phantom connection or funding and makes no RPC calls. Once Phase 2 provides wallet addresses, the proposed demo targets are 2 devnet SOL for the execution wallet and 20 devnet SOL for the treasury, subject to faucet availability. Use disposable devnet wallets for the demo.

See [PROGRESS.md](PROGRESS.md) for the checkpoint and remaining validation.
