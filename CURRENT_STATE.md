# PulseSuper current state

Default workflow is [PS-LEAN](AGENTS.md).

- **Runtime** — v26 targets `desk-26-options`. Last confirmed production header before release was `desk-25-sqlite`.
- **Ledger** — Expanded orders and daily audit use the existing Durable Object SQLite store. Review day verifies fields and fills against journal snapshots. Missing historical fields cannot be reconstructed.
- **Scope** — 13 underlyings, NIFTY 50, BANK NIFTY, SENSEX and the existing ten stocks. Only O opens new positions. A–D retain legacy exits and history. The dashboard defaults to O net including open marks and keeps other books separate. MCX remains retired.
- **Validation** — December 30 owner export reconciled locally across nine closed trades. Replayed account switching at 390 and 1376 px. The export lacked rejection samples. v26 includes saved minute checks. Current-week and current-month expiry restrictions still apply.
- **Feed** — V3 WebSocket, then shared V3 full quotes, then V2 display snapshots only on V3 quote failure. Token delivery still requires V2 profile identity validation.
- **Open incident** — A user-provided off-hours check passed via Signed upgrade. In-session continuity remains unverified. See [FEED-001](KNOWN_ISSUES.md#feed-001).
- **Next diagnostic** — Check Settings during trading for fresh ticks, two-sided equity depth and 60 continuous minutes. A reconnect or gap over five seconds resets the depth clock.

[Commands](COMMANDS.md) · [Code map](CODE_MAP.md) · [Decisions](DECISIONS.md) · [Issues](KNOWN_ISSUES.md)

After material changes, replace stale entries with the latest verified evidence, open issues and next action. Keep this file short.
