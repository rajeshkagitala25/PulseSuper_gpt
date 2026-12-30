# PulseSuper • Private cloud edition

For a separate Cloudflare deployment that keeps running after the phone closes, see [Unattended paper trading](UNATTENDED.md). Use its own dashboard URL and database.
Open https://pulsesuper-rk-beta.neattoucan64.chatgpt.site on your phone. Sign in with the owner's ChatGPT account. Keep the Site private. Its D1 database and access controls assume exactly one owner. Never publish this dashboard publicly.

## Option 1 — Phone session, no VM
1. Visit [Upstox Developer Apps](https://account.upstox.com/developer/apps) and use the Analytics tab to obtain the read-only Analytics Token. Do not use a trading credential.
2. On a normal trading weekday, open the phone dashboard around 09:10 IST. Enter the Analytics Token in the password field and tap Connect live feed. The Site forwards the token to Upstox over HTTPS to obtain a one-use WebSocket URL. The app does not persist that token. Re-enter after reconnecting. Never paste it into a chat or repository.
3. Leave the screen awake with the tab visible. The mobile browser processes Upstox V3 binary messages for monitoring. New paper option entries run only in the standalone Worker. The authenticated server syncs account checkpoints and decisions roughly every five seconds. Refreshing or suspending the tab interrupts processing and exits. Do not start a second writer. After disconnection confirm open positions and reload before reconnecting. Stale data is never replaced with generated quotes.
4. Watch for current timestamps on stocks and indices. Allow 30 consecutive minutes for warm-up. The phone uses 13 pinned keys from the broker's instrument file. Missing feeds and changed instruments need investigation. Entries stop at 15:15. Closure starts at 15:30 and unfilled exits await fresh bids. Stop locks paper entries for the rest of that day, with exits dependent on new quotes. No real orders.
5. Use Export session to retain a private copy. Training review is automatic at 15:35 if still connected and again on the next connection. Review training can be run after hours with no token. An empty account cannot train. No paid infrastructure was provisioned.

## Option 2 — Existing free Linux VM, unattended
The VM replaces phone processing. Use exactly one worker. No inbound ports required. This repository does not provision a VM. Do not create a paid resource. Confirm compute, disk, IP and traffic remain within your free allowances.
Use a trusted VM with Docker, outbound HTTPS and WSS, NTP and private secret storage. Supply two environment variables to the container from your secret manager. UPSTOX_ANALYTICS_TOKEN is read-only. PULSE_SITE_TOKEN is the private Sites service bearer for this specific hosted project. It grants sensitive access, including session data. Never commit it or use it in the browser. Do not use your ChatGPT login token. If service access isn't available to you, leave this mode off until the VM can be securely provisioned.

    docker build -t pulsesuper-worker .
    docker run -d --restart unless-stopped --name pulsesuper-worker \
      -e UPSTOX_ANALYTICS_TOKEN -e PULSE_SITE_TOKEN pulsesuper-worker

Worker sessions start weekdays at 09:00 IST and run until 15:35. The worker downloads instrument keys on startup, connects upstream and persists summaries through the private API. If supervision restarts after interruption, account recovery uses the last acknowledged snapshot. Indicators warm up again. A crash can lose recent ticks, fills or labels. Verify the account on recovery. Journal gaps invalidate pending labels. Prior unresolved equity positions block new entries until fresh bids clear the outstanding quantity. No exchange holiday or special-session schedule is included. The mobile app monitors the worker without requiring a second Upstox connection.

## Data and model
Cloudflare D1 holds one sessions row per IST day, indexed by day, with the latest paper book, recent chart closes, timestamped decisions, and completed labelled breakout outcomes. Controls holds stop and model selections. Models holds versioned weights, results and shadow review status. Raw tick history is not archived. No automatic deletion or independent backups. The hosted database is separate from local Mac journals. Do not place exported sessions in the public repository.

The candidate is a regularised logistic regression on 11 fixed inputs including the intercept. At most one tracked breakout per symbol at a time. The research label uses the next eligible ask and subsequent bid at target, stop or time exit, less 0.05% per side. A gap over 15 seconds discards the pending label. The paper book also enforces ranking, shared exposure, depth, trailing stops and partial exits. Research results measure candidate selection in risk units, not portfolio P&L. They ignore capital contention and full market impact.

Training uses up to 120 session records. At least 30 labelled days and 200 complete outcomes, at least 140 development outcomes with both classes and 30 holdout outcomes are required. Two expanding chronological evaluations precede a final six-day holdout. Candidate threshold 0.5. Holdout requires 20 retained eligible outcomes, positive net R and improvement over rules. Each earlier fold must retain at least five and match or exceed rules. The frozen candidate then needs at least 30 new eligible observations across five days, ten retained, and positive aggregate improvement. Approval is manual and changes the next session only. Rollback selects rules for the next session. Until approval only rules control trading. The model may veto entries and cannot override risk controls. No profit guarantee. These gates are experimental and do not replace a locked independent test period, calibration review and slippage stress tests.

## Reproducibility
Use Node 22.13+ and run from the repository root.

    node test.cjs
    node test_desk.cjs
    node --test cloud/test.cjs
    node cloud/train.cjs /private/exports/*.json

The first three commands test the strategy, local integration, labels, leakage, shadow gates, cloud persistence, authorisation and rollback. Test inputs are isolated and never used for production model training. The last command is optional offline reproducibility on real daily exports. It never publishes a model. To rebuild the hosted Worker run node cloud/build.cjs. The private Site identifier and actual credentials are excluded from the GitHub distribution. For another Site configure its owner-only access, D1 binding DB and migration in drizzle before deployment. Update the fixed worker destination for your own deployment.
