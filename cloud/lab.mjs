function currentMonth(expiry,now){
 return Number.isSafeInteger(expiry)&&expiry>now&&day(expiry).slice(0,7)===day(now).slice(0,7)
}
// Use exchange-listed expiries, including holiday shifts and month-end weekly dates.
export function allowedExpiry(symbol,expiry,now){
 if(!Number.isSafeInteger(expiry)||expiry<=now)return false
 if(symbol==='BANKNIFTY')return currentMonth(expiry,now)
 if(symbol!=='NIFTY'&&symbol!=='SENSEX')return false
 const week=t=>Math.floor((t+19800000+3*86400000)/604800000)
 return week(now)===week(expiry)
}
// Bundled by standalone.cjs. All prices and depth originate in the broker adapter.
const labMinute=t=>Math.floor(t/60000+330)%1440
const paise=n=>Math.round(n*100)/100
const bounds=()=>[555,915,930,935]
const positive=n=>Number.isFinite(n)&&n>0

// Standard intraday estimate. One entry and one exit order, including partial executions.
// https://upstox.com/brokerage-charges/  Recheck against the owner's contract notes.
export function tariff(segment,buy,sell){
 const rate=.001
 const brokerage=Math.min(20,buy*rate)+Math.min(20,sell*rate)
 const exchange=(buy+sell)*.0000307
 const levy=sell*.00025,stamp=buy*.00003
 const sebi=(buy+sell)*.000001,ipft=(buy+sell)*1e-9
 const gst=.18*(brokerage+exchange+ipft)
 return {brokerage,exchange,levy,stamp,sebi,ipft,gst,total:paise(brokerage+exchange+levy+stamp+sebi+ipft+gst)}
}
function result(o,bid){
 const buy=o.entry*o.mult*o.size,sell=o.sold+bid*o.qty*o.mult
 const fees=tariff(o.segment,buy,sell).total
 return {fees,net:paise(sell-buy-fees)}
}
function ledger(id){
 return {id,open:[],queue:[],net:0,fees:0,count:0,wins:0,losses:0,peak:0,drawdown:0,events:[],log:[],cool:{},reasons:{}}
}
function event(b,t,key,action,reason,detail={}){
 b.events.unshift({t,key,action,reason,...detail})
 b.events.length=Math.min(40,b.events.length)
 if(action==='Skip')b.reasons[reason]=(b.reasons[reason]||0)+1
}
function markBook(b){
 return paise(b.net+b.open.reduce((v,o)=>v+result(o,o.bid).net,0))
}
function cash(b){
 // Keep full initial notional reserved until the last partial settles.
 return 500000+b.net-b.open.reduce((v,o)=>v-o.reserve,0)
}
export function labSignal(q){
 const s=q.signal,a=q.a
 if(!s||!a||a.length<31)return
 const moves=[1,3,5,15,30].map(k=>a.at(-1)/a.at(-1-k)-1)
 const strength=moves.filter(v=>v>0).length
 const votes=[]
 if(s.votes[3]&&s.votes[0])votes.push(['Breakout',.5+s.efficiency*.35])
 if(s.strategy==='Pullback'&&moves[0]>0)votes.push(['Pullback',.56+s.efficiency*.22])
 if(moves[0]>0&&moves[1]>0&&strength>=4&&s.relative>=1.4)votes.push(['Momentum',.42+Math.min(3,s.relative)*.09])
 if(s.regime==='Range'&&moves[0]>0&&moves[2]<=0&&a.at(-2)<s.plan.support+s.plan.vol)votes.push(['Reclaim',.54])
 const [strategy,score]=votes.sort((a,b)=>b[1]-a[1])[0]||[]
 const weak=s.regime==='Declining'||strength<=1||s.checks?.Benchmark===false&&s.breadth<.4
 const veto=weak||s.regime==='Volatile'?'Adverse regime':
  q.segment==='Equity'&&(!s.checks?.Benchmark||!(s.breadth>=.5))?'Benchmark or breadth':
  !(s.relative>=1)?'Low volume':!strategy?'No setup':strength<3&&strategy!=='Reclaim'?'Timeframes disagree':''
 const rank=Math.min(1,(score||0)*.65+.05*strength+.1*Math.min(1,(s.relative||0)/2))
 const x=[1,...moves.map(v=>Math.tanh(v*200)),s.efficiency,Math.min(3,s.relative||0)/3,
  s.breadth??.5,Number(strategy==='Breakout'),Math.min(1,(q.ask-q.bid)/q.bid*1000)]
 return {moves,strategy,rank,x,weak,veto,agents:votes.map(v=>v[0]),vol:s.plan.vol}
}
function sizeOrder(b,p,q,capped){
 const {ask,bid,mult,segment}=q
 if(!(positive(ask)&&ask>=bid&&positive(q.askQty)&&(ask-bid)/bid<=.001&&ask>=p.trigger&&ask<=p.trigger*1.001))return 'Price or depth'
 if(!(positive(p.stop)&&p.stop<bid&&p.target>ask&&positive(mult)&&positive(p.vol)))return 'Invalid plan'
 const free=cash(b),budget=Math.min(free,500000*(.15+.25*p.rank))
 let n=Math.min(Math.floor(q.askQty),Math.floor(budget/(ask*mult*1.002)))
 if(capped)n=Math.min(n,Math.floor(500/((ask-p.stop+ask*.002)*mult)))
 if(n<1)return 'Cash or risk cap'
 const size=n*mult,buy=ask*size
 const reserve=buy+tariff(segment,buy,0).total
 const gain=price=>(price-ask)*size-tariff(segment,buy,price*size).total
 const reward=gain(p.target),risk=-gain(p.stop)
 // Conservative scenario, not a calibrated estimate of expected returns.
 const edge=gain(Math.min(p.target,p.trigger+p.favourable)-(ask-bid))
 if(reserve>free||capped&&risk>500)return 'Cash or risk cap'
 if(!(edge>0&&reward>=.6*risk&&risk>0))return 'Insufficient net upside'
 return {size:n,qty:n,entry:ask,reserve,risk,edge:paise(edge),reward:paise(reward)}
}
function assess(o,q,f){
 o.bid=q.bid;o.time=q.t
 o.high=Math.max(o.high,q.bid)
 if(q.bid<=o.stop||q.bid>=o.target)o.exit??=q.bid<=o.stop?'Stop':'Target'
 if(o.exit)return
 if(f){
  o.vol=f.vol;o.moves=f.moves
  o.weak=f.weak?o.weak+1:0
  o.reason=f.weak?'Weakening':'Hold'
  if(o.weak>=2)o.exit='Thesis failed'
  if(q.t-o.t>=30*60000&&result(o,q.bid).net<=0&&f.rank<.5)o.exit='Time decay'
 }
 if((o.high-o.entry)>=.7*(o.target-o.entry)&&result(o,q.bid).net>0){
  const floor=o.entry+(result(o,o.high).fees+.02)/(o.size*o.mult)
  const next=Math.min(q.bid,Math.max(floor,o.high-o.vol*(o.weak?1:1.6)))
  if(next>o.stop){o.stop=next;o.reason='Protect profit'}
 }
}
function validation(s){
 const samples=s.samples
 if(!s.model?.qualified||s.model.complete&&!s.model.approvedForReview)s.model=ml.train(samples)
 if(s.model?.qualified)s.model=ml.review(s.model,samples)
}
function recordOutcome(s,o,closed,net){
 if(day(o.t)!==day(closed))return
 s.samples.push({t:o.t,day:s.date,end:closed,x:o.x,r:net/o.risk,eligible:true,p:o.p,version:o.version})
 s.samples=s.samples.slice(-1500)
}
function exposure(b,q,t,capped){
 if(b.lock)return b.lock
 if(b.open.length>=4||capped&&b.count>=5)return 'Capacity'
 if(b.open.some(o=>o.group===q.group))return 'Overlap'
 if(b.open.some(o=>o.exit||t-o.time>5000))return 'Stale or exiting'
 if(t<b.cool[q.key])return 'Cooldown'
 if(q.contract&&!allowedExpiry(q.contract.asset_symbol,q.contract.expiry,t))return 'Outside expiry window'
}
function bookView(b,now){
 return {id:b.id,count:b.count,net:b.net,marked:markBook(b),free:paise(cash(b)),fees:b.fees,
  wins:b.wins,closed:b.log.length,drawdown:b.drawdown,lock:b.lock,reasons:b.reasons,
  open:b.open.map(o=>({...o,stale:now-o.time>5000,...result(o,o.bid)})),
  queue:b.queue,events:b.events.slice(0,8),recent:b.log.slice(-5),trades:b.log}
}
export class DecisionLab{
 constructor(sql){
  this.sql=sql
  this.states={}
  sql.exec('CREATE TABLE IF NOT EXISTS lab_days (date TEXT PRIMARY KEY,payload TEXT)')
  sql.exec('CREATE TABLE IF NOT EXISTS lab_carry (settled TEXT,ref TEXT PRIMARY KEY,payload TEXT)')
  sql.exec('CREATE TABLE IF NOT EXISTS paper_lab (id TEXT PRIMARY KEY, payload TEXT)')
  for(const {id,payload} of sql.exec('SELECT id,payload FROM paper_lab').toArray()){
   if(id!=='Equity')continue
   const s=this.states[id]=JSON.parse(payload)
   for(const b of s.books)b.queue=[]
   persistLabDay(sql,s)
  }
 }
 save(s,now){
  s.saved=now
  persistLabDay(this.sql,s)
  this.sql.exec('INSERT OR REPLACE INTO paper_lab VALUES (?,?)',s.segment,JSON.stringify(s))
 }
 start(segment,now){
  const prev=this.states[segment]
  if(prev&&(prev.date===day(now)||prev.books.some(b=>b.open.length)))return prev
  const history=prev?[{date:prev.date,books:prev.books.map(b=>({id:b.id,net:b.net,count:b.count,fees:b.fees,drawdown:b.drawdown}))},...prev.history].slice(0,60):[]
  const s={segment,date:day(now),books:['B','C','D'].map(ledger),last:{},samples:prev?.samples||[],model:prev?.model,history}
  validation(s)
  this.save(s,now)
  return this.states[segment]=s
 }
 disconnect(segment){
  for(const b of this.states[segment]?.books||[])b.queue=[]
 }
 pause(segment,reason,now){
  const s=this.states[segment]
  if(!s)return
  for(const b of s.books){
   b.queue=[]
   for(const o of b.open)o.exit??=reason
  }
  this.save(s,now)
 }
 clock(now){
  for(const s of Object.values(this.states)){
   const [,cut,close]=bounds(s.segment)
   const m=labMinute(now),over=s.date!==day(now)
   let changed=false
   for(const b of s.books){
    const n=b.queue.length
    b.queue=b.queue.filter(p=>!over&&m<cut&&now<=p.until)
    if(n!==b.queue.length)changed=true
    for(const o of b.open)if(!o.exit&&(over||m>=close)){
     o.exit='Session close';changed=true
    }
   }
   if(changed||s.dirty&&now-s.saved>=60000){s.dirty=false;this.save(s,now)}
  }
 }
 frame(segment,rows,{blocked=false,capped=false,stop=false}={},now=Date.now()){
  if(segment!=='Equity')return
  const [open,cut,close,end]=bounds(segment),minute=labMinute(now)
  if(!rows.length||minute<open||minute>=end)return
  const s=this.start(segment,now),batch=[]
  const seen=new Set()
  for(const q of rows){
   if(seen.has(q.key)||!Number.isSafeInteger(q.t)||Math.abs(now-q.t)>5000||day(q.t)!==day(now)||
    labMinute(q.t)<open||q.t<=(s.last[q.key]||0)||!positive(q.bid)||!(Math.floor(q.bidQty)>=1)||
    !Number.isFinite(q.bidQty)||positive(q.ask)&&q.ask<q.bid)continue
   seen.add(q.key)
   // Keep legacy positions manageable. Shares supply evidence only.
   if(names.slice(3,13).includes(q.key)||wire.keys.slice(3,13).includes(q.key))q.exitOnly=true
   q.segment=segment
   s.last[q.key]=q.t
   q.f=labSignal(q)
   batch.push(q)
  }
  if(!batch.length)return
  const late=s.date!==day(now),paused=blocked||stop||late||minute>=cut
  let changed=false
  s.dirty=true
  for(const b of s.books){
   if(!capped&&b.lock==='Loss lock')delete b.lock
   if(stop&&!b.lock)changed=true
   if(stop)b.lock='Owner stop'
   const limit=()=>{
    const nav=markBook(b)
    b.peak=Math.max(b.peak,nav)
    b.drawdown=paise(Math.max(b.drawdown,b.peak-nav))
    if(capped&&(nav<=-1500||b.losses>=3))b.lock??='Loss lock'
    if(b.lock)for(const o of b.open)o.exit??=b.lock
   }
   for(const q of batch){
    const o=b.open.find(x=>x.key===q.key)
    if(!o)continue
    const prior=o.stop
    if(late||labMinute(q.t)>=close)o.exit??='Session close'
    assess(o,q,q.f)
    if(o.stop!==prior||q.f){
     changed=true
     if(q.f||prior<=o.entry)event(b,q.t,q.key,'Review',o.exit||o.reason,{stop:o.stop})
    }
   }
   limit()
   for(const q of batch){
    const o=b.open.find(x=>x.key===q.key)
    if(!o?.exit||q.t!==o.time||o.exit==='Session close'&&!late&&labMinute(q.t)<close)continue
    const n=Math.min(o.qty,Math.floor(q.bidQty))
    ;(o.fills??=[]).push({t:q.t,qty:n,price:q.bid})
    o.sold+=n*q.bid*o.mult;o.qty-=n;changed=true
    event(b,q.t,q.key,o.qty?'Partial':'Close',o.exit,{n,bid:q.bid})
    if(o.qty)continue
    const {fees,net}=result(o,0)
    b.net=paise(b.net+net);b.fees=paise(b.fees+fees)
    b.losses=net<0?b.losses+1:0
    if(net>0)b.wins++
    b.open.splice(b.open.indexOf(o),1)
    b.cool[q.key]=q.t+180000
    b.log.push({contract:o.contract,key:o.key,name:o.name,created:o.created,trigger:o.trigger,mult:o.mult,stop:o.stop,
     initialStop:o.initialStop,target:o.target,rank:o.rank,strategy:o.strategy,t:o.t,closed:q.t,reason:o.exit,size:o.size,entry:o.entry,
     avg:o.sold/o.size/o.mult,fees,net,late,fills:o.fills})
    if(day(q.t)!==s.date)this.sql.exec('INSERT OR REPLACE INTO lab_carry VALUES(?,?,?)',day(q.t),[b.id,o.key,o.t].join('/'),JSON.stringify({id:b.id,trade:b.log.at(-1)}))
    if(b.id==='B')recordOutcome(s,o,q.t,net)
    limit()
   }
   if(paused||b.lock){b.queue=[];continue}
   const ready=b.id==='B'?false:s.model?.approvedForReview
   if(b.id==='C'&&!ready)continue
   const skip=(q,why)=>event(b,q.t,q.key,'Skip',why)
   b.queue=b.queue.filter(p=>now<=p.until).sort((a,b)=>b.rank-a.rank)
   for(const p of [...b.queue]){
    const q=batch.find(v=>v.key===p.key&&v.t>p.created)
    if(!q)continue
    b.queue.splice(b.queue.indexOf(p),1)
    const order=exposure(b,{...q,contract:p.contract||q.contract},now,capped)||q.f?.veto||sizeOrder(b,p,q,capped)
    if(typeof order==='string'||labMinute(q.t)>=cut||q.t>p.until||q.t-p.created>5000||q.exitOnly){skip(q,typeof order==='string'?order:'Expired');continue}
    b.open.push({...p,...order,bid:q.bid,high:q.bid,t:q.t,time:q.t,weak:0,reason:'Hold',sold:0})
    b.count++;changed=true
    event(b,q.t,q.key,'Open',p.strategy,{qty:order.qty,entry:q.ask,edge:order.edge})
    limit()
   }
   for(const q of batch){
    const f=q.f
    if(!f||!f.x.every(Number.isFinite)||q.exitOnly||labMinute(q.t)>=cut||b.open.some(o=>o.key===q.key))continue
    const reason=f.veto||exposure(b,q,now,capped)
    if(reason){skip(q,reason);continue}
    const model=s.model
    const p=model?.qualified?ml.predict(model.weights,f.x):null
    if(ready&&(!Number.isFinite(p)||p<(b.id==='C'?.5:.55))){skip(q,'Model veto');continue}
    const rank=ready?(b.id==='C'?p:(p+f.rank)/2):f.rank
    const {entry,stop,target,plan}=q.signal
    const proposal={...f,rank,p,version:model?.version,trigger:entry,initialStop:stop,stop,target,favourable:plan.favourable,
     contract:q.contract,key:q.key,name:q.name,group:q.group,mult:q.mult,segment,created:q.t,until:q.t+15000}
    const planSize=sizeOrder(b,proposal,q,capped)
    if(typeof planSize==='string'){skip(q,planSize);continue}
    proposal.rank=rank*.8+.2*Math.min(1,planSize.edge/planSize.risk)
    proposal.edge=planSize.edge
    b.queue.push(proposal)
   }
   const groups=new Set()
   b.queue=b.queue.sort((a,b)=>b.rank-a.rank||a.key.localeCompare(b.key)).filter(p=>{
    if(groups.has(p.group)||groups.size+b.open.length>=4){skip({key:p.key,t:now},'Outranked');return false}
    groups.add(p.group);return true
   })
  }
  if(changed||now-s.saved>=60000){s.dirty=false;this.save(s,now)}
 }
 view(now=Date.now()){
  return Object.values(this.states).map(s=>({
   segment:s.segment,date:s.date,last:Math.max(0,...Object.values(s.last)),history:s.history.slice(0,5),
   books:s.books.map(b=>bookView(b,now)),samples:s.samples.length,model:s.model
  }))
 }
}
function labRun(desk,fn){
 if(!desk.lab||desk.labFault)return
 try{return fn(desk.lab)}catch{desk.labFault='Paper challengers suspended · inspect checkpoint and processing errors'}
}
function labControl(segment,a){
 let fees=0,net=0,marked=0
 for(const o of [...a.log,...a.open]){
  const mult=o.mult||1,size=o.initialQty||o.qty||1
  const closed=!!o.closed,bid=o.exit??o.mark??o.bid
  const sell=closed?o.exit*size*mult:(o.proceeds||0)+bid*(o.qty||1)*mult
  const buy=o.entry*size*mult,cost=tariff(segment,buy,sell).total
  marked+=sell-buy-cost
  if(closed){fees+=cost;net+=sell-buy-cost}
 }
 return {count:a.count,net:paise(net),marked:paise(marked),fees:paise(fees),open:a.open.length,
  stale:a.open.some(o=>Date.now()-(o.markTime??o.time??o.t)>5000)}
}
