# Soly — Codex development instructions

## 1. Source of truth
- Read `PRD.md` and the current `PROGRESS.md` (if present) before changing code. This is a barebones classroom MVP; prioritize a reliable live demonstration over production architecture.
- Implement only the approved Level 1 assisted deployment scope. Do not reintroduce roadmap features or add paid services. If a requirement conflicts with a newer explicit user instruction, document the change and update the relevant requirements with approval.
- The user is a beginner. Handle code, commands and tests yourself where permitted; explain required manual steps in plain language.

## 2. Architecture and dependencies
- Use React, TypeScript and Vite; static GitHub Pages hosting. No server, external database, custom smart contract, AMM SDK or live Twitter API.
- Inspect the existing repository, Node/npm versions and dependency requirements before installing. Choose mutually compatible maintained Solana libraries; commit the lockfile. Use npm and the existing conventions; avoid unnecessary dependencies and large upgrades.
- Keep wallet, deployment, settlement, trends, market, holdings and storage logic in reusable, independently testable modules, separate from React components. Keep shared runtime state independent of dashboard navigation.
- Build a minimal browser test console first. Final UI styling is a separate phase; do not redesign or polish prematurely. Preserve the Monitor, Holdings, Settings and global Wallet structure in the PRD.
- Configure static hosting for the actual repository base path; avoid server-only routing and runtime secrets. Verify a production build before deployment.

## 3. Devnet and wallet boundaries
- Solana devnet only. Validate configured network and fail closed on mismatch; never fall back to mainnet. Use devnet Explorer links.
- Phantom connects and signs an initial fresh authentication challenge; verify locally. Isolate accounts by Phantom public address. Never request or handle Phantom private keys or seed phrases.
- Generate disposable execution and treasury keypairs in the browser, persist locally per PRD, and sign app transactions programmatically. No user wallet popups for deployment, buys, sells or Soly withdrawals. External Phantom sign-in and deposits may require approval.
- Unencrypted LocalStorage is explicitly approved for disposable devnet wallets only. Show an appropriate warning. Do not hardcode, commit, log or transmit private keys, or embed a shared funded key in a build. Keep private-key export explicit; no import feature. Do not include browser storage dumps in debug output or tests.
- Provide public funding addresses and balances in the test console and developer settings. Ask the user to fund wallets if needed; do not ask them to send private keys. Do not assume faucet availability. Use separate disposable test keypairs for automated tests.

## 4. Blockchain correctness
- Fixed SPL supply of 1 billion with 6 decimals; editable creator allocation, remaining inventory to treasury, mint authority revoked, freeze authority disabled. Write immutable token name and ticker through the standard Metaplex Token Metadata program before revoking mint authority. Keep the metadata URI empty and the placeholder image and receipt local.
- Use integer base units for on-chain amounts, validate inputs and round explicitly. Prefer atomic deployment where practical; track partial confirmations if multiple transactions are necessary.
- Each real buy/sell must bundle both asset transfers in one atomic transaction signed by execution and treasury wallets. Check balances, token inventory, applicable reserve limits, fees and destination accounts. Prevent duplicate submissions and serialize competing operations. Resolve ambiguous confirmation before retrying; never blindly resend a potentially successful trade.
- Update actual balances and transaction records based on confirmed chain results. Never fabricate a signature or mark a failed/pending operation successful. Clearly separate synthetic events from actual transfers.

## 5. Simulation and data rules
- Preload manually prepared Twitter trends and name/ticker options from a simple editable fixture. No scheduled trend arrivals or scraping. Update counts consistently; implement actual filters. If final team content is not available, use clearly labeled replaceable example fixtures and continue.
- Randomly assign directional market profiles (bullish, stagnant, declining); initial buy bias lasts 60–120 seconds. Randomize transaction direction, size and timing; do not hardcode price paths. Use one coherent reserve-based market engine for quotes, accepted trades, chart, volume, liquidity, market cap and graduation.
- Follow PRD virtual reserves and graduation defaults. Graduation is a one-time simulated event with increased trade frequency, not an actual AMM migration. Keep virtual reserves distinct from treasury balances. Apply real user trades to simulation only after confirmation; freeze or serialize quote-sensitive state while pending.
- Retain portfolio and P&L with the reference-cost distinction in PRD. Stop negligible/closed active positions per PRD. Post-graduation edit controls are visual only; no metadata persistence or processing for these controls.
- Persist real confirmed transaction history and approved local account/settings/identity data only as specified. Synthetic market histories are session-only. Reset clears demo state, not wallets, blockchain assets or real transaction records. Label simulated data and reference valuations clearly.

