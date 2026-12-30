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
 assert.equal(subscription.data.mode,'full');assert.equal(subscription.data.instrumentKeys.length,13)
 assert.ok(subscription.data.instrumentKeys.every(k=>!k.includes('|INF')))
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
 await new Promise(resolve=>setTimeout(resolve,150))
 assert.deepEqual(frames,[[[0,104,now],[2,102,now],[3,99,now]]])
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
 assert.ok(body.includes('id=uiBuild data-build="'+build+'">v26'))
 assert.doesNotMatch(body,/MCX|NATURALGAS|CRUDEOIL/i)
 env.DESK={idFromName:()=>1,get:()=>({fetch:()=>Response.json({build:'old'})})}
 const state=await entry.fetch(new Request('https://desk.test/state',{headers:{authorization}}),env)
 assert.equal(state.headers.get('x-pulsesuper-build'),build)
 assert.equal((await state.json()).build,'old')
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
test('Equity V3 stream recovers after 403, snapshots never enter trading or expose credentials',async t=>{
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
 assert.doesNotMatch(JSON.stringify(a),/private-value|signed-url/)
 assert.deepEqual(Object.keys(a.backup.prices),['NSE_INDEX|Nifty 50'])
 assert.equal(desk.engine.bars.size,0)
 assert.equal(quotes,1)
 deny=false;now+=65000;upgrades=0
 await desk.alarm()
 assert.equal(upgrades,1)
 assert.equal(sent.length,1)
 assert.ok(desk.ws)
 assert.equal((await state()).backup,null)
 // The socket can be open while no fresh exchange frames arrive.
 now+=11000
 const stalled=await state()
 assert.equal(stalled.backup.source,'V2')
 assert.equal(stalled.stream.tickFresh,false)
 assert.equal(stalled.stream.depthFresh,false)
 assert.equal(stalled.stream.stableMs,0)
 desk.health.record([[3,100,now,99,101,10,5,5]],now)
 const recovered=await state()
 assert.equal(recovered.backup,null)
 assert.equal(recovered.stream.tickFresh,true)
 assert.equal(recovered.stream.depthFresh,true)
 await desk.verifyBroker()
 assert.equal(upgrades,1)
 desk.disconnect()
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
   return Response.json({status:'success',data:{eq:book('NSE_EQ|INE002A01018')}})
  }
  return new Response('',{status:403})
 })
 await state();await d.alarm()
 assert.equal(bearer,'Bearer legacy')
 assert.equal((await state()).depth.count,1)
 assert.deepEqual((await state()).usage,{v3:1,v2:0})
 assert.equal(d.engine.bars.size,0)
 assert.equal((await mode(true,'https://wrong.test')).status,403)
 assert.equal((await mode(true)).status,200)
 assert.equal(new PaperDesk(ctx,env).depthMode,true)
 now+=8000;await d.alarm();assert.equal(d.engine.bars.size,0)
 now+=3001;stamp=now;cross=true;await d.alarm();assert.equal(d.engine.bars.size,0)
 now+=3001;stamp=now;cross=false;await d.alarm()
 assert.equal(d.engine.bars.get(3)?.p,100)
 const a=await state()
 assert.ok(a.depth.eq)
 now+=3001;await d.alarm();assert.equal((await state()).depth.count,0)
 assert.equal((await mode(false)).status,200)
 now+=3001;stamp=now;await d.alarm()
})
test('V3 batches 13 equity keys once per cooldown across tabs, with rolling counts and no evening calls',async t=>{
 const ctx=context(),d=new PaperDesk(ctx,{UPSTOX_ACCESS_TOKEN:'fixture'})
 let now=Date.UTC(2026,11,24,5),calls=0,bad=false
 t.mock.method(Date,'now',()=>now)
 const urls=[]
 t.mock.method(globalThis,'fetch',async url=>{
  calls++;urls.push(new URL(url))
  if(bad)return new Response('',{status:429})
  return Response.json({status:'success',data:{a:{instrument_token:'NSE_INDEX|Nifty 50',timestamp:now,last_price:25000}}})
 })
 const state=async()=> (await d.fetch(new Request('https://desk.test/state'))).json()
 for(let i=0;i<20;i++){
  const [a]=await Promise.all([state(),state()])
  assert.ok(!('mcx' in a))
  assert.equal(a.usage.v3,calls)
  assert.equal(a.usage.v2,0)
  assert.equal(a.backup.source,'V3')
  now+=3000
 }
 assert.equal(calls,5)
 assert.ok(urls.every(u=>u.pathname==='/v3/market-quote/quotes'&&u.searchParams.get('instrument_key').split(',').length===13&&!u.href.includes('MCX')))
 bad=true
 assert.deepEqual((await state()).usage,{v3:5,v2:1})
 assert.equal(calls,7)
 now+=59000;await state();assert.equal(calls,7)
 bad=false
 now+=10000
 assert.equal((await state()).backup.source,'V3')
 assert.equal(calls,8)
 now=Date.UTC(2026,11,24,15)
 assert.deepEqual((await state()).usage,{v3:0,v2:0})
 assert.equal(calls,8)
 assert.equal((await d.fetch(new Request('https://desk.test/mcx'))).status,404)
})
test('stale V3 falls back to V2 only for display and automatically returns to V3',async t=>{
 let now=Date.UTC(2026,11,24,5),stale=true
 t.mock.method(Date,'now',()=>now)
 const d=new PaperDesk(context(),{UPSTOX_ACCESS_TOKEN:'fixture'})
 const state=async()=> (await d.fetch(new Request('https://desk.test/state'))).json()
 const calls=[]
 t.mock.method(globalThis,'fetch',async url=>{
  const version=new URL(url).pathname.split('/')[1]
  calls.push(version)
  return Response.json({status:'success',data:{a:{instrument_token:'NSE_INDEX|Nifty 50',timestamp:now-(version==='v3'&&stale?6000:0),last_price:25000}}})
 })
 const [a,b]=await Promise.all([state(),state()])
 assert.equal(a.backup.source,'V2')
 assert.equal(b.stream.tickFresh,false)
 assert.equal(a.stream.stable,false)
 now+=10000;stale=false
 assert.equal((await state()).backup.source,'V3')
 assert.deepEqual(calls,['v3','v2','v3'])
})
import {StreamHealth} from './stream-health.mjs'
test('only uninterrupted fresh two-sided WebSocket depth passes 60 minutes',()=>{
 const h=new StreamHealth(),start=Date.UTC(2026,11,24,5)
 const book=t=>[3,100,t,99,101,100,10,10]
 h.record([[0,100,start],[3,100,start,101,99,1,1,1],book(start-6000)],start)
 assert.ok(h.view(start).tickFresh)
 assert.equal(h.view(start).depthAt,null)
 for(let elapsed=0;elapsed<=3600000;elapsed+=4000){
  const t=start+elapsed
  h.record([book(t)],t)
  assert.equal(h.view(t).stable,elapsed===3600000)
 }
 const later=start+3606000
 assert.equal(h.view(later).stable,false)
 h.record([book(later)],later)
 assert.equal(h.view(later).stableMs,0)
 assert.equal(new StreamHealth().view(later).depthFresh,false)
})
test('archived commodity rows cannot start a desk or affect equity books',async()=>{
 const ctx=context(),sql=ctx.storage.sql
 sql.exec('CREATE TABLE commodities (id TEXT PRIMARY KEY,payload TEXT)')
 sql.exec('INSERT INTO commodities VALUES(?,?)','current','{"active":true}')
 sql.exec('CREATE TABLE paper_lab (id TEXT PRIMARY KEY,payload TEXT)')
 sql.exec('INSERT INTO paper_lab VALUES(?,?)','MCX','{"books":[]}')
 const d=new PaperDesk(ctx,{})
 assert.deepEqual(d.lab.view(),[])
 assert.equal(d.mcx,undefined)
 assert.equal(sql.exec('SELECT payload FROM commodities').one().payload,'{"active":true}')
})

