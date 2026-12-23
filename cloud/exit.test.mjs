import test from 'node:test'
import assert from 'node:assert/strict'
import {Book,analyse} from '../dist/engine.js'
import {createRequire} from 'node:module'
import {DatabaseSync} from 'node:sqlite'
import {PaperDesk,mcxPaper} from '../standalone/worker.mjs'
const require=createRequire(import.meta.url)
const start=Date.UTC(2026,11,23,3,45)
const setup={eligible:true,entry:100,stop:95,target:107,askSize:6000}
test('uncapped quantity uses cash and depth, six losses do not impose a lock',()=>{
 const b=new Book()
 for(let k=0;k<6;k++){
  b.tick(3,100,start+k*600000,setup)
  if(!k)assert.equal(b.open[0].qty,4997)
  b.tick(3,94,start+1+k*600000)
 }
 assert.equal(b.count,6);assert.equal(b.halt,false);assert.ok(b.pnl< -1500)
 b.setLimits(true);b.tick(3,100,start+4000000,setup);assert.equal(b.count,6)
 b.setLimits(false);b.tick(3,100,start+4000001,{...setup,askSize:3});assert.equal(b.open[0].qty,3)
})
test('nearest-pattern excursions and high-low noise adjust independent exits',()=>{
 const bars=Array.from({length:45},(_,i)=>6000+i)
 const a=analyse(bars),b=analyse(bars,[12,12,12])
 assert.equal(a.plan.samples,8);assert.equal(a.plan.favourable,8)
 assert.ok(b.stop<a.stop&&b.target>a.target)
 assert.notEqual(a.target-a.entry,2*(a.entry-a.stop))
 assert.equal(b.plan.support,6039)
})
test('15:15 cancels entries, 15:30 liquidates only at fresh bids with available quantity',()=>{
 const e=require('../runner.cjs'),b=e.book,t=Date.UTC(2026,11,23,9,45)
 b.tick(3,100,t-2000,{...setup,askSize:3})
 b.propose(4,t-1000,setup)
 e([4,100,t,99,100,1000,10,10],t)
 assert.equal(b.queue.length,0);assert.equal(b.halt,false)
 const end=t+900000
 e([3,100,end-1,99,100,1000,10,10],end-1);assert.equal(b.open.length,1)
 e([3,100,end,99,100,1000,10,0],end);assert.equal(b.open.length,1)
 e([3,100,end+1,99,100,1000,10,1],end+1);assert.equal(b.open[0].qty,2)
 e([3,100,end+2,98,100,1000,10,2],end+2);assert.equal(b.log[0].exiting,'Session close')
})
test('MCX above ₹500 risk and over five entries can fill one affordable lot at its proposed levels',()=>{
 const t=Date.UTC(2026,11,22,14),r={asset:'NATURALGAS',key:'g',expiry:t+5*86400000,mult:1250,tick:.1,price:300}
 const a={key:'g',created:t-100,until:t+10000,trigger:300,stop:297,target:307,mult:1250}
 const b={day:'2026-12-22',net:-2000,losses:4,count:6,open:[],armed:[a],log:[]}
 mcxPaper(b,r,{bid:299.9,ask:300,bidQty:1,askQty:1,volume:300},t)
 assert.equal(b.open[0].stop,297);assert.equal(b.open[0].target,307)
 assert.equal(b.count,7)
})
test('manual limits persist across restart and the 15:30 timer preserves unfilled exits',async t=>{
 let now=Date.UTC(2026,11,23,9,57)
 t.mock.method(Date,'now',()=>now)
 const db=new DatabaseSync(':memory:')
 const ctx={storage:{sql:{exec(sql,...args){const rows=db.prepare(sql).all(...args);return {toArray:()=>rows,one:()=>rows[0]}}}}}
 let desk=new PaperDesk(ctx,{})
 const select=value=>desk.fetch(new Request('https://local.test/control',{method:'POST',headers:{origin:'https://local.test','content-type':'application/json'},body:JSON.stringify({name:'limits',value})}))
 assert.equal((await select('capped')).status,200)
 desk=new PaperDesk(ctx,{})
 assert.equal(desk.capped,true)
 assert.equal((await select('unlimited')).status,200)
 desk=new PaperDesk(ctx,{})
 await desk.init('2026-12-23')
 const b=desk.engine.book
 assert.equal(b.capped,false)
 b.tick(3,100,now,{...setup,askSize:2})
 now+=180000;await desk.save()
 assert.equal(b.open[0].exiting,'Session close')
 now+=18*3600000
 desk=new PaperDesk(ctx,{});await desk.init('2026-12-24')
 assert.ok(desk.engine.book.open[0].carried)
 desk.engine([3,98,now,98,99,10,2,2],now)
 assert.equal(desk.engine.book.open.length,0)
 assert.equal(desk.engine.book.log[0].exit,98)
})
