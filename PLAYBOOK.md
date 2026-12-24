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

Model view displays the last session's net winning closed positions over all closed positions. Holdout and shadow win rates use only model-accepted eligible research breakouts and the fixed-exit label. They are distinct from portfolio returns. Never interpret score, passing tests or an empty sample as a measured win probability.

## Current paper policy • overrides earlier limits and exit rules
Start equities/ETFs at ₹5,00,000 each. Default to unlimited per-entry risk and daily count, with the daily loss and consecutive-loss lock off indefinitely. Only a manual Readiness change restores ₹500 risk per entry, five entries and the ₹1,500 / three-loss lock. Keep two positions per book, depth and cash checks, exposure grouping, emergency stops, freshness. Stop equity entries at 15:15 IST. Request closure at 15:30, including during a quote gap. Never simulate a closing price. Carry any remaining quantity into the next cloud session for fresh-bid exit before accepting entries.

Initial exit levels for new proposals use same-instrument nearest-neighbour regression on up to 120 completed minutes. Compare normalised price moves, momentum and volatility with historical patterns whose following eight closes are already known. Weight the eight nearest patterns by inverse distance to estimate upward and downward moves separately. Include a volatility buffer, estimated trading friction and recent support for the stop. A match can overlap another. These estimates are unvalidated. Preserve existing positions, manual pauses and trailing logic. The optional equity breakout classifier is separate. Compare new results using plan.method KNN-8, separately from previous sessions.

Release checks passed on 22 December 2026. Both builds, 32 cloud/strategy tests, engine and desk checks, three authentication unit tests and browser checks at 390 and 1376 pixels passed. The restart fixture was corrected to execute SQLite statements immediately. Browser tests used headless Chromium with GPU and software rasterization disabled after a launch issue. Tests cover saved limits, six successive losses, changed exits, partial close and recovery with no bid at 15:30. Forward performance remains unmeasured.

## Slack phases 1–4 • Cloudflare paper desk
1. One communication agent observes feed changes, stale open risk and operator controls. Use private, opt-in webhooks with bounded retries outside tick processing.
2. Keep structured decisions and delivery outcomes in owner SQLite. Filter allowed fields. Never store credentials, raw Slack requests or raw ticks in audit. Provide authenticated inspection and export.
3. Link proposals, fills, protective changes and exits by ID. Summarise realised outcomes separately per IST ledger. No measured accuracy without closed trades.
4. Only signed, fresh, workspace and user allowlisted /pulse queries. Reject replay. No command can start a listener, change risk or trade. Test retries, isolation, read-only commands and both builds before release. Require actual workspace checks before claiming live delivery.

Slack release gate • Both builds, engine and desk checks, 37 cloud/strategy tests, three authentication tests and 390/1376px browser checks passed. The system Chromium executable was missing. Browser tests ran with a separate headless Chromium after extraction completed. A report fixture initially advanced past midnight and was corrected to 23:58 IST. Slack transport used isolated fixtures. Production setup and remaining checks are in SLACK.md. One channel for the beta. Delivery is best effort, separate from trading. The authoritative paper books are unchanged.

Slack setup diagnostics • Only the incoming webhook is needed for alert tests. Distinguish missing, empty and malformed runtime values without echoing credentials. Trim surrounding whitespace, validate the Slack destination before every send and keep command credentials independent.

Cloudflare releases must preserve dashboard runtime variables with keep_vars. Store the webhook and signing secret as encrypted secrets. Compare Worker and desk binding presence on authenticated diagnostics only. Record transport status without Slack response bodies, URLs or credentials.

Slack transport • Keep the pinned Workers compatibility date. Use manual redirect handling and reject 3xx responses without following Location. Never forward webhook messages to another URL. Validate delivery with an isolated workerd outbound service when changing the transport.
Release slack-4 • At compatibility date 2026-06-19, workerd 2026-12-17 reproduced the prior Network error and returned sent HTTP 200 with the fix against the same isolated outbound service. HTTP 307 was blocked. Both builds, engine, desk, 43 cloud and strategy tests, three auth tests and browser checks passed. Live Slack receipt requires a fresh owner test.

Morning checks • The user confirmed Slack test receipt and signed commands. At 08:50 IST weekdays verify Upstox authorisation, V3 upgrade and subscription send with a temporary socket. Close it and audit the outcome once per day. Never claim tick freshness from this probe. Reuse the runtime Analytics Token until expiry or revocation. No automated token issuance. Keep Slack status, health, realised P&L, closed-trade win rate and reports distinct. No trading changes.
desk-5 release gates passed for both builds, engine and desk checks, 45 cloud/strategy tests, three auth unit tests and 390/1376 browser tests. The scheduled broker check used isolated fixtures. Production cron execution and fresh market ticks require live confirmation.

Slack frequency • The weekday 08:50 IST broker check is the single scheduled health notification. Keep equity health changes local, including reconnects and stale states. Retire queued Health rows on startup without deleting history. Preserve /pulse health, trade alerts, control messages and reports.

Dashboard quotes • Forward latest validated V3 prices to authenticated, same-origin, read-only dashboard sockets. Limit screen updates to ten batches per second. No extra broker connections, journal writes or strategy changes. Keep the state snapshot fallback, reject older quotes and show stale data after five seconds. Show estimated frame age separately from socket connectivity.
desk-7 gates • Both builds, engine, desk, 48 cloud/strategy checks, three authentication tests and mobile and desktop browser checks passed. Mock WebSocket frames verified price rendering before polling, older-frame rejection and reconnect. Actual upstream latency and end-to-end delivery require live authenticated confirmation. The portfolio, model and chart remain on snapshot or bar intervals.

