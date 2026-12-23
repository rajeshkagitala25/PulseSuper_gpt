# Connect PulseSuper to Slack

Use a desktop browser for setup. After installation, alerts and commands work in the Slack mobile app. The Worker runs independently of your phone. Only the Cloudflare dashboard includes this integration.

## 1. Prepare a private channel

Sign in to your Slack workspace. If Slack asks you to create or join one, create a personal workspace. In the sidebar choose Channels → Add channels → Create a new channel. Name it **pulsesuper**, choose **Private**, and keep membership limited to people who may see your paper trades. Join it yourself.

## 2. Install the app

1. Open [the manifest](./slack-manifest.json). Use GitHub's Copy raw file button to copy all the JSON, including the braces.
2. Open [Slack Apps](https://api.slack.com/apps) → Create New App → From a manifest. Select your workspace.
3. Select JSON, replace the sample with the copied file, choose Next, review the two permissions and create the app. If Slack requires an administrator, have them approve this app.
4. Open Incoming Webhooks in the app sidebar. Turn it on if needed. Choose Add New Webhook to Workspace, select your private **pulsesuper** channel and Allow. If Slack already created this webhook during installation, use that row. Confirm Install App shows the app is installed in the intended workspace.

## 3. Connect Cloudflare

Open [Cloudflare](https://dash.cloudflare.com) → Workers & Pages → **pulsesuper-gpt** → Production → Settings → Variables and Secrets. Add the four settings below as runtime **Secrets**. Leave all existing Upstox and dashboard settings in place. Save the changes and deploy. Build variables are a separate setting.

| Name | Where to copy the value |
| --- | --- |
| SLACK_WEBHOOK_URL | Slack app → Incoming Webhooks → Copy next to the private channel. Use the complete hooks.slack.com URL. |
| SLACK_SIGNING_SECRET | Slack app → Basic Information → App Credentials → Signing Secret → Show. |
| SLACK_TEAM_ID | Open Slack in a browser. In app.slack.com/client/T…/C… copy the entire T… portion only. |
| SLACK_USER_IDS | Open your Slack profile → More (three dots) → Copy member ID. Start with your own ID only. Multiple approved member IDs can be separated by commas. |

Use plain values with no quotes. Do not share secrets, screenshots of values, bot tokens or the dashboard password. No Slack bot token is required in Cloudflare. For alerts alone the webhook is sufficient. Commands require all three other settings. A command may be used in any channel of the authorised workspace by an approved user. The reply is visible to the requester.

## 4. Check it now

1. Open [PulseSuper](https://pulsesuper-gpt.rajeshkagitala.workers.dev) → Settings → Slack & audit → Check & search. Configured means settings are present. It does not verify delivery.
2. Tap **Send Slack test** once. Confirm the paper test appears in the intended channel. Search for Test in the dashboard a few seconds later. The event should read **sent**. Test sends are limited to one per minute.
3. In Slack, enter **/pulse status** and then **/pulse positions**. Verify only you see the reply. Check **/pulse pnl** against realised paper P&L. The dashboard net total may also contain unrealised marks.
4. During the next live session compare a trade ID, entry, stop, target and closing result with the dashboard. Use **/pulse explain** followed by that ID.

| Command | Result |
| --- | --- |
| /pulse status | Session, open positions and paper limits |
| /pulse health | Morning broker probe, socket status, tick age and latency |
| /pulse positions | Open positions and their current exit levels |
| /pulse trend nifty or /pulse trend naturalgas | Recently observed bar regime, including stale or warm-up status |
| /pulse pnl | Today’s realised paper P&L by ledger |
| /pulse accuracy | Today’s profitable closed trades divided by all closed trades, with losses and flat results |
| /pulse report | Combined daily summary |
| /pulse report weekly | Rolling seven calendar days including today |
| /pulse explain ID | Latest six audit events for an actual trade reference |
| /pulse rejected | Recent filtering changes, cancellations and rejections |

No Slack command changes a position, limit, feed or model. No LLM is called for messaging. Slack is optional. No new paid service is provisioned. Slack app installation limits and Cloudflare usage quotas still apply.

## Operations

Settings → Slack & audit supports text search, expanding details and JSON export of the visible page (100 rows). Use Older events for earlier pages. Local events stay in the owner Durable Object SQLite database. No historical backfill is posted. Filtered signals are journalled when their reason changes. Events before this release have no audit references. This journal is operational and has no independent tamper-proof archive. Monitor storage, export regularly and restrict dashboard access.

The weekday 08:50 IST broker check is the only automatic health message. Feed changes stay in the audit journal. Use /pulse health for current feed status. Operator controls, setup and trade transitions, and weekday reports use one private webhook. Expect equity reporting from 15:35 IST and MCX from 23:55 IST on the next worker wake. Check that the production cron list includes 26 18 * * 1-5 (UTC) for the late report. Summaries use saved ledger totals and current sessions. They do not invent closing prices.

- **local** means audit only. Earlier local events remain local when you connect.
- **queued** means awaiting delivery or retry. The worker prioritises risk and closing events, batches up to four, spaces requests and honours Retry-After. A crash after Slack accepts a message may cause a repeat.
- **failed** means Slack rejected the request or five attempts were exhausted. Check the private channel and webhook, then use a new test. No response bodies or credentials are logged.
- **Unknown command** means check app installation and the workspace. For a rejected command check the signing secret, team ID, member ID and request URL. Requests must be freshly signed and cannot be replayed.
- To disconnect, revoke the webhook in Slack and remove the four Slack runtime settings. Pending queued messages can resume if delivery is re-enabled. Do not repoint the webhook to a different audience with pending messages.

[Slack manifest reference](https://docs.slack.dev/reference/app-manifest/) · [Webhooks](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/) · [Request verification](https://docs.slack.dev/authentication/verifying-requests-from-slack/)

Weekdays at 08:50 IST the Worker checks Upstox V3 access and posts the result. Check /pulse health after 09:15 for live tick freshness. A broker check alone does not prove live data. An expired or revoked token requires manual replacement in Cloudflare.
