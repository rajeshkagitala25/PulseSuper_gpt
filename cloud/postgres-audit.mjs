// Private Worker outbox. No network calls from the quote or decision paths.
const auditQueues=new WeakMap()
function initOrderAudit(sql){
 const state={seen:new Set()}
 auditQueues.set(sql,state)
 try{
  sql.exec('CREATE TABLE IF NOT EXISTS order_outbox (event TEXT PRIMARY KEY, payload TEXT)')
  sql.exec('CREATE TABLE IF NOT EXISTS order_archives (date TEXT PRIMARY KEY)')
 }catch{state.failed=true}
}
function queueOrders(sql,book,orders){
 const state=auditQueues.get(sql)
 if(!state)return
 try{
  for(const o of orders){
   const instrument=o.contract?.instrument_key||o.key||names[o.i]||o.name
   if(!instrument||!Number.isFinite(o.t))continue
   const fields=orderFields(o)
   const ref=JSON.stringify([book,instrument,o.t])
   const event=JSON.stringify([ref,fields,o.fills?.length??0,o.exiting??o.exit??null])
   if(state.seen.has(event))continue
   const payload={event,book,instrument,order_ref:ref,...fields,record:o}
   sql.exec('INSERT OR IGNORE INTO order_outbox VALUES(?,?)',event,JSON.stringify(payload))
   if(state.seen.size>=4096)state.seen.clear()
   state.seen.add(event)
  }
 }catch{state.failed=true}
}
function postgresStatus(d){
 const sql=d.ctx.storage.sql
 try{
  if(auditQueues.get(sql)?.failed)return 'Local capture error · check journals'
  const n=sql.exec('SELECT count(*) AS n FROM order_outbox').one().n
  const configured=d.env.AUDIT_REST_URL&&d.env.AUDIT_WRITER_TOKEN
  return (d.archiveFault?'Archive error · ':'')+(!configured?'Not configured':d.auditRetry?'Retry pending':'Configured')+' · '+n+' queued'
 }catch{return 'Queue unavailable'}
}
function stageArchive(d){
 const sql=d.ctx.storage.sql
 const date=sql.exec(`SELECT day FROM (
  SELECT day FROM sessions UNION SELECT date FROM lab_days UNION SELECT date FROM index_books UNION SELECT settled FROM lab_carry
 ) WHERE day<? AND day NOT IN (SELECT date FROM order_archives) ORDER BY day DESC LIMIT 1`,day(Date.now())).toArray()[0]?.day
 for(const dateKey of [day(Date.now()),date].filter(Boolean)){
  for(const b of auditTrades(d,dateKey,true).books)queueOrders(sql,b.id,[...b.open,...b.trades])
 }
 if(date&&!auditQueues.get(sql)?.failed)sql.exec('INSERT OR IGNORE INTO order_archives VALUES(?)',date)
}
async function flushOrderAudit(d){
 const {AUDIT_REST_URL:url,AUDIT_WRITER_TOKEN:token,AUDIT_API_KEY:key}=d.env
 if(!url||!token||d.auditBusy)return
 d.auditBusy=true
 const sql=d.ctx.storage.sql
 try{
  // A damaged legacy journal must not hold up current fills.
  try{stageArchive(d);d.archiveFault=false}catch{d.archiveFault=true}
  const endpoint=new URL(url.replace(/\/$/,'')+'/rpc/append_paper_orders')
  if(endpoint.protocol!=='https:')throw Error()
  for(let i=0;i<5;i++){
   const batch=sql.exec('SELECT event,payload FROM order_outbox ORDER BY rowid LIMIT 100').toArray()
   if(!batch.length)break
   const response=await fetch(endpoint.href,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,...(key?{apikey:key}:{})},
    body:JSON.stringify({events:batch.map(r=>JSON.parse(r.payload))})})
   if(!response.ok||await response.json()!==batch.length)throw Error()
   sql.exec('DELETE FROM order_outbox WHERE event IN (SELECT value FROM json_each(?))',JSON.stringify(batch.map(r=>r.event)))
  }
  d.auditRetry=false
 }catch{d.auditRetry=true}
 finally{d.auditBusy=false}
}
