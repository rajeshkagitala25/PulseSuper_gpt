#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
node -e "if(+process.versions.node.split('.')[0]<22)throw Error('Install Node 22 or newer')"
if [ ! -x .venv/bin/python ]; then python3 -m venv .venv; fi
.venv/bin/python -c 'import sys,upstox_client,websocket,certifi; sys.platform != "darwin" or __import__("keyring.backends.macOS")' 2>/dev/null || .venv/bin/python -m pip install -r requirements.txt
case "${1:-}" in
  --check|--setup|--forget) exec .venv/bin/python feed.py "$1" ;;
  --daily) exec .venv/bin/python daily.py ;;
  --session|"") ;;
  *) echo 'Use --setup, --daily, --check, --forget or no flags.'; exit 2 ;;
esac
.venv/bin/python feed.py "${1:-}" | env -u UPSTOX_ACCESS_TOKEN -u UPSTOX_ANALYTICS_TOKEN node desk.cjs "${1:-}"
