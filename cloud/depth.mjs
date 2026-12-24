// Independent V3 full-quote sampler. Never ingest the display-only V2 cache.
function depthEnabled(d){
 return d.ctx.storage.sql.exec('SELECT enabled FROM depth_mode WHERE id=1').toArray()[0]?.enabled===1
}
async function depthControl(d,req){
 if(req.method!=='POST'||req.headers.get('origin')!==new URL(req.url).origin||req.headers.get('content-type')!=='application/json')return reply({},403)
 const b=await req.json().catch(()=>null)
 if(typeof b?.enabled!=='boolean')return reply({},400)
 if(d.busy)await d.busy.catch(()=>{})
 d.ctx.storage.sql.exec('INSERT OR REPLACE INTO depth_mode VALUES(1,?)',Number(b.enabled))
 d.depthMode=b.enabled
 if(!b.enabled){
  d.polledAt=0
  if(d.mcx)d.mcx.polledAt=0
 }
 guarded(d,()=>audit(d,'System','Control',{reason:'V3 sampled paper depth '+(b.enabled?'enabled':'disabled'),agent:'Owner'}))
 await scheduleMcx(d,500)
 return reply({enabled:b.enabled})
}
function depthFresh(f,now){
 return !!f?.polledAt&&Math.abs(now-f.polledAt)<=5000
}
function depthInfo(d,now){
 const a=d.depthResult
 return {enabled:d.depthMode,active:!!a&&now-a.at<15000&&((sessionWindow(now)&&!d.ws)||(d.mcx?.active&&mcxHours(now)&&!d.mcx.ws)),
  eq:depthFresh(d,now)&&!d.ws,mcx:depthFresh(d.mcx,now)&&!d.mcx.ws,
  count:a&&now-a.at<5000?a.count:0,error:a?.error}
}
function quoteMillis(x){
 return typeof x==='string'&&x.includes('T')?Date.parse(x):Number(x)
}
async function pollDepth(d){
 const start=Date.now(),m=d.mcx
 const eq=sessionWindow(start)&&!d.ws&&d.engine&&d.date===day(start)&&d.status.includes('HTTP 403')
 const mc=m?.active&&!m.ws&&mcxHours(start)&&m.status?.includes('HTTP 403')
 const keys=[...(eq?wire.keys:[]),...(mc?m.rows.map(r=>r.key):[])]
 if(!keys.length){d.depthResult=null;return}
 if(start<d.depthNext){await scheduleMcx(d,d.depthNext-start);return}
 let data
 try{
  const r=await brokerFetch('V3 full quotes','https://api.upstox.com/v3/market-quote/quotes?instrument_key='+encodeURIComponent(keys.join(',')),{Authorization:'Bearer '+feedToken(activeCredential(d)),Accept:'application/json'})
  if(!r.ok)throw new FeedFailure('V3 full quotes HTTP '+r.status)
  const j=await r.json()
  if(j?.status!=='success'||!j.data)throw new Error()
  data=j.data
 }catch(e){
  d.depthResult={at:Date.now(),count:0,error:e instanceof FeedFailure?e.message:'Full quotes unavailable'}
  d.depthNext=Date.now()+60000
  return
 }
 const now=Date.now(),prices={},ticks=[],updates=[]
 let count=0
 d.depthSeen??=new Map()
 for(const q of Object.values(data)){
  const key=q?.instrument_token
  if(!keys.includes(key))continue
  const i=wire.keys.indexOf(key),p=q.last_price,t=quoteMillis(q.timestamp)
  if(!positive(p)||!Number.isSafeInteger(t)||t>now+1000||now-t>5000||day(t)!==day(now))continue
  prices[key]={price:p,t}
  if(t<=(d.depthSeen.get(key)||0))continue
  const stock=i>=0
  if(stock&&(!eq||!sessionWindow(now)||d.ws))continue
  if(!stock&&(!mc||m!==d.mcx||!m.active||m.ws||!mcxHours(now)))continue
  if(stock&&i<3){
   if(d.depthMode){ticks.push([i,p,t]);d.depthSeen.set(key,t)}
   continue
  }
  const trade=quoteMillis(q.last_trade_time),buy=q.depth?.buy?.[0],sell=q.depth?.sell?.[0]
  if(!Number.isSafeInteger(trade)||Math.abs(now-trade)>5000||trade>t+1000||
   !positive(buy?.price)||!positive(sell?.price)||sell.price<buy.price||
   ![buy.quantity,sell.quantity].every(x=>Number.isSafeInteger(x)&&x>0)||!positive(q.volume))continue
  if(stock&&t<=(d.engine.book.last[i]||0))continue
  const row=!stock&&m.rows.find(r=>r.key===key)
  if(!stock&&(!row||row.expiry<=now||trade<(row.time||0)||t<=Math.max(row.frame||0,row.processed||0)))continue
  count++
  if(!d.depthMode)continue
  d.depthSeen.set(key,t)
  if(stock){
   ticks.push([i,p,t,buy.price,sell.price,q.volume,sell.quantity,buy.quantity])
   d.polledAt=Math.max(d.polledAt||0,t)
  }else{
   if(trade!==row.time||p!==row.price)row.count++
   Object.assign(row,{price:p,time:trade,frame:t,fresh:true,initial:false})
   updates.push([row,{bid:buy.price,ask:sell.price,bidQty:buy.quantity,askQty:sell.quantity,volume:q.volume},t,row.min===Math.floor(t/60000)-1])
  }
 }
 d.depthResult={at:now,prices,count}
 d.depthNext=now+3000
 await scheduleMcx(d,3000)
 if(!d.depthMode)return
 if(ticks.length&&ticks.some(([i])=>i>=3)&&!d.ws&&sessionWindow(Date.now())){
  const seq=d.engine.book.sequence
  d.consumeTicks(ticks)
  if(d.engine.book.sequence!==seq||!d.lastPollSave||now-d.lastPollSave>=10000){
   await d.save();d.lastPollSave=now
  }
 }
 if(updates.length&&m===d.mcx&&m.active&&!m.ws&&mcxHours(Date.now())&&Date.now()-now<1000){
  m.book.capped=d.capped
  const held=new Set(m.book.open.map(o=>o.key))
  updates.sort(([a],[b])=>Number(held.has(b.key))-Number(held.has(a.key)))
  for(const update of updates)observeCommodity(d,...update)
  m.polledAt=m.lastQuote=Math.max(...updates.map(u=>u[2]))
  labRun(d,l=>l.frame('MCX',mcxLabRows(updates),{capped:d.capped},now))
  saveMcx(d);publishQuotes(d,m.rows,true)
 }
}
