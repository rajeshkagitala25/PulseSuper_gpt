# PulseSuper project playbook

**Operating baseline · 26 December 2026 · v19 equity desk · [source revision](https://github.com/rajeshkagitala25/PulseSuper_gpt/tree/f22383439197326837f94251609508fd01bbab21)**

PulseSuper observes Indian market data, evaluates competing long setups and maintains parallel paper positions. A valid decision can be to stay in cash. The immediate reliability priority is the unresolved Upstox V3 upgrade 403. The v20 build identifier is `desk-20-feed`. Check the current deployment before diagnosing a new incident.

## Start a task

1. Identify the requested result, affected book, instrument, session date in IST, environment and evidence of failure. Use the latest owner instruction. Check saved controls before assuming defaults.
2. Check main and local changes. Choose the smallest set of roles below. Follow a single decision ID through the pipeline before reading a whole session. Keep updates concise.
3. Reproduce, identify the failing boundary, record the cause or remaining hypotheses, update the relevant contract, implement and test. Deliver the complete requested scope together when feasible.
4. Proceed with routine reversible work. Ask before material changes such as paid resources, destructive data operations or additional external messages. Real order routing stays disabled. Never request tokens in chat.
5. Close with the change, evidence, unresolved risks and next discriminating test. A passing fixture cannot establish live uptime or profitable performance.

## Role directory

These are twelve logical responsibilities and three supporting workflows. Use the [routing skill](.agents/skills/pulsesuper/SKILL.md) for cross-cutting tasks. The links open repository instructions. They do not launch autonomous services or demonstrate that a role ran.

| Role | Instructions | Use when you need to |
|---|---|---|
| 1 | [Feed monitor](.agents/skills/pulsesuper-feed/SKILL.md) | Diagnose missing ticks, token renewal, HTTP 403, polling volume and reconnects |
| 2 | [Instrument and liquidity validator](.agents/skills/pulsesuper-instrument/SKILL.md) | Check broker identity, weekly or monthly expiry, quote freshness, spread and executable size |
| 3 | [Market regime analyst](.agents/skills/pulsesuper-regime/SKILL.md) | Investigate warm-up, closed bars, volatility, trend and multi-timeframe disagreement |
| 4 | [Breadth and benchmark analyst](.agents/skills/pulsesuper-breadth/SKILL.md) | Explain benchmark, breadth or relative-volume vetoes |
| 5 | [Setup scanner](.agents/skills/pulsesuper-scanner/SKILL.md) | Trace breakout, pullback, momentum, reclaim and competing setup proposals |
| 6 | [Cost estimator](.agents/skills/pulsesuper-cost/SKILL.md) | Audit charges, profitability before entry and net paper P&L discrepancies |
| 7 | [Opposing analyst](.agents/skills/pulsesuper-opposition/SKILL.md) | Challenge a proposal or explain why waiting or exiting could be preferable |
| 8 | [Lead decision engine](.agents/skills/pulsesuper-lead/SKILL.md) | Explain or change the final paper decision, policy routing, ranking and abstention |
| 9 | [Portfolio allocator](.agents/skills/pulsesuper-allocation/SKILL.md) | Review competing proposals, exposure overlap, position limits and cash allocation |
| 10 | [Execution simulator](.agents/skills/pulsesuper-execution/SKILL.md) | Investigate paper fills, slippage, partial exits, duplicate events and restart recovery |
| 11 | [Position manager](.agents/skills/pulsesuper-positions/SKILL.md) | Review open holdings, trailing protection, invalidation, pending exits and settlement |
| 12 | [Journal and validation service](.agents/skills/pulsesuper-validation/SKILL.md) | Reconcile a session, assess agent effectiveness, train or evaluate a challenger |
| Ops | [Dashboard and execution tracker](.agents/skills/pulsesuper-dashboard/SKILL.md) | Change the orchestrator, table, instrument labels, mobile layout or stale-state display |
| Ops | [Slack and audit operator](.agents/skills/pulsesuper-slack/SKILL.md) | Investigate duplicate alerts, private commands, delivery failures or audit gaps |
| Ops | [Release and incident owner](.agents/skills/pulsesuper-release/SKILL.md) | Plan, test, publish, verify or roll back a PulseSuper change |

## Operational boundaries

- Maintain PulseSuper_gpt. Keep Pulse_OptimusPrime read-only. Never copy private reference code, session exports, webhook payloads, auth headers or signed URLs into Git.
- The unattended target is the Cloudflare Worker built by [standalone.cjs](cloud/standalone.cjs), with a shared DESK Durable Object and SQLite. The browser displays state. A closed tab or sleeping MacBook must leave the cloud runner independent. Treat the foreground Site, local tools and their stores as separate environments.
- Keep the free tier and deterministic tick path. Grok and GPT integrations are outside the baseline. No paid inference, generated runtime quotes, broker orders, leverage or shorts. Isolated fixtures belong in tests only.
- v19 retires MCX including subscriptions, polling, trading, dashboards and evening reports. Leave archived rows dormant. Do not count them in today's equity totals or manufacture settlements.
- NIFTY 50, BANK NIFTY and SENSEX are references in A–D. Worker book O uses these signals to select actual Upstox contracts from /v2/option/contract, then subscribes to their own V3 depth. The active batch contains those three indices and ten stocks. A–D manage legacy exits only. The Worker adds retired instruments only while held and only for exit bids. Never substitute shares for unavailable options. Contract display and expiry checks alone do not establish options execution. Require an unexpired listed NIFTY or SENSEX expiry within the current IST Monday–Sunday week and BANKNIFTY within the current month. No silent rollover. Never infer CE or PE from a direction, segment or price.

## Daily workflow in IST

| Time or event | Required action | Evidence |
|---|---|---|
| Weekday 08:50 | Check broker renewal and request owner approval if needed. Verify the configured HTTPS origin and `/upstox/notifier`. | Matching pending delivery, verified profile, authorisation status and expiry. Approval can still be required. |
| 09:00 onward | Restore controls and holdings, cancel obsolete proposals, check the session calendar, open the shared feed and warm up. | Runner state, source, last frame, valid depth and gaps by symbol. A weekday timer alone cannot establish an open market. |
| 09:15 to before 15:15 | Evaluate closed bars and process every eligible holding update. Stop new exposure on stale evidence, lock or owner pause. | Proposal, veto, reservation, fill and exit events by book. |
| 15:15 | Stop new fills and expire pending entries. Continue managing open positions. | No opening fills at or after cutoff. |
| 15:30 | Request closure even during a gap. Use valid bids and available size. | Partial proceeds, remaining units and pending reason. |
| 15:35 and next startup | Reconcile, report on scheduled wake, preserve unresolved risk and restore it before accepting new exposure. | Separate same-day realised net, marked estimates and late settlement. |

Check [unattended operations](UNATTENDED.md), [Slack setup](SLACK.md) and [deployment configuration](wrangler.jsonc). Use encrypted secrets and restricted owner settings. Never expose the credential source value. The notifier handles delivery after approval. It cannot prove stream availability.

## Daily trade audit

The headline defaults to O on the Worker and follows book selection. Add settled O net and the net marks of open O positions. Each mark already includes partial proceeds and estimated costs. Keep A–D independent. The daily download includes saved minute status samples in `optionChecks`. They are observations, not a count of rejected orders.

Open a row for the first fill, final close, original units and gross entry value before fees. Expand Decision & fills for the execution record. Verify initial and trailed stops separately. The Worker writes execution changes to SQLite `paper_order_events` and upserts the latest event pointer in `paper_orders`. Review day backfills the selected journal and compares stored fields and fills. The verified count measures matching records, including matching nulls. Historical values absent from the source stay unknown. Scheduled wakes backfill one prior day at a time. When Site hosting metadata is unavailable, use `node cloud/build.cjs --ui-test` for browser checks only.

Orchestrator → Daily trade audit → select IST date → Review day. Download the dated report from the authenticated desk. Keep reports private. The Worker reads A from sessions, B–D from lab_days and late closes from lab_carry, and O from index_books. The current lab ledger is archived on upgrade. Old aggregate history cannot establish individual fills. Check missing books, unresolved positions and partial proceeds separately. Compare settled trades by close day and book. Never sum independent accounts or include open marks in settled net. Review day refreshes a report loaded earlier. No automatic deletion is scheduled. Monitor free-tier storage capacity.

## Six layers and decision handoffs

1. **Data integrity, roles 1–2.** Validate identity, exchange time, monotonicity, source, age, price and liquidity. Keep stale marks labelled. Do not let display-only snapshots influence signals, positions, outcomes or P&L.
2. **Market intelligence, roles 3–5.** Compute completed one-minute bars, trend, momentum, mean, volume, benchmark, breadth, volatility and spread. Compare 1/3/5/15/30-minute returns in the lab. Keep missing evidence distinct from a failed check. Derive KNN-8 levels from past observations with known subsequent windows. These estimates have no guaranteed accuracy.
3. **Decision intelligence, roles 6–8.** Rank breakout and pullback candidates and, in the lab, momentum and reclaim. Record the strongest objection, binding veto, invalidation and alternative when evaluating changes. The opposing analyst is a review procedure. Current vetoes share rule code. Fully calibrated comparisons of wait, enter, hold, tighten, reduce and exit remain research work.
4. **Independent risk, role 9.** Check cash, costs, group overlap, position capacity, time, freshness, owner controls and cooldown immediately before entry. Commit reservations once per book under a single writer. A score cannot override a veto.
5. **Parallel paper execution, roles 10–11.** Manage symbols independently, prioritise exits and serialize balance changes. A proposal expires after 15 seconds and needs a subsequent qualifying ask. The lab also rejects a fill more than five seconds after creation. Reject a price below trigger or more than 10 bps above it. Use observable bid depth for exits. Never loosen a long stop. An exit request is pending until the full quantity settles.
6. **Learning and validation, role 12.** Persist transitions and checkpoint state. Reconcile first, then compare separate books and independently dated model outcomes. Missing data limits conclusions. No automatic promotion into the control.

For cross-role reviews carry the IST day, exchange time, source, symbol key, book, decision ID, policy version, evidence age, action, reason, levels, size, fees and remaining quantity. Preserve originals. Mark absent fields unknown. A fresh scanner plan must never replace the actual position's stop or target in a report.

## Paper accounts and controls

Each book starts with ₹5,00,000 independently. The owner selected uncapped paper testing for per-entry risk, daily entries and loss locks until manually changed. Respect persisted Readiness controls. Check the applicable implementation when capped. Prior capped settings included ₹500 planned risk, five entries and ₹1,500 or three consecutive losses. Unlimited testing never waives cash, liquidity, capacity or protective exits.

| Book | Selection and capacity | What to verify |
|---|---|---|
| A · control | Legacy quality ranking, up to two open positions | Check original stop distance R, protection near +1R and +1.5R and native costs. |
| B · adaptive | Rule ranking, up to four | Check adverse regime, conservative net edge, time decay and weak assessments. B closed outcomes supply lab training. |
| C · statistical | Up to four, abstains until review gate passes | Check model version and probability floor 0.50. |
| O · option momentum | One per underlying. Separate ₹5 lakh ledger, no training or contribution to A. | Inspect options.checks in the session export and the exact contract key. Require fresh V3 stream or opted-in V3 sampling. |
| D · hybrid | Up to four, rules fallback then blended ranking | Identify fallback explicitly. Check probability floor 0.55 when ready. |

Book O accepts current-month NSE_FO contracts on the ten tracked stocks only when the broker confirms the NSE_EQ underlying key, EQUITY type and contract identity. New ETF entries are disabled. Book O uses six consecutive completed minute closes. Aligned 1/3/5-minute returns select CE for rising and PE for falling. Select nearest listed strike at the last close, earliest eligible expiry. Absolute five-minute moves of 0.05%, 0.10% and 0.20% request 2, 3 and 5 lots respectively. Stronger proposals in the same frame go first. Check the following ask within five seconds, whole lots, freeze quantity, cash, estimated costs, caps and net reward at least equal to risk. Set the initial stop at least 15% below premium, six ticks away and three mean absolute bid changes away when at least three recent changes exist. Reject distances over 25%. Target twice the initial distance. After a gain of one initial distance, trail by 80–95% of that distance according to recent noise. Never loosen a held stop. Inspect desired, lots, limit, freeAtFill, stopPct and depthLots in O. Fees and thresholds are research assumptions. Expired residuals require reconciliation and block entry. No post-expiry fills.

The lab tests protection after 70% of the planned move with positive estimated net. It uses a cost floor and volatility allowance. This is a policy under evaluation. The lab's size and rank rules are heuristics. Global portfolio optimisation, individually verified broker fees and proven profit improvement remain open.

## Incident procedure for authorisation followed by HTTP 403

1. Record build, timestamps, route, response status, redacted trace ID, active sockets, quote age and rolling request counts. Identify the first failing stage. Authorization, WebSocket upgrade, subscription and fresh decoded depth are separate checks.
2. Check [connection code](cloud/always.mjs) and [Upstox's single-use URL contract](https://upstox.com/developer/api-documentation/get-market-data-feed-authorize-v3/). Obtain a new signed address per attempt. Avoid overlapping verification, reuse and rapid retries. Keep bearer credentials on the API origin. Compare explicit authorisation and documented redirect flow.
3. In v20 and later use Settings → Verify broker outside the session for a shared NIFTY-only probe. It closes after sending the subscription. After two HTTP 403 responses the Worker can try native WSS with fresh authorization. Check the route and the last failure separately. A successful probe does not demonstrate live depth. In an isolated diagnostic window without active paper exposure, pause paper fills and both quote pollers. Test a single connection and one index. Then verify stock depth separately. Restore prior controls after testing. These isolation steps remain pending live verification.
4. Compare sequentially with the official SDK from an approved independent free runtime if available. Do not move credentials into untrusted services. Worker-only failure calls for a transport and network comparison. Failure on both calls for checking session limits and broker entitlements with redacted references. Obtain permission before sending a support request.
5. Verify HTTP 101, decoded fresh prices and two-sided stock depth during market hours, 60 minutes of continuity, closed-tab operation, multiple tabs sharing a connection and recovery after interruption. Confirm stale inputs cannot fill. Keep the incident open until observed.

If disconnected or silent for ten seconds, dashboard reads request V3 full quotes with a ten-second cooldown. Share the V3 batch with the depth sampler for three seconds. Use V2 prices only for display when the V3 request fails or has no fresh recognized quotes. Retry HTTP failures after 60 seconds. V2 profile validation remains mandatory during token delivery. Settings shows the last decoded stream tick and two-sided stock depth. The 60-minute clock measures advancing depth across the subscribed equities on one connection and resets after gaps over five seconds. V3 full quotes can sample about every three seconds after an upgrade 403. Sampled paper execution requires explicit owner opt-in and fresh validated depth. Label it separately. Settings counters count attempts over the last 60 seconds and reset on restart. Historical traffic and the cause of 403 cannot be inferred from these limits.

## Reconciliation, evidence and learning

- Match queue, opens, partial exits, closes and carryovers by ID. Count a fill once even if both decisions and events mention it. For a long, gross marked result equals partial proceeds plus remaining units times valid bid less original purchase cost. Subtract applicable charges once. Distinguish realised, estimated and unavailable. Never add parallel books to the control total.
- Compare the control's legacy charges with [lab estimates](cloud/lab.mjs) on a consistent basis. Verify current product-specific tariffs and rounding before claiming exact charges. A conservative net scenario is distinct from probability-weighted expectancy.
- Use [validation guidance](VALIDATION.md). The [classifier](cloud/model.cjs) needs at least 30 days and 200 usable rows before further gates. It checks chronological folds and a six-day holdout, then at least 30 eligible shadow observations across five later days plus acceptance and net tests. Qualification alone cannot establish effectiveness. Keep independent sessions untouched. Report sample size, missed data, net expectancy, slippage, drawdown, calibration and regime breakdown. Compare each role against a predeclared baseline on the same evidence.
- Reproduce offline with `node cloud/train.cjs <private-session-files...>` outside tracked data. Do not train on fixtures, fabricated exits or missing depth. A session with incomplete evidence is a connectivity and reconciliation review first.

## Dashboard and communication

Show Parallel orchestrator first, then market freshness and an expandable execution table. Keep all books distinguishable. Preserve accessible controls across refresh. Display source, entry or trigger, stop, target, current or exit, signed net, units, reasons and timestamps. Never display a placeholder segment as a contract. Keep the paper-only indicator visible.

Use one scheduled health check, private read-only Slack queries, deduplicated trade transitions and session reports. Keep reconnect chatter in the audit journal. Keep notification failures outside the tick loop. Never send tests without authorization.

## Release and handoff

Documentation changes require checking links, skill metadata, ownership, examples and policy consistency. For application changes run the following from the repository root with Node, Python, Playwright and Chromium available.

~~~sh
node cloud/standalone.cjs && node cloud/build.cjs
node --test cloud/*.test.mjs cloud/test.cjs
node test.cjs && node test_desk.cjs
python -m unittest test_auth.py
CHROMIUM_PATH=/path/to/chromium python cloud/ui_test.py
~~~

Check both desktop and mobile widths, stale feeds, duplicate frames, failed authorization, cash races, caps, cancellation, partial fills, rollover, model isolation and alert deduplication. Record skipped tests. Use a guarded update to main, then confirm the intended Worker revision, authenticated dashboard and first fresh frame separately. Preserve database compatibility on rollback. Avoid repeated deployments to diagnose a cached tab.

**Reusable request** — PS-BUILD · objective · observed behaviour · expected outcome · affected books · constraints · acceptance evidence. Proceed with routine decisions and report only meaningful changes and unresolved issues.

[Earlier implementation notes and release history](https://github.com/rajeshkagitala25/PulseSuper_gpt/blob/f22383439197326837f94251609508fd01bbab21/PLAYBOOK.md) remain available for historical comparison. The current scope supersedes older MCX plans.
