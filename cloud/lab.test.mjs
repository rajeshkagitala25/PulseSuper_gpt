// Isolated fixtures only. No network, production credentials or live orders.
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {DecisionLab,tariff,labSignal} from '../standalone/worker.mjs'
const start=Date.UTC(2026,11,23,5),end=Date.UTC(2026,11,23,10)
function make(){
 const db=new DatabaseSync(':memory:')
 const sql={exec(query,...args){const rows=db.prepare(query).all(...args);return {toArray:()=>rows}}}
 return new DecisionLab(sql)
}
const signal={entry:100,target:103,stop:98,relative:2,checks:{Benchmark:true},breadth:.7,regime:'Uptrend',
 efficiency:.7,strategy:'Breakout',votes:[true,true,true,true,true],plan:{vol:.5,favourable:2}}
function row(t,key='a',s=null,options={}){
 return {key,name:key,group:key,t,signal:s,bid:99.99,ask:100,bidQty:50,askQty:50,mult:1,
  a:Array.from({length:31},(_,i)=>70+i),...options}
}
function send(l,t,options={},flags={}){
 l.frame('Equity',[row(t,'a',null,options)],flags,t)
}
function trade(l){
 l.frame('Equity',[row(start,'a',signal)],{},start)
 send(l,start+100)
 return l.states.Equity.books[0]
}
test('fees use segment terms, cap brokerage per order and apply sell-only tax',()=>{
 const a=tariff('Equity',100000,101000),c=tariff('MCX',100000,101000)
 assert.equal(a.brokerage,40);assert.equal(a.levy,25.25);assert.equal(c.levy.toFixed(2),"10.10")
 assert.ok(c.total<a.total);assert.equal(tariff('Equity',5000,0).brokerage,5)
})
test('order is gated twice, consensus includes five horizons and weak upside vetoes',()=>{
 const l=make(),q=row(start,'a',signal)
 assert.equal(labSignal(q).moves.length,5)
 l.frame('Equity',[q,row(start,'b',{...signal,plan:{vol:.5,favourable:.01}})],{},start)
 const [b,c,d]=l.states.Equity.books
 assert.equal(b.queue.length,1);assert.equal(b.count,0);assert.equal(c.queue.length,0)
 assert.equal(b.reasons['Insufficient net upside'],1)
 send(l,start+1,{ask:101})
 assert.equal(b.count+d.count,0)
})
test('rank, sector, parallel depth and cash enforced independently',()=>{
 const l=make(),keys=['a','b','c','d','e','f']
 for(const t of [start,start+1])l.frame('Equity',keys.map((k,i)=>row(t,k,t===start?{...signal,efficiency:i/6}:null,
  {group:i<2?'same':k,askQty:1e5})),{},t)
 const [b,c,d]=l.view()[0].books
 assert.equal(b.open.length,4);assert.ok(b.free>=0);assert.equal(b.open[0].key,'f')
 assert.equal(c.count,0);assert.deepEqual(b.open,d.open)
})
test('early trailing never loosens and partial exits survive restart without duplicate fills',()=>{
 let l=make(),b=trade(l)
 send(l,start+200,{bid:102.2,ask:102.21})
 const trail=b.open[0].stop
 assert.ok(trail>100&&trail<102.2)
 send(l,start+300,{bid:102,ask:102.01});assert.equal(b.open[0].stop,trail)
 send(l,start+400,{bid:101,ask:101.01,bidQty:10})
 assert.equal(b.open[0].qty,40)
 l=new DecisionLab(l.sql);b=l.states.Equity.books[0]
 send(l,start+400);assert.equal(b.open[0].qty,40)
 send(l,start+500,{bid:100,ask:100.01})
 assert.equal(b.open.length,0);assert.equal(b.log[0].avg,100.2)
 assert.equal(b.net,10-tariff('Equity',5000,5010).total)
 assert.equal(l.states.Equity.samples.length,1)
})
test('timer waits for real bid, rejects stale and crossed books, carries to late settlement',()=>{
 const l=make(),b=trade(l)
 l.clock(end);assert.equal(b.open[0].exit,'Session close')
 l.frame('Equity',[row(end-6000)],{},end)
 send(l,end,{bid:110,ask:100});assert.equal(b.open.length,1)
 send(l,start+86400000,{ask:undefined,bid:95})
 assert.ok(b.log[0].late);assert.equal(l.states.Equity.samples.length,0)
 send(l,start+86400001);assert.equal(l.states.Equity.history.length,1)
})
test('owner stop and weakening across successive completed bars close positions',()=>{
 const l=make(),b=trade(l)
 send(l,start+200,{}, {stop:true});assert.equal(b.log[0].reason,'Owner stop')
 const k=make(),v=trade(k)
 for(const t of [start+60000,start+120000])send(k,t,{signal:{...signal,regime:'Declining'}})
 assert.equal(v.log[0].reason,'Thesis failed')
})
test('MCX uses one affordable lot and separate clock',()=>{
 const l=make()
 for(const t of [start,start+1])l.frame('MCX',[row(t,'gold',t===start?signal:null,{expiry:start+5*86400000,mult:100})],{},t)
 const b=l.states.MCX.books[0]
 assert.equal(b.open[0].qty,1);l.clock(end);assert.ok(!b.open[0].exit)
 l.clock(end+440*60000);assert.equal(b.open[0].exit,'Session close')
})
test('train, hold out and freeze weights before independent forward qualification',()=>{
 const l=make(),s=l.start('Equity',start)
 function add(k){
  for(let i=0;i<10;i++){
   const t=start+86400000*k+i*60000
   s.samples.push({t,end:t+1,day:new Date(t).toISOString().slice(0,10),r:i%2?1:-1,eligible:true,
    x:[1,i%2,0,0,0,0,0,0,0,0,0],version:s.model.version,p:i%2?.9:.1})
  }
 }
 for(let k=0;k<30;k++)add(k)
 const trained=l.start('Equity',start+30*86400000)
 assert.ok(trained.model.qualified);assert.ok(!trained.model.approvedForReview)
 s.model=trained.model
 for(let k=30;k<35;k++)add(k)
 const finished=l.start('Equity',start+35*86400000)
 assert.ok(finished.model.approvedForReview);assert.deepEqual(finished.model.weights,trained.model.weights)
})
test('socket loss cancels pending orders and stale bids cannot trigger fills',()=>{
 const l=make()
 l.frame('Equity',[row(start,'a',signal)],{},start)
 l.disconnect('Equity')
 send(l,start+100);assert.equal(l.states.Equity.books[0].count,0)
 const k=make();k.frame('Equity',[row(start,'a',signal)],{},start)
 send(k,start+6000);assert.equal(k.states.Equity.books[0].count,0)
})
test('built dashboard compiles and renders both waiting and active comparison states',async()=>{
 const {readFileSync}=await import('node:fs')
 const content=readFileSync('standalone/worker.mjs','utf8')
 const html=JSON.parse(content.split('\n')[0].slice(11))
 assert.match(html,/id=labBooks/)
 for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(m[1])
 const output=[]
 const render=new Function('$','put','child','clock','fmt','instrumentName',readFileSync('cloud/lab-ui.js','utf8')+';return drawLab')(
  ()=>({replaceChildren(){}}),(k,v)=>output.push(v),(k,tag,v)=>{output.push(v);return {}},String,String,o=>o.name||o.key)
 render()
 const l=make();trade(l)
 render({segments:l.view(start+8000)})
 assert.match(output.join(' '),/adaptive fallback/)
 assert.match(output.join(' '),/Stale/)
})
test('MCX rejects next-month fills in every challenger book',()=>{
 const l=make()
 for(const t of [start,start+1])l.frame('MCX',[row(t,'oil',t===start?signal:null,{expiry:Date.UTC(2027,0,19),mult:10})],{},t)
 for(const b of l.states.MCX.books){assert.equal(b.open.length,0);assert.equal(b.queue.length,0)}
})
