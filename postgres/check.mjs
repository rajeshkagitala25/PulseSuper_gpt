// Local only. Run from the project root after building the standalone Worker.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {PaperDesk} from '../standalone/worker.mjs'
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite')
const db=new PGlite()
const migration=readFileSync(new URL('./001_paper_orders.sql',import.meta.url),'utf8')
await db.exec(migration)
await db.exec(migration)
const store=new DatabaseSync(':memory:')
const sql={exec(query,...args){
 const result=store.prepare(query).all(...args)
 return {one:()=>result[0],toArray:()=>result}
}}
const ctx={storage:{sql}}
const d=new PaperDesk(ctx,{})
const now=Date.UTC(2026,11,28,5,1,1,123)
const base={key:'TEST',t:now,entry:101,initialStop:95,stop:95,target:115,size:150,qty:150}
const b=d.options.b
const order={...base,contract:{instrument_key:'TEST',lot_size:50}}
b.open=[order]
d.options.save()
order.stop=103
d.options.save()
order.qty=50
order.fills=[{t:now+1000,price:105,qty:100}]
d.options.save()
b.open=[]
b.trades=[{...order,qty:0,avg:104,closed:now+2000,fills:[...order.fills,{t:now+2000,price:102,qty:50}]}]
d.options.save()
const s=d.lab.start('Equity',now)
for(const book of s.books)book.open=[{...base,mult:1}]
d.lab.save(s,now)
const realNow=Date.now
Date.now=()=>now
try{
 await d.init('2026-12-28')
 d.engine.book.open.push({i:3,t:now-1000,qty:10,initialQty:10,entry:100,initialStop:99,stop:99,target:102,mark:100,exiting:'Stop hit'})
 d.consumeTicks([[3,98,now,98,98.05,120,25,10]])
}finally{Date.now=realNow}
const rows=sql.exec('SELECT payload FROM order_outbox ORDER BY rowid').toArray().map(r=>JSON.parse(r.payload))
assert.equal(rows.length,8)
async function write(events){
 await db.exec('SET ROLE pulse_writer')
 try{
  const result=await db.query('SELECT public.append_paper_orders($1::jsonb) AS n',[JSON.stringify(events)])
  assert.equal(result.rows[0].n,events.length)
 }finally{await db.exec('RESET ROLE')}
}
await write(rows.slice(0,1))
await write(rows.slice(1,3))
assert.equal((await db.query('SELECT remaining FROM pulse_private.paper_orders')).rows[0].remaining,50)
await write(rows)
await write(rows.slice().reverse())
await assert.rejects(write([{...rows[0],entry:999}]),/Order event mismatch/)
const current=(await db.query('SELECT * FROM pulse_private.paper_orders')).rows
assert.deepEqual(current.map(r=>r.book).sort(),['A','B','C','D','O'])
assert.equal(current.find(r=>r.book==='O').ended_at.getTime(),now+2000)
const saved=(await db.query('SELECT * FROM pulse_private.paper_order_events')).rows
assert.equal(saved.length,rows.length)
for(const item of rows){
 const actual=saved.find(r=>r.event===item.event)
 for(const [k,v] of Object.entries(item)){
  const val=actual[k]
  assert.deepEqual(val instanceof Date?val.getTime():typeof v==='number'&&val!=null?Number(val):val,v,k)
 }
}
await db.exec('SET ROLE pulse_writer')
await assert.rejects(db.exec('SELECT * FROM pulse_private.paper_orders'))
await db.close()
console.log('Worker to PostgreSQL round trip passed for all snapshot fields, fills, upserts, stale replay, conflicting retries and restricted access')
