const labExpanded=new Set()
function drawLab(lab){
 const root=$('labBooks')
 root.replaceChildren()
 put('labStatus',lab?.fault||(lab?.segments?.length?'Same feed · independent capital · no promotion':'Waiting for first market depth'))
 if(lab?.fault)return
 const money=n=>'₹'+fmt(n)
 for(const s of lab?.segments||[]){
  const m=s.model||{},approved=m.approvedForReview
  const card=child(root,'div','')
  child(card,'strong',s.segment+' · '+s.date+' · last bid '+clock(s.last))
  child(card,'p',s.samples+' outcomes · '+(approved?'Forward gate passed':m.qualified?'Forward review '+m.shadow.n+'/30':'Collecting or validating · 30 days and 200 outcomes minimum'))
  if(m.report)child(card,'small','Test Brier '+m.report.brier.toFixed(3)+' · selected '+m.report.accepted+' · net '+fmt(m.report.net)+' R vs '+fmt(m.report.base)+' R')
  const table=child(child(card,'div','','summaryScroll'),'table','')
  const head=child(child(table,'thead',''),'tr','')
  for(const text of ['Book','Entries','Settled','Marked','Fees'])child(head,'th',text)
  const body=child(table,'tbody','')
  function row(title,b){
   const tr=child(body,'tr','')
   child(tr,'td',title)
   child(tr,'td',b.count)
   for(const net of [b.net,b.marked])child(tr,'td',money(net),net<0?'neg':net>0?'pos':'')
   child(tr,'td',money(b.fees))
  }
  if(s.control)row('A · Control'+(s.control.stale?' · stale':''),s.control)
  const labels={B:'Adaptive',C:approved?'Statistical':'Statistical · observing',D:approved?'Hybrid':'Hybrid · adaptive fallback'}
  for(const b of s.books){
   row(b.id+' · '+labels[b.id],b)
   const details=child(card,'details','')
   const id=s.segment+b.id
   child(details,'summary',b.id+' · '+(b.lock||b.wins+' wins / '+b.closed+' closed')+' · '+money(b.free)+' free · '+money(b.drawdown)+' drawdown'+(b.open.some(o=>o.stale)?' · Stale':''))
   details.open=labExpanded.has(id)
   details.ontoggle=()=>{if(details.isConnected)details.open?labExpanded.add(id):labExpanded.delete(id)}
   for(const p of b.queue)child(details,'small',instrumentName(p)+' · '+p.strategy+' · rank '+fmt(p.rank)+' · projected '+money(p.edge))
   for(const e of b.events.slice(0,3))child(details,'div',clock(e.t)+' '+instrumentName(e)+' · '+e.action+' · '+e.reason)
   for(const o of b.recent.slice(-2))child(details,'small',instrumentName(o)+' · '+o.reason+' · '+money(o.net))
   if(!b.events.length&&!b.recent.length&&!b.queue.length)child(details,'small','No decisions recorded yet.')
  }
  for(const h of s.history)child(card,'div',h.date+' · '+h.books.map(b=>b.id+' '+money(b.net)).join(' / '))
 }
}

let lastAuditDay,reportRequest=0
function prepareTradeDay(today){
 if(!$('tradeDay')||!/^\d{4}-\d\d-\d\d$/.test(today)||lastAuditDay===today)return
 lastAuditDay=today
 const input=$('tradeDay')
 input.max=input.value=today
 $('loadTrades').onclick=reviewTrades
 input.onchange=reviewTrades
 reviewTrades()
}
async function reviewTrades(){
 const display=x=>'₹'+fmt(x)
 const date=$('tradeDay').value,request=++reportRequest
 const file=$('tradeFile'),root=$('tradeReport')
 file.hidden=true
 root.textContent='Reading saved trades…'
 try{
  const url='/trade-audit?day='+encodeURIComponent(date)
  const response=await fetch(url,{cache:'no-store'})
  if(!response.ok)throw Error()
  const r=await response.json()
  if(request!==reportRequest)return
  if(!Array.isArray(r.books)||r.day!==date)throw Error()
  root.replaceChildren()
  if(r.storage?.total){
   const {verified,total,incomplete}=r.storage
   child(root,'small','SQLite · '+verified+' / '+total+' records matched'+(incomplete?' · '+incomplete+' incomplete':'')+(verified<total?' · Check storage':''),verified<total||incomplete?'neg':'')
  }
  if(r.optionChecks?.length){
   const reasons=child(root,'details','')
   child(reasons,'summary','Option checks · most frequent status per instrument')
   const counts=new Map()
   for(const sample of r.optionChecks)for(const reason of sample.reasons){
    const symbol=reason.split(' ')[0]
    if(!counts.has(symbol))counts.set(symbol,new Map())
    const statuses=counts.get(symbol)
    statuses.set(reason,(statuses.get(reason)||0)+1)
   }
   for(const statuses of counts.values()){
    const [label,n]=[...statuses].sort((a,b)=>b[1]-a[1])[0]
    child(reasons,'small',label+' · '+n+' of '+r.optionChecks.length+' samples')
   }
  }
  if(!r.books.length){child(root,'p','No detailed records for this day.');if(!r.optionChecks?.length)return}
  file.href=url;file.download='PulseSuper-'+date+'.json';file.hidden=false
  for(const b of r.books){
   const card=child(root,'details','')
   const head=child(card,'summary','Book '+b.id+' · '+b.settled+' settled · '+b.wins+' won · '+b.losses+' lost · '+b.open.length+' open · ')
   child(head,'strong',display(b.net),b.net>0?'pos':b.net<0?'neg':'')
   if(b.best?.net>0)child(card,'p','Best · '+b.best.name+' '+display(b.best.net))
   if(b.worst?.net<0)child(card,'p','Largest loss · '+b.worst.name+' '+display(b.worst.net))
   for(const o of [...b.open,...b.trades]){
    const order=child(card,'details','')
    const n=child(order,'summary',o.name+' · '+(o.initialQty??o.size??o.qty)+' units · '+fmt(o.entry)+' → '+(o.closed?fmt(o.avg??o.exit):'open'))
    orderFacts(order,o)
    if(o.missingFields?.length)child(order,'small','Missing · '+o.missingFields.join(', ').replaceAll('_',' '),'neg')
    fillRows(order,o)
    if(o.closed)child(n,'strong',' · '+display(o.net),o.net>0?'pos':o.net<0?'neg':'')
   }
  }
  if(r.missing.length)child(root,'small','Detailed records unavailable for '+r.missing.join(', '))
 }catch{if(request===reportRequest)root.textContent='Unable to read trade records. Check the date and sign-in.'}
}
