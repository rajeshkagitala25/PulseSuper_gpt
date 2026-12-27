# PulseSuper current state

Default workflow is [PS-LEAN](AGENTS.md).

- **Runtime** — v21 source targets `desk-21-feed`. Verify the deployed header separately. The last verified live build was v20.
- **Scope** — Paper trading for equities and ETFs. Indices are references. MCX is retired and its historical records remain dormant.
- **Feed** — V3 WebSocket, then shared V3 full quotes, then V2 display snapshots only on V3 quote failure. Token delivery still requires V2 profile identity validation.
- **Open incident** — A user-provided off-hours check passed via Signed upgrade. In-session continuity remains unverified. See [FEED-001](KNOWN_ISSUES.md#feed-001).
- **Next diagnostic** — Check Settings during trading for fresh ticks, two-sided equity depth and 60 continuous minutes. A reconnect or gap over five seconds resets the depth clock.

[Commands](COMMANDS.md) · [Code map](CODE_MAP.md) · [Decisions](DECISIONS.md) · [Issues](KNOWN_ISSUES.md)

After material changes, replace stale entries with the latest verified evidence, open issues and next action. Keep this file short.
