import os,json,pathlib,time
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-software-rasterizer'])
 for kind in ['dist/server/index.js','standalone/worker.mjs']:
  html=json.JSONDecoder().raw_decode(pathlib.Path(kind).read_text()[11:])[0]
  for w in [1376,390]:
   t=b.new_page(viewport={'width':w,'height':960},reduced_motion='reduce');t.set_default_timeout(20000)
   errors=[];t.on('pageerror',lambda e:errors.append(str(e)))
   state={'today':'2026-12-22','controls':{},'snapshot':None,'model':None,'active':None,'runner':'Offline'}
   state['usage']={'v2':5,'v3':0}
   state['stream']={'route':'Native WSS','attempts':3,'depthAt':None,'lastFailure':{'at':1798011720325,'route':'Redirect','reason':'HTTP 403'}}
   def handle(r):
    if r.request.url.endswith('/') or '/?ui=' in r.request.url:r.fulfill(body=html,content_type='text/html')
    elif r.request.url.endswith('/upstox/setup'):
     assert r.request.post_data_json==dict(action='save',id='client',secret='test-secret',user='test-user')
     state['notifier']=dict(configured=True,pending=True,message='Approve in Upstox')
     r.fulfill(json=state['notifier'])
    elif '/trade-audit?' in r.request.url:r.fulfill(json={'day':state['today'],'storage':dict(total=1,verified=1,incomplete=1),'books':[dict(id='A',settled=1,wins=1,losses=0,net=45,open=[],trades=[dict(name='ITC',entry=100,exit=105,closed=1,net=45,initialQty=10)])],'missing':['C']})
    elif '/audit?' in r.request.url:r.fulfill(json={'alerts':False,'commands':False,'rows':[{'delivery':'local','summary':'Equity · Closed'}]})
    elif r.request.url.endswith('/control'):
     change=r.request.post_data_json
     state['controls'][change['name']]=change['value']
     r.fulfill(json={'ok':True})
    else:r.fulfill(json=state)
   t.route('https://local.test/**',handle)
   sockets=[]
   if kind.startswith('standalone'):
    t.route_web_socket('wss://local.test/quotes',lambda ws:sockets.append(ws))
   t.goto('https://local.test/')
   print(kind,w,errors,t.locator('#health').inner_text())
   if errors:raise Exception(errors)
   if kind.startswith('standalone'):
    t.wait_for_function("screenSocket?.readyState===1")
    state['backup']={'source':'V2','prices':{'NSE_INDEX|Nifty 50':{'price':24500,'t':int(time.time()*1000)}}}
    t.evaluate('refresh()')
    assert '24,500' in t.locator('#ticker').inner_text()
    assert 'Snapshot' in t.locator('#ticker').inner_text()
    assert 'V2 snapshots for display only' in t.locator('#backupStatus').inner_text()
    state.pop('backup')
    t.evaluate('refresh()')
    assert t.locator('#backupStatus').is_hidden()
    stamp=t.evaluate('Date.now()')
    sockets[-1].send(json.dumps([[0,24678.5,stamp],[1,51000,stamp],[2,78200,stamp],[3,2700,stamp]]))
    t.wait_for_function("document.querySelector('#ticker strong').textContent==='24,678.5'",timeout=2000)
    assert '78,200' in t.locator('#ticker').inner_text()
    sockets[-1].send(json.dumps([[0,111,stamp-1],[1,222,stamp-9000]]))
    t.evaluate('refresh()')
    t.wait_for_timeout(150)
    assert '24,678.5' in t.locator('#ticker').inner_text()
    assert '51,000' in t.locator('#ticker').inner_text()
    sockets[-1].close()
    t.wait_for_function("!screenSocket")
    t.wait_for_function("screenSocket?.readyState===1",timeout=5000)
    assert len(sockets)>=2
   for name in ['Markets','Model','Readiness','Settings','Orchestrator']:
    t.get_by_role('button',name=name,exact=True).click()
    if name=='Settings' and kind.startswith('standalone'):
     assert 'V2 5' in t.locator('#quoteUsage').inner_text()
     assert all(x in t.locator('#streamInfo').inner_text() for x in ('Native WSS','HTTP 403','unconfirmed'))
     state['stream'].update(tickAt=stamp,depthAt=stamp,tickFresh=True,depthFresh=True,stable=True,stableMs=3600000)
     t.evaluate('refresh()')
     assert all(x in t.locator('#streamInfo').inner_text() for x in ('Last tick · fresh','stock depth · fresh','60 min passed'))
     assert t.locator('#renewURL').inner_text()=='https://local.test/upstox/notifier'
     t.locator('#renewConfig summary').click()
     for key,val in [('Key','client'),('Secret','test-secret'),('User','test-user')]:
      t.locator('#renew'+key).fill(val)
     t.locator('#renewSave').click()
     t.get_by_text('Approve in Upstox',exact=True).wait_for()
     assert not t.locator('#renewSecret').input_value()
     t.locator('#journalQuery').fill('Equity')
     t.get_by_role('button',name='Check & search').click()
     t.get_by_text('local · Equity · Closed').click()
     assert 'Alerts off' in t.locator('#deliveryStatus').inner_text()
     with t.expect_download() as dl:t.locator('#exportEvents').click()
     assert dl.value.suggested_filename=='PulseSuper-audit.json'
    if name=='Readiness':
     panel=t.locator('#limits')
     assert all(x in panel.inner_text() for x in ['₹5,00,000','Unlimited','15:15','15:30'])
     t.locator('#toggleLimits').click()
     panel.get_by_text('₹500',exact=True).wait_for()
     t.locator('#toggleLimits').click()
     panel.get_by_text('Unlimited',exact=True).first.wait_for()
     assert state['controls']['limits']=='unlimited'
    assert t.evaluate('document.documentElement.scrollWidth')<=w,(name,w)
   t.locator('#channels button').first.click()
   assert t.locator('#filters').inner_text().find('Nifty 50')>=0
   t.locator('#channels button').first.click()
   ts=int(time.time()*1000)
   o={'i':3,'created':ts,'entry':100,'target':104,'initialStop':98,'stop':98,'mark':101,'qty':5,'strategy':'Breakout'}
   state.update(day=state['today'],updated=ts,snapshot={'last':ts,'rows':[{'t':ts,'history':[100,101],'name':'Test','price':101} for i in range(13)],'book':{'open':[o,dict(o,i=4)],'log':[],'count':2,'pnl':0,'queue':[]},'recent':[[ts,3,'Opened','Test']]})
   t.reload();t.wait_for_selector('#positions .order');assert t.locator('#positions .order').count()==2
   first=t.locator('#positions .tradeButton').first
   assert first.get_attribute('aria-expanded')=='false'
   t.locator('#positions .order td').first.click()
   assert first.get_attribute('aria-expanded')=='true'
   assert '₹500.00' in t.locator('#positions .orderFacts').first.inner_text()
   assert not t.locator('#positions details').first.evaluate('el=>el.open')
   assert 'Decision & fills' in t.locator('#positions').inner_text()
   assert t.locator('#positions .order .pos').first.inner_text()=='+4.50'
   t.evaluate('refresh()')
   assert first.get_attribute('aria-expanded')=='true'
   fold=t.locator('#tracker .fold')
   fold.click();assert not first.is_visible()
   fold.click();assert first.is_visible()
   first.focus();first.press('Enter')
   assert first.get_attribute('aria-expanded')=='false'
   state['snapshot']['book']['queue']=[dict(i=5,created=ts,expires=ts+120000,entry=95,target=100,stop=91)]
   o.update(t=ts-5000,initialQty=10,stop=100.5,fills=[dict(t=ts,qty=5,price=101)])
   t.evaluate('refresh()')
   assert t.locator('#positions .order').first.locator('td').last.inner_text()=='—'
   first.click()
   assert 'Trigger' in t.locator('#positions .orderFacts').first.inner_text()
   assert '₹950' not in t.locator('#positions .orderFacts').first.inner_text()
   first.click()
   state['snapshot']['book']['queue']=[]
   t.get_by_role('button',name='Open',exact=True).click()
   first.click()
   partial=t.locator('#positions .tradePanel').first.inner_text()
   assert '₹1,000.00' in partial and '₹100.50' in partial and 'Partial exit' in partial,partial
   first.click()
   assert t.locator('#positions .order').count()==2
   assert t.evaluate('document.documentElement.scrollWidth')<=w
   if kind.startswith('standalone'):
    ts=int(time.time()*1000)
    state['snapshot']['book']['pnl']=20
    t.reload();t.locator('#channels button').nth(3).wait_for()
    assert t.locator('[data-view=Orchestrator] > section').first.get_attribute('class')=='hero'
    assert t.locator('.hero').bounding_box()['y']<t.locator('#ticker').bounding_box()['y']<t.locator('#tracker').bounding_box()['y']
    assert t.locator('#uiBuild').inner_text()=='v26'
    t.locator('#tradeReport summary').first.wait_for()
    assert '1 settled' in t.locator('#tradeReport').inner_text()
    assert '1 / 1 records matched · 1 incomplete' in t.locator('#tradeReport').inner_text()
    t.locator('#tradeReport summary').first.click()
    assert 'ITC' in t.locator('#tradeReport').inner_text()
    t.locator('#tradeReport details details summary').first.click()
    assert '₹1,000.00' in t.locator('#tradeReport .orderFacts').inner_text()
    assert t.evaluate('document.documentElement.scrollWidth')<=w
    assert t.locator('#channels button').count()==4
    assert t.locator('#watch button').count()==13 and t.locator('#pick option').count()==13
    assert 'BEES' not in t.locator('#watch').text_content()
    assert not t.get_by_role('button',name='MCX',exact=True).count()
    assert t.locator('#positions').evaluate('el=>el.scrollWidth<=el.clientWidth+1')
    trade=dict(key='RELIANCE',name='RELIANCE',t=ts-2000,closed=ts,entry=101,avg=99,size=3,fees=1,net=-7,reason='Stop',strategy='Breakout',initialStop=99,stop=99,target=105)
    labbook=dict(id='B',open=[],queue=[],recent=[trade],trades=[dict(trade,t=ts-j-2000) for j in range(6)],count=6,net=-42,marked=-42,fees=6,free=499958,wins=0,closed=6,drawdown=42,events=[])
    state['lab']=dict(segments=[dict(segment='Equity',date=state['today'],last=ts,history=[],books=[labbook],samples=6)])
    t.reload();t.locator('#bookFilter').select_option('B')
    assert t.locator('#labBooks table tbody tr').count()==1
    assert t.locator('#positions .order').count()==6
    assert t.locator('#positions .order .neg').first.inner_text()=='-7.00'
    t.locator('#positions .tradeButton').first.click()
    assert 'Book B' in t.locator('#positions').inner_text()
    assert 'NSE stock' in t.locator('#positions').inner_text()
    opt=dict(instrument_key='NSE_FO|50979',asset_symbol='NIFTY',strike_price=27000,instrument_type='PE',expiry=1798568999000)
    option=dict(trade,key=opt['instrument_key'],contract=opt)
    state['lab']['segments']=[dict(segment='Equity',date=state['today'],last=ts,history=[],samples=1,books=[dict(labbook,recent=[option],trades=[option])])]
    t.reload();t.locator('#bookFilter').select_option('B')
    txt=t.locator('#positions .tradeButton').first.inner_text()
    assert 'NIFTY 27000 PE' in txt and 'Put' in txt and '29 Dec 2026' in txt,txt
    assert t.evaluate('x=>instrument(x).type',dict(opt,instrument_type='CE',instrument_key='NSE_FO|test'))=='Call'
    assert t.evaluate('x=>instrument(x).warning',dict(opt,strike_price=None))=='Check contract details'
    state['options']=dict(id='O',date=state['today'],open=[],queue=[],pnl=-7,reasons=['NIFTY waiting'],trades=[dict(option,contract=dict(opt,lot_size=50),size=150,desired=5,limit='Ask depth',stopPct=15)])
    t.reload();t.locator('#optionFilter').wait_for(state='attached')
    t.wait_for_function("document.querySelector('#pnl').textContent==='−₹7.00'")
    assert 'BOOK O' in t.locator('#ticker').inner_text()
    state['options']['open']=[dict(option,closed=None,avg=None,exit=None,qty=50,size=150,bid=105,net=57.25,proceeds=10400,time=ts-10000,contract=dict(opt,lot_size=50))]
    t.evaluate('refresh()')
    assert t.locator('#pnl').text_content()=='+₹50.25' and 'Stale' in t.locator('#summary').text_content()
    t.locator('#bookFilter').select_option('B')
    assert t.locator('#pnl').text_content()=='−₹42.00'
    state['options']['open']=[]
    t.evaluate('refresh()')
    t.locator('#bookFilter').select_option('O')
    assert 'NSE · 3 lots × 50 = 150 units' in t.locator('#positions .tradeButton').first.inner_text()
    t.locator('#positions .tradeButton').first.click()
    facts=t.locator('#positions .orderFacts').first.inner_text()
    assert '₹15,150.00' in facts and 'Lot size' in facts and 'End · IST' in facts,facts
    t.locator('#positions details summary').first.click()
    assert 'Initial stop distance 15%' in t.locator('#positions').inner_text() and 'Ask depth' in t.locator('#positions').inner_text()
    state.pop('options')
    state.pop('lab')
    assert t.evaluate('document.documentElement.scrollWidth')<=w
    state.update(day='2026-12-21');state['snapshot']['book']['open']=[]
    state.update(snapshot=None);t.reload();t.locator('#channels button').first.wait_for()
    assert t.locator('#positions .order').count()==0
    assert t.evaluate('document.documentElement.scrollWidth')<=w
    state['build']='desk-next'
    t.evaluate('void refresh()')
    t.wait_for_url('**/?ui=desk-next')
    t.locator('#updatePage').wait_for()
    state['build']='desk-26-options'
    t.evaluate('refresh()')
    assert t.locator('#updatePage').is_hidden()
   assert not errors,errors
   t.close()