## 6. Development phases and exit gates
Proceed sequentially; keep each phase small. A temporary test console can grow as needed.

| Phase | Work | Exit gate |
|---|---|---|
| 1 | Repository inspection, React/TS/Vite setup, scripts, module skeleton, test setup | Install, typecheck, basic test and build succeed; local preview runs |
| 2 | Phantom authentication, local accounts, execution/treasury wallets, deposit/withdraw/export, real history | Wallet tests pass; user verifies Phantom connection and devnet funding in browser |
| 3 | SPL deployment, allocation, authorities, receipt | User or authorized test verifies actual devnet mint, balances and signatures; no Phantom trade popup |
| 4 | Market math and atomic treasury settlement | Unit tests for quotes/rounding/limits; verify real buy and sell, both legs and fees, failure handling |
| 5 | Randomized market runtime, charts/feed data, graduation | Test independent profiles, deterministic seeded tests, coherent metrics and graduation; navigation-independent engine |
| 6 | Preloaded trend dataset, filters, assisted deployment | Filters and name/ticker confirmation work; deployment uses verified existing engine |
| 7 | Holdings, portfolio/P&L, settings, reset | Validate positions, reference cost, sell-all, reset preserving chain state and actual records |
| 8 | Functional dashboard integration | All PRD workflows accessible through minimal sidebar UI; visual-only edit menu present |
| 9 | Visual polish (after user design direction), final integration and hosting | Production build and regression tests pass; hosted browser/devnet demo verified separately |

Do not declare an end-to-end gate passed when manual testing has not occurred. If a live wallet/funding action blocks a gate, record the blocker, complete independent safe work if possible, and ask for the exact manual action. Do not skip critical blockchain validation to claim completion. Do not start visual polish before the user supplies design direction.

## 7. Testing and progress reporting
- Prefer focused unit tests for pure functions; use seeded RNG/fake clocks in simulation tests where appropriate. Test invalid inputs, zero balances, insufficient treasury funds, rounding, duplicate clicks, pending/failed confirmations, account switching and reset behavior.
- Run relevant tests, typecheck and build before declaring a phase complete. Record actual commands/results; distinguish mocked tests from live devnet tests. Do not hide failures, weaken assertions, or claim tests ran when they did not.
- Create and maintain `PROGRESS.md`: current phase, completed gates, next steps, exact test results, known bugs/blockers, manual user actions and latest checkpoint. Maintain `README.md` with setup, commands, demo funding and limitations. Never put secrets in either file.

## 8. Git checkpoints and collaboration
- Inspect `git status`, current branch and remote before editing; preserve existing user/team changes. Do not overwrite unrelated files or silently change remote settings. Coordinate on the agreed development branch; if none exists, establish a safe feature branch and report it.
- After each completed phase, update progress, inspect the diff and staged files for secrets, commit with a descriptive message, then push to the configured GitHub remote on the agreed branch when authorized. Use intermediate commits for substantial work, clearly marked WIP if not yet validated. Do not present WIP as a passed gate.
- Do not force-push, rewrite shared history, delete branches, or merge into a protected/main branch without approval. If push is blocked by authentication, permissions, network or conflicts, keep the local commit and report the exact blocker; do not claim it is backed up remotely.
- Do not commit `node_modules`, local secrets, wallet exports, environment credentials or debug dumps. Maintain appropriate `.gitignore` entries. Keep GitHub Pages publishing and repo visibility changes subject to user approval.

## 9. Working with the user and conserving usage
- Start with Phase 1 unless `PROGRESS.md` establishes a later verified checkpoint. Work within the current requested phase or authorized sequence. Do not wait for routine implementation decisions; use simple documented defaults consistent with PRD.
- Ask only for genuinely necessary permissions, wallet interactions, funding, unresolved requirements or risky/destructive actions. Give exact beginner-friendly steps, expected output and what to report. Never ask the user to write code that you can write.
- Avoid broad refactors, repeatedly reading irrelevant files, verbose logs and speculative features. Prefer focused changes and concise status reports. Use tests and actual error messages before retrying.
- At a checkpoint report: what changed, what was verified, commit/push status, remaining blockers and next phase. Do not promise autonomous continuation if the session or permission model prevents it.
