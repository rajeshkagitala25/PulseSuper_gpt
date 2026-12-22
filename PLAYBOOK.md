# PulseSuper engineering and trading playbook

## Mission
Operate a fully autonomous paper desk on real Indian market ticks. Screen several symbols concurrently, publish actionable proposals, make auditable decisions, trigger and track independent positions, recover safely and surface failures. No broker orders. Never substitute generated prices for a disconnected market. Keep the strategy deterministic and lightweight. Use this file as the context checkpoint for subsequent sessions.

## Review and proposed changes
The previous engine used a single all-pass breakout filter, no explicit outstanding proposal and a same-event fill. Order of receipt determined which signals took scarce cash. The mobile page showed one instrument, a short text journal and aggregate account numbers. The deployed foreground Site requires an open browser. The separate scheduled Worker is the unattended target and has its own database. Reference review is read-only. Never copy private source into the public repository.

## Phase 1 • Signal construction
- Keep index values reference-only. Model ETF and stock fills on their own quotes. Require ordered timestamps, an uncrossed book, positive sizes and fresh data. Reject invalid observations before touching state.
- Use 30 consecutive completed one-minute bars. A gap restarts warm-up and invalidates outstanding entries. Combine trend, momentum, breakout or trend pullback, volume relative to ten prior minutes, benchmark, breadth, spread and volatility. Declare missing inputs and reasons. Keep the strategy score separate from learned probability.
- Test both qualifying and missing context. Changing future prices must not change past decisions.

## Phase 2 • Decision and execution
- Keep setup identity tied to symbol and source minute. Permit multiple pending proposals and rank by evidence. An armed setup is not a trade. Use the next eligible ask after the signal. Reject stale, expired or slipped entries. Manage open trades on bids even when entries are disabled. Record every transition, exit reason, timestamps, quantity, and net outcome.
- Reserve shared equity once using a single writer. Limit concurrent trades to two, daily openings to five, planned risk to ₹500 each and total daily loss threshold to ₹1,500. Lock after three consecutive losses. Charge 5 bps per side. Stop new entries at 14:45 IST, start exits at 15:10. Stop and gap risk can exceed planned loss. Never fabricate an exit when data stops.
- Test competing setups, duplicates, insufficient cash, gap, stale, stop, target, loss lock, manual mode, closing cutoff and restart. No model may override the risk checks.

## Phase 3 • Dashboard and persistence
Display connection age, watchlist, evidence and missing checks, live proposals, entry, stop, target, current mark, open and booked P&L, parallel tracking and a chronological decision trail. Keep the emergency stop and journal export accessible on mobile. Test empty, active and disconnected states. Preserve snapshots and use optimistic write checks. Restore positions and session locks before new entries. Never restore an old entry intent without revalidation.

## Phase 4 • Learning
Record real labelled outcomes independently of trade approval. Never train on fixtures. Use chronological folds, untouched later sessions and a frozen forward challenger. Review sample size, calibration, realised risk, drawdown and net expectancy by strategy. Keep new strategy families out of the breakout classifier until separately validated. Promotion is explicit and applies to a future session. Roll back to rules on model drift. See VALIDATION.md.