test('FEED-001: concurrent checks share one off-hours NIFTY probe and never poll quotes',async t=>{
 const d=new PaperDesk(context(),{UPSTOX_ACCESS_TOKEN:'fixture'})
 t.mock.method(Date,'now',()=>Date.UTC(2026,11,26,14))
 let calls=0,closed=0,keys
 t.mock.method(globalThis,'fetch',async url=>{
  calls++
  if(url.endsWith('/authorize'))return Response.json({data:{authorized_redirect_uri:'wss://feed.upstox.com/test'}})
  assert.equal(url,'https://feed.upstox.com/test')
  return {webSocket:{accept(){},send(b){keys=JSON.parse(new TextDecoder().decode(b)).data.instrumentKeys},close(){closed++}}}
 })
 const replies=await Promise.all([d.verifyBroker(),d.verifyBroker(),d.verifyBroker()])
 for(const r of replies)assert.match((await r.json()).message,/socket passed/)
 assert.equal(calls,2);assert.equal(closed,1);assert.deepEqual(keys,['NSE_INDEX|Nifty 50'])
 assert.ok(!d.ws&&!d.engine&&!d.probe)
})
for(const success of [true,false])test('FEED-001: fresh native WSS after two HTTP refusals, success='+success,async t=>{
 const d=new PaperDesk(context(),{UPSTOX_ACCESS_TOKEN:'private-value'})
 let now=Date.UTC(2026,11,24,5),auth=0,attempts=0,closed=0
 const urls=[],sent=[]
 t.mock.method(Date,'now',()=>now)
 const old=globalThis.WebSocket
 globalThis.WebSocketPair=class {}
 globalThis.WebSocket=class extends EventTarget{
  constructor(url){
   super();urls.push(url)
   queueMicrotask(()=>this.dispatchEvent(new Event(success?'open':'error')))
  }
  send(b){sent.push(JSON.parse(new TextDecoder().decode(b)))}
  close(){closed++}
 }
 t.after(()=>{globalThis.WebSocket=old;delete globalThis.WebSocketPair})
 t.mock.method(globalThis,'fetch',async (url,{headers})=>{
  if(url.includes('market-quote'))return Response.json({data:{}})
  if(url.endsWith('/authorize'))return Response.json({data:{authorized_redirect_uri:'wss://feed.upstox.com/path?code=private%2B'+(++auth)}})
  if(url.endsWith('market-data-feed'))return new Response(null,{status:302,headers:{location:'wss://feed.upstox.com/path?code=redirect'}})
  attempts++
  assert.equal(headers.Authorization,undefined)
  return new Response('sensitive rejection',{status:403,headers:{'cf-ray':'123456789abcdef0-SIN','cf-mitigated':'challenge'}})
 })
 await Promise.all([d.wake(),d.wake()])
 const state=async()=> (await d.fetch(new Request('https://desk.test/state'))).json()
 const a=await state()
 assert.equal(attempts,2);assert.equal(auth,2)
 assert.deepEqual(urls,['wss://feed.upstox.com/path?code=private%2B2'])
 assert.equal(a.stream.attempts,3);assert.equal(a.stream.depthAt,null)
 assert.doesNotMatch(JSON.stringify(a),/private|sensitive rejection|code=redirect/)
 if(success){
  assert.match(a.stream.lastFailure.reason,/403.*123456789abcdef0-SIN.*challenge/)
  assert.equal(a.stream.route,'Native WSS')
  assert.equal(sent.length,1);assert.equal(sent[0].data.instrumentKeys.length,13)
  d.disconnect();assert.equal(closed,1)
  now+=10000;await d.wake()
  assert.equal(urls[1],'wss://feed.upstox.com/path?code=private%2B3')
  assert.equal(attempts,2);assert.equal(sent.length,2)
  d.disconnect()
 }else{
  assert.match(a.runner,/403.*Native V3 handshake failed/)
  assert.equal(a.stream.route,null);assert.equal(closed,1);assert.equal(sent.length,0)
  await d.verifyBroker();assert.equal(auth,2)
  now+=61000;await d.wake()
  assert.equal(auth,3);assert.equal(urls.length,1)
 }
})

