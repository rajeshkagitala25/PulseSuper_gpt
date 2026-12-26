# PulseSuper current state

Updated 26 December 2026. Default workflow is [PS-LEAN](AGENTS.md).

- **Runtime baseline** — [v19](https://github.com/rajeshkagitala25/PulseSuper_gpt/commit/f22383439197326837f94251609508fd01bbab21), Cloudflare Worker and Durable Object. Last verified build header was `desk-19-equity`.
- **Scope** — Paper trading for equities and ETFs. Indices are references. MCX is retired and its historical records remain dormant.
- **Open incident** — Upstox V3 authorization succeeded in reported attempts, followed by WebSocket upgrade HTTP 403. Cause and live recovery remain unverified. See [FEED-001](KNOWN_ISSUES.md#feed-001) for evidence and closure checks.
- **Next diagnostic** — Isolate one upstream connection with quote polling paused in a controlled window, then compare against an independent SDK connection. Keep credentials private.

[Commands](COMMANDS.md) · [Code map](CODE_MAP.md) · [Decisions](DECISIONS.md) · [Issues](KNOWN_ISSUES.md)

After material changes, replace stale entries with the latest verified evidence, open issues and next action. Keep this file short.
