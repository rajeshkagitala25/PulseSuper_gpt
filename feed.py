"""Read-only authenticated Upstox V3 quotes. No order API."""
import gzip, json, sys, time, uuid, ssl
import credentials
from urllib.request import Request, urlopen
from urllib.parse import urlparse
import certifi, websocket
from upstox_client.feeder.proto import MarketDataFeedV3_pb2 as proto

MASTER = 'https://assets.upstox.com/market-quote/instruments/exchange/complete.json.gz'
AUTH = 'https://api.upstox.com/v3/feed/market-data-feed/authorize'
SYMBOLS = 'RELIANCE HDFCBANK ICICIBANK TCS INFY BHARTIARTL SBIN ITC LT KOTAKBANK NIFTYBEES BANKBEES SENSEXETF'.split()
def resolve(data):
    keys = ['NSE_INDEX|Nifty 50','NSE_INDEX|Nifty Bank','BSE_INDEX|SENSEX']
    index = {x['instrument_key'] for x in data if x['segment'].endswith('_INDEX')}
    if not set(keys) <= index:
        raise ValueError('Index keys unavailable')
    for name in SYMBOLS:
        found = [x['instrument_key'] for x in data if x['segment']=='NSE_EQ' and x.get('instrument_type')=='EQ' and x.get('trading_symbol')==name]
        if len(found)!=1:
            raise ValueError('Ambiguous or missing instrument: '+name)
        keys.extend(found)
    return keys

def decode(raw, keys):
    msg = proto.FeedResponse.FromString(raw)
    for key, feed in msg.feeds.items():
        if key not in keys:
            continue
        i = keys.index(key)
        data = feed.fullFeed.indexFF if i<3 else feed.fullFeed.marketFF
        q = data.ltpc
        if not q.ltp or not msg.currentTs:
            continue
        if i < 3:
            yield [i,q.ltp,msg.currentTs]
        elif abs(msg.currentTs-q.ltt)<=5000 and data.marketLevel.bidAskQuote:
            top = data.marketLevel.bidAskQuote[0]
            yield [i,q.ltp,msg.currentTs,top.bidP,top.askP,data.vtt,top.askQ,top.bidQ]

def authorize(token, ctx):
    req = Request(AUTH,headers={'Authorization':'Bearer '+token,'Accept':'application/json'})
    with urlopen(req,timeout=12,context=ctx) as f:
        uri = json.load(f)['data']['authorized_redirect_uri']
    u = urlparse(uri)
    if u.scheme!='wss' or not (u.hostname or '').endswith('.upstox.com'):
        raise ValueError('Unexpected feed host')
    return uri

def main():
    ctx = ssl.create_default_context()
    ctx.load_verify_locations(certifi.where())
    if '--forget' in sys.argv:
        return credentials.forget()
    if '--setup' in sys.argv:
        try:
            return credentials.setup(lambda token: authorize(token, ctx))
        except Exception as exc:
            raise SystemExit('Setup failed (' + type(exc).__name__ + '). Check Analytics Token, network and Keychain.') from None
    with urlopen(MASTER,timeout=35,context=ctx) as f:
        keys = resolve(json.load(gzip.GzipFile(fileobj=f)))
    print('Verified 16 instruments.',file=sys.stderr)
    if '--check' in sys.argv:
        return
    token = credentials.retrieve('--session' in sys.argv)
    if not token:
        raise SystemExit('Token required')
    while True:
        sock = None
        try:
            uri = authorize(token, ctx)
            sock = websocket.create_connection(uri,timeout=35,sslopt={'context':ctx})
            sock.send_binary(json.dumps(dict(guid=str(uuid.uuid4()),method='sub',data=dict(mode='full',instrumentKeys=keys))).encode())
            print('Connected. Waiting for market quotes.',file=sys.stderr)
            while True:
                raw = sock.recv()
                if not raw:
                    raise ConnectionError()
                for event in decode(raw,keys):
                    print(json.dumps(event),flush=True)
        except BrokenPipeError:
            return
        except Exception as exc:
            if getattr(exc,'code',None) in (401,403):
                raise SystemExit('Upstox denied access. Check permissions or replace your Analytics Token with bash start.sh --setup.')
            print('Feed disconnected:',type(exc).__name__,'Retrying in 5s.',file=sys.stderr)
            time.sleep(5)
        finally:
            if sock:
                sock.close()
if __name__=='__main__':
    main()
