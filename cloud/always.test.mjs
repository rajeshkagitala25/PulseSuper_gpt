// Isolated lifecycle checks. No production calls, keys or trading data.
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {PaperDesk,default as entry} from '../standalone/worker.mjs'
import health from './latency.cjs'
function context(){
 const db=new DatabaseSync(':memory:')
 let wake=0
 return {storage:{async setAlarm(t){wake=t},async getAlarm(){return wake},sql:{exec(sql,...args){
  const a=db.prepare(sql).all(...args)
  return {one:()=>a[0],toArray:()=>a}
 }}}}
}
test('unauthenticated visitors cannot access the private desk',async t=>{
 crypto.subtle.timingSafeEqual=(a,b)=>Buffer.from(a).equals(Buffer.from(b)); t.after(()=>delete crypto.subtle.timingSafeEqual)
 const r=await entry.fetch(new Request('https://desk.test/'),{DASHBOARD_PASSWORD:'x'.repeat(32)})
 assert.equal(r.status,401)
})
test('message age, clock skew and stale data',()=>{
 const h=new health.FeedHealth()
 h.record([[1,1,10000]],10210);h.record([[1,1,10001]],16101)
 assert.equal(h.summary().p95,210);assert.equal(h.summary().late,1)
})
test('weekday wake, socket subscription, unattended heartbeat, restart, stop and shutdown',async t=>{
 let now=Date.UTC(2026,11,22,4),sockets=0,subscription
 t.mock.method(Date,'now',()=>now)
 t.mock.method(globalThis,'fetch',async url=>{
  if(String(url).startsWith('https://api.upstox.com/'))return Response.json({data:{authorized_redirect_uri:'wss://stream.upstox.com/verified'}})
  assert.equal(String(url),'https://stream.upstox.com/verified')
  sockets++
  return {webSocket:{accept(){},send(data){subscription=JSON.parse(new TextDecoder().decode(data))},close(){},addEventListener(){}}}
 })
 const ctx=context(),env={UPSTOX_ANALYTICS_TOKEN:'unit'};let desk=new PaperDesk(ctx,env)
 await desk.wake()
 assert.equal(desk.status,'V3 socket connected')
 assert.equal(subscription.data.mode,'full');assert.equal(subscription.data.instrumentKeys.length,16)
 assert.ok(await ctx.storage.getAlarm()>now)
 const first=await desk.api('/state')
 now+=10000;await desk.alarm()
 assert.ok((await desk.api('/state')).updated>first.updated)
 assert.equal(sockets,1)
 now+=65000;await desk.alarm();assert.equal(sockets,2)
 desk.disconnect();desk=new PaperDesk(ctx,env);now+=10000;await desk.alarm()
 assert.equal(sockets,3)
 const res=await desk.fetch(new Request('https://desk.test/control',{method:'POST',headers:{origin:'https://desk.test','content-type':'application/json'},body:JSON.stringify({name:'stop',value:'2026-12-22'})}))
 assert.equal(res.status,200);assert.equal(desk.engine.book.halt,true)
 now=Date.UTC(2026,11,22,10,6);await desk.alarm();assert.equal(desk.ws,null)
 now=Date.UTC(2026,11,26,4);await desk.wake();assert.equal(sockets,3)
})
test('configuration errors identify the fix and never echo secret values',async()=>{
 for(const [value,reason] of [[undefined,/missing/],['',/missing/],['shortSecret',/too short/],['a'.repeat(24)+' ',/whitespace/],['a'.repeat(24)+'₹',/unsupported/]]){
  const r=await entry.fetch(new Request('https://desk.test/'),{DASHBOARD_PASSWORD:value})
  assert.equal(r.status,503)
  const body=await r.json()
  assert.match(body.error,reason)
  assert.match(body.fix,/24 printable/)
  if(value)assert.ok(!JSON.stringify(body).includes(value))
 }
})
test('V3 check isolates secret, HTTP, origin, upgrade and subscription failures',async t=>{
 const env={},desk=new PaperDesk(context(),env),origin='https://desk.test'
 t.mock.method(Date,'now',()=>Date.UTC(2026,11,22,14))
 let handler=()=>{throw Error('private-value')},calls=0
 t.mock.method(globalThis,'fetch',async (...args)=>{calls++;return handler(...args)})
 async function check(pattern,status=502){
  const r=await desk.fetch(new Request(origin+'/verify',{method:'POST',headers:{origin}}))
  assert.equal(r.status,status)
  const {message}=await r.json()
  assert.match(message,pattern)
  assert.doesNotMatch(message,/private-value|signed-url/)
 }
 await check(/Missing UPSTOX/)
 env.UPSTOX_ANALYTICS_TOKEN='bad value'
 await check(/format/)
 assert.equal(calls,0)
 env.UPSTOX_ANALYTICS_TOKEN='  Bearer private-value\n'
 await check(/authorisation network/)
 handler=()=>Response.json({errors:[{errorCode:'UDAPI100050',message:'private-value'}]},{status:401})
 await check(/401.*UDAPI100050/)
 handler=()=>Response.json({data:{authorized_redirect_uri:'wss://upstox.com.example.org/signed-url'}})
 await check(/origin validation/)
 let response={status:403},headers
 handler=(url,opts)=>{
  if(url.startsWith('https://api.upstox.com/')){
   headers=opts.headers
   return Response.json({data:{authorizedRedirectUri:'wss://stream.upstox.com/signed-url'}})
  }
  assert.equal(opts.headers.Authorization,undefined)
  return response
 }
 await check(/upgrade failed.*403/)
 assert.equal(headers.Authorization,'Bearer private-value')
 response={webSocket:{accept(){},send(){throw Error('private-value')},close(){}}}
 await check(/subscription/)
 response.webSocket.send=()=>{}
 await check(/socket passed/,200)
})
test('MCX monitor is isolated, shares one subscription, persists and rejects cross-site requests',async t=>{
 const now=Date.UTC(2026,11,22,12,30)
 t.mock.method(Date,'now',()=>now)
 const desk=new PaperDesk(context(),{UPSTOX_ANALYTICS_TOKEN:'unit'})
 let event,closed=0,sent
 t.mock.method(globalThis,'fetch',async url=>String(url).startsWith('https://api.')?Response.json({data:{authorized_redirect_uri:'wss://stream.upstox.com/v3'}}):{webSocket:{
  accept(){},send(data){sent=JSON.parse(new TextDecoder().decode(data))},close(){closed++},
  addEventListener(type,fn){if(type==='message')event=fn}
 }})
 const control=(action,origin='https://desk.test')=>desk.fetch(new Request('https://desk.test/mcx',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({action})}))
 assert.equal((await control('start','https://wrong.test')).status,403)
 const first=await (await control('start')).json()
 try{
  assert.deepEqual(first.rows.map(r=>r.asset).sort(),['COPPER','GOLDPETAL','NATGASMINI','NATURALGAS'])
  assert.equal(sent.data.mode,'full')
  assert.ok(sent.data.instrumentKeys.every(k=>k.startsWith('MCX_FO|')))
  assert.equal((await (await control('start')).json()).active,true)
  assert.equal(desk.engine,undefined)
  assert.equal((await desk.api('/state')).snapshot,null)
  assert.equal(typeof event,'function')
 }finally{await control('stop')}
 assert.equal(closed,1)
})
test('MCX calendar rolls and LTPC snapshot, stale and duplicate trades never inflate live count',async()=>{
 const {contractsFor,mcxUpdate}=await import('../standalone/worker.mjs')
 const now=1797940000000,key='MCX_FO|123',rows=contractsFor({test:[[now-1,'old','old'],[now+50000,key,'next']]},now)
 assert.equal(rows[0].key,key)
 const num=n=>n<128?[n]:[n%128+128,...num(Math.floor(n/128))]
 const blob=(i,a)=>[i*8+2,...num(a.length),...a]
 function packet(type,time){
  const lt=[9,...new Uint8Array(new Float64Array([123.5]).buffer),16,...num(time)]
  const entry=[...blob(1,new TextEncoder().encode(key)),...blob(2,blob(1,lt))]
  return Uint8Array.from([8,type,...blob(2,entry),24,...num(now)])
 }
 mcxUpdate(rows,packet(0,now-11000),now)
 assert.equal(rows[0].initial,true)
 mcxUpdate(rows,packet(1,now-8000),now)
 assert.equal(rows[0].count,0)
 for(let i=0;i<2;i++)mcxUpdate(rows,packet(1,now),now)
 assert.equal(rows[0].count,1);assert.equal(rows[0].price,123.5)
})
test('MCX listener survives idle time, broker drop, restart, and respects durable disable',async t=>{
 let now=Date.UTC(2026,11,22,12,30)
 t.mock.method(Date,'now',()=>now)
 const sockets=[]
 t.mock.method(globalThis,'fetch',async url=>{
  if(String(url).startsWith('https://api.'))return Response.json({data:{authorized_redirect_uri:'wss://stream.upstox.com/v3'}})
  const ws={accept(){},send(){},close(){},addEventListener(k,fn){this['on'+k]=fn}}
  sockets.push(ws);return {webSocket:ws}
 })
 const ctx=context(),env={UPSTOX_ANALYTICS_TOKEN:'unit'}
 let desk=new PaperDesk(ctx,env)
 const state=async()=> (await desk.fetch(new Request('https://desk.test/state'))).json()
 const cmd=async action=>(await desk.fetch(new Request('https://desk.test/mcx',{method:'POST',headers:{origin:'https://desk.test','content-type':'application/json'},body:JSON.stringify({action})}))).json()
 assert.equal((await state()).mcx.active,true)
 await desk.alarm()
 assert.equal(sockets.length,1)
 now+=5000
 await desk.alarm()
 assert.equal((await state()).mcx.connected,true)
 await sockets[0].onclose({code:1006})
 assert.equal((await state()).mcx.active,true)
 now+=4000
 await desk.alarm()
 assert.equal(sockets.length,2)
 await sockets[0].onerror()
 assert.equal((await state()).mcx.connected,true)
 now+=660000
 await desk.alarm();now+=9000;await desk.alarm()
 assert.equal(sockets.length,3)
 desk=new PaperDesk(ctx,env)
 await desk.alarm()
 assert.equal(sockets.length,4)
 assert.equal((await cmd('stop')).active,false)
 desk=new PaperDesk(ctx,env)
 now+=120000;await desk.alarm()
 assert.equal((await state()).mcx.active,false)
 assert.equal(sockets.length,4)
 assert.equal((await cmd('start')).connected,true)
 assert.equal(sockets.length,5)
})
test('MCX requires consecutive bars, arms, waits for next quote, fills once, closes at bid and enforces cash',async()=>{
 const {mcxPaper}=await import('../standalone/worker.mjs')
 const b={day:'2026-12-22',count:0,net:0,losses:0,open:[],log:[],armed:[]}
 const start=Date.UTC(2026,11,22,12,30)
 function warm(mult){
  const r={asset:'CRUDEOILM',key:'MCX_FO|unit',name:'Test',tick:1,mult,expiry:start+5*86400000}
  for(let i=0;i<=30;i++){
   r.price=6000+i
   mcxPaper(b,r,{ask:r.price,bid:r.price-1,bidQty:1,askQty:1,volume:100*i},start+i*60000)
  }
  return r
 }
 assert.match(warm(100).reason,/cash/)
 const r=warm(10)
 assert.equal(b.armed.length,1)
 assert.equal(b.open.length,0)
 const quote={bid:6029,ask:6030,askQty:1,bidQty:1,volume:3001}
 const t=start+1800000
 mcxPaper(b,r,quote,t)
 assert.equal(b.open.length,0)
 mcxPaper(b,r,quote,t+100)
 assert.equal(b.count,1)
 const bid=b.open[0].target
 mcxPaper(b,r,{...quote,bid,bidQty:0},t+200)
 assert.equal(b.open.length,1)
 mcxPaper(b,r,{...quote,bid,ask:bid+1},t+300)
 assert.equal(b.log.length,1)
 assert.equal(b.net,(bid-6030-(bid+6030)*.0005)*10)
})
test('MCX full V3 frame decodes bid, ask, volume and size once and rejects old frames',async()=>{
 const {mcxUpdate}=await import('../standalone/worker.mjs')
 const now=1797940000000,key='MCX_FO|123',rows=[{key,count:0,expiry:now+1e6}]
 const num=n=>n<128?[n]:[n%128+128,...num(Math.floor(n/128))]
 const blob=(i,a)=>[i*8+2,...num(a.length),...a]
 const dbl=(i,n)=>[i*8+1,...new Uint8Array(new Float64Array([n]).buffer)]
 const quote=[8,5,...dbl(2,5999),24,3,...dbl(4,6000)]
 const market=[...blob(1,[...dbl(1,6000),16,...num(now)]),...blob(2,blob(1,quote)),48,...num(500)]
 const entry=[...blob(1,new TextEncoder().encode(key)),...blob(2,blob(2,blob(1,market)))]
 const bytes=Uint8Array.from([8,1,...blob(2,entry),24,...num(now)])
 const received=[]
 for(let i=0;i<2;i++)mcxUpdate(rows,bytes,now,(_,q)=>received.push(q))
 assert.deepEqual(received,[{bid:5999,ask:6000,bidQty:5,askQty:3,volume:500}])
 mcxUpdate([{key,expiry:now+1e6}],bytes,now+6000,()=>assert.fail('stale frame'))
})
test('Dashboard websocket requires owner auth, same origin and upgrade',async t=>{
 crypto.subtle.timingSafeEqual=(a,b)=>Buffer.from(a).equals(Buffer.from(b)); t.after(()=>delete crypto.subtle.timingSafeEqual)
 const env={DASHBOARD_PASSWORD:'x'.repeat(32)},desk=new PaperDesk(context(),env)
 env.DESK={get:()=>desk,idFromName:()=>1}
 const request=headers=>entry.fetch(new Request('https://desk.test/quotes',{headers}),env)
 const authorization='Basic '+btoa('owner:'+env.DASHBOARD_PASSWORD)
 assert.equal((await request({upgrade:'websocket',origin:'https://desk.test'})).status,401)
 assert.equal((await request({authorization,upgrade:'websocket',origin:'https://other.test'})).status,403)
 assert.equal((await request({authorization,origin:'https://desk.test'})).status,426)
})
test('Display stream coalesces fresh prices only, isolates broken clients and omits depth',async t=>{
 const desk=new PaperDesk(context(),{})
 const now=Date.UTC(2026,11,23,5)
 t.mock.method(Date,'now',()=>now)
 const frames=[]
 desk.viewers=new Set([{send(){throw Error('closed')}},{send:x=>frames.push(JSON.parse(x))}])
 await desk.init('2026-12-23')
 const {readFileSync}=await import('node:fs')
 const publish=Function(readFileSync('cloud/dashboard-feed.mjs','utf8')+';return publishQuotes')()
 publish(desk,[[0,100,now-1],[1,101,now-6000],[2,102,now],[3,99,now,90,100,1000,10,10]])
 publish(desk,[[0,104,now],[0,103,now-1]])
 publish(desk,[{key:'MCX_FO|1',price:55,time:now,fresh:true}],true)
 await new Promise(resolve=>setTimeout(resolve,150))
 assert.deepEqual(frames,[[[0,104,now],[2,102,now],[3,99,now],['MCX_FO|1',55,now]]])
 assert.equal(desk.viewers.size,1);assert.equal(desk.engine.book.count,0)
})

