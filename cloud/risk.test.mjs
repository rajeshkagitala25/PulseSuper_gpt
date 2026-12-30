import test from 'node:test'
import assert from 'node:assert/strict'
import {Book} from '../dist/engine.js'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
function prepared(legacy=false){
 delete require.cache[require.resolve('../runner.cjs')]
 // Keep exercising the retired entry path with isolated fixtures only.
 const base=require('../dist/engine.js'),prior=base.cashEntries
 if(legacy)base.cashEntries=[13,14,15]
 const engine=require('../runner.cjs')
 base.cashEntries=prior
 const t=Date.UTC(2026,11,22,3,45)
 function frame(i,ms,ask=101.5,bid=ask-.01,size=10){
  const stamp=t+30*60000+ms
  return engine([i,ask,stamp,bid,ask,3000,size,size],stamp)
 }
 for(let k=0;k<=30;k++)for(const i of [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]){
  const p=100+k*.05
  engine([i,p,t+k*60000,p-.01,p,k*100,20,20],t+k*60000)
 }
 return {engine,book:engine.book,frame}
}
test('simultaneous signals rank before execution, later tick required and duplicate rejected',()=>{
 const {frame,book}=prepared(true)
 assert.deepEqual(book.queue.map(o=>o.i).sort(),[13,14,15]);assert.equal(book.count,0)
 const [a,b,c]=book.queue
 assert.equal(frame(a.i,0),undefined)
 frame(c.i,200);assert.equal(book.count,0)
 frame(b.i,300);frame(a.i,400);frame(c.i,500)
 assert.deepEqual(book.open.map(x=>x.i),[b.i,a.i]);assert.equal(book.count,2)
 assert.equal(book.queue.length,0)
})
test('expiry, gap, slippage, sync outage and restart cannot open old proposals',()=>{
 for(const how of ['expire','gap','slip','offline','restart']){
  const {engine,frame,book}=prepared(true),i=book.queue[0].i
  if(how==='offline')engine.blocked=true
  if(how==='restart')book.restore(JSON.parse(JSON.stringify(book)))
  frame(i,how==='expire'?16000:how==='gap'?125000:100,how==='slip'?102:101.5)
  assert.equal(book.count,0,how)
  assert.ok(!book.queue.some(x=>x.i===i))
 }
})
test('exit size constrained by bids, partial proceeds persist across restart',()=>{
 const {frame,book}=prepared(true),i=book.queue[0].i
 frame(i,100);frame(i,200,103,102,3)
 assert.equal(book.open[0].qty,7)
 book.restore(JSON.parse(JSON.stringify(book)))
 frame(i,300,101.5,101.49,7)
 assert.equal(book.open.length,0);assert.equal(book.log[0].qty,10)
 assert.equal(book.log[0].exiting,'Target hit')
 assert.equal(book.log[0].net,book.pnl)
 assert.ok(Math.abs(book.log[0].exit-101.643)<1e-6)
})
test('emergency stop exits both instruments on fresh bids despite entry block',()=>{
 const {frame,book,engine}=prepared(true),ids=book.queue.slice(0,2).map(x=>x.i)
 ids.forEach(i=>frame(i,100));book.halt=true;engine.blocked=true
 ids.forEach(i=>frame(i,300))
 assert.equal(book.open.length,0);assert.equal(book.log.length,2)
})
test('loss streak, cash limits and cooldown are shared',()=>{
 const b=new Book(),s={score:100,entry:100,stop:99,target:102,askSize:1}
 b.setLimits(true)
 for(const i of [3,4,5]){b.tick(i,100,1,s);b.tick(i,98,2)}
 assert.equal(b.halt,true)
 const small=new Book();small.tick(3,200000,5,{...s,entry:200000,stop:199999})
 assert.equal(small.count,0)
})
test('correlated exposures are capped and trailing stops only tighten',()=>{
 const b=new Book(),s={score:100,entry:100,stop:99,target:102,askSize:5}
 b.tick(4,100,1,s);b.tick(5,100,1,s)
 assert.equal(b.count,1)
 b.tick(4,101,2);assert.ok(b.open[0].stop>100)
 b.tick(4,101.6,3);assert.equal(b.open[0].stop,100.5)
 b.tick(4,101,4);assert.equal(b.open[0].stop,100.5)
 b.tick(4,100.45,5);assert.ok(b.log[0].net>0)
 b.propose(4,6,s);assert.equal(b.events[0].reason,'Cooldown')
})

test('concurrent orders take independent partial and final exits in the same frame',()=>{
 delete require.cache[require.resolve('../runner.cjs')]
 const engine=require('../runner.cjs'),b=engine.book,t=Date.UTC(2026,11,23,5)
 for(const i of [3,4])b.tick(i,100,t-100,{id:'A'+i,eligible:true,entry:100,stop:98,target:103,askSize:4})
 const events=[]
 engine.frame([[3,104,t,104,undefined,undefined,0,1],[4,97,t,97,98,100,1,4]],e=>events.push(e.transitions[0].action),t)
 assert.deepEqual(events,['Partial exit','Closed'])
 assert.equal(b.open[0].qty,3)
 assert.equal(b.log[0].i,4)
 assert.equal(b.open[0].markTime,t)
 engine.frame([[3,101,t,101,102,100,1,4],[3,101,t+1,101,102,100,1,0]],()=>{},t+1)
 assert.equal(b.open[0].qty,3)
 engine.frame([[3,101,t+2,101,undefined,undefined,0,3]],()=>{},t+2)
 assert.equal(b.open.length,0)
 assert.ok(Math.abs(b.log[0].net+b.log[1].net-b.pnl)<1e-8)
})
test('frame checks held positions first, preserves shared limits, rejects missing asks for entry',()=>{
 delete require.cache[require.resolve('../runner.cjs')]
 const engine=require('../runner.cjs'),t=Date.UTC(2026,11,23,5),seen=[]
 engine.book.tick(3,100,t-1,{eligible:true,entry:100,stop:98,target:103,askSize:4})
 engine.frame([[0,200,t],[4,100,t,99,undefined,100,0,4],[3,102,t,102,103,100,1,4]],e=>seen.push(e.i),t)
 assert.deepEqual(seen,[3,0]);assert.equal(engine.book.open.length,1)
})
test('control discards direct pending share buys and retains stock evidence',()=>{
 const {engine,book,frame}=prepared()
 assert.equal(engine.bars.get(3).signal.reason,'Stock options only')
 assert.deepEqual(book.queue,[])
 book.queue.push(...[3,13,14,15].map(i=>({i,entry:101.5,created:engine.book.last[i],expires:engine.book.last[i]+5000})))
 frame(3,100)
 assert.equal(book.open.length,0)
 assert.deepEqual(book.queue,[])
})
