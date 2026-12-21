"""Private read-only Upstox stream. Pipe JSON lines into runner.cjs."""
import json, os
import upstox_client as sdk
cfg = sdk.Configuration()
cfg.access_token = os.environ['UPSTOX_ACCESS_TOKEN']
keys = json.loads(os.environ['UPSTOX_KEYS'])
assert len(keys)==len(set(keys))==13
stream = sdk.MarketDataStreamerV3(sdk.ApiClient(cfg), keys, "ltpc")
def receive(message):
    for key, feed in message.get('feeds', {}).items():
        q = feed.get('ltpc', {})
        if key in keys and q.get('ltp') and message.get('currentTs'):
            print(json.dumps([keys.index(key),float(q['ltp']),int(message['currentTs'])]),flush=True)
stream.on('message', receive)
stream.connect()
