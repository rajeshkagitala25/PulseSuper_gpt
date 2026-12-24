let mcxData=null,mcxBusy=false,mcxError='',mcxAt=0
function updateMcx(m){
 if(mcxBusy||!m||mcxData&&m.now<mcxData.now)return
 mcxData=m;mcxAt=Date.now();drawMcx()
}
function drawMcx(){
 const m=mcxData,rows=m?.rows||[],elapsed=Date.now()-mcxAt,now=(m?.now||0)+elapsed
 const running=m?.active
 const fresh=r=>running&&m.connected&&r.fresh&&Math.abs(now-r.time)<=5000&&elapsed<=6000
 put('mcxToggle',mcxBusy?'Please wait…':!m?'Checking…':running?'Disable MCX':'Enable MCX')
 $('mcxToggle').disabled=mcxBusy||!m
 put('mcxCount',rows.length?rows.reduce((n,r)=>n+r.count,0)+' live updates':'')
 const retry=m?.retry>now?' · retry in '+Math.ceil((m.retry-now)/1000)+'s':''
 put('mcxStatus',mcxError||(mcxBusy?'Saving preference…':!m?'Loading listener…':elapsed>6500?'Dashboard sync delayed · last saved '+(running?'on':'off'):running?'Enabled · '+m.status+retry+' · '+rows.filter(fresh).length+' / '+rows.length+' fresh'+(m.lastFrame?' · last frame '+clock(m.lastFrame):''):'Disabled'))
 put('mcxBook','')
 const b=m?.book
 if(b){
  line('mcxBook','Book A realised today','₹'+fmt(b.net))
  line('mcxBook',b.lock||'Book A trades',b.open.length+' open · '+b.armed.length+' armed · '+b.log.length+' closed')
 }
 put('mcxRows','')
 for(const r of rows){
  const row=child($('mcxRows'),'tr','')
  const name=child(row,'td','')
  child(name,'strong',r.name)
  const backup=backupQuote(r.key,r.time)
  child(child(row,'td',''),'b',fmt(backup?.price??r.price),!backup&&fresh(r)?'pos':'')
  const feed=child(row,'td','')
  const status=!r.time?'Waiting for trades':!running?'Last seen':fresh(r)?'Live':r.initial?'Snapshot':'Stale'
  child(feed,'small',backup?backupTime(backup):status+(r.time?' · '+clock(r.time)+' IST':''))
  child(feed,'div',r.count+' updates')
  if(running)child(name,'div',r.reason||'Warm-up '+(r.warm||0)+'/30')
 }
}
$('mcxToggle').onclick=async()=>{
 if(!mcxData||mcxBusy)return
 const action=mcxData.active?'stop':'start'
 mcxBusy=true;mcxError='';drawMcx()
 try{
  const r=await fetch('/mcx',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action}),signal:AbortSignal.timeout(28000)})
  const m=await r.json()
  if(!r.ok)mcxError=m?.status||'Change failed · HTTP '+r.status
  else{mcxData=m;mcxAt=Date.now();data.mcx=m;draw()}
 }catch{mcxError='Change unconfirmed. Refresh to check the saved state.'}
 finally{mcxBusy=false;drawMcx()}
}
setInterval(()=>{if(!document.hidden&&!$('mcxToggle').closest('[data-view]').hidden)drawMcx()},1000)
