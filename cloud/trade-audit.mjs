// Owner-only. Each strategy is an independent paper account.
// Settlement dates are IST. Never count pending exits or add accounts together.
function persistLabDay(sql,s){
 const books=s.books.map(b=>({id:b.id,open:b.open,trades:b.log}))
 sql.exec('INSERT OR REPLACE INTO lab_days VALUES(?,?)',s.date,JSON.stringify(books))
 for(const b of books)queueOrders(sql,b.id,[...b.open,...b.trades])
}
function auditTrades(d,date,raw=false){
 const sql=d.ctx.storage.sql
 const row=(query,...args)=>sql.exec(query,...args).toArray()[0]
 const a=d.date===date&&d.engine?d.engine.book:JSON.parse(row('SELECT snapshot FROM sessions WHERE day=?',date)?.snapshot||'null')?.book
 const lab=JSON.parse(row('SELECT payload FROM lab_days WHERE date=?',date)?.payload||'[]')
 const options=d.options?.b?.date===date?d.options.b:JSON.parse(row('SELECT payload FROM index_books WHERE date=?',date)?.payload||'null')
 const books=[]
 const add=(id,open,done)=>{
  const trades=done.filter(o=>Number.isFinite(o.closed)&&day(o.closed)===date)
  if(raw){books.push({id,open,trades});return}
  const best=trades.reduce((v,o)=>!v||o.net>v.net?o:v,null)
  const worst=trades.reduce((v,o)=>!v||o.net<v.net?o:v,null)
  const name=o=>o.contract?[o.contract.asset_symbol,o.contract.strike_price,o.contract.instrument_type,day(o.contract.expiry)].join(' '):o.name||o.key||names[o.i]||'Unresolved'
  const details=o=>({...o,name:name(o),ledger:orderFields(o)})
  const highlight=o=>o&&({name:name(o),net:paise(o.net)})
  books.push({id,settled:trades.length,wins:trades.filter(o=>o.net>0).length,losses:trades.filter(o=>o.net<0).length,
   net:paise(trades.reduce((v,o)=>v+o.net,0)),best:highlight(best),worst:highlight(worst),
   open:open.map(details),trades:trades.map(details)})
 }
 if(a)add('A',a.open,a.log)
 // Lab can retain the previous session while waiting for an exit bid.
 const late=sql.exec('SELECT payload FROM lab_carry WHERE settled=?',date).toArray().map(r=>JSON.parse(r.payload))
 for(const id of ['B','C','D']){
  const b=lab.find(x=>x.id===id),extra=late.filter(x=>x.id===id).map(x=>x.trade)
  if(b||extra.length)add(id,b?.open||[],[...(b?.trades||[]),...extra])
 }
 if(options&&(options.trades.length||options.open.length||options.checks?.length))add('O',options.open,options.trades)
 return {day:date,books,postgres:postgresStatus(d),missing:['A','B','C','D','O'].filter(id=>!books.some(b=>b.id===id))}
}
