"""Read-only Upstox V3 to JSON lines for the private desk."""
import json
import os
import upstox_client as sdk


def build_stream(keys, token):
    if not isinstance(keys, list) or len(keys) != 13 or len(set(keys)) != 13:
        raise ValueError('Supply 13 distinct ordered instrument keys')
    if not token or not all(isinstance(k, str) and '|' in k for k in keys):
        raise ValueError('Invalid token or instrument configuration')
    cfg = sdk.Configuration()
    cfg.access_token = token
    stream = sdk.MarketDataStreamerV3(sdk.ApiClient(cfg), keys, "ltpc")

    def receive(message):
        ts = int(message.get('currentTs', 0))
        for key, feed in message.get('feeds', {}).items():
            q = feed.get('ltpc', {})
            if not ts or key not in keys or not q.get('ltp'):
                continue
            i = keys.index(key)
            # Spot indices may not have a trade timestamp.
            if i >= 3 and abs(ts - int(q.get('ltt', 0))) > 5000:
                continue
            print(json.dumps([i, float(q['ltp']), ts]), flush=True)

    stream.on('message', receive)
    return stream


if __name__ == '__main__':
    build_stream(json.loads(os.environ['UPSTOX_KEYS']), os.environ['UPSTOX_ACCESS_TOKEN']).connect()
