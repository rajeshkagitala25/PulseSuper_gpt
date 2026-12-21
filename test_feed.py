"""Generate broker-shaped offline data through the SDK's actual decoder."""
from datetime import datetime, timezone, timedelta
from feed import build_stream

zone = timezone(timedelta(hours=5, minutes=30))
start = datetime.now(zone).replace(hour=9, minute=15, second=0, microsecond=0)
keys = [f'TEST|{i}' for i in range(13)]
stream = build_stream(keys, 'offline')
for k in range(31):
    msg = stream.protobufRoot.FeedResponse()
    msg.currentTs = int(start.timestamp()*1000) + 60000*k
    for i, key in enumerate(keys):
        quote = msg.feeds[key].ltpc
        quote.ltp = 100 + i + k*.05
        quote.ltt = msg.currentTs - (6000 if i == 12 else 0)
    stream.handle_message(None, msg.SerializeToString())