test('Authenticated dashboard matches advertised version even with an older desk object',async t=>{
 crypto.subtle.timingSafeEqual=(a,b)=>Buffer.from(a).equals(Buffer.from(b)); t.after(()=>delete crypto.subtle.timingSafeEqual)
 const env={DASHBOARD_PASSWORD:'x'.repeat(32)}
 const authorization='Basic '+btoa('owner:'+env.DASHBOARD_PASSWORD)
 const url='https://desk.test/?v=11'
 const build=(await entry.fetch(new Request(url),env)).headers.get('x-pulsesuper-build')
 const page=await entry.fetch(new Request(url,{headers:{authorization}}),env)
 assert.equal(page.headers.get('cache-control'),'no-store')
 assert.equal(page.headers.get('x-pulsesuper-build'),build)
 assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/)
 const body=await page.text()
 assert.ok(body.includes('id=uiBuild data-build="'+build+'">v18'))
 assert.ok(body.includes('NATURALGAS FUT 28 DEC 26'))
 env.DESK={idFromName:()=>1,get:()=>({fetch:()=>Response.json({build:'old'})})}
 const state=await entry.fetch(new Request('https://desk.test/state',{headers:{authorization}}),env)
 assert.equal(state.headers.get('x-pulsesuper-build'),build)
 assert.equal((await state.json()).build,'old')
})
test('MCX uses IST month, skips absent expiries and refuses later-month pending fills',async()=>{
 const {contractsFor,mcxPaper}=await import('../standalone/worker.mjs')
 const now=Date.UTC(2026,11,23,12),jan=Date.UTC(2027,0,19,18),dec=Date.UTC(2026,11,28,18)
 const catalog={gas:[[jan,'jan'],[dec,'dec']],oil:[[jan,'oil']]}
 assert.deepEqual(contractsFor(catalog,now).map(r=>r.key),['dec'])
 assert.equal(contractsFor(catalog,Date.UTC(2026,11,31,18,29)).length,0)
 assert.equal(contractsFor(catalog,Date.UTC(2026,11,31,18,30)).length,2)
 const r={asset:'test',key:'jan',expiry:jan,tick:1,mult:1,price:100}
 const b={day:'2026-12-23',count:0,open:[],net:0,armed:[{key:'jan',created:now-1,trigger:100,stop:99,target:101,until:now+5000}],log:[]}
 mcxPaper(b,r,{bid:100,ask:100,bidQty:1,askQty:1},now)
 assert.equal(b.open.length,0);assert.equal(r.reason,'Outside current month')
 b.open.push({key:'jan',entry:100,mult:1,stop:99,target:101})
 mcxPaper(b,r,{bid:102,bidQty:1},now+1)
 assert.equal(b.log[0].exit,102)
})
test('IST expiry windows include shifted expiries, skip later weeks, and reset on Monday',async()=>{
 const {allowedExpiry}=await import('../standalone/worker.mjs')
 const now=Date.UTC(2026,11,23,5),later=Date.UTC(2026,11,29,10)
 for(const index of ['NIFTY','SENSEX']){
  assert.ok(allowedExpiry(index,Date.UTC(2026,11,24,10),now))
  assert.equal(allowedExpiry(index,later,now),false)
  assert.equal(allowedExpiry(index,later,Date.UTC(2026,11,27,18,29)),false)
  assert.ok(allowedExpiry(index,later,Date.UTC(2026,11,27,18,30)))
  assert.equal(allowedExpiry(index,now,now),false)
 }
 assert.ok(allowedExpiry('BANKNIFTY',later,now))
 assert.equal(allowedExpiry('BANKNIFTY',Date.UTC(2027,0,5),now),false)
})
test('Shared V3 stream recovers after 403, snapshots never enter trading or expose credentials',async t=>{
 let now=Date.UTC(2026,11,23,5),deny=true,upgrades=0,quotes=0
 t.mock.method(Date,'now',()=>now)
 const desk=new PaperDesk(context(),{UPSTOX_ANALYTICS_TOKEN:'private-value'})
 const sent=[],listeners={}
 const state=async()=> (await desk.fetch(new Request('https://desk.test/state'))).json()
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.includes('/market-quote/')){
   if(url.includes('/v3/market-quote'))return new Response('',{status:503})
   quotes++
   return Response.json({data:{a:{instrument_token:'NSE_INDEX|Nifty 50',timestamp:new Date(now).toISOString(),last_price:25000},b:{instrument_token:'unknown',timestamp:now,last_price:23}}})
  }
  if(url.includes('/authorize'))return Response.json({data:{authorized_redirect_uri:'wss://stream.upstox.com/signed-url'}})
  upgrades++
  if(deny)return Response.json({errors:[{errorCode:'UDAPI1234',message:'private-value'}]},{status:403})
  return {webSocket:{accept(){},send(d){sent.push(JSON.parse(new TextDecoder().decode(d)))},close(){},addEventListener(k,f){listeners[k]=f}}}
 })
 await state();await desk.alarm()
 const a=await state()
 assert.match(a.runner,/403.*UDAPI1234/)
 assert.match(a.mcx.status,/403/)
 assert.doesNotMatch(JSON.stringify(a),/private-value|signed-url/)
 assert.deepEqual(Object.keys(a.backup.prices),['NSE_INDEX|Nifty 50'])
 assert.equal(desk.engine.bars.size,0)
 assert.equal(desk.mcx.book.count,0)
 assert.equal(quotes,1)
 deny=false;now+=65000;upgrades=0
 await desk.alarm()
 assert.equal(upgrades,1)
 assert.equal(sent.length,2)
 assert.ok(desk.ws&&desk.mcx.ws)
 assert.equal((await state()).backup,null)
 await desk.verifyBroker()
 assert.equal(upgrades,1)
 desk.disconnect()
 assert.equal(sent.at(-1).method,'unsub')
 assert.ok(desk.mcx.ws)
 listeners.close({code:1006})
 assert.equal(desk.mcx.ws,null)
})

