function drawLab(lab){
 const root=$('labBooks')
 root.replaceChildren()
 put('labStatus',lab?.fault||(lab?.segments?.length?'Same feed · independent capital · no promotion':'Waiting for first market depth'))
 if(lab?.fault)return
 const money=n=>'₹'+fmt(n)
 for(const s of lab?.segments||[]){
  const m=s.model||{},approved=m.approvedForReview
  const card=child(root,'div','','order')
  child(card,'strong',s.segment+' · '+s.date+' · last bid '+clock(s.last))
  child(card,'p',s.samples+' outcomes · '+(approved?'Forward gate passed':m.qualified?'Forward review '+m.shadow.n+'/30':'Collecting or validating · 30 days and 200 outcomes minimum'))
  if(m.report)child(card,'small','Test Brier '+m.report.brier.toFixed(3)+' · selected '+m.report.accepted+' · net '+fmt(m.report.net)+' R vs '+fmt(m.report.base)+' R')
  function row(title,b){
   child(card,'h3',title+' · '+b.count+' entries')
   child(card,'div',money(b.net)+' settled · '+money(b.marked)+' marked · '+money(b.fees)+' fees',b.marked<0?'neg':'pos')
  }
  if(s.control)row('A · Control'+(s.control.stale?' · stale':''),s.control)
  const labels={B:'Adaptive',C:approved?'Statistical':'Statistical · observing',D:approved?'Hybrid':'Hybrid · adaptive fallback'}
  for(const b of s.books){
   row(b.id+' · '+labels[b.id],b)
   child(card,'small',(b.lock||b.wins+' wins / '+b.closed+' closed')+' · '+money(b.free)+' free · '+money(b.drawdown)+' drawdown')
   for(const o of b.open){
    child(card,'p',o.name+' × '+o.qty+' · '+(o.stale?'Stale · ':'')+(o.exit||o.reason)+' · '+money(o.net)+' · stop '+fmt(o.stop)+' · target '+fmt(o.target),o.stale?'neg':'')
    child(card,'small','1/3/5/15/30m % · '+o.moves.map(v=>(100*v).toFixed(2)).join(' / '))
   }
   for(const p of b.queue)child(card,'p',p.name+' · '+p.strategy+' · rank '+fmt(p.rank)+' · projected '+money(p.edge))
   for(const e of b.events.slice(0,3))child(card,'div',clock(e.t)+' '+e.key+' · '+e.action+' · '+e.reason)
   for(const o of b.recent.slice(-2))child(card,'small',o.key+' · '+o.reason+' · '+money(o.net)+' ')
  }
  for(const h of s.history)child(card,'div',h.date+' · '+h.books.map(b=>b.id+' '+money(b.net)).join(' / '))
 }
}
