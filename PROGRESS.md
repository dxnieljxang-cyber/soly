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

## Next phase

No known Phase 1 blockers or manual actions. Phase 2 awaits approval. Its gate requires a browser check of Phantom authentication and devnet funding. GitHub Pages publishing and hosted verification are scheduled for Phase 9, with publishing subject to approval.
