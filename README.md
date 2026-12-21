# PulseSuper paper beta
Open dist/index.html locally or serve dist with any static server. No build or API key needed. Test with Node 22+ using node test.cjs and node smoke.cjs. The latter uses a mocked DOM and canvas.
Replay starts after 120 synthetic one-minute observations and advances one minute every two seconds at 1×. Reload resets the seeded session. Export JSON before leaving. Five equal votes require complete agreement. The next observation must be between the signal close and 0.1% above it. Stop distance uses three times mean absolute change with a 0.2% floor. Target distance is twice that initial distance. No intrabar or liquidity model. Index units are fictional.

## Private dashboard
Use Node 22+ and Python 3.12. In a private checkout run

    python3 -m venv .venv
    .venv/bin/python -m pip install -r requirements.txt
    .venv/bin/python test_feed.py | node desk.cjs --fixture

Open http://127.0.0.1:8765. This offline test exercises the SDK decoder with 31 synthetic minutes. Feed ended and stale are expected after playback. The last stock is deliberately stale. Stop with Ctrl+C.

For real quotes, use your own approved Upstox session locally. Set UPSTOX_ACCESS_TOKEN for the Python process and UPSTOX_KEYS to a JSON array of exactly 13 current instrument keys. Verify order against dist/engine.js (NIFTY 50, BANK NIFTY, SENSEX, RELIANCE, HDFCBANK, ICICIBANK, TCS, INFY, BHARTIARTL, SBIN, ITC, LT, KOTAKBANK). Keys are mapped by position. Do not paste tokens into chat, source or the browser. Run once per regular IST session.

    .venv/bin/python feed.py | node desk.cjs

Only the private loopback desk receives these prices. Keep the port private. Browser refresh preserves the running server's account. The journal paper-YYYY-MM-DD.jsonl is created exclusively. Restart with an existing journal is blocked. No crash recovery. Disconnections and missing ticks can leave positions open. Stop locks entries and waits for fresh ticks to exit. The runner requires 30 consecutive closed minutes, rejects timestamps over 5 seconds from server time, also filters stale stock trades, stops entries at 14:45 and requests exits from 15:10 IST. It uses cached marks for portfolio losses. Three losses or a ₹1,500 loss threshold locks entries. Gaps can exceed thresholds. No holiday filter, broker execution or verified trading edge.

## Tests
Run node test.cjs, node smoke.cjs and node test_desk.cjs. The replay and private dashboard share the paper book. The fixture command above also tests the SDK without credentials.
