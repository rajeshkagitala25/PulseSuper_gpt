"""Refresh the MCX futures calendar before deployment with python cloud/mcx_catalog.py."""
import gzip,json,sys,urllib.request
from pathlib import Path
url='https://assets.upstox.com/market-quote/instruments/exchange/MCX.json.gz'
raw=Path(sys.argv[1]).read_bytes() if len(sys.argv)>1 else urllib.request.urlopen(url,timeout=25).read()
rows=json.loads(gzip.decompress(raw))
catalog={}
for symbol in ['GOLD','SILVER','CRUDEOIL','NATURALGAS','COPPER','GOLDPETAL','SILVERMIC','CRUDEOILM','NATGASMINI']:
    contracts=sorted([[r['expiry'],r['instrument_key'],r['trading_symbol'],r['qty_multiplier'],r['tick_size']/100] for r in rows
        if r['segment']=='MCX_FO' and r['instrument_type']=='FUT' and r['asset_symbol']==symbol])
    if not contracts: raise RuntimeError('Missing '+symbol)
    catalog[symbol]=contracts
Path(__file__).with_name('mcx.json').write_text(json.dumps(catalog,indent=2)+'\n')
