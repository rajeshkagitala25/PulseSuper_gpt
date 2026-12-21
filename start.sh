#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
node -e "if(+process.versions.node.split('.')[0]<22)throw Error('Install Node 22 or newer')"
if [ ! -x .venv/bin/python ]; then python3 -m venv .venv; fi
.venv/bin/python -c 'import upstox_client, websocket, certifi' 2>/dev/null || .venv/bin/python -m pip install -r requirements.txt
if [ "${1:-}" = --check ]; then exec .venv/bin/python feed.py --check; fi
.venv/bin/python feed.py | env -u UPSTOX_ACCESS_TOKEN node desk.cjs
