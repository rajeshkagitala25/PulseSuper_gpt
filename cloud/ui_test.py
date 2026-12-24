import os,json,pathlib,time
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-software-rasterizer'])
 for kind in ['dist/server/index.js','standalone/worker.mjs']:
  html=json.JSONDecoder().raw_decode(pathlib.Path(kind).read_text()[11:])[0]
  for w in [1376,390]:
   t=b.new_page(viewport={'width':w,'height':960},reduced_motion='reduce');t.set_default_timeout(20000)
   errors=[];t.on('pageerror',lambda e:errors.append(str(e)))
   state={'today':'2026-12-22','controls':{},'snapshot':None,'model':None,'active':None,'runner':'Offline','mcx':{'active':False,'now':1,'rows':[]}}
   def handle(r):
    if r.request.url.endswith('/') or '/?ui=' in r.request.url:r.fulfill(body=html,content_type='text/html')
    elif r.request.url.endswith('/upstox/setup'):
     assert r.request.post_data_json==dict(action='save',id='client',secret='test-secret',user='test-user')
     state['notifier']=dict(configured=True,pending=True,message='Approve in Upstox')
     r.fulfill(json=state['notifier'])
    elif '/audit?' in r.request.url:r.fulfill(json={'alerts':False,'commands':False,'rows':[{'delivery':'local','summary':'MCX · Closed'}]})
    elif r.request.url.endswith('/control'):
     change=r.request.post_data_json
     state['controls'][change['name']]=change['value']
     r.fulfill(json={'ok':True})
    elif r.request.url.endswith('/mcx'):
     now=int(time.time()*1000)
     state['mcx']={'active':r.request.post_data_json['action']=='start','status':'Test','now':now,'rows':[{'name':'Test future','time':now,'price':100,'count':1,'fresh':True}]}
     r.fulfill(json=state['mcx'])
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
    state['backup']={'prices':{'NSE_INDEX|Nifty 50':{'price':24500,'t':int(time.time()*1000)}}}
    t.evaluate('refresh()')
    assert '24,500' in t.locator('#ticker').inner_text()
    assert 'Snapshot' in t.locator('#ticker').inner_text()
    assert 'display only' in t.locator('#backupStatus').inner_text()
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
     assert t.locator('#renewURL').inner_text()=='https://local.test/upstox/notifier'
     t.locator('#renewConfig summary').click()
     for key,val in [('Key','client'),('Secret','test-secret'),('User','test-user')]:
      t.locator('#renew'+key).fill(val)
     t.locator('#renewSave').click()
     t.get_by_text('Approve in Upstox',exact=True).wait_for()
     assert not t.locator('#renewSecret').input_value()
     t.locator('#journalQuery').fill('MCX')
     t.get_by_role('button',name='Check & search').click()
     t.get_by_text('local · MCX · Closed').click()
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
   if kind.startswith('standalone'):
    assert t.locator('#mcxLink').count()==0
    t.get_by_role('button',name='MCX',exact=True).click()
    t.get_by_role('button',name='Enable MCX').click()
    t.get_by_text('Test future').wait_for()
    assert t.locator('#mcxCount').inner_text()=='1 live updates'
    assert t.evaluate('document.documentElement.scrollWidth')<=w
    t.get_by_role('button',name='Disable MCX').click()
    t.get_by_role('button',name='Enable MCX').wait_for()
    state['mcx']={'active':False,'now':int(time.time()*1000)+1,'rows':[]}
    t.get_by_role('button',name='Orchestrator').click()
   t.locator('#channels button').first.click()
   assert t.locator('#filters').inner_text().find('Nifty 50')>=0
   t.locator('#channels button').first.click()
   ts=int(time.time()*1000)
   o={'i':3,'created':ts,'entry':100,'target':104,'initialStop':98,'stop':98,'mark':101,'qty':5,'strategy':'Breakout'}
   state.update(day=state['today'],updated=ts,snapshot={'last':ts,'rows':[{'t':ts,'history':[100,101],'name':'Test','price':101} for i in range(16)],'book':{'open':[o,dict(o,i=4)],'log':[],'count':2,'pnl':0,'queue':[]},'recent':[[ts,3,'Opened','Test']]})
   t.reload();t.wait_for_selector('#positions .order');assert t.locator('#positions .order').count()==2
   first=t.locator('#positions .tradeButton').first
   assert first.get_attribute('aria-expanded')=='false'
   t.locator('#positions .order td').first.click()
   assert first.get_attribute('aria-expanded')=='true'
   assert 'Decision & fills' in t.locator('#positions').inner_text()
   assert t.locator('#positions .order .pos').first.inner_text()=='+4.50'
   t.evaluate('refresh()')
   assert first.get_attribute('aria-expanded')=='true'
   fold=t.locator('#tracker .fold')
   fold.click();assert not first.is_visible()
   fold.click();assert first.is_visible()
   first.focus();first.press('Enter')
   assert first.get_attribute('aria-expanded')=='false'
   t.get_by_role('button',name='Open',exact=True).click()
   assert t.locator('#positions .order').count()==2
   assert t.evaluate('document.documentElement.scrollWidth')<=w
   if kind.startswith('standalone'):
    ts=int(time.time()*1000)
    future=dict(name='CRUDEOILM FUT',key='MCX_FO|1',strategy='Breakout',entry=6000,bid=6010,risk=20,stop=6007,target=6040,time=ts,created=ts,mult=10)
    book=dict(day=state['today'],open=[future],armed=[dict(future,name='GOLDPETAL',until=ts+60000)],log=[dict(future,exit=5990,closed=ts,net=-160)],net=-160,count=2)
    state['mcx']=dict(now=ts,active=True,connected=True,status='Listening',book=book,rows=[dict(key=future['key'],name=future['name'],time=ts,count=5,fresh=True,price=6010,warm=30)])
    state['snapshot']['book']['pnl']=20
    t.reload();t.locator('#channels button').nth(4).wait_for()
    t.locator('#positions .order').nth(4).wait_for()
    assert t.locator('#positions .order .neg').inner_text()=='-160.00'
    assert t.locator('#positions .order').first.locator('td').last.inner_text()=='—'
    assert t.locator('[data-view=Orchestrator] > section').first.get_attribute('class')=='hero'
    assert t.locator('.hero').bounding_box()['y']<t.locator('#ticker').bounding_box()['y']<t.locator('#tracker').bounding_box()['y']
    assert t.locator('#uiBuild').inner_text()=='v16'
    assert t.locator('#mcxBook .order,#labBooks .order').count()==0
    t.get_by_role('button',name='MCX',exact=True).click()
    assert t.locator('#mcxPositions tr.order').count()==3
    t.locator('#mcxPositions .tradeButton').nth(1).click()
    t.evaluate('refresh()')
    assert 'Decision & fills' in t.locator('#mcxPositions').inner_text()
    assert t.locator('#mcxPositions .order .neg').inner_text()=='-160.00'
    assert t.evaluate('document.documentElement.scrollWidth')<=w
    t.get_by_role('button',name='Orchestrator',exact=True).click()
    assert t.locator('#channels button').count()==5
    assert t.locator('.links').first.locator('.flow').count()==5
    assert '₹-91.06' in t.locator('#ticker').inner_text(),t.locator('#ticker').inner_text()
    assert '₹-120.05' in t.locator('#account').inner_text()
    t.locator('#channels button').nth(4).click()
    assert t.locator('#positions .order').count()==3
    assert 'RELIANCE' not in t.locator('#positions').inner_text()
    t.locator('#filters').get_by_text('Trailing',exact=True).click()
    assert t.locator('#positions .order').count()==1
    t.locator('#positions .tradeButton').first.click()
    assert '×10' in t.locator('#positions').inner_text()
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
    gas=dict(trade,key='MCX_FO|578249',name=None,mult=1250,size=1)
    state['lab']['segments']=[dict(segment='MCX',date=state['today'],last=ts,history=[],samples=1,books=[dict(labbook,recent=[gas],trades=[gas],events=[dict(t=ts,key=gas['key'],action='Close',reason='Stop')])])]
    t.reload();t.locator('#bookFilter').select_option('B')
    t.locator('#positions .tradeButton').first.click()
    for sel in ['#positions','#labBooks','#mcxPositions']:
     txt=t.locator(sel).text_content()
     assert 'NATURALGAS FUT 28 DEC 26' in txt and 'MCX_FO' not in txt,txt
    assert 'Expiry 28 Dec 2026' in t.locator('#positions').inner_text()
    assert 'Buy → Sell' in t.locator('#positions').inner_text()
    assert t.evaluate("instrument({key:'MCX_FO|578249',mult:10}).name")== 'Contract mismatch'
    assert t.evaluate("instrument({key:'MCX_FO|unknown'}).name")=='Unresolved contract'
    opt=dict(instrument_key='NSE_FO|50979',asset_symbol='NIFTY',strike_price=27000,instrument_type='PE',expiry=1798568999000)
    option=dict(trade,key=opt['instrument_key'],contract=opt)
    state['lab']['segments']=[dict(segment='Equity',date=state['today'],last=ts,history=[],samples=1,books=[dict(labbook,recent=[option],trades=[option])])]
    t.reload();t.locator('#bookFilter').select_option('B')
    txt=t.locator('#positions .tradeButton').first.inner_text()
    assert 'NIFTY 27000 PE' in txt and 'Put' in txt and '29 Dec 2026' in txt,txt
    assert t.evaluate('x=>instrument(x).type',dict(opt,instrument_type='CE',instrument_key='NSE_FO|test'))=='Call'
    state.pop('lab')
    assert t.evaluate('document.documentElement.scrollWidth')<=w
    state.update(day='2026-12-21');state['snapshot']['book']['open']=[]
    t.reload();t.locator('#positions .order').first.wait_for()
    assert '₹-120.05' in t.locator('#ticker').inner_text()
    state.update(snapshot=None)
    t.reload();t.locator('#positions .order').first.wait_for()
    assert '₹-120.05' in t.locator('#ticker').inner_text()
    assert '1/1' not in t.locator('#accuracy').inner_text()
    assert '0/1' in t.locator('#accuracy').text_content()
    assert t.evaluate('document.documentElement.scrollWidth')<=w
    state['build']='desk-next'
    t.evaluate('void refresh()')
    t.wait_for_url('**/?ui=desk-next')
    t.locator('#updatePage').wait_for()
    state['build']='desk-16-notifier'
    t.evaluate('refresh()')
    assert t.locator('#updatePage').is_hidden()
   assert not errors,errors
   t.close()
