const names=['NIFTY 50','BANK NIFTY','SENSEX','RELIANCE','HDFCBANK','ICICIBANK','TCS','INFY','BHARTIARTL','SBIN','ITC','LT','KOTAKBANK','NIFTYBEES','BANKBEES','SENSEXETF']
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length
// Instance-based regression. At each historical anchor the next eight
// closes are fully observed by the decision time. No cross-instrument data.
function levels(closes,ranges=[]){
 const a=closes.slice(-120),last=a.length-1,p=a[last]
 function pattern(i){
  const changes=[]
  for(let k=i-7;k<=i;k++)changes.push(a[k]-a[k-1])
  const scale=Math.max(mean(changes.map(Math.abs)),a[i]*.00001)
  return {scale,x:[...changes.map(v=>v/scale),(a[i]-a[i-8])/scale,
    (a[i]-a[i-3])/scale,Math.log(scale/a[i])]}
 }
 const cur=pattern(last),cases=[]
 for(let i=8;i<=last-8;i++){
  const {scale,x}=pattern(i),future=a.slice(i+1,i+9)
  const distance=Math.sqrt(x.reduce((v,j,k)=>v+(j-cur.x[k])**2,0))
  cases.push({distance,down:Math.max(0,a[i]-Math.min(...future))/scale,up:Math.max(0,Math.max(...future)-a[i])/scale})
 }
 const near=cases.sort((a,b)=>a.distance-b.distance).slice(0,8)
 const weight=v=>1/(1+v.distance)
 const estimate=k=>near.reduce((s,v)=>s+weight(v)*v[k],0)/near.reduce((s,v)=>s+weight(v),0)
 const observed=ranges.length?mean(ranges.slice(-14)):0
 const vol=Math.max(observed,cur.scale,mean(a.slice(-20).map((v,i)=>Math.abs(v-a.at(i-21)))))
 const adverse=estimate('down')*cur.scale,favourable=estimate('up')*cur.scale
 const support=Math.min(...a.slice(-6))
 const downside=Math.max(p-support+vol,adverse+vol,vol*Math.sqrt(8),p*.001+vol)
 const upside=Math.max(favourable,vol*Math.sqrt(8),p*.001+vol)
 return {stop:p-downside,target:p+upside,plan:{method:'KNN-8',samples:near.length,vol,support,adverse,favourable}}
}
function analyse(a,ranges){
 const p=a.at(-1), avg=n=>mean(a.slice(-n)), range=a.slice(-21,-1)
 const votes=[avg(5)>avg(20),p>a.at(-6),p>avg(10),p>Math.max(...range),avg(10)>avg(30)]
 const score=votes.filter(Boolean).length*20
 const d=Math.max(p*.002,3*mean(range.map((v,i)=>Math.abs(v-a.at(i-20)))))
 const path=a.slice(-16)
 const travel=path.slice(1).reduce((sum,v,i)=>sum+Math.abs(v-path[i]),0)
 const efficiency=travel?(p-path[0])/travel:0
 const slope=avg(5)/mean(a.slice(-15,-10))-1
 const noise=d/p
 const regime=noise>.015?'Volatile':slope<0?'Declining':efficiency<.25?'Range':'Uptrend'
 const pullback=!votes[3]&&a.at(-2)<=mean(a.slice(-6,-1))&&p>a.at(-2)&&p>avg(5)
 const strategy=votes[3]?'Breakout':pullback?'Pullback':'Watch'
 return {votes,score,efficiency,slope,regime,strategy,entry:p,...levels(a,ranges)}
}
const cluster=i=>[4,5,9,12,14].includes(i)?'Banks':[6,7].includes(i)?'IT':[13,15].includes(i)?'Broad index':names[i]
class Book{
 constructor(){
  this.capped=false;this.open=[];this.log=[];this.pnl=0;this.halt=false;this.last={};this.count=0
  this.queue=[];this.events=[];this.cooldown={};this.sequence=0
 }
 setLimits(capped){
  this.capped=capped
  if(!capped&&['Loss limit','Three losses'].includes(this.lockReason)&&!this.userStop){
   this.halt=false;this.lockReason=null
  }
 }
 closeSession(t){
  if(!this.halt){this.halt=true;this.lockReason='Session close'}
  this.sweep(t,true)
  for(const o of this.open)o.exiting??='Session close'
 }
 record(o,t,action,reason){
  const event={id:o.id,i:o.i,t,action,reason,strategy:o.strategy,entry:o.entry,stop:o.stop,target:o.target,seq:++this.sequence}
  this.events.unshift(event)
  if(this.events.length>80)this.events.pop()
 }
 cancel(o,t,reason){
  this.queue=this.queue.filter(x=>x!==o)
  this.record(o,t,'Cancelled',reason)
 }
 sweep(t,locked){
  for(const o of [...this.queue]){
   if(locked||this.manual||this.halt)this.cancel(o,t,'Entries paused')
   else if(this.open.some(x=>cluster(x.i)===cluster(o.i)))this.cancel(o,t,'Exposure overlap')
   else if(t>=o.expires)this.cancel(o,t,'Expired')
   else if((this.capped&&this.count>=5)||this.open.length>=2)this.cancel(o,t,'Account limit')
  }
 }
 restore(saved){
  Object.assign(this,saved)
  for(const o of [...this.queue])this.cancel(o,Math.max(o.created,...Object.values(this.last)),'Restart · new confirmation needed')
 }
 propose(i,t,s){
  const o={...s,id:i+'-'+Math.floor(t/60000),i,created:t,expires:t+15000}
  if(this.queue.some(x=>x.i===i)||this.open.some(x=>x.i===i))return
  if(this.open.some(x=>cluster(x.i)===cluster(i))){this.record(o,t,'Rejected','Exposure overlap');return}
  if(t<(this.cooldown[i]||0)||this.open.length>=2||(this.capped&&this.count>=5)){
   this.record(o,t,'Rejected',t<this.cooldown[i]?'Cooldown':'Account limit');return
  }
  this.queue.push(o)
  this.queue.sort((a,b)=>b.quality-a.quality||a.created-b.created||a.i-b.i)
  this.record(o,t,'Armed','Waiting for next ask')
 }
 tick(i,p,t,setup,fresh=true,bid=p,bidSize=Infinity){
  if(!fresh||!(p>0)||!Number.isFinite(p)||!(t>(this.last[i]||0)))return
  this.last[i]=t
  const equity=this.pnl+this.open.reduce((sum,x)=>sum+((x.i===i?bid:x.mark)-x.entry)*x.qty,0)
  if(this.capped&&equity<=-1500){this.halt=true;this.lockReason='Loss limit'}
  const o=this.open.find(x=>x.i===i)
  if(o){
   o.mark=bid;o.markTime=t
   o.initialStop??=o.stop
   const risk=o.entry-o.initialStop
   o.peak=Math.max(o.peak||o.entry,bid)
   if(!o.exiting&&risk>0&&!this.halt&&bid<o.target){
    const next=bid>=o.entry+1.5*risk?o.entry+.5*risk:bid>=o.entry+risk?o.entry*1.00101:o.stop
    if(next>o.stop&&next<bid){
     o.stop=next
     this.record(o,t,'Trailing',bid>=o.entry+1.5*risk?'Profit lock':'Cost cover')
    }
   }
   if(!o.exiting)o.exiting=this.halt?this.lockReason||'Stopped':bid<=o.stop?'Stop hit':bid>=o.target?'Target hit':null
   if(o.exiting)this.close(o,bid,t,bidSize)
   return
  }
  if(this.halt||this.manual||!setup||(!setup.eligible&&setup.score<100)||this.open.length>=2||(this.capped&&this.count>=5)||(this.capped&&this.pnl<=-1500)||p<setup.entry||p>setup.entry*1.001)return
  const cash=500000+this.pnl-this.open.reduce((s,x)=>s+x.qty*x.entry,0)
  const qty=Math.floor(Math.min(setup.askSize??Infinity,cash/(p*1.0005),this.capped?500/(p-setup.stop+p*.001):Infinity))
  if(!Number.isFinite(qty)||qty<1||!(setup.stop>0&&setup.stop<p&&p<setup.target))return
  if(this.open.some(x=>cluster(x.i)===cluster(i)))return
  const trade={...setup,trigger:setup.entry,initialStop:setup.stop,i,qty,initialQty:qty,entry:p,mark:bid,markTime:t,t}
  this.open.push(trade);this.count++
  this.record(trade,t,'Opened',qty+' units at ask')
 }
 close(o,p,t,size=Infinity){
  const units=Math.min(o.qty,Math.floor(size))
  if(units<=0)return
  const net=(p-o.entry-(p+o.entry)*.0005)*units
  ;(o.fills??=[]).push({t,qty:units,price:p})
  this.pnl+=net;o.net=(o.net||0)+net;o.proceeds=(o.proceeds||0)+units*p
  o.initialQty??=o.qty;o.qty-=units
  if(o.qty>0)this.record(o,t,'Partial exit',o.qty+' remaining')
  else{
   this.log.unshift({...o,qty:o.initialQty,exit:o.proceeds/o.initialQty,closed:t})
   this.open=this.open.filter(x=>x!==o)
   this.cooldown[o.i]=t+180000
   this.record(o,t,'Closed',o.exiting)
  }
  if(this.capped&&(this.pnl<=-1500||this.log.length>=3&&this.log.slice(0,3).every(x=>x.net<0))){
   this.halt=true;this.lockReason=this.pnl<=-1500?'Loss limit':'Three losses'
  }
 }
}
if(typeof module!='undefined')module.exports={Book,analyse,names,cashEntries:Object.freeze([])}
