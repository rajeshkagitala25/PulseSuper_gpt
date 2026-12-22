# PulseSuper • Unattended paper trading

[Deploy to Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/rajeshkagitala25/PulseSuper_gpt)

This is an independent deployment in your own Cloudflare account. The ChatGPT-hosted mobile Site supports foreground trading and a V3 broker check. It cannot provision the Durable Object. The two deployments have separate journals and controls. Use only one at a time.

## One-time setup from your phone

1. Open the deployment link, choose a **Workers Free** account and authorise the repository connection. Stay on the free plan. Stop if asked to upgrade or enable paid services. The build runs node cloud/standalone.cjs via Wrangler and creates one SQLite-backed Durable Object. No VM or separate SQL database is required.
2. Set the following as **encrypted Worker secrets** during deployment or under the deployed Worker's Settings → Variables and Secrets. Never enter them as source code, commit them, or send them in chat.
   - DASHBOARD_PASSWORD — a unique random password of 24 or more printable ASCII characters without spaces. Use a password manager.
   - UPSTOX_ANALYTICS_TOKEN — the read-only token from [Upstox Analytics](https://account.upstox.com/developer/apps). Replace before expiry. There is no order endpoint. A standard session token expires and is unsuitable for unattended use.
3. Deploy. Open the HTTPS workers.dev URL from the Cloudflare dashboard and sign in as **owner** with the dashboard password. Use a private device. The browser can cache HTTP Basic credentials. Rotate the secret if access may be compromised. No secrets are bundled into the page or written to journal tables.
4. Confirm the Cron Triggers exist and the Durable Object binding is named DESK. Tap Verify broker. Outside market hours the check tests feed authorisation and a V3 WebSocket handshake, not live ticks. During the session check fresh frame timestamps, instrument coverage and price updates. Keep this new URL for monitoring and stopping the cloud desk.
5. Test independence during an open market. Note the latest quote time and instrument. Close all dashboard tabs for two minutes. Reopen the same workers.dev URL and confirm advancing timestamps, cloud heartbeats and closed bars. If data is stale, do not assume fills or exits. Check Worker logs and quotas. Verify remaining paper positions before market close.

## Operations
- A weekday 03:30 UTC trigger opens the feed at approximately 09:00 IST. Ten-minute watchdog triggers from 04:00 through 10:50 UTC and ten-second alarms provide recovery. Timing is best effort. Session processing stops at 15:35 IST. Special sessions and holidays need manual review.
- The upstream subscription uses Upstox V3 full mode and the 16 keys in cloud/quotes.cjs. The worker reads binary frames, decides locally and writes checkpoints roughly every ten seconds. A minute of silence triggers reconnection. A credential rejection schedules a retry. Stop blocks entries for that session. Exits require fresh quotes. To disable the deployment entirely, remove its triggers and deployment after exporting records and confirming positions. Closing the browser does not disable it.
- Paper account state, up to 120 recent closes per instrument, decisions, completed outcomes, controls and models persist in this deployment's Durable Object SQLite database. The next alarm can recover from the last saved checkpoint. Unsaved events can be lost, and pending labels are discarded on restart. Prior-day unresolved equity positions wait for fresh bids and block new entries until cleared. Equity entries stop at 15:15 IST and closure starts at 15:30. MCX keeps 22:30 and 22:50. Readiness controls persist until changed. Export private records regularly. No tick archive, external backup or automatic migration between deployments.
- Neither token type guarantees faster delivery. The dashboard estimates broker-message age from currentTs at receipt over the latest 120 accepted frames. Median and p95 include clock skew. They exclude frames over five seconds from receiver time and frames failing quote validation. Last-trade age, screen refresh, candle formation and execution are separate. Coverage counts instruments seen since the process started. Inspect per-symbol timestamps too.
- No uptime or latency guarantee. Workers Free limits apply to CPU time, storage, messages and requests. Watch the usage panel. Model training and active market traffic can hit limits. Never upgrade automatically.

## Development
Use Node 22.13+ and Wrangler 4. Run node cloud/build.cjs and node cloud/standalone.cjs, then node --test cloud/test.cjs cloud/always.test.mjs and npx wrangler deploy --dry-run. Lifecycle tests use a mocked socket and local SQL only. They never validate a brokerage account. The production application has no generated market data.
