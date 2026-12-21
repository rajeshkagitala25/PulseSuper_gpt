# PulseSuper | Live quotes, paper execution

The hosted page is a connection guide. The private trading desk runs on your machine. No generated prices, historical replay, order API or automatic fallback. No LLM calls.

## Tonight on macOS or Linux
Install Python 3.12 with venv support, Git and Node.js 22 or later. Use the GitHub account that owns this repository. In Terminal:

    git clone https://github.com/rajeshkagitala25/PulseSuper_gpt.git
    cd PulseSuper_gpt
    bash start.sh --check

If you already have a clean clone, use git pull --ff-only instead. Expect “Verified 16 instruments.” This downloads the current broker instrument master, without a broker login. If the list changes, check the symbols in feed.py. Do not bypass certificate checks. Prepare an Upstox developer app and confirm your market-data access. No token belongs in GitHub, chat or the hosted site.

## Each trading morning
1. After the 03:30 IST token rollover, use [Upstox Developer Apps](https://upstox.com/developer/apps/) to generate a session access token. [Authentication instructions](https://upstox.com/developer/api-documentation/authentication/).
2. On the same computer, run the commands below from the project directory. Paste the token only at the hidden terminal prompt. Leave the terminal and network running. Keep the machine awake.

       bash start.sh

3. Open [local dashboard](http://127.0.0.1:8765/). Confirm Paper trading, not manual mode. Wait for prices after 09:15 IST. Check the benchmark indices, ETF and stock timestamps. No quotes means no entries. A session started before open can reconnect while waiting. If authentication fails press Ctrl+C and restart with a valid token. Never open port 8765 to the network.
4. First possible signals are around 09:45 after 30 consecutive minute closes. Missing minutes restart warm-up for that instrument. Watch the reasons panel. A question mark means unavailable. No trade is a valid outcome.
5. Stop paper trading locks new entries for the session. Open paper positions exit at the next accepted bid. Switching modes is blocked while positions are open. Manual mode pauses new entries and links to Upstox. You alone place, manage and close any real orders there. This app never sees those positions.
6. Entries end at 14:45 IST. Exits begin at 15:10 on fresh quotes. Verify all paper positions before 15:30. A missing quote can leave a position unresolved. Preserve the daily journal and investigate any open positions before another session. Start a new process each day. Use only regular trading days, no special sessions. Times follow the system clock converted to IST.

## Model and caveats
The three indices provide context only. NIFTYBEES, BANKBEES and SENSEXETF must each pass their own price, trend, volume and spread checks alongside the corresponding index. Stocks use Nifty 50 as benchmark. Breadth uses the fixed ten-stock sample, not the whole exchange. This is a long-only rule model. The stock list is fixed, not an automatic ranking.

The first accepted quote after a minute boundary evaluates completed bars. Entries use ask within 0 to 0.1% above reference, capped by displayed ask quantity and cash. Exits assume full fills at bid. Position sizing uses ₹500 planned risk on ₹1 lakh starting paper equity. Estimated cost is 0.05% each side. No queue model, partial exits or actual tax schedule. Risk thresholds are not guarantees. Two positions, five trades, three consecutive losses or ₹1,500 drawdown from initial equity limit activity. Stale marks can understate losses. Strategy profitability has not been established.

Local paper-v3-YYYY-MM-DD.jsonl holds accepted quotes, decisions and account checkpoints. Keep private. Same-day restarts recover the last account checkpoint and warm up bars again. After a crash check the final records. If recovery fails preserve the journal and investigate. Do not erase it to reset a risk lock.

## Validation
Run node test.cjs and node test_desk.cjs. Controlled unit inputs are isolated from the runtime. See [decision evaluation plan](VALIDATION.md). No live trading is implemented.