## Phase 5 • Release and incident checks
Build with node cloud/build.cjs and node cloud/standalone.cjs. Run node test.cjs, node test_desk.cjs and node --test cloud/*.test.mjs cloud/test.cjs. Check the phone viewport and desktop, then verify hosted API access and release. Keep the private Site owner-only. Never commit secrets, session files or generated deployment archives.
For live acceptance verify V3 authorisation, fresh bid/ask, clock skew, 30 consecutive bars, observed proposal and actual paper lifecycle. Check heartbeat after closing all tabs on the scheduled Worker, reconnect and restore, and reconcile at end of day. An inactive market or absent token leaves this gate open. A no-trade day is valid. Review CLOUD.md and UNATTENDED.md for the two hosting modes.

## Reference review and implementation contract • 22 December 2026
Reviewed Pulse_OptimusPrime at e0545188678967d9e769174b48e30d19743d052b. The active UI is App.tsx and OrchestratorCanvas.tsx. It has sticky navigation, a benchmark strip, channel filters, a central animated orb, four stages and expandable execution history. CockpitWorkspace is a separate view. Adapt this flow with an original animated mesh, a desktop horizontal layout and vertical phone layout. Show index groups plus the equity universe. Selecting a group scopes the tracker and decisions only, never the engine.

The reference fiveGateEngine separates evidence from mandatory vetoes. masterArbiter handles overlap, riskBudgetGate blocks infeasible trades, dynamicExitPlanner moves premium stops, autonomousDaemon separates independent work, executionEngine deduplicates client order IDs and hybridBrain reserves a calibration sample. These are design references. The current universe has no option legs. No missing Greeks, open interest or model probabilities may be fabricated.

1. Quality ranks viable signals from 0 to 100. Allocate 30 points to price path efficiency, 20 to breadth, 20 to relative volume, 15 to tight spreads and 15 to the fast versus prior five-bar mean slope. Require rising benchmark, six fresh constituent quotes, positive momentum, a confirmed breakout or fast-average reclaim, relative volume at least 1, spread at most 10 bps and risk distance at most 1.5%. The model veto applies only to breakouts with valid compatible weights. No signal is a promise of success.
2. Rank pending intents by quality, then proposal time and instrument. One active exposure per group of banks, IT, broad index ETFs or other individual name. The execution loop serialises risk reservations across symbols while independent setups advance on their own events. Intents expire in 15 seconds. Reject adverse movement beyond 10 bps or a price below the trigger. Use actual displayed size for both entry and partial exits. No new entries if another open mark is stale. Wait three minutes after closing a symbol.
3. Use the actual fill minus initial stop as 1R. At +1R move the stop to approximate cost-adjusted breakeven. At +1.5R secure at least +0.5R. Never lower a stop. Quotes can gap through it. Exits remain pending through thin depth. Keep stop/target checks active during pause. Keep strategy outcome labels distinct from executable P&L.
4. Persist account transitions with symbol, immutable proposal ID, stage, levels and reason. Preserve the current book, pending queue and recent events in cloud snapshots. On restore cancel old proposals, retain active positions, and reject duplicate or stale quotes. The UI must distinguish connection, warm-up, risk lock and stale history.
5. Keep validation and forward shadow metrics visible. No self-promotion. Compare variants only on future realised data. Run all phase gates before shipping. No option-specific or short trades in this release.

## Release checks • 22 December 2026
Local engine and private desk checks passed. Both worker builds completed and 20 cloud and strategy checks passed. After building both targets run `python cloud/ui_test.py` with Playwright Chromium installed. Set CHROMIUM_PATH for a custom binary. Both dashboards passed at 390 and 1376 pixels with empty and two-position test accounts. Fixtures stay in tests. One initial standalone browser run timed out waiting for order cards. Repeat this regression test on subsequent releases. Broker authorisation, observed exchange ticks, live paper fills and unattended continuity remain separate acceptance gates. No live results are inferred from automated tests.

## MCX monitor and measurement • 22 December 2026
The authenticated Cloudflare dashboard opens a separate, on-demand ten-minute subscription for MCX futures. Tap MCX ticks, then Start live ticks. One monitor is shared across owner tabs. The Worker checks origin, holds the broker secret and processes LTPC frames. Only fresh live updates count. The dashboard polls the latest snapshot every three seconds. A closed tab does not stop the timer. The monitor is ephemeral. It never enters the stock book, model, journal, or order flow. Check segment availability and connection limits if the equity feed or another app is already using sockets.

The bundled calendar comes from the Upstox MCX JSON master. Rebuild with python cloud/mcx_catalog.py and commit cloud/mcx.json when refreshing contract listings. Check monthly and before any listed series runs out. Select the nearest unexpired standard contract per asset, never a mini alias. Drop expired rows. No liquidity guarantee. Treat each new asset class as observation-only until tick units, tradable lots, risk, settlement, fees and session rules have independent tests and forward validation.

Model view displays the last session's net winning closed positions over all closed positions. Holdout and shadow win rates use only model-accepted eligible research breakouts and the fixed-exit label. They are distinct from portfolio returns. Never interpret score, passing tests or an empty sample as a measured win probability.