test('owner renewal, callback verification, replay protection and restart',async t=>{
 const ctx=context(),env={DASHBOARD_PASSWORD:'x'.repeat(32),UPSTOX_ANALYTICS_TOKEN:'fallback'}
 let d=new PaperDesk(ctx,env),now=Date.UTC(2026,11,24,4),requests=0,identity='wrong',used='',wrongURL=false
 t.mock.method(Date,'now',()=>now)
 crypto.subtle.timingSafeEqual=(a,b)=>Buffer.from(a).equals(Buffer.from(b));t.after(()=>delete crypto.subtle.timingSafeEqual)
 env.DESK={idFromName:x=>x,get:()=>d}
 const origin='https://desk.test',path='/upstox/notifier'
 const post=(body,owner=false,o=origin)=>entry.fetch(new Request(origin+(body.action?'/upstox/setup':path),{method:'POST',headers:{origin:o,'content-type':'application/json',authorization:owner?'Basic '+btoa('owner:'+env.DASHBOARD_PASSWORD):''},body:JSON.stringify(body)}),env)
 t.mock.method(globalThis,'fetch',async (url,opts)=>{
  if(url.endsWith('/request/client')){
   requests++
   assert.deepEqual(JSON.parse(opts.body),{client_secret:'private-secret'})
   return Response.json({status:'success',data:{authorization_expiry:String(now+3600000),notifier_url:wrongURL?'https://wrong.test':origin+path}})
  }
  if(url.endsWith('/profile'))return Response.json({status:'success',data:{user_id:identity}})
  if(url.endsWith('/authorize')){
   used=opts.headers.Authorization
   return Response.json({data:{authorized_redirect_uri:'wss://stream.upstox.com/test'}})
  }
  return new Response('',{status:403})
 })
 const config={action:'save',id:'client',user:'user01',secret:'private-secret'}
 const cb={client_id:'client',user_id:'user01',access_token:'private-token',token_type:'Bearer',issued_at:String(now),expires_at:String(now+3600000),message_type:'access_token'}
 assert.equal((await post(config)).status,401)
 assert.equal((await post(config,true,'https://bad.test')).status,403)
 assert.equal((await post(cb)).status,403)
 assert.equal((await (await post(config,true)).json()).pending,true)
 const pre=()=>d.fetch(new Request(origin+'/wake?preflight'))
 await pre();assert.equal(requests,1)
 for(const change of [{user_id:'wrong'},{client_id:'bad'},{expires_at:now},{issued_at:now-60000},{}])assert.equal((await post({...cb,...change})).status,403)
 identity='user01'
 assert.equal((await post(cb)).status,200)
 assert.equal((await post(cb)).status,403)
 assert.doesNotMatch(ctx.storage.sql.exec('select payload from upstox_auth').one().payload,/private-|user01/)
 d=new PaperDesk(ctx,env)
 const state=await (await d.fetch(new Request(origin+'/state'))).text()
 assert.doesNotMatch(state,/private-|user01/)
 assert.equal(JSON.parse(state).notifier.expires,now+3600000)
 await d.verifyBroker();assert.equal(used,'Bearer private-token')
 now+=86400000;wrongURL=true
 await pre();await pre();assert.equal(requests,2)
 assert.equal(used,'Bearer fallback')
 assert.equal((await post({...cb,issued_at:now,expires_at:now+600000})).status,403)
 assert.equal((await (await post({action:'disable'},true)).json()).configured,false)
})

