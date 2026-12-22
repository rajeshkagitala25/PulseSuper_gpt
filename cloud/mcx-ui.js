let mcxData=null,mcxBusy=false,mcxError='',mcxAt=0
function updateMcx(m){
 if(mcxBusy||!m&&mcxData?.active&&Date.now()<mcxData.until&&Date.now()-mcxAt<5000)return
 if(m&&mcxData&&m.now<mcxData.now)return
 mcxData=m;mcxAt=Date.now();drawMcx()
}
function drawMcx(){
 const m=mcxData,rows=m?.rows||[],elapsed=Date.now()-mcxAt,now=(m?.now||0)+elapsed
 const running=m?.active&&now<m.until
 const fresh=r=>running&&r.fresh&&Math.abs(now-r.time)<=5000&&elapsed<=5000
 put('mcxToggle',mcxBusy?'Please wait…':running?'Stop monitor':'Start live ticks')
 $('mcxToggle').disabled=mcxBusy
 put('mcxCount',rows.length?rows.reduce((n,r)=>n+r.count,0)+' live updates':'')
 const left=running?Math.ceil((m.until-now)/1000):0
 put('mcxStatus',mcxError||(mcxBusy?'Contacting Worker…':running?(elapsed>6000?'Dashboard sync delayed':m.status+' · '+rows.filter(fresh).length+' / '+rows.length+' fresh · '+left+'s left'):m?.active?'Monitor finished':m?.status||'Ready to check the feed'))
 put('mcxRows','')
 for(const r of rows){
  const card=child($('mcxRows'),'div','','order')
  const heading=child(card,'div','','row')
  child(heading,'strong',r.name)
  child(heading,'b',fmt(r.price),fresh(r)?'pos':'')
  const status=!r.time?'Waiting for trades':!running?'Last seen':fresh(r)?'Live':r.initial?'Snapshot':'Stale'
  child(card,'small',status+(r.time?' · '+clock(r.time)+' IST':'')+' · '+r.count+' live updates')
 }
}
$('mcxToggle').onclick=async()=>{
 const action=mcxData?.active&&mcxData.now+Date.now()-mcxAt<mcxData.until?'stop':'start'
 mcxBusy=true;mcxError='';drawMcx()
 try{
  const r=await fetch('/mcx',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action}),signal:AbortSignal.timeout(28000)})
  const m=await r.json()
  if(!r.ok)mcxError=m?.status||'Monitor failed · HTTP '+r.status
  else{mcxData=m;mcxAt=Date.now()}
 }catch{mcxError='Check sign-in and connection. Monitor request unconfirmed.'}
 finally{mcxBusy=false;drawMcx()}
}
setInterval(()=>{if(!document.hidden&&!$('mcxToggle').closest('[data-view]').hidden)drawMcx()},1000)
