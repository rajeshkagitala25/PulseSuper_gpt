# PulseSuper current state

Default workflow is [PS-LEAN](AGENTS.md).

- **Runtime** — v25 targets `desk-25-ledger` locally. Deployment unverified. v23 was previously verified.
- **Ledger** — Expanded orders and daily audit share IST fills, stops, quantities and entry value. All five books passed local PostgreSQL field, fill and upsert checks with PGlite. [Configure the private audit writer](postgres/README.md) and verify remote delivery before relying on the mirror.
- **Scope** — A–D open ETFs only and still manage legacy shares. Stock and index entries go through O, with 2/3/5 requested lots and wider premium stops. The 29 December private journal was unavailable for calibration. Worker book O independently paper trades listed NIFTY, BANKNIFTY, SENSEX and eligible NSE watchlist stock options. Daily trade audit reads five separate books from private storage. B–D detail begins at the last retained session at upgrade. Verify broker metadata and first contract depth in session. No live option fill verified. MCX is retired and its historical records remain dormant.
- **Feed** — V3 WebSocket, then shared V3 full quotes, then V2 display snapshots only on V3 quote failure. Token delivery still requires V2 profile identity validation.
- **Open incident** — A user-provided off-hours check passed via Signed upgrade. In-session continuity remains unverified. See [FEED-001](KNOWN_ISSUES.md#feed-001).
- **Next diagnostic** — Check Settings during trading for fresh ticks, two-sided equity depth and 60 continuous minutes. A reconnect or gap over five seconds resets the depth clock.

[Commands](COMMANDS.md) · [Code map](CODE_MAP.md) · [Decisions](DECISIONS.md) · [Issues](KNOWN_ISSUES.md)

After material changes, replace stale entries with the latest verified evidence, open issues and next action. Keep this file short.
