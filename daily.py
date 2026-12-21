"""Weekday supervisor, all times in IST. Never hold credentials here."""
from datetime import datetime, timedelta, timezone
from subprocess import Popen
import os
import signal
import sys
import time

IST = timezone(timedelta(hours=5, minutes=30))


def window(now):
    start = now.replace(hour=9, minute=0, second=0, microsecond=0)
    end = start.replace(hour=15, minute=40)
    if now >= end:
        start += timedelta(days=1)
    while start.weekday() >= 5:
        start += timedelta(days=1)
    return start, start.replace(hour=15, minute=40)


def now():
    return datetime.now(IST)


def main():
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    while True:
        start, end = window(now())
        print('Session window', start, 'to 15:40 IST. Keep this terminal open.', flush=True)
        while now() < start:
            time.sleep(min(30, max(0, (start-now()).total_seconds())))
        if now() >= end:
            continue
        child = Popen(['bash','start.sh','--session'], start_new_session=True)
        try:
            while now() < end:
                if child.poll() is not None:
                    raise SystemExit('Session ended early. Check the feed and restart with --daily.')
                time.sleep(5)
        finally:
            try:
                os.killpg(child.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
            child.wait()


if __name__ == '__main__':
    main()