Execution review • 23 December 2026. Keep independent per-symbol paper lifecycles, process existing risk first in a V3 frame and serialize shared cash and exposure updates. A valid executable bid can reduce an existing position even without an ask or volume. Keep all original checks for new proposals and fills. Never close without a fresh bid and available size. Preserve two positions per ledger, session timers and existing levels. Track proposal, fill, mark and settlement times separately. Show remaining gross, 0.05% per side estimated friction, remaining net, realised partial proceeds net and total separately. Show net reward/risk as a diagnostic only. A broker rejection alone cannot determine token expiry. Never persist credentials in the journal. Verify the configured credential even with an open socket. During normal equity hours, reconnect after a minute without timely quotes even when transport frames continue. Flag stale open P&L until quotes resume.

## Parallel paper evaluation
The cloud worker keeps A as the legacy control and isolates B adaptive, C statistical and D hybrid for equity. Each starts each IST day with ₹500,000. Never erase an unresolved position on reset or rollover. Wait for actual fresh depth and record late settlement separately. No order API, external model, new billing or automatic promotion. Owner stops, entry windows and optional caps take precedence. Compare net outcomes under a common estimated tariff, preserving native A results. Check the broker tariff before interpreting results.
Use closed 1/3/5/15/30 minute returns and next quotes only. Recheck risk and costs at fill. Track decisions, slippage, open risk, stale quotes, fees and drawdown. Train only on settled same-day B outcomes, test chronologically and freeze for prospective evaluation. C abstains pending qualification. D identifies fallback explicitly. Check recovery, partial fills, model isolation, dashboard and worker build before publishing. Verify actual deployment and observe full real sessions before claiming any improvement.

## Execution tracker
Use the current session's real paper records from each book, plus unresolved positions. Never manufacture contract labels or option trades. Keep balances separate. Display a trigger for armed orders and no net until a fill. Include partial proceeds exactly once. Preserve row expansion, section folding, keyboard focus and horizontal scroll on refresh. Test both builds at desktop and phone widths.

### Paper instrument identity
Use the same instrument labels in both trackers, Decision lab and history. Show contract, expiry, product and trade side separately. Flag unknown or inconsistent records and preserve their audit data. Indices are references, ETFs are units and futures have no strike or CE/PE. Verify key-only records, mobile layouts and the production build before reporting deployment.

### Expiry and dashboard rules
Parallel orchestrator comes first. Use Indian calendar dates for new paper entries. BANKNIFTY requires current month, NIFTY and SENSEX current Monday–Sunday week. Never substitute a later expiry. Preserve historical fills and manage existing positions by original key. Show call/put only from actual contract metadata. Display support and eligibility checks alone do not enable option trading.

### V3 upgrade failures
An authorised redirect followed by HTTP 403 is a failed socket upgrade. Never request the token in chat or expose signed addresses. Share the upstream connection. Verify fresh segment quotes separately from dashboard connectivity. Display-only REST snapshots must never update marks, signals, training, or simulated fills. Test rejection, recovery and independent unsubscribe.

### Upstox renewal · v16

Set the developer app Notifier Webhook Endpoint to the production HTTPS origin plus /upstox/notifier. Configure the API key, secret and UCC once in owner Settings. Use a random dashboard secret of at least 24 characters. Rotation requires setup again. The weekday 08:50 IST check requests approval once if needed. Verify the destination before approving in Upstox. Never put credentials in logs, URLs or exports. Only accept pending matching deliveries after profile and V3 authorization checks. Paper feeds use the verified credential until expiry, then fall back to the configured Analytics token. Confirm fresh quotes separately. An upgrade HTTP 403 after authorization requires separate investigation.

### V3 stream recovery · v17
On an authorized upgrade 403, try the documented /v3/feed/market-data-feed stream with a five-minute fallback cooldown. Prefer a successful stream route. Validate each redirect and omit bearer credentials on the signed hop. Only display sanitized response codes and trace IDs. Confirm fresh equity depth independently before treating recovery as complete.

### V3 sampled depth · v18
An upgrade 403 enables independent V3 full-quote observation. V2 display snapshots never enter paper logic. The owner may explicitly enable sampled paper execution in Settings. Use only fresh increasing exchange timestamps, recent trade times, positive volume, uncrossed bids and asks and positive sizes. Indices remain references. Preserve stop, warm-up, position and liquidity checks. Sampling misses intrainterval moves and must be reported separately from streaming. Resume streaming automatically when available. Use verified webhook credentials first, then the analytics or legacy access binding. Keep credentials in encrypted storage.

## v19 • Equity only
Retire commodity subscriptions, snapshots, trading, controls, scheduled reports and dashboards. Preserve historical database rows without loading them or inventing settlements. Verify that old rows cannot restart the desk.
The shared runner batches equity, ETF and index keys. V2 display snapshots have a ten-second minimum interval while disconnected in session, on dashboard state reads without usable sampled prices. V3 full quotes are counted separately. Settings shows attempts in the last 60 seconds of this runner instance. Counts reset on restart. Verify feed health separately from request counts.
