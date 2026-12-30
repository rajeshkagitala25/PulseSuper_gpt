const {Book,analyse,names,cashEntries}=require('./dist/engine.js')
const {features,predict}=require('./cloud/model.cjs')
const book=new Book(),bars=new Map()
function evaluate(i,b,t,bid,ask){
 const s=analyse(b.a,b.ranges),index=i>=13?i-13:0,bench=bars.get(index)
 const benchmark=bench&&Math.abs(t-book.last[index])<=5000&&bench.a.length>=10
   ?bench.a.at(-1)>bench.a.at(-10):null
 const freshStocks=[...bars].filter(([k,v])=>k>=3&&k<13&&Math.abs(t-book.last[k])<=5000&&v.a.length>=6)
 const breadth=freshStocks.length>=6?freshStocks.filter(([,v])=>v.a.at(-1)>v.a.at(-6)).length/freshStocks.length:null
 const volume=b.vol.slice(-11,-1)
 const relative=volume.length===10&&volume.every(v=>v>0)?b.vol.at(-1)*10/volume.reduce((x,y)=>x+y,0):null
 const checks={'Trend':s.votes[0]&&s.votes[4],'Momentum':s.votes[1],'Above mean':s.votes[2],'Pattern':s.strategy!=='Watch','Regime':s.regime==='Uptrend',
 'Volume':relative===null?null:relative>=1,'Benchmark':benchmark,'Breadth':breadth===null?null:breadth>=.5,
 'Volatility':s.regime!=='Volatile','Spread':i<3?null:(ask-bid)/bid<=.001}
 const reasons=Object.keys(checks).filter(k=>checks[k]!==true)
 const eligible=cashEntries.includes(i)&&!reasons.length
 const quality=Math.round(30*Math.max(0,s.efficiency)+20*(breadth||0)+20*Math.min((relative||0)/2,1)+15*Math.max(0,1-(ask-bid)/bid*1000||0)+15*Math.max(0,Math.min(1,s.slope*200)))
 return {...s,quality,checks,breadth,relative,eligible,reason:i<3?'Index reference only':i<13?'Stock options only':!cashEntries.includes(i)?'Legacy exits only':eligible?'Candidate':reasons.join(', ')}
}
function consume([i,p,t,bid,ask,volume,askSize,bidSize],now=Date.now()){
 if(!Number.isInteger(i)||i<0||i>=names.length||!Number.isFinite(p)||p<=0||!Number.isSafeInteger(t)||Math.abs(now-t)>5000)return
 const min=Math.floor(t/60000)+330,daytime=min%1440
 const seq=book.sequence
 if(daytime<555||daytime>=935||t<=(book.last[i]||0))return
 const held=book.open.find(o=>o.i===i)
 const incomplete=![ask,volume,askSize].every(Number.isFinite)||askSize<1||volume<0||ask<=0
 if(i>=3&&(daytime>=930||held?.carried||(held&&incomplete))){
  // A fresh sell-side exit only needs executable bid depth. Never enter here.
  if(daytime<930&&!held?.carried&&ask>0&&ask<bid)return
  if(daytime>=930)book.closeSession(t)
  if(!Number.isFinite(bid)||bid<=0||!Number.isFinite(bidSize)||bidSize<1)return
  book.tick(i,bid,t,null,true,bid,bidSize)
  return {i,p,t,bid,ask,book,exitOnly:true,transitions:book.events.filter(e=>e.seq>seq).reverse()}
 }
 if(i>=3&&(![bid,ask,volume,askSize,bidSize].every(Number.isFinite)||bid<=0||ask<bid||bidSize<=0||askSize<=0||volume<0))return
 let b=bars.get(i)
 if(!b||min>b.min+1)b={a:[],vol:[],min,start:volume}
 const closed=min===b.min+1
 if(closed){
  b.ranges=[...(b.ranges||[]),Math.max(b.high??b.p,b.a.at(-1)??b.p)-Math.min(b.low??b.p,b.a.at(-1)??b.p)].slice(-14)
  b.high=b.low=p
  b.a.push(b.p)
  b.vol.push(i>=3?Math.max(0,b.volume-b.start):0)
  b.start=b.volume
 }
 b.high=Math.max(b.high??p,p);b.low=Math.min(b.low??p,p)
 Object.assign(b,{min,p,priceTime:t,volume,bid,ask})
 bars.set(i,b)
 if(daytime>=930)book.closeSession(t)
 const signal=daytime<915&&closed&&b.a.length>=30?evaluate(i,b,t,bid,ask):null
 if(signal)b.signal=signal
 const existing=held
 let veto=false
 if(signal&&consume.active&&signal.eligible&&signal.strategy==="Breakout"){
  const x=features(signal,bid,ask)
  const w=consume.active.weights
  signal.probability=x&&Array.isArray(w)&&w.length===x.length&&w.every(Number.isFinite)?predict(w,x):null
  veto=!Number.isFinite(signal.probability)||signal.probability<.5
  if(veto)signal.reason='Model veto'
 }
 const locked=consume.blocked||daytime>=915||book.open.some(o=>o.carried)
 book.sweep(t,locked)
 for(const pending of [...book.queue])if(!cashEntries.includes(pending.i))book.cancel(pending,t,'Options only')
 const intent=book.queue.find(o=>o.i===i)
 let order=null
 if(intent&&t>intent.created){
  const context=evaluate(i,b,t,bid,ask)
  const staleRisk=book.open.some(x=>t-book.last[x.i]>5000)
  const invalid=!context.eligible||staleRisk||ask<intent.entry||ask>intent.entry*1.001
  if(invalid)book.cancel(intent,t,staleRisk?'Stale position':context.eligible?'Price moved':context.reason)
  else if(book.queue.indexOf(intent)<Math.min(2-book.open.length,book.capped?5-book.count:Infinity)){
   order={...intent,askSize}
   book.queue=book.queue.filter(o=>o!==intent)
  }
 }
 const before=book.count
 if(i<3)book.last[i]=t
 else book.tick(i,existing?bid:ask,t,order,true,bid,bidSize)
 if(order&&before===book.count)book.record(order,t,'Rejected','Risk or cash limit')
 book.sweep(t,locked)
 if(signal){
  if(!existing&&!locked&&!book.manual&&!book.halt&&!veto&&signal.eligible)book.propose(i,t,signal)
  signal.action=existing?'Manage position':book.manual?'Manual review':book.halt?'Locked':locked?'Paused':book.queue.some(x=>x.i===i)?'Armed':veto?'Veto':signal.eligible?'Risk limit':'Wait'
 }
 const transitions=book.events.filter(e=>e.seq>seq).reverse()
 const reviewSignal=signal||(closed&&i>=3&&b.a.length>=31?evaluate(i,b,t,bid,ask):null)
 return {i,p,t,bid,ask,volume,signal,reviewSignal,book,transitions}
}
// Dispatch a single timestamped broker frame. Each symbol advances independently.
// Keep account mutations atomic and apply exits before considering new entries.
function frame(ticks,visit,now=Date.now()){
 const held=new Set(book.open.map(o=>o.i))
 const rank=new Map(book.queue.map((o,j)=>[o.i,j]))
 const priority=([i])=>held.has(i)?-2:i<3?-1:rank.get(i)??rank.size
 const ordered=[...ticks].sort((a,b)=>a[2]-b[2]||priority(a)-priority(b))
 for(const tick of ordered){
  const event=consume(tick,now)
  if(event)visit(event)
 }
}
module.exports=Object.assign(consume,{book,bars,frame})