test('private daily audit survives lab rollover, includes old control and options, excludes open marks',async t=>{
 const ctx=context(),start=Date.UTC(2026,11,28,5)
 t.mock.method(Date,'now',()=>start+86400000)
 const d=new PaperDesk(ctx,{}),date='2026-12-28'
 const trade={key:'ITC',entry:300,t:start,closed:start+5000,avg:301,size:10,net:7}
 const a={open:[],log:[{...trade,net:-12}],pnl:-12}
 ctx.storage.sql.exec('INSERT INTO sessions VALUES(?,?,?,?,?)',date,start,JSON.stringify({book:a}),'[]','[]')
 const s=d.lab.start('Equity',start)
 s.books[0].log.push(trade)
 d.lab.save(s,start+10000)
 d.lab.start('Equity',start+86400000)
 const option={...trade,contract:{asset_symbol:'NIFTY',expiry:start+86400000,strike_price:25000,instrument_type:'CE'}}
 ctx.storage.sql.exec('INSERT INTO index_books VALUES(?,?)',date,JSON.stringify({date,trades:[option],open:[{...option,closed:null,net:1000}]}))
 const restart=new PaperDesk(ctx,{})
 const req=day=>restart.fetch(new Request('https://desk.test/trade-audit?day='+day))
 const report=await (await req(date)).json()
 assert.deepEqual(report.books.map(x=>[x.id,x.net]),[['A',-12],['B',7],['C',0],['D',0],['O',7]])
 assert.equal(report.books.at(-1).open.length,1)
 assert.equal(report.books[1].trades[0].ledger.amount_used,3000)
 assert.deepEqual(report.storage,{verified:4,total:4,incomplete:4})
 assert.match(report.books.at(-1).best.name,/25000 CE/)
 assert.equal((await req('2026-02-31')).status,400)
 assert.deepEqual((await (await req('2026-12-01')).json()).books,[])
 const journal=await (await restart.fetch(new Request('https://desk.test/session?day='+date))).json()
 assert.deepEqual(journal.tradeAudit,report)
})

