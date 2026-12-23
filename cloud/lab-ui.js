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
