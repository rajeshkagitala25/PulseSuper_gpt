# PulseSuper | Live quotes, paper execution

**[Deploy unattended paper trading on Cloudflare Free](https://deploy.workers.cloudflare.com/?url=https://github.com/rajeshkagitala25/PulseSuper_gpt)** · [Setup and verification](UNATTENDED.md)

**[Open the private mobile dashboard](https://pulsesuper-rk-beta.neattoucan64.chatgpt.site)** · [Cloud setup, training and optional VM](CLOUD.md)

## Optional local edition

The following instructions run a separate local desk with local journals. No generated prices, historical replay, order API or automatic fallback. No LLM calls.

## Install on macOS or Linux
Install Python 3.12 with venv support, Git and Node.js 22 or later. Use the GitHub account that owns this repository. In Terminal:

    git clone https://github.com/rajeshkagitala25/PulseSuper_gpt.git
    cd PulseSuper_gpt
    bash start.sh --check

If you already have a clean clone, use git pull --ff-only instead. Expect “Verified 16 instruments.” This downloads the current broker instrument master, without a broker login. If the list changes, check the symbols in feed.py. Do not bypass certificate checks. Prepare an Upstox developer app and confirm your market-data access. No token belongs in GitHub, chat or the hosted site.

## One-time macOS setup
1. In [Upstox Developer Apps](https://account.upstox.com/developer/apps), open Analytics and generate your free read-only [Analytics Token](https://upstox.com/developer/api-documentation/analytics-token/). Use only this token for setup. The feed authorisation check cannot verify whether you pasted a different token with broader permissions.
2. In the project directory run the commands below. Paste the Analytics Token once at the hidden prompt. Approve Keychain access on your Mac if asked.

       bash start.sh --setup
       bash start.sh --daily

Setup checks the broker's feed authorisation endpoint before storing the token in macOS Keychain. No API key, secret or password database is required. The scheduler starts a fresh process each weekday at 09:00 IST, or immediately within the session window. It stops the process at 15:40 IST. Keep the terminal open, Mac awake and network connected. After restart or Ctrl+C, run bash start.sh --daily again. No login item is installed. The scheduler skips weekends but does not know holidays or special sessions. Stop it on those days. If authorisation fails or a session ends early, check Terminal and restart after resolving the issue.

For just one session run bash start.sh. To rotate a revoked or expired credential (normally after one year), stop the session and repeat setup. Use bash start.sh --forget to delete the saved copy. This does not revoke it at Upstox. On Linux, inject UPSTOX_ANALYTICS_TOKEN via your private secret manager. This environment variable overrides Keychain. Single sessions also accept UPSTOX_ACCESS_TOKEN when no Analytics Token is configured.

## During market hours
1. Open [local dashboard](http://127.0.0.1:8765/). Confirm Paper trading, not manual mode. Wait for prices after 09:15 IST. Check the benchmark indices, ETF and stock timestamps. No quotes means no entries. A session started before open can reconnect while waiting. If authentication fails press Ctrl+C and restart with a valid token. Never open port 8765 to the network.
2. First possible signals are around 09:45 after 30 consecutive minute closes. Missing minutes restart warm-up for that instrument. Watch the reasons panel. A question mark means unavailable. No trade is a valid outcome.
3. Stop paper trading locks new entries for the session. Open paper positions exit at the next accepted bid. Switching modes is blocked while positions are open. Manual mode pauses new entries and links to Upstox. You alone place, manage and close any real orders there. This app never sees those positions.
4. Entries end at 15:15 IST. Exits begin at 15:30 on fresh quotes. Verify all paper positions before 15:30. A missing quote can leave a position unresolved. Preserve the daily journal and investigate any open positions before another session. The scheduler starts a new process each weekday. Use only regular trading days, no special sessions. Times follow the system clock converted to IST.

## Model and caveats
The three indices provide context only. NIFTYBEES, BANKBEES and SENSEXETF must each pass their own price, trend, volume and spread checks alongside the corresponding index. Stocks use Nifty 50 as benchmark. Breadth uses the fixed ten-stock sample, not the whole exchange. This is a long-only rule model. The stock list is fixed, not an automatic ranking.

The first accepted quote after a minute boundary evaluates completed bars. Ranked setups expire after 15 seconds. Entries use a subsequent fresh ask within 0 to 0.1% above reference, capped by displayed ask quantity and cash. Exits use displayed bid size and may fill in parts. Stops advance at 1R and 1.5R. The paper account starts at ₹5 lakh. Quantity depends on available cash and depth. Estimated cost is 0.05% each side. No exchange queue model or actual tax schedule. Risk thresholds are not guarantees. Two concurrent positions are permitted. Per-entry risk, daily entry and automatic loss limits default to off. The Cloudflare dashboard can restore them in Readiness. Stale marks can understate losses. Strategy profitability has not been established.

Local paper-v3-YYYY-MM-DD.jsonl holds accepted quotes, decisions and account checkpoints. Keep private. Same-day restarts recover the last account checkpoint and warm up bars again. After a crash check the final records. If recovery fails preserve the journal and investigate. Do not erase it to reset a risk lock.

## Validation
Run node test.cjs and node test_desk.cjs. Controlled unit inputs are isolated from the runtime. See [decision evaluation plan](VALIDATION.md). No live trading is implemented.
