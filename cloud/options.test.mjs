import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {PaperDesk,OptionDesk,indexContracts,indexPlan} from '../standalone/worker.mjs'
import wire from './quotes.cjs'
const now=Date.UTC(2026,11,28,5),at=now+360000
function raw(i=0,right='CE'){
 const exchange=i===2?'BSE':'NSE',segment=exchange+'_FO'
 return {exchange,segment,underlying_key:wire.keys[i],instrument_key:segment+'|'+(123+i),underlying_type:'INDEX',
  expiry:'2026-12-29',lot_size:50,freeze_quantity:500,tick_size:5,strike_price:10000,instrument_type:right}
}
function warm(){
 const db=new DatabaseSync(':memory:')
 const sql={}
 // Execute writes immediately like the Worker SQL binding.
 sql.exec=(q,...args)=>{const a=db.prepare(q).all(...args);return {toArray:()=>a}}
 const o=new OptionDesk(sql),d={engine:{book:{open:[]}}}
 o.clock(now)
 for(let i=0;i<3;i++)o.feeds[i].rows=indexContracts([raw(i,i===2?'PE':'CE')],i,now)
 const run=(t,depth=[],spots=[])=>o.frame(d,spots,depth,t,'V3 stream')
 for(let m=0;m<=6;m++){
  const t=now+m*60000
  run(t,[],[0,1,2].map(i=>[i,10000+(i===2?-5:5)*m,t]))
 }
 return {o,d,run,sql}
}
const quote=(t,i=0,bid=100,n=150)=>[raw(i).instrument_key,bid,t,bid,bid+.05,555,150,n]
test('exact underlying, expiry, exchange, right, lot and freeze required',()=>{
 for(let i=0;i<3;i++){
  const c=raw(i)
  assert.equal(indexContracts([c],i,now).length,1)
  for(const change of [{exchange:'X'},{segment:'X'},{instrument_key:'NSE_EQ|44'},{underlying_key:'X'},{expiry:'2027-01-05'},{lot_size:0},{instrument_type:'FUT'},{freeze_quantity:1}])
   assert.equal(indexContracts([{...c,...change}],i,now).length,0)
 }
})
test('momentum lot tiers obey depth, capital, spread and risk cap',()=>{
 const q={ask:100,bid:99.95,askQty:200}
 for(const [m,n] of [[.0006,100],[-.0015,150],[.003,200]])assert.equal(indexPlan(raw(),q,m,500000,false).size,n)
 assert.equal(indexPlan(raw(),{...q,askQty:99},.003,500000,false).size,50)
 assert.equal(indexPlan(raw(),q,.003,11000,false).size,100)
 assert.equal(indexPlan(raw(),{...q,bid:98},.003,500000,false),null)
 assert.equal(indexPlan(raw(),q,.003,500000,true),null)
})
test('all three independent signals, later ask, no replay, partial bid and restart',()=>{
 const {o,run,sql}=warm()
 assert.equal(o.keys().length,3)
 for(const t of [at,at,at+100]){run(t,[0,1,2].map(i=>quote(t,i)));assert.equal(o.b.open.length,t===at?0:3)}
 const put=o.b.open.find(x=>x.index===2)
 assert.equal(put.contract.instrument_type,'PE')
 assert.equal(put.size,150)
 assert.equal(put.key,'BSE_FO|125')
 run(at+200,[quote(at+200,2,80,79)])
 assert.equal(put.qty,100)
 const restarted=new OptionDesk(sql)
 restarted.frame({engine:{book:{open:[]}}},[],[quote(at+200,2,80,100)],at+300,'V3 stream')
 assert.equal(restarted.b.open.find(x=>x.index===2).qty,100)
 restarted.frame({engine:{book:{open:[]}}},[],[quote(at+400,2,81,100)],at+400,'V3 stream')
 assert.equal(restarted.b.trades[0].proceeds,12100)
 assert.ok(restarted.b.pnl<0)
})
test('no fill on paused, stale, weak, missing or late signals',()=>{
 const {o,d,run}=warm()
 run(at,[quote(at-6000)])
 assert.equal(o.b.queue.length,0)
 run(at,[quote(at)])
 d.engine.book.userStop=true
 run(at+1,[quote(at+1)])
 assert.equal(o.b.open.length+o.b.queue.length,0)
 d.engine.book.userStop=false
 run(at+2,[],[[0,9990,at+2]])
 run(at+60000,[quote(at+60000)],[[0,9990,at+60000]])
 assert.equal(o.b.queue.length,0)
 o.clock(Date.UTC(2026,11,28,9,45))
 assert.equal(o.b.queue.length,0)
})

