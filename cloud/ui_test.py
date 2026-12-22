import os,json,pathlib,time
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--no-sandbox'])
 for kind in ['dist/server/index.js','standalone/worker.mjs']:
  html=json.JSONDecoder().raw_decode(pathlib.Path(kind).read_text()[11:])[0]
  for w in [1376,390]:
   t=b.new_page(viewport={'width':w,'height':960},reduced_motion='reduce');t.set_default_timeout(20000)
   errors=[];t.on('pageerror',lambda e:errors.append(str(e)))
   state={'today':'2026-12-22','controls':{},'snapshot':None,'model':None,'active':None,'runner':'Offline'}
   def handle(r):
    if r.request.url.endswith('/'):r.fulfill(body=html,content_type='text/html')
    else:r.fulfill(json=state)
   t.route('https://local.test/**',handle)
   t.goto('https://local.test/')
   print(kind,w,errors,t.locator('#health').inner_text())
   if errors:raise Exception(errors)
   for name in ['Markets','Model','Readiness','Settings','Orchestrator']:
    t.get_by_role('button',name=name,exact=True).click()
    assert t.evaluate('document.documentElement.scrollWidth')<=w,(name,w)
   t.locator('#channels button').first.click()
   assert t.locator('#filters').inner_text().find('Nifty 50')>=0
   t.locator('#channels button').first.click()
   ts=int(time.time()*1000)
   o={'i':3,'created':ts,'entry':100,'target':104,'initialStop':98,'stop':98,'mark':101,'qty':5,'strategy':'Breakout'}
   state.update(day=state['today'],updated=ts,snapshot={'last':ts,'rows':[{'t':ts,'history':[100,101],'name':'Test','price':101} for i in range(16)],'book':{'open':[o,dict(o,i=4)],'log':[],'count':2,'pnl':0,'queue':[]},'recent':[[ts,3,'Opened','Test']]})
   t.reload();t.wait_for_selector('.order');assert t.locator('.order').count()==2
   t.get_by_role('button',name='Open',exact=True).click()
   assert t.locator('.order').count()==2
   assert t.evaluate('document.documentElement.scrollWidth')<=w
   assert not errors,errors
   t.close()
