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
 }
 guarded(d,()=>audit(d,'System','Control',{reason:'V3 sampled paper depth '+(b.enabled?'enabled':'disabled'),agent:'Owner'}))
 await scheduleDesk(d,500)
 return reply({enabled:b.enabled})
}
function depthFresh(f,now){
 return !!f?.polledAt&&Math.abs(now-f.polledAt)<=5000
}
function depthInfo(d,now){
 const a=d.depthResult
 return {enabled:d.depthMode,active:!!a&&now-a.at<15000&&sessionWindow(now)&&!d.ws,
  eq:depthFresh(d,now)&&!d.ws,
  count:a&&now-a.at<5000?a.count:0,error:a?.error}
}
function quoteMillis(x){
 return typeof x==='string'&&x.includes('T')?Date.parse(x):Number(x)
}
// Share a V3 batch across the dashboard and sampler. V2 is display-only.
class StaleQuotes extends Error {}
async function requestQuotes(d,version){
 const token=feedToken(activeCredential(d))
 quoteCount(d,version,true)
 const url='https://api.upstox.com/'+version+'/market-quote/quotes?instrument_key='+encodeURIComponent(deskKeys(d).concat(version==='v3'&&d.depthMode&&d.options?d.options.keys():[]).join(','))
 const r=await brokerFetch('Full quotes',url,{Authorization:'Bearer '+token,Accept:'application/json'})
 if(!r.ok)throw new FeedFailure(version.toUpperCase()+' full quotes HTTP '+r.status)
 const {status,data}=await r.json()
 if((version==='v3'||status)&&status!=='success')throw new FeedFailure('Quote request failed')
 const prices={},now=Date.now()
 for(const q of Object.values(data||{})){
  const key=q?.instrument_token,t=quoteMillis(q?.timestamp)
  if(wire.allKeys.includes(key)&&positive(q.last_price)&&Number.isSafeInteger(t)&&t<=now+1000&&now-t<=5000)
   prices[key]={price:q.last_price,t}
 }
 if(!Object.keys(prices).length)throw new StaleQuotes('No fresh quotes')
 return {prices,data}
}
function fullQuotes(d){
 const now=Date.now()
 if(d.quoteBatch&&now<d.quoteBatch.until)return d.quoteBatch.pending
 const batch={until:Infinity}
 batch.pending=requestQuotes(d,'v3').then(result=>{
  batch.until=Date.now()+3000
  return result
 },e=>{
  batch.until=Date.now()+(e instanceof StaleQuotes?3000:60000)
  throw e
 })
 d.quoteBatch=batch
 return batch.pending
}
async function pollDepth(d){
 const start=Date.now()
 const eq=sessionWindow(start)&&!d.ws&&d.engine&&d.date===day(start)&&d.status.includes('HTTP 403')
 const keys=eq?deskKeys(d):[]
 if(!keys.length){d.depthResult=null;return}
 if(start<d.depthNext){await scheduleDesk(d,d.depthNext-start);return}
 let data
 try{
  data=(await fullQuotes(d)).data
 }catch(e){
  d.depthResult={at:Date.now(),count:0,error:e instanceof FeedFailure||e instanceof StaleQuotes?e.message:'Full quotes unavailable'}
  d.depthNext=d.quoteBatch?.until||Date.now()+60000
  if(d.depthNext-Date.now()<10000)await scheduleDesk(d,3000)
  return
 }
 const now=Date.now(),prices={},ticks=[],options=[],fo=d.options?.keys()||[]
 let count=0
 d.depthSeen??=new Map()
 for(const q of Object.values(data)){
  const key=q?.instrument_token
  if(!keys.includes(key)&&!fo.includes(key))continue
  const i=wire.allKeys.indexOf(key),p=q.last_price,t=quoteMillis(q.timestamp)
  if(!positive(p)||!Number.isSafeInteger(t)||t>now+1000||now-t>5000||day(t)!==day(now))continue
  if(i>=0)prices[key]={price:p,t}
  if(t<=(d.depthSeen.get(key)||0))continue
  if(!sessionWindow(now)||d.ws)continue
  if(i>=0&&i<3){
   if(d.depthMode){ticks.push([i,p,t]);d.depthSeen.set(key,t)}
   continue
  }
  const trade=quoteMillis(q.last_trade_time),buy=q.depth?.buy?.[0],sell=q.depth?.sell?.[0]
  if(!Number.isSafeInteger(trade)||Math.abs(now-trade)>5000||trade>t+1000||
   !positive(buy?.price)||!positive(sell?.price)||sell.price<buy.price||
   ![buy.quantity,sell.quantity].every(x=>Number.isSafeInteger(x)&&x>0)||!positive(q.volume))continue
  if(i<0){options.push([key,p,t,buy.price,sell.price,q.volume,sell.quantity,buy.quantity]);continue}
  if(t<=(d.engine.book.last[i]||0))continue
  count++
  if(!d.depthMode)continue
  d.depthSeen.set(key,t)
   ticks.push([i,p,t,buy.price,sell.price,q.volume,sell.quantity,buy.quantity])
   d.polledAt=Math.max(d.polledAt||0,t)
 }
 d.depthResult={at:now,prices,count}
 d.depthNext=now+3000
 await scheduleDesk(d,3000)
 if(!d.depthMode)return
 if(ticks.length&&ticks.some(([i])=>i>=3)&&!d.ws&&sessionWindow(Date.now())){
  const seq=d.engine.book.sequence
  d.consumeTicks(ticks)
  optionFrame(d,ticks,options,"V3 sampled")
  if(d.engine.book.sequence!==seq||!d.lastPollSave||now-d.lastPollSave>=10000){
   await d.save();d.lastPollSave=now
  }
 }
}