test('Worker subscribes via shared V3, isolates option premiums and exports filled lots',async t=>{
 let stamp=now
 const db=new DatabaseSync(':memory:'),sent=[],tasks=[]
 const sql={exec(q,...args){const a=db.prepare(q).all(...args);return {one:()=>a[0],toArray:()=>a}}}
 const ctx={storage:{sql,async setAlarm(){},async getAlarm(){return stamp+10000}},waitUntil(p){tasks.push(p)}}
 t.mock.method(Date,'now',()=>stamp)
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.includes('/option/contract?'))return Response.json({status:'success',data:[raw()]})
  if(url.endsWith('/authorize'))return Response.json({data:{authorized_redirect_uri:'wss://stream.upstox.com/test'}})
  return {webSocket:{accept(){},send(data){sent.push(JSON.parse(new TextDecoder().decode(data)))},close(){},addEventListener(){}}}
 })
 const d=new PaperDesk(ctx,{UPSTOX_ACCESS_TOKEN:'test'})
 await d.wake()
 const v=x=>x<128?[x]:[128+x%128,...v(Math.floor(x/128))]
 const block=(n,x)=>[8*n+2,...v(x.length),...x]
 function price(n,x){const a=Buffer.alloc(8);a.writeDoubleLE(x);return [n*8+1,...a]}
 function send(key,p,index){
  const lt=block(1,[...price(1,p),16,...v(stamp)])
  const depth=block(2,block(1,[8,...v(150),...price(2,100),24,...v(150),...price(4,100.05)]))
  const full=index?block(2,lt):block(1,[...lt,...depth,48,...v(500)])
  const rawEntry=[...block(1,Buffer.from(key)),...block(2,block(2,full))]
  d.receive({data:Uint8Array.from([...block(2,rawEntry),24,...v(stamp)]).buffer})
 }
 for(let i=0;i<=6;i++){
  stamp=now+i*60000
  await d.save()
  send(wire.keys[0],10000+i*6,true)
  await Promise.all(tasks)
 }
 assert.deepEqual(sent.at(-1).data.instrumentKeys,[raw().instrument_key])
 for(let i=0;i<2;i++){stamp+=100;send(raw().instrument_key,100,false)}
 assert.equal(d.engine.bars.size,1)
 assert.equal(d.options.b.open[0]?.size,150)
 const journal=await (await d.fetch(new Request('https://desk.test/session'))).json()
 assert.equal(journal.options.open[0].contract.instrument_type,'CE')
 d.disconnect()
})

test('stock universe excludes ETFs and conflicting venue or month, fills NSE PE using its lot size',()=>{
 const {o,run}=warm()
 const stock={...raw(0,'PE'),underlying_type:'EQUITY',underlying_key:wire.keys[3],instrument_key:'NSE_FO|909',lot_size:25}
 const cs=indexContracts([stock,{...stock,expiry:'2027-01-20'},{...stock,exchange:'BSE'},{...stock,underlying_type:'INDEX'}],3,now)
 assert.equal(cs.length,1)
 assert.equal(cs[0].asset_symbol,'RELIANCE')
 assert.equal(indexContracts([{...stock,underlying_key:wire.keys[13]}],13,now).length,0)
 o.feeds[3].rows=cs
 for(let i=0;i<=6;i++)run(at+i*60000,[],[[3,10000-6*i,at+i*60000]])
 for(const t of [at+360001,at+360100])run(t,[[stock.instrument_key,100,t,100,100.05,700,100,100]])
 const p=o.b.open[0]
 assert.equal(p.contract.instrument_type,'PE')
 assert.equal(p.size,100)
 assert.equal(p.key,stock.instrument_key)
})

test('premium risk widens with noise, size respects quoted units, freeze and cash',()=>{
 const c=raw(),q={ask:100,bid:99.95,askQty:600}
 const plan=(overrides={},free=500000)=>indexPlan(c,{...q,...overrides},.003,free,false)
 assert.deepEqual([plan().lots,plan().stop,plan().target],[5,85,130])
 assert.equal(plan({noise:7}).stop,79)
 assert.equal(plan({noise:9}),null)
 assert.equal(plan({},5000),null)
 assert.equal(plan({},5100).lots,1)
 assert.equal(plan({},5100).limit,'Available funds')
 assert.equal(plan({askQty:149}).lots,2)
 assert.equal(indexPlan({...c,freeze_quantity:105},q,.003,500000,false).lots,2)
 assert.equal(indexPlan(c,q,.0002,500000,false),null)
})
test('trailing waits for one initial risk distance and never loosens',()=>{
 const {o,run}=warm()
 for(const t of [at,at+10])run(t,[quote(t)])
 const p=o.b.open[0]
 run(at+20,[quote(at+20,0,111)])
 assert.equal(p.stop,p.initialStop)
 run(at+30,[quote(at+30,0,117)])
 const raised=p.stop
 assert.ok(raised>p.entry&&raised<110)
 run(at+40,[quote(at+40,0,113)])
 assert.equal(p.stop,raised)
 assert.equal(o.b.open.length,1)
})

test('30 Dec: late December NSE expiries are past, SENSEX is still in the weekly window',()=>{
 const t=Date.UTC(2026,11,30,5)
 for(const [i,next] of [[0,'2027-01-05'],[1,'2027-01-25'],[3,'2027-01-25']]){
  const c={...raw(i),underlying_type:i===3?'EQUITY':'INDEX'}
  assert.equal(indexContracts([c,{...c,expiry:next}],i,t).length,0)
 }
 assert.equal(indexContracts([{...raw(2),expiry:'2026-12-31'}],2,t).length,1)
})
test('option planner identifies the binding spread and cash rejections',()=>{
 const detail={}
 for(const [bid,cash,reason] of [[99,500000,/Spread/],[99.95,100,/funds/]]){
  assert.equal(indexPlan(raw(),{bid,ask:100,askQty:150},.002,cash,false,detail),null)
  assert.match(detail.reason,reason)
 }
})