test('403 recovers through V3 stream redirect without forwarding credentials',async t=>{
 const desk=new PaperDesk(context(),{UPSTOX_ANALYTICS_TOKEN:'test-value'})
 t.mock.method(Date,'now',()=>Date.UTC(2026,11,22,14))
 let attempts=0,opened=0,location='wss://stream.upstox.com/live?code=one%2Btime'
 t.mock.method(globalThis,'fetch',async (url,{headers,redirect})=>{
  assert.equal(redirect,'manual')
  if(url.endsWith('/authorize'))return Response.json({data:{authorized_redirect_uri:'wss://stream.upstox.com/initial'}})
  if(url.endsWith('/initial')){attempts++;return new Response('',{status:403})}
  if(url==='https://api.upstox.com/v3/feed/market-data-feed'){
   assert.equal(headers.Authorization,'Bearer test-value')
   assert.equal(headers.Upgrade,'websocket')
   return new Response(null,{status:302,headers:{location}})
  }
  assert.equal(url,'https://stream.upstox.com/live?code=one%2Btime')
  assert.equal(headers.Authorization,undefined)
  return {webSocket:{accept(){opened++},send(){},close(){}}}
 })
 assert.equal((await desk.verifyBroker()).status,200)
 assert.equal((await desk.verifyBroker()).status,200)
 assert.equal(attempts,1);assert.equal(opened,2)
 location='wss://other.invalid/live?code=private'
 const r=await desk.verifyBroker()
 assert.equal(r.status,502)
 assert.match((await r.json()).message,/origin validation/)
 assert.equal(opened,2)
})