test('control partial and final executions survive before scheduled bar sync',async t=>{
 let now=Date.UTC(2026,11,28,5)
 t.mock.method(Date,'now',()=>now)
 const ctx=context(),d=new PaperDesk(ctx,{})
 await d.init('2026-12-28')
 const book=d.engine.book
 book.open.push({i:3,id:'x',t:now-1000,qty:10,initialQty:10,entry:100,initialStop:99,stop:99,target:102,mark:100,exiting:'Stop hit'})
 const read=async()=> (await (await new PaperDesk(ctx,{}).fetch(new Request('https://desk.test/trade-audit'))).json()).books[0]
 d.consumeTicks([[3,98,now,98,98.05,120,25,4]])
 assert.equal((await read()).open[0].qty,6)
 now+=100
 d.consumeTicks([[3,97,now,97,97.05,126,25,6]])
 const report=await read()
 assert.equal(report.settled,1)
 assert.deepEqual(report.trades[0].fills.map(f=>f.qty),[4,6])
 const records=ctx.storage.sql.exec('SELECT * FROM paper_order_events ORDER BY id').toArray()
 assert.deepEqual(records.filter(r=>r.book==='A').map(r=>[r.remaining,r.amount_used]),[[6,1000],[0,1000]])
})

test('SQLite ledger keeps the full fill history and latest state across restart and out-of-order replay',async t=>{
 const now=Date.UTC(2026,11,28,14)
 t.mock.method(Date,'now',()=>now)
 const ctx=context(),env={}
 const d=new PaperDesk(ctx,env),b=d.options.b
 const order={key:'NSE_FO|test',contract:{instrument_key:'NSE_FO|test',lot_size:50,expiry:now+86400000},
  t:now-5000,entry:101,initialStop:90,stop:90,target:123,size:150,qty:150}
 b.open.push(order)
 d.options.save()
 order.stop=103
 d.options.save()
 order.qty=50
 order.fills=[{t:now-500,price:103,qty:100}]
 d.options.save()
 b.open=[]
 b.trades.push({...order,closed:now,qty:0,avg:103,fills:[...order.fills,{t:now,price:103,qty:50}]})
 d.options.save()
 const sql=ctx.storage.sql
 const current=()=>sql.exec('SELECT e.* FROM paper_orders p JOIN paper_order_events e ON p.event_id=e.id').one()
 const rows=sql.exec('SELECT * FROM paper_order_events ORDER BY id').toArray()
 assert.deepEqual(rows.map(r=>r.remaining),[150,150,50,0])
 assert.deepEqual(rows.map(r=>r.trailed_stop),[null,103,103,103])
 assert.ok(rows.every(r=>r.book==='O'&&r.instrument===order.key&&r.lot_size===50&&r.units===150&&r.amount_used===15150&&r.initial_stop===90&&r.started_at===order.t&&r.entry===101&&r.target===123))
 assert.equal(current().ended_at,now)
 assert.equal(current().exit_price,103)
 assert.equal(current().current_stop,103)
 assert.deepEqual(JSON.parse(current().record),b.trades[0])
 const restarted=new PaperDesk(ctx,env)
 const report=await (await restarted.fetch(new Request('https://desk.test/trade-audit'))).json()
 assert.deepEqual(report.storage,{verified:1,total:1,incomplete:0})
 restarted.options.b.open=[order]
 restarted.options.save()
 assert.equal(current().ended_at,now)
 assert.equal(sql.exec('SELECT count(*) n FROM paper_order_events').one().n,4)
})

