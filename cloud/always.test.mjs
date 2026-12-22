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
test('MCX monitor is isolated, shares one subscription, expires and rejects cross-site requests',async t=>{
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
  assert.equal(first.rows.length,5)
  assert.equal(sent.data.mode,'ltpc')
  assert.ok(sent.data.instrumentKeys.every(k=>k.startsWith('MCX_FO|')))
  assert.equal((await (await control('start')).json()).until,first.until)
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
