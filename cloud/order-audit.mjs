// The existing Durable Object owns both the journals and the order ledger.
// Record execution changes only. Quote marks alone never create audit rows.
const orderCaches=new WeakMap()
const ledgerColumns=Object.keys(orderFields({}))
function initOrderAudit(sql){
 try{
  sql.exec(`CREATE TABLE IF NOT EXISTS paper_order_events (
   id INTEGER PRIMARY KEY, order_ref TEXT NOT NULL, book TEXT NOT NULL, instrument TEXT NOT NULL,
   started_at INTEGER NOT NULL, ended_at INTEGER, entry REAL, target REAL, initial_stop REAL,
   current_stop REAL, trailed_stop REAL, lot_size INTEGER, units INTEGER, remaining INTEGER,
   amount_used REAL, exit_price REAL, record TEXT NOT NULL, version TEXT NOT NULL,
   UNIQUE(order_ref,version))`)
  sql.exec('CREATE TABLE IF NOT EXISTS paper_orders (order_ref TEXT PRIMARY KEY,event_id INTEGER NOT NULL REFERENCES paper_order_events(id))')
  sql.exec('CREATE TABLE IF NOT EXISTS ledger_days (date TEXT PRIMARY KEY)')
  orderCaches.set(sql,new Set())
 }catch{} // Daily review reports an unavailable store. Leave paper execution independent.
}
function saveOrders(sql,book,orders,verify=false){
 const seen=orderCaches.get(sql)
 let matched=0
 if(!seen)return matched
 for(const o of orders){
  try{
   const instrument=o.contract?.instrument_key||o.key||names[o.i]||o.name
   if(!instrument||!Number.isFinite(o.t))continue
   const fields=orderFields(o)
   const ref=JSON.stringify([book,instrument,o.t])
   const version=JSON.stringify([fields,o.fills??[],o.exiting??o.exit??null])
   const key=ref+version
   if(!seen.has(key)){
    sql.exec(`INSERT INTO paper_order_events(order_ref,book,instrument,record,version,${ledgerColumns.join(',')})
     VALUES(?,?,?,?,?,${ledgerColumns.map(()=>'?').join(',')}) ON CONFLICT(order_ref,version) DO NOTHING`,
     ref,book,instrument,JSON.stringify(o),version,...ledgerColumns.map(k=>fields[k]))
    // An older carried snapshot must never undo a close, partial exit or raised stop.
    sql.exec(`INSERT INTO paper_orders(order_ref,event_id)
     SELECT order_ref,id FROM paper_order_events WHERE order_ref=?
     ORDER BY ended_at DESC,remaining ASC NULLS LAST,current_stop DESC,id DESC LIMIT 1
     ON CONFLICT(order_ref) DO UPDATE SET event_id=excluded.event_id WHERE event_id<>excluded.event_id`,ref)
    if(seen.size>=4096)seen.clear()
    seen.add(key)
   }
   if(verify){
    const row=sql.exec('SELECT * FROM paper_order_events WHERE order_ref=? AND version=?',ref,version).toArray()[0]
    if(row&&row.book===book&&row.instrument===instrument&&ledgerColumns.every(k=>row[k]===fields[k])
      &&JSON.stringify(JSON.parse(row.record).fills??[])===JSON.stringify(o.fills??[]))matched++
    else seen.delete(key)
   }
  }catch{ /* A missed row is counted as unmatched and retried on review. */ }
 }
 return matched
}
function backfillOrders(d){
 const sql=d.ctx.storage.sql
 try{
  // Import any snapshots left by the short-lived v25 outbox without removing private records.
  if(sql.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='order_outbox'").toArray().length
    &&!sql.exec("SELECT date FROM ledger_days WHERE date='outbox'").toArray().length){
   let complete=true
   for(const {payload} of sql.exec('SELECT payload FROM order_outbox ORDER BY rowid').toArray()){
    const {book,record}=JSON.parse(payload)
    if(!saveOrders(sql,book,[record],true))complete=false
   }
   if(complete)sql.exec("INSERT OR IGNORE INTO ledger_days VALUES('outbox')")
  }
  const date=sql.exec(`SELECT day FROM (
   SELECT day FROM sessions UNION SELECT date FROM lab_days UNION SELECT date FROM index_books UNION SELECT settled FROM lab_carry
  ) WHERE day<? AND day NOT IN (SELECT date FROM ledger_days) ORDER BY day DESC LIMIT 1`,day(Date.now())).toArray()[0]?.day
  if(date){
   const {verified,total}=auditTrades(d,date).storage
   if(verified===total)sql.exec('INSERT OR IGNORE INTO ledger_days VALUES(?)',date)
  }
 }catch{ /* Retry on the next scheduled wake. */ }
}