test('SQLite daily review verifies all five books and flags mismatched persisted fields',async t=>{
 const now=Date.UTC(2026,11,28,5)
 t.mock.method(Date,'now',()=>now)
 const ctx=context(),sql=ctx.storage.sql,d=new PaperDesk(ctx,{})
 const o={key:'TEST',t:now,entry:100,initialStop:95,stop:102,target:110,size:10,qty:6,fills:[{t:now+50,price:104,qty:4}]}
 const s=d.lab.start('Equity',now)
 for(const b of s.books)b.open=[o]
 d.lab.save(s,now)
 d.options.b.open=[{...o,contract:{instrument_key:'TEST',lot_size:2,expiry:now+86400000}}]
 d.options.save()
 sql.exec('INSERT INTO sessions VALUES(?,?,?,?,?)','2026-12-28',now,JSON.stringify({book:{open:[{...o,initialQty:10}],log:[]}}),'[]','[]')
 const read=async()=> (await (await d.fetch(new Request('https://desk.test/trade-audit'))).json()).storage
 assert.deepEqual(await read(),{verified:5,total:5,incomplete:0})
 const rows=sql.exec('SELECT e.* FROM paper_orders p JOIN paper_order_events e ON p.event_id=e.id ORDER BY book').toArray()
 assert.deepEqual(rows.map(r=>r.book),['A','B','C','D','O'])
 for(const r of rows){
  assert.equal(r.amount_used,1000)
  assert.equal(r.remaining,6)
  assert.equal(r.trailed_stop,102)
  assert.equal(r.lot_size,r.book==='O'?2:null)
  assert.deepEqual(JSON.parse(r.record).fills,o.fills)
 }
 sql.exec("UPDATE paper_order_events SET amount_used=1 WHERE book='C'")
 assert.deepEqual(await read(),{verified:4,total:5,incomplete:0})
})
