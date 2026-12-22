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
