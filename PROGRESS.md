# Soly development progress

## Latest checkpoint · 2026-12-01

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

Implementation on `codex/phase-2` is ready for the manual exit gate. The console supports signed Phantom authentication, per-account execution and treasury wallets, devnet balances and deposit instructions, execution key export, withdrawal with fee checks and signature reconciliation, and confirmed wallet history. The app verifies the official RPC's full devnet genesis hash before reading balances or preparing a withdrawal.

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | 12 tests passed in 4 files. Withdrawal sends and confirmation outcomes were mocked. |
| `npm run build` | Passed with asset paths under `/soly/`. |
| Local Vite in headless Chrome | A mock Phantom provider signed a real local challenge with a disposable key. Chrome generated separate wallets, read both zero balances from live devnet, and reused the same wallets on reconnect. |
| Live RPC identity | The official devnet endpoint returned the pinned genesis hash. |

## Remaining manual check

Phase 2 remains open until a user verifies Phantom approval and devnet funding in Chrome. Follow the live check in the README, including the withdrawal and its Explorer receipt. No live transfer was submitted during automated checks. Keep the checkpoint on the Phase 2 branch until the manual gate is recorded. Phase 3 follows the Phase 2 gate.