test('403 depth sampling is opt-in, durable, skips stale, crossed and replayed books',async t=>{
 let now=Date.UTC(2026,11,23,5),stamp=now,cross=false,bearer
 t.mock.method(Date,'now',()=>now)
 const ctx=context(),env={UPSTOX_ACCESS_TOKEN:'legacy'},d=new PaperDesk(ctx,env)
 const origin='https://desk.test',state=async()=> (await d.fetch(new Request(origin+'/state'))).json()
 const mode=(enabled,o=origin)=>d.fetch(new Request(origin+'/depth-mode',{method:'POST',headers:{origin:o,'content-type':'application/json'},body:JSON.stringify({enabled})}))
 const book=key=>({instrument_token:key,timestamp:new Date(stamp).toISOString(),last_trade_time:String(stamp),last_price:100,volume:555,depth:{buy:[{price:99,quantity:50}],sell:[{price:cross?98:101,quantity:40}]}})
 t.mock.method(globalThis,'fetch',async (url,opts)=>{
  if(url.endsWith('/authorize'))return Response.json({data:{authorized_redirect_uri:'wss://stream.upstox.com/initial'}})
  if(url.includes('/v3/market-quote/')){
   bearer=opts.headers.Authorization
   return Response.json({status:'success',data:{eq:book('NSE_EQ|INE002A01018'),mc:book(d.mcx.rows[0].key)}})
  }
  return new Response('',{status:403})
 })
 await state();await d.alarm()
 assert.equal(bearer,'Bearer legacy')
 assert.equal((await state()).depth.count,2)
 assert.equal(d.engine.bars.size,0)
 assert.equal((await mode(true,'https://wrong.test')).status,403)
 assert.equal((await mode(true)).status,200)
 assert.equal(new PaperDesk(ctx,env).depthMode,true)
 now+=8000;await d.alarm();assert.equal(d.engine.bars.size,0)
 now+=3001;stamp=now;cross=true;await d.alarm();assert.equal(d.engine.bars.size,0)
 now+=3001;stamp=now;cross=false;await d.alarm()
 assert.equal(d.engine.bars.get(3)?.p,100)
 assert.equal(d.mcx.rows[0].processed,stamp)
 const a=await state()
 assert.ok(a.depth.eq&&a.depth.mcx)
 assert.equal(a.mcx.connected,true)
 now+=3001;await d.alarm();assert.equal((await state()).depth.count,0)
 assert.equal((await mode(false)).status,200)
 now+=3001;stamp=now;await d.alarm()
 assert.ok(d.mcx.rows[0].processed<stamp)
})
