import {test} from 'node:test'
import assert from 'node:assert/strict'
import {analyse} from '../dist/engine.js'
const trend=Array.from({length:30},(_,i)=>100+i*.05)
test('classifies trend, range, decline and high volatility',()=>{
 const s=analyse(trend)
 assert.equal(s.strategy,'Breakout');assert.equal(s.regime,'Uptrend')
 assert.equal(analyse(trend.map(()=>100)).regime,'Range')
 assert.equal(analyse([...trend].reverse()).regime,'Declining')
 assert.equal(analyse([...trend.slice(0,-1),125]).regime,'Volatile')
 assert.ok(s.stop<s.entry&&s.target>s.entry)
})
test('trend pullback must reclaim the fast average below the prior high',()=>{
 const a=trend.slice(0,-2)
 assert.equal(analyse([...a,101.10,101.34]).strategy,'Pullback')
 assert.equal(analyse([...a,101.10,101.09]).strategy,'Watch')
})
