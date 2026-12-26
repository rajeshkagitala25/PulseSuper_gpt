# PulseSuper current state

Updated 26 December 2026. Default workflow is [PS-LEAN](AGENTS.md).

- **Runtime** — v20 Cloudflare Worker and Durable Object. Verify `desk-20-feed` on the intended host. A build header alone cannot confirm live quotes.
- **Scope** — Paper trading for equities and ETFs. Indices are references. MCX is retired and its historical records remain dormant.
- **Open incident** — Upstox V3 authorization succeeded in reported attempts, followed by WebSocket upgrade HTTP 403. Cause and live recovery remain unverified. See [FEED-001](KNOWN_ISSUES.md#feed-001) for evidence and closure checks.
- **Next diagnostic** — Inspect Settings for the latest handshake route and live depth. Outside session Verify broker probes NIFTY only. Compare independent SDK results if denial persists. Keep credentials private.

[Commands](COMMANDS.md) · [Code map](CODE_MAP.md) · [Decisions](DECISIONS.md) · [Issues](KNOWN_ISSUES.md)

After material changes, replace stale entries with the latest verified evidence, open issues and next action. Keep this file short.
