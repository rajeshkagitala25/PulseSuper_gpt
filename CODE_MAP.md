# PulseSuper code map

Pick the symptom, then read only the named function or section. Paths are relative to the repository root. Role names correspond to `.agents/skills/pulsesuper-<role>/SKILL.md`. Expand to adjacent modules only when evidence crosses a boundary.

| Concern | Start here | Role and checks |
|---|---|---|
| Token approval or expiry | [notifier](cloud/notifier.mjs) · activeCredential, requestApproval, notifierRoute | feed · matching delivery, expiry, secret redaction |
| WebSocket 403 | [Worker](cloud/always.mjs) · openSocket, upgradeSigned, connectV3 | feed · [Worker tests](cloud/always.test.mjs), [FEED-001](KNOWN_ISSUES.md#feed-001) |
| REST volume | Worker snapshots and quoteCount, [V3 sampler](cloud/depth.mjs) | feed · per-endpoint attempts, cooldown and source separation |
| Keys and expiry | [wire data](cloud/quotes.cjs) · keys, [lab](cloud/lab.mjs) · allowedExpiry | instrument · identity, freshness, period boundaries |
| Order details and PostgreSQL | [fields](cloud/order-fields.js), [outbox](cloud/postgres-audit.mjs), [migration](postgres/001_paper_orders.sql) | [restart and retry](cloud/always.test.mjs) · [setup](postgres/README.md) |
| Daily trade audit | [trade archive](cloud/trade-audit.mjs), [owner report](cloud/lab-ui.js) · reviewTrades | Verify partial fills, migration, IST dates and missing books |
| Stock and index paper trades | [OptionDesk](cloud/options.mjs) · indexContracts, indexPlan, frame, view | [tests](cloud/options.test.mjs) · exchange, lots, expiry, later ask, bid partials, restart |
| Missing setup | [runner](runner.cjs) · consume and evaluate, [engine](dist/engine.js) · analyse and levels | regime, breadth, scanner · [signal tests](cloud/signals.test.mjs) |
| Rejected proposal | Engine Book, labSignal, sizeOrder, tariff and exposure in lab | opposition, lead, cost, allocation · [risk tests](cloud/risk.test.mjs), [lab tests](cloud/lab.test.mjs) |
| Exit or settlement | Engine Book.closeSession, runner frame, lab assess | execution, positions · [exit tests](cloud/exit.test.mjs) |
| Training or review | [model](cloud/model.cjs) · train, observe, review and [offline training](cloud/train.cjs) | validation · [evaluation plan](VALIDATION.md) |
| Tracker or stale display | [mobile](cloud/mobile.html), [dashboard stream](cloud/dashboard-feed.js), [lab UI](cloud/lab-ui.js) | dashboard · [browser tests](cloud/ui_test.py) |
| Alerts and reports | [communication](cloud/communication.mjs) · heartbeat, deliver, slackCommand | slack · [isolated tests](cloud/communication.test.mjs) |
| Release | [Worker build](cloud/standalone.cjs), [Site build](cloud/build.cjs), [configuration](wrangler.jsonc) | release · [release checks](PLAYBOOK.md#release-and-handoff) |
