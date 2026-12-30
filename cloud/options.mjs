// Separate long-premium paper account. Index moves select a contract only.
// All executions require the exact contract's fresh top of book.
const indexAssets=['NIFTY','BANKNIFTY','SENSEX',...names.slice(3,13)]
const validPeriod=(i,expiry,now)=>i<3?allowedExpiry(indexAssets[i],expiry,now):currentMonth(expiry,now)
export function indexContracts(rows,i,now){
 const segment=i===2?'BSE_FO':'NSE_FO',asset_symbol=indexAssets[i]
 const out=[]
 for(const c of rows){
  if(!asset_symbol||c?.underlying_key!==wire.keys[i]||c.segment!==segment||c.exchange!==segment.slice(0,3)||c.underlying_type!==(i<3?'INDEX':'EQUITY')||
   !new RegExp('^'+segment+'[|][0-9]+$').test(c.instrument_key)||
   !['CE','PE'].includes(c.instrument_type)||!positive(c.strike_price)||
   ![c.lot_size,c.freeze_quantity,c.tick_size].every(n=>Number.isSafeInteger(n)&&n>0)||
   c.freeze_quantity<c.lot_size||!/^\d{4}-\d\d-\d\d$/.test(c.expiry))continue
  const expiry=Date.parse(c.expiry+'T15:30:00+05:30')
  if(!validPeriod(i,expiry,now)||day(expiry)!==c.expiry)continue
  const {instrument_key,instrument_type,strike_price,lot_size,freeze_quantity,tick_size}=c
  out.push({underlying_key:c.underlying_key,asset_symbol,segment,expiry,instrument_key,instrument_type,strike_price,lot_size,freeze_quantity,tick_size})
 }
 return out
}
// Estimated premium turnover costs. Brokerage per side, exchange, SEBI,
// GST, stamp on entry and STT on exit. No expiry exercise simulation.
function optionCost(c,buy,sell){
 const taxable=40+(buy+sell)*((c.segment==='BSE_FO'?.000325:.0003553)+.000001)
 return paise(taxable*1.18+buy*.00003+sell*.0015)
}
export function indexPlan(c,q,move,free,capped,diagnostic){
 const reject=reason=>{if(diagnostic)diagnostic.reason=reason;return null}
 const ask=q.ask,tick=c.tick_size/100
 if(!positive(ask)||!positive(q.bid)||q.bid>ask||!Number.isSafeInteger(q.askQty)||
    !positive(tick))return reject('Invalid bid, ask or depth')
 if(ask-q.bid>ask*.001)return reject('Spread above 0.10%')
 if(!Number.isFinite(move)||Math.abs(move)<.0005)return reject('Momentum below threshold')
 if(!positive(free))return reject('Insufficient free cash')
 // Wider initial protection on the premium itself. Skip a contract if noise
 // would require more than a quarter of the premium in downside room.
 const room=Math.max(ask*.15,6*tick,3*(q.noise||0))
 const stop=paise(Math.floor((ask-room)/tick+1e-8)*tick)
 if(!positive(stop)||ask-stop>ask*.25+1e-8)return reject('Stop distance outside limits')
 const target=paise(Math.ceil((ask+2*(ask-stop))/tick-1e-8)*tick)
 const desired=Math.abs(move)>=.002?5:Math.abs(move)>=.001?3:2
 const depthLots=Math.floor(q.askQty/c.lot_size),freezeLots=Math.floor(c.freeze_quantity/c.lot_size)
 const first=Math.min(desired,depthLots,freezeLots)
 if(first<1)return reject('Insufficient whole-lot depth or freeze quantity')
 let limit=first===desired?'Momentum':first===depthLots?'Ask depth':'Freeze quantity'
 for(let lots=first;lots>0;lots--){
  const size=lots*c.lot_size,buy=size*ask
  const risk=paise(buy-stop*size+optionCost(c,buy,stop*size))
  const edge=paise(target*size-buy-optionCost(c,buy,target*size))
  const reserve=buy+optionCost(c,buy,target*size)
  if(reserve>free){limit='Available funds';continue}
  if(capped&&risk>500){limit='Risk limit';continue}
  if(edge<risk){limit='Net reward';continue}
  return {size,stop,target,risk,edge,reserve,momentum:move,desired,lots,limit,freeAtFill:paise(free),depthLots,stopPct:paise(100*(ask-stop)/ask)}
 }
 return reject(limit)
}
export class OptionDesk{
 constructor(sql){
  this.sql=sql
  sql.exec('CREATE TABLE IF NOT EXISTS index_books (date TEXT PRIMARY KEY, payload TEXT)')
  const row=sql.exec('SELECT payload FROM index_books ORDER BY date DESC LIMIT 1').toArray()[0]
  this.b=row?JSON.parse(row.payload):null
  if(this.b)this.b.queue=[]
  this.reset()
 }
 reset(){
  this.feeds=indexAssets.map(()=>({bars:[],retry:0}))
  this.seen=new Map()
  this.premiums=new Map()
 }
 save(){
  const b=this.b
  this.sql.exec('INSERT OR REPLACE INTO index_books VALUES(?,?)',b.date,JSON.stringify(b))
  saveOrders(this.sql,'O',[...b.open,...b.trades])
 }
 clock(now){
  const date=day(now)
  if(this.b?.date!==date){
   const open=this.b?.open||[]
   this.b={date,id:'O',open,queue:[],trades:[],pnl:0,losses:0,count:0,locked:false}
   this.reset()
  }
  const b=this.b
  for(const o of b.open)if(day(o.t)!==date||labMinute(now)>=930)o.exit??='Session close'
  b.queue=b.queue.filter(p=>now<=p.until&&labMinute(now)<915)
 }
 keys(){
  return [...new Set([...this.feeds.map(f=>f.pick?.instrument_key),...(this.b?.open||[]).filter(o=>day(o.contract.expiry)>=this.b.date).map(o=>o.key)].filter(Boolean))]
 }
 view(now,journal=false){
  if(!this.b)return null
  const reasons=this.feeds.map((f,i)=>{
   const o=this.b.open.find(o=>o.index===i)
   const reason=o?(now>=o.contract.expiry?'Expired · settlement unresolved':now-o.time>5000?'Stale · awaiting bid':o.exit||'Open'):
    !sessionWindow(now)||labMinute(now)>=915?'Entries closed':!f.last||now-f.last>5000?'Waiting for underlying':f.reason
   return indexAssets[i]+' '+reason
  })
  return {...this.b,checks:journal?this.b.checks:undefined,reasons}
 }
 async load(d,f,i,now){
  f.retry=Infinity
  try{
   const url='https://api.upstox.com/v2/option/contract?instrument_key='+encodeURIComponent(wire.keys[i])
   const r=await brokerFetch('Index contracts',url,{Authorization:'Bearer '+feedToken(activeCredential(d)),Accept:'application/json'})
   if(!r.ok)throw Error()
   const body=await r.json()
   if(body.status!=='success'||!Array.isArray(body.data))throw Error()
   f.rows=indexContracts(body.data,i,now)
   if(!f.rows.length){
    const dates=body.data.filter(c=>c.underlying_key===wire.keys[i]&&c.segment===(i===2?'BSE_FO':'NSE_FO')&&['CE','PE'].includes(c.instrument_type))
     .map(c=>Date.parse(c.expiry+'T15:30:00+05:30')).filter(t=>t>now)
    f.unavailable=dates.length&&!dates.some(t=>validPeriod(i,t,now))
     ?'Next expiry '+day(Math.min(...dates))+' outside current '+(i===0||i===2?'week':'month')
     :'No eligible contract metadata'
   }
  }catch{f.retry=Date.now()+300000;f.error=true}
 }
 index(d,i,p,t,now){
  const f=this.feeds[i]
  if(!f||!positive(p)||!Number.isSafeInteger(t)||t<= (f.last||0)||t>now||now-t>5000||labMinute(t)<555)return
  f.last=t
  if(!f.rows&&now>=f.retry&&labMinute(now)<915){
   // Stagger stock lookups. Leave the index subscriptions independent.
   if(i>=3&&now<(this.nextStockLookup||0)){f.reason='Waiting for contract lookup';return}
   if(i>=3)this.nextStockLookup=now+2000
   const work=this.load(d,f,i,now)
   d.ctx.waitUntil?.(work)
  }
  const m=Math.floor(t/60000)
  if(m!==f.minute){
   if(m!==f.minute+1)f.bars=[]
   else f.bars=[...f.bars.slice(-5),f.price]
   f.minute=m
  }
  f.price=p
  if(f.pick&&f.pickMinute===m)return
  f.pick=null
  if(!f.rows){f.reason=f.error?'Contract lookup failed · retry in 5m':'Loading contracts';return}
  if(!f.rows.length){f.reason=f.unavailable||'No eligible expiry or contract';return}
  if(f.bars.length<6){f.reason='Warming up '+f.bars.length+'/6';return}
  const a=f.bars,[one,three,five]=[1,3,5].map(n=>a[5]/a[5-n]-1)
  if(Math.abs(five)<.0005||one*five<=0||three*five<=0){f.reason='Momentum not aligned';return}
  f.move=five
  const right=five>0?'CE':'PE'
  f.pick=f.rows.filter(c=>c.instrument_type===right&&c.expiry>now)
   .sort((x,y)=>x.expiry-y.expiry||Math.abs(x.strike_price-a[5])-Math.abs(y.strike_price-a[5]))[0]
  f.pickMinute=m
  f.reason=f.pick?'Waiting for '+f.pick.strike_price+' '+right+' depth':'No eligible '+right
 }
 frame(d,spots,depth,now,source){
  this.clock(now)
  if(!sessionWindow(now)||labMinute(now)<555)return
  const b=this.b,book=d.engine.book,quotes=new Map()
  for(const [i,p,t] of spots)if(i<this.feeds.length)this.index(d,i,p,t,now)
  for(const [key,p,t,bid,ask,volume,askQty,bidQty] of depth){
   if(!Number.isSafeInteger(t)||t>now||now-t>5000||t<=(this.seen.get(key)||0)||
     ![p,bid,volume].every(positive)||positive(ask)&&bid>ask||!Number.isSafeInteger(bidQty)||bidQty<1)continue
   const prior=this.premiums.get(key)
   const moves=prior&&t-prior.t<=5000&&prior.source===source?[...prior.moves.slice(-19),Math.abs(bid-prior.bid)]:[]
   this.premiums.set(key,{t,bid,source,moves})
   const noise=moves.length>=3?moves.reduce((s,x)=>s+x,0)/moves.length:0
   this.seen.set(key,t)
   quotes.set(key,{t,bid,ask,bidQty,askQty,noise})
  }
  let dirty=false
  for(const o of [...b.open]){
   const q=quotes.get(o.key),c=o.contract
   if(!q||q.t<=o.time||now>=c.expiry||o.exit==='Session close'&&day(o.t)===b.date&&labMinute(q.t)<930)continue
   o.time=q.t;o.bid=q.bid
   if(q.bid>o.peak){
    o.peak=q.bid
    const distance=o.entry-o.initialStop
    if(distance>0&&o.peak>=o.entry+distance){
     const buffer=Math.min(distance*.95,Math.max(distance*.8,3*q.noise))
     o.stop=paise(Math.max(o.stop,Math.floor((o.peak-buffer)*100/c.tick_size)*c.tick_size/100))
     dirty=true
    }
   }
   if(q.bid<=o.stop&&!o.exit){o.exit='Stop hit';dirty=true}
   if(q.bid>=o.target)o.exit??='Target hit'
   if(o.exit){
    const n=Math.min(o.qty,c.freeze_quantity,Math.floor(q.bidQty/c.lot_size)*c.lot_size)
    const sold=Math.floor(n/c.lot_size)*c.lot_size
    if(sold>0)(o.fills??=[]).push({t:q.t,qty:sold,price:q.bid})
    o.proceeds+=sold*q.bid;o.qty-=sold;dirty=true
   }
   const value=o.proceeds+o.qty*q.bid
   o.fees=optionCost(c,o.entry*o.size,value)
   o.net=paise(value-o.entry*o.size-o.fees)
   if(!o.qty){
    b.open.splice(b.open.indexOf(o),1)
    b.trades.unshift({...o,avg:o.proceeds/o.size,closed:q.t,reason:o.exit})
    b.pnl=paise(b.pnl+o.net);b.losses=o.net<0?b.losses+1:0
   }
  }
  if(!b.locked&&d.capped&&(b.losses>=3||b.pnl+b.open.reduce((n,o)=>n+o.net,0)<=-1500)){b.locked=true;dirty=true}
  for(const [i,f] of [...this.feeds.entries()].sort(([,a],[,b])=>Math.abs(b.move||0)-Math.abs(a.move||0))){
   const c=f.pick,key=c?.instrument_key,q=quotes.get(key)
   const pending=b.queue.find(o=>o.index===i)
   const cancel=reason=>{if(pending)b.queue.splice(b.queue.indexOf(pending),1);f.reason=reason}
   if(book.userStop||book.manual||book.halt||d.engine.blocked||labMinute(now)>=915||book.open.some(o=>o.carried)){cancel('Entries paused');continue}
   if(b.open.some(o=>day(o.t)!==b.date||o.exit||now-o.time>5000)){cancel('Waiting for held position or fresh bid');continue}
   if(d.capped&&(b.locked||b.count>=5)){cancel(b.locked?'Daily loss lock':'Five-entry cap reached');continue}
   if(b.open.some(o=>o.index===i)||b.trades.some(o=>o.index===i&&now-o.closed<180000)){cancel('Position or cooldown');continue}
   if(!key||now-f.last>5000||!validPeriod(i,c.expiry,now)||pending&&pending.key!==key){cancel(f.reason);continue}
   if(!q||q.t<f.minute*60000||pending&&q.t<=pending.created){
    if(!pending&&(!this.seen.has(key)||now-this.seen.get(key)>5000))f.reason='Waiting for '+c.strike_price+' '+c.instrument_type+' depth'
    continue
   }
   if(pending&&pending.source!==source){cancel('Feed changed');continue}
   const plan=indexPlan(c,q,f.move,500000+b.pnl-b.open.reduce((n,o)=>n+o.reserve,0),d.capped,f)
   if(!plan){cancel(f.reason);continue}
   if(!pending){
    b.queue.push({...plan,source,key,index:i,contract:c,created:q.t,until:q.t+5000,trigger:q.ask,bid:q.bid,strategy:i<3?'Index momentum':'Stock momentum'})
    f.reason='Armed · waiting for next ask'
   }else{
    cancel('Open')
    if(q.ask<pending.trigger||q.ask>pending.trigger*1.001){f.reason='Ask moved';continue}
    const o={...pending,...plan,source,t:q.t,time:q.t,qty:plan.size,entry:q.ask,peak:q.ask,initialStop:plan.stop,bid:q.bid,proceeds:0}
    o.fees=optionCost(c,o.entry*o.size,o.bid*o.size)
    o.net=paise((o.bid-o.entry)*o.size-o.fees)
    b.open.push(o);b.count++;dirty=true
   }
  }
  // Keep a bounded per-underlying explanation in the owner journal, including flat days.
  const minute=Math.floor(now/60000)
  if(minute!==b.lastMinute&&labMinute(now)<915){
   b.lastMinute=minute
   b.checks??=[]
   b.checks.push({at:now,reasons:this.view(now).reasons})
   dirty=true
  }
  if(dirty)this.save()
 }
}
function optionFrame(d,spots,depth,source){
 if(!d.options||d.optionFault)return
 try{
  d.options.frame(d,spots,depth,Date.now(),source)
  d.ws?.syncOptions?.(d.options.keys())
 }catch{d.optionFault='Options paused · check paper storage or subscription'}
}
