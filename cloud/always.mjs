async function scheduleDesk(desk,ms){
 const storage=desk.ctx.storage,at=Date.now()+ms,prior=await storage.getAlarm()
 if(!prior||prior>at||prior<=Date.now())await storage.setAlarm(at)
}
// One Durable Object per installation. The object, not the browser, owns the socket.
function dbAdapter(sql){
 return {prepare(query){
  let args=[]
  return {bind(...v){args=v;return this},first(){return sql.exec(query,...args).toArray()[0]||null},
   all(){return {results:sql.exec(query,...args).toArray()}},
   run(){sql.exec(query,...args).toArray();return {meta:{changes:sql.exec('SELECT changes() AS n').one().n}}}}
 }}
}
function sessionWindow(ms){
 const local=new Date(ms+19800000),minutes=local.getUTCHours()*60+local.getUTCMinutes()
 return local.getUTCDay()%6!==0&&minutes>=540&&minutes<935
}
// Only locally generated messages and allowlisted broker codes reach the dashboard.
class FeedFailure extends Error {}
function safeFailure(e){
 return e instanceof FeedFailure?e.message:'V3 setup failed. Retry verification.'
}
async function brokerFetch(stage,url,headers){
 try{
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),10000)
  try{return await fetch(url,{headers,redirect:'manual',signal:ctrl.signal})}
  finally{clearTimeout(timer)}
 }catch(e){
  throw new FeedFailure(stage+(['AbortError','TimeoutError'].includes(e?.name)?' timed out.':' network request failed.'))
 }
}
function feedToken(raw){
 const token=typeof raw==='string'?raw.trim().replace(/^Bearer\s+/i,'').trim():''
 if(!token)throw new FeedFailure('Missing UPSTOX credential. Check token renewal in Settings.')
 if(!/^[!-~]+$/.test(token)||/["']/.test(token)||token.length>8192)
  throw new FeedFailure('Invalid token format. Paste the raw Analytics Token without quotes or embedded spaces.')
 return token
}
async function openSocket(raw,verifyOnly=false,native=false){
 const token=feedToken(raw)
 const auth=await brokerFetch('V3 authorisation','https://api.upstox.com/v3/feed/market-data-feed/authorize',{Authorization:'Bearer '+token,Accept:'application/json'})
 const json=await auth.json().catch(()=>null)
 if(!auth.ok||json?.status==='error'){
  const code=json?.errors?.[0]?.errorCode??json?.errors?.[0]?.error_code
  const hint=auth.status===401?' Token rejected. Check renewal in Settings or verify the Analytics token.':auth.status===429?' Retry later.':''
  throw new FeedFailure('Upstox authorisation failed · HTTP '+auth.status+(typeof code==='string'&&/^UDAPI[0-9]{1,10}$/.test(code)?' · '+code:'')+'.'+hint)
 }
 let url
 try{url=new URL(json?.data?.authorized_redirect_uri||json?.data?.authorizedRedirectUri)}
 catch{throw new FeedFailure('V3 authorisation returned no usable socket address.')}
 if(url.protocol!=='wss:'||!url.hostname.endsWith('.upstox.com')||url.username||url.password||url.port||url.hash)
  throw new FeedFailure('V3 socket address failed origin validation.')
 if(verifyOnly)return
 return native?nativeUpgrade(url.href):upgradeSigned(url)
}
// Constructor sockets open automatically. Only fetch-upgraded sockets need accept().
const nativeSockets=new WeakSet()
function acceptFeed(ws){
 ws.binaryType='arraybuffer'
 if(!nativeSockets.has(ws))ws.accept()
}
function nativeUpgrade(address){
 return new Promise((resolve,reject)=>{
  let ws,done=false
  const timer=setTimeout(()=>finish('timed out'),8000)
  function finish(reason){
   if(done)return
   done=true;clearTimeout(timer)
   if(reason){
    try{ws?.close()}catch{}
    reject(new FeedFailure('Native V3 handshake '+reason+'.'))
   }else{
    nativeSockets.add(ws)
    resolve(ws)
   }
  }
  try{
   ws=new WebSocket(address)
   ws.binaryType='arraybuffer'
   ws.addEventListener('open',()=>{if(done){try{ws.close()}catch{}}else finish()},{once:true})
   ws.addEventListener('error',()=>finish('failed'),{once:true})
   ws.addEventListener('close',()=>finish('closed early'),{once:true})
  }catch{finish('unavailable')}
 })
}
const feedHeaders={Upgrade:'websocket','User-Agent':'PulseSuper/20 (paper market data)'}
function socketFailure(res,stage,code){
 const detail=typeof code==='string'&&/^UDAPI[0-9]{1,10}$/.test(code)?' · '+code:''
 const id=res.headers?.get('x-request-id')||res.headers?.get('cf-ray')
 const trace=typeof id==='string'&&/^[a-f0-9-]{12,64}(-[A-Z]{3})?$/i.test(id)?' · ref '+id:''
 const failure=new FeedFailure(stage+' · HTTP '+res.status+detail+trace+(res.headers?.get('cf-mitigated')==='challenge'?' · challenge response':''))
 failure.http=res.status
 return failure
}
async function upgradeSigned(url){
 if(!['https:','wss:'].includes(url.protocol)||!url.hostname.endsWith('.upstox.com')||url.username||url.password||url.port||url.hash)
  throw new FeedFailure('V3 socket address failed origin validation.')
 url.protocol='https:'
 const res=await brokerFetch('V3 WebSocket upgrade',url.href,{...feedHeaders})
 if(res.webSocket)return res.webSocket
 const j=res.headers?.get('content-type')?.includes('application/json')?await res.json().catch(()=>null):null
 throw socketFailure(res,'Authorised. V3 WebSocket upgrade failed',j?.errors?.[0]?.errorCode??j?.errors?.[0]?.error_code)
}
// Redirect flow. Bearer is confined to the API origin, signed address used once.
async function redirectSocket(raw){
 const r=await brokerFetch('V3 stream','https://api.upstox.com/v3/feed/market-data-feed',
  {...feedHeaders,Authorization:'Bearer '+feedToken(raw)})
 if(r.webSocket)return r.webSocket
 if(![301,302,303,307,308].includes(r.status))throw socketFailure(r,'V3 stream request failed')
 let url
 try{url=new URL(r.headers.get('location'))}catch{throw new FeedFailure('Invalid V3 stream redirect.')}
 return upgradeSigned(url)
}
async function connectV3(desk){
 const token=activeCredential(desk)
 const attempt=async(route,open)=>{
  const start=Date.now()
  desk.handshakes=(desk.handshakes||[]).filter(t=>t>start-60000)
  desk.handshakes.push(start)
  try{
   const ws=await open()
   desk.route=route
   return ws
  }catch(e){
   desk.lastRefusal={at:Date.now(),route,reason:safeFailure(e)}
   throw e
  }
 }
 const native=()=>attempt('Native WSS',()=>openSocket(token,false,true))
 const redirect=()=>attempt('Redirect',()=>redirectSocket(token))
 const supported=typeof WebSocketPair==='function'&&typeof WebSocket==='function'
 if(desk.preferNative&&supported){
  try{return await native()}
  catch(e){
   desk.preferNative=false
   desk.nativeAfter=Date.now()+300000
   if(!safeFailure(e).startsWith('Native V3'))throw e
  }
 }
 if(desk.preferRedirect){
  try{return await redirect()}
  catch(e){
   desk.preferRedirect=false
   if(e.http!==403)throw e
   desk.nextRedirect=Date.now()+300000
  }
 }
 try{return await attempt('Signed upgrade',()=>openSocket(token))}
 catch(e){
  if(e.http!==403||Date.now()<desk.nextRedirect)throw e
  desk.nextRedirect=Date.now()+300000
  try{
   const ws=await redirect()
   desk.preferRedirect=true
   return ws
  }catch(second){
   const reason=e.message+' · Alternate route: '+safeFailure(second)
   if(second.http!==403||!supported||Date.now()<desk.nativeAfter)throw new FeedFailure(reason)
   // The two fetch paths were refused. Obtain a NEW single-use URL for WSS.
   desk.nativeAfter=Date.now()+300000
   try{
    const ws=await native()
    desk.preferNative=true
    return ws
   }catch(third){throw new FeedFailure(reason+' · '+safeFailure(third))}
  }
 }
}
function streamInfo(d){
 const now=Date.now()
 return {route:d.ws?d.route:null,attempts:(d.handshakes||[]).filter(t=>t>now-60000).length,
  ...(d.ws?d.health:new StreamHealth()).view(now),lastFailure:d.lastRefusal||null}
}
// Subscribe to retired instruments only while an earlier paper position needs a bid.
function deskKeys(d){
 const held=new Set((d.engine?.book.open||[]).map(o=>names[o.i]))
 for(const b of d.lab?.states.Equity?.books||[])for(const o of b.open)held.add(o.key)
 return wire.allKeys.filter((k,i)=>i<wire.keys.length||held.has(names[i])||held.has(k))
}
function subscribe(ws,instrumentKeys=wire.keys,mode='full'){
 try{
  acceptFeed(ws)
 }catch{throw new FeedFailure('Authorised. Worker could not accept the V3 socket.')}
 try{
  ws.send(new TextEncoder().encode(JSON.stringify({guid:crypto.randomUUID(),method:'sub',data:{mode,instrumentKeys}})))
 }catch{throw new FeedFailure('V3 connected. Could not send the subscription.')}
}
// One equity subscription per desk.
async function feedChannel(desk){
 if(!desk.upstream){
  const pending=connectV3(desk).then(ws=>{
   const clients=new Set()
   const end=e=>{
    if(desk.upstream===pending)desk.upstream=null
    for(const ch of [...clients])ch.terminate(e)
    try{ws.close()}catch{}
   }
   try{
    acceptFeed(ws)
    ws.addEventListener('close',end)
    ws.addEventListener('error',end)
    ws.addEventListener('message',e=>{
     for(const ch of clients)ch.message?.(e)
    })
   }catch{end();throw new FeedFailure('Worker could not accept the V3 socket.')}
   return {clients,ws,end}
  }).catch(e=>{if(desk.upstream===pending)desk.upstream=null;throw e})
  desk.upstream=pending
 }
 const pending=desk.upstream
 const {ws,clients,end}=await pending
 if(desk.upstream!==pending)throw new FeedFailure('V3 connection ended before subscription.')
 let keys
 const ch={
  addEventListener(type,fn){if(type==='message')ch.message=fn;else if(type==='close')ch.closed=fn},
  terminate(e){if(clients.delete(ch))ch.closed?.(e||{})},
  syncOptions(list){
   const next=deskKeys(desk).concat(list)
   for(const [method,instrumentKeys] of [['unsub',keys.filter(k=>!next.includes(k))],['sub',next.filter(k=>!keys.includes(k))]]){
    if(instrumentKeys.length)ws.send(new TextEncoder().encode(JSON.stringify({guid:crypto.randomUUID(),method,data:{mode:'full',instrumentKeys}})))
   }
   keys=next
  },
  start(list){
   keys=list
   try{ws.send(new TextEncoder().encode(JSON.stringify({guid:crypto.randomUUID(),method:'sub',data:{mode:'full',instrumentKeys:list}})))}
   catch{end();throw new FeedFailure('V3 connected. Could not send the subscription.')}
  },
  close(){
   if(!clients.delete(ch))return
   if(!clients.size)return end()
   if(keys)try{ws.send(new TextEncoder().encode(JSON.stringify({guid:crypto.randomUUID(),method:'unsub',data:{mode:'full',instrumentKeys:keys}})))}catch{end()}
  }
 }
 clients.add(ch)
 return ch
}
// Read-only snapshots are returned separately and never enter the decision engine.
function quoteCount(d,kind,record=false){
 const now=Date.now()
 d.usage??={}
 const list=d.usage[kind]=(d.usage[kind]||[]).filter(t=>t>now-60000)
 if(record)list.push(now)
 return list.length
}
function quoteUsage(d){return {v2:quoteCount(d,'v2'),v3:quoteCount(d,'v3')}}
async function snapshots(d,now){
 if(!sessionWindow(now)||d.ws&&now-Math.max(d.connectedAt,d.health.tick||0)<10000)return null
 if(d.snapshotPending)return d.snapshotPending
 if(now<d.snapshotRetry)return d.backup
 d.snapshotRetry=now+10000
 d.snapshotPending=(async()=>{
  try{
   const {prices}=await fullQuotes(d)
   return {prices,source:'V3'}
  }catch{
   if(Date.now()<d.v2Retry)return {error:'Backup quotes cooling down'}
   try{
    const {prices}=await requestQuotes(d,'v2')
    return {prices,source:'V2'}
   }catch{
    d.v2Retry=Date.now()+60000
    return {error:'Backup quotes unavailable'}
   }
  }
 })()
 try{
  d.backup=await d.snapshotPending
  if(d.backup.error&&d.v2Retry>Date.now())d.snapshotRetry=Math.min(d.v2Retry,d.quoteBatch?.until||d.v2Retry)
  return d.ws&&d.health.view(Date.now()).tickFresh?null:d.backup
 }finally{d.snapshotPending=null}
}
export class PaperDesk{
 constructor(ctx,env){
  this.ctx=ctx;this.env=env;this.db=dbAdapter(ctx.storage.sql)
  for(const stmt of schema)ctx.storage.sql.exec(stmt)
  this.notifierReady=restoreNotifier(this).catch(()=>{this.authFault=true})
  ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS depth_mode (id INTEGER PRIMARY KEY,enabled INTEGER)')
  this.depthMode=depthEnabled(this)
  this.capped=ctx.storage.sql.exec("SELECT value FROM controls WHERE name='limits'").toArray()[0]?.value==='capped'
  initOrderAudit(ctx.storage.sql)
  guarded(this,()=>auditInit(this))
  try{this.lab=new DecisionLab(ctx.storage.sql)}catch{this.labFault='Cannot restore paper challenger ledgers'}
  try{this.options=new OptionDesk(ctx.storage.sql);this.options.clock(Date.now())}
  catch{this.optionFault='Options paused · cannot restore ledger'}
  this.applyLimits(this.capped)
  this.status='Waiting for scheduled session'
 }
 applyLimits(capped){
  this.capped=capped
  this.engine?.book.setLimits(capped)
 }
 async verifyBroker(){
  await this.notifierReady
  // Separate Response bodies for concurrent owner clicks and the cron preflight.
  if(!this.checking)this.checking=this.verifyOnce().then(async r=>({body:await r.json(),status:r.status})).finally(()=>{this.checking=null})
  const {body,status}=await this.checking
  return reply(body,status)
 }
 async verifyOnce(){
   try{
    if(this.ws){

     await openSocket(activeCredential(this),true)
     return reply({message:this.health.view(Date.now()).depthFresh?'Authorisation passed · recent V3 quotes received':'Authorisation passed · waiting for fresh V3 quotes.'})
    }
    if(sessionWindow(Date.now())){
     await this.wake()
     if(!this.ws&&this.depthResult?.count&&Date.now()-this.depthResult.at<=5000){
      return reply({message:'Stream unavailable · '+this.depthResult.count+' fresh V3 books · '+(this.depthMode?'sampled paper mode':'display only')})
     }
     if(!this.ws)return reply({message:this.status},502)
     return reply({message:'V3 reconnected · waiting for fresh quotes.'})
    }
    if(this.busy)await this.busy
    if(this.ws||this.upstream||sessionWindow(Date.now()))return reply({message:'Session starting. Check runner status.'},409)
    this.probe=connectV3(this)
    let ws
    try{ws=await this.probe;subscribe(ws,[wire.keys[0]])}finally{this.probe=null;try{ws?.close()}catch{}}
    return reply({message:'Authorisation and V3 socket passed via '+this.route+'. Fresh ticks still require an open market.'})
   }catch(e){return reply({message:safeFailure(e)},502)}
 }
 async morningCheck(){
  const id='preflight/'+day(Date.now())
  if(this.ctx.storage.sql.exec('SELECT id FROM audit WHERE id=?',id).toArray().length)return
  const res=await this.verifyBroker()
  const {message}=await res.json()
  audit(this,'System','Broker check',{reason:(res.ok?'':'Failed · ')+message},'',2,id)
 }
 async fetch(req){
  const path=new URL(req.url).pathname
  await this.notifierReady
  if(path===notifierPath||path==='/upstox/setup')return notifierRoute(this,req)
  if(path==='/depth-mode')return depthControl(this,req)
  if(path==='/quotes')return dashboardSocket(this,req)
  if(path==='/slack/commands')return slackCommand(this,req)
  if(path==='/slack/test'){
   if(req.method!=='POST'||req.headers.get('origin')!==new URL(req.url).origin||req.headers.get('content-type')!=='application/json')return reply({},403)
   const {issue}=slackConfig(this.env)
   if(issue)return reply({message:issue,diagnostics:slackDiagnostics(this,req)},409)
   const id='test/'+Math.floor(Date.now()/60000)
   audit(this,'System','Test',{reason:'Private paper alerts enabled'},'',1,id)
   const row=this.ctx.storage.sql.exec('SELECT delivery FROM audit WHERE id=?',id).toArray()[0]
   return reply({message:'Test '+(row?.delivery||'unavailable')+' · One per minute. Search Test to check delivery.'})
  }
  if(path==='/trade-audit'&&req.method==='GET'){
   const date=new URL(req.url).searchParams.get('day')??day(Date.now())
   const t=Date.parse(date+'T00:00:00+05:30')
   if(!Number.isFinite(t)||day(t)!==date||date>day(Date.now()))return reply({error:'Invalid day'},400)
   return reply(auditTrades(this,date))
  }
  if(path==='/audit'&&req.method==='GET')return auditPage(this,new URL(req.url),req)
  if(path==='/wake'){
   if(new URL(req.url).searchParams.has('preflight')){await requestApproval(this,true);await this.morningCheck()}
   else await this.wake()
   backfillOrders(this)
   return reply({ok:true})
  }
  if(path==='/verify'){
   if(req.method!=='POST'||req.headers.get('origin')!==new URL(req.url).origin)return reply({},403)
   return this.verifyBroker()
  }
  if(!['/','/state','/control','/session'].includes(path))return reply({},404)
  if(path==='/state'){
   if(sessionWindow(Date.now())&&!this.ws&&!this.busy&&!await this.ctx.storage.getAlarm())await this.ctx.storage.setAlarm(Date.now()+500)
   const state=await this.api('/state')
   if(this.engine&&state.snapshot&&state.day===this.date){
    state.snapshot.book=this.engine.book
    state.snapshot.health=this.meter.summary()
    state.snapshot.last=this.meter.last||state.snapshot.last
    for(const [i,b] of this.engine.bars)if(state.snapshot.rows[i])Object.assign(state.snapshot.rows[i],{price:b.p,t:b.priceTime??this.engine.book.last[i]})
   }
   if(state.snapshot)delete state.snapshot.bars
   const lab=labRun(this,l=>l.view().map(s=>{
    const a=state.snapshot?.book
    return {...s,control:a&&s.date===state.day?labControl(s.segment,a):null}
   }))
   const depth=depthInfo(this,Date.now())
   const sampled=depth.active&&Date.now()-this.depthResult.at<=5000&&Object.keys(this.depthResult.prices||{}).length
   return reply({...state,options:this.options?.view(Date.now()),optionFault:this.optionFault,depth,notifier:notifierState(this),backup:sampled?{prices:this.depthResult.prices,sampled:true,source:"V3"}:await snapshots(this,Date.now()),build:dashboardBuild,runner:this.status,usage:quoteUsage(this),stream:streamInfo(this),lab:{fault:this.labFault,segments:lab}})
  }
  const headers=new Headers(req.headers)
  headers.set('oai-authenticated-user-id','owner')
  const control=path==='/control'?await req.clone().json().catch(()=>null):null
  const result=await backend.fetch(new Request(req,{headers}),{DB:this.db})
  if(path==='/control'&&result.ok){
   const {controls}=await this.api('/state')
   if(control)audit(this,'System','Control',{reason:control.name+' '+control.value,agent:'Owner'})
   this.applyLimits(controls.limits==='capped')
   if(controls.stop===day(Date.now())){
    if(this.engine)this.engine.book.userStop=this.engine.book.halt=true
    if(this.options)this.options.b.queue=[]
    labRun(this,l=>l.pause('Equity','Owner stop',Date.now()))
   }
  }
  if(path==='/session'&&result.ok&&this.options){
   const record=await result.json()
   if(record){
    record.tradeAudit=auditTrades(this,record.day)
    const saved=this.ctx.storage.sql.exec('SELECT payload FROM index_books WHERE date=?',record.day).toArray()[0]
    if(record.day===this.options.b.date)record.options=this.options.view(Date.now(),true)
    else if(saved)record.options=JSON.parse(saved.payload)
   }
   return reply(record)
  }
  return result
 }
 async api(path,body){
  const res=await backend.fetch(new Request('https://internal.invalid'+path,{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined}),{DB:this.db})
  if(!res.ok)throw Error('Storage error')
  return res.json()
 }
 async init(date){
  const api=this.api.bind(this)
  // LEARN
  const engine=makeEngine(),{book,bars}=engine,meter=new FeedHealth()
  const {model,progress}=await learn(date)
  // SESSION
  this.lastEvent=saved?.book?.sequence||0
  this.engine=engine;this.meter=meter;this.date=date;this.save=sync
  this.receive=event=>{
   const universe=wire.allKeys.concat(this.options?.keys()||[])
   const all=wire.decode(new Uint8Array(event.data),universe)
   const ticks=all.filter(([i])=>i<wire.allKeys.length)
   if(ticks.length){
    this.consumeTicks(ticks)
    this.health.record(ticks,Date.now())
   }
   const depth=all.filter(([i])=>i>=wire.allKeys.length).map(([i,...q])=>[universe[i],...q])
   optionFrame(this,ticks,depth,'V3 stream')
  }
  this.consumeTicks=ticks=>{
   meter.record(ticks)
   engine.blocked=Date.now()-ok>25000
   const reviews=new Map()
   const sequence=book.sequence
   engine.frame(ticks,e=>{
    if(e.reviewSignal)reviews.set(e.i,e.reviewSignal)

    if(e&&(e.signal||e.transitions.length||book.sequence!==this.lastEvent))guarded(this,()=>{
     const missed=book.sequence-this.lastEvent>e.transitions.length
     equityEvents(this,missed?{...e,transitions:book.events.filter(x=>x.seq>this.lastEvent).reverse()}:e)
    })
    observe(state,e,model)
   })
   // Keep the control book durable between routine bar checkpoints.
   if(sequence!==book.sequence&&book.events.some(e=>e.seq>sequence&&['Opened','Trailing','Partial exit','Closed'].includes(e.action))){
    this.ctx.storage.sql.exec("UPDATE sessions SET snapshot=json_set(snapshot,'$.book',json(?)) WHERE day=?",JSON.stringify(book),date)
    saveOrders(this.ctx.storage.sql,'A',[...book.open,...book.log])
   }
   const now=Date.now()
   const rows=ticks.filter(([i,p,t,bid,ask,v,aq,bq])=>i>=3&&positive(p)&&positive(bid)&&positive(bq)&&!(ask>0&&ask<bid)&&Math.abs(now-t)<=5000)
    .map(([i,p,t,bid,ask,volume,askQty,bidQty])=>({key:names[i],name:names[i],t,bid,ask,bidQty,askQty,mult:1,
     exitOnly:!(positive(askQty)&&positive(ask)&&Number.isFinite(volume)&&volume>=0),
     group:[4,5,9,12,14].includes(i)?'Banks':[6,7].includes(i)?'IT':[13,15].includes(i)?'Index':names[i],
     a:bars.get(i)?.a,signal:reviews.get(i)}))
   this.depthBySymbol??={}
   for(const q of rows)if(!q.exitOnly&&q.t>(this.depthBySymbol[q.key]||0)){
    this.depthBySymbol[q.key]=q.t
    this.lastDepth=Math.max(this.lastDepth||0,q.t)
   }
   labRun(this,l=>l.frame('Equity',rows,{capped:this.capped,blocked:engine.blocked||book.manual||book.open.some(o=>o.carried),stop:book.userStop},now))
   publishQuotes(this,ticks)
  }
  this.finish=()=>learn(day(Date.now()+86400000))
 }
 async wake(){
  await this.notifierReady
  if(this.probe)await this.probe.catch(()=>{})
  if(this.busy)return this.busy
  labRun(this,l=>l.clock(Date.now()))
  this.busy=this.run().then(async()=>{
   try{await pollDepth(this)}catch{
    this.depthResult={at:Date.now(),count:0,error:'Depth processing interrupted'}
    await scheduleDesk(this,5000)
   }
   heartbeat(this)

  }).finally(()=>this.busy=null)
  return this.busy
 }
 alarm(){return this.wake()}
 disconnect(){
  labRun(this,l=>l.disconnect('Equity'))
  if(this.options)this.options.b.queue=[]
  const old=this.ws;this.ws=null
  try{old?.close()}catch{}
 }
 async run(){
  const now=Date.now(),date=day(now)
  if(this.options&&!this.optionFault)try{
   this.options.clock(now)
   if(this.options.b.open.length)this.options.save()
  }catch{this.optionFault='Options paused · cannot save ledger'}
  if(!sessionWindow(now)){
   this.disconnect()
   if(this.engine&&this.date===date){await this.save();await this.finish()}
   if(this.engine)heartbeat(this)
   this.engine=null;this.status='Outside session';return
  }
  await this.ctx.storage.setAlarm(now+10000)
  try{
   if(!this.engine||this.date!==date){
    this.disconnect();this.engine=null;await this.init(date)
   }else if(!(now<this.streamRetry&&now-this.lastPollSave<10000)){await this.save();this.lastPollSave=now}
   const local=new Date(now+19800000),minute=local.getUTCHours()*60+local.getUTCMinutes()
   const held=this.engine.book.open.map(o=>names[o.i]).concat(this.lab?.states.Equity?.books.flatMap(b=>b.open.map(o=>o.key))||[])
   const silent=held.some(key=>now-Math.max(this.connectedAt||0,this.depthBySymbol?.[key]||0)>60000)
   const stalled=minute>=556&&(silent||now-Math.max(this.connectedAt||0,this.lastDepth||0)>60000)
   if(this.ws&&(now-this.lastFrame>60000||stalled))this.disconnect()
   if(!this.ws){
    if(now<this.streamRetry)return
    this.status='Connecting to Upstox'
    const ws=await feedChannel(this)
    this.ws=ws;this.health=new StreamHealth();this.snapshotRetry=0;this.connectedAt=this.lastFrame=Date.now()
    ws.addEventListener('message',e=>{
     if(this.ws!==ws||!sessionWindow(Date.now()))return
     this.lastFrame=Date.now()
     try{this.receive(e)}catch{this.disconnect();this.status='V3 decode error'}
    })
    for(const event of ['close','error'])ws.addEventListener(event,()=>{
     if(this.ws===ws){if(this.options)this.options.b.queue=[];labRun(this,l=>l.disconnect('Equity'));this.ws=null;this.status='Disconnected · retry scheduled';heartbeat(this)}
    })
    ws.start(deskKeys(this))
    ws.syncOptions(this.options?.keys()||[])
   }
   this.streamRetry=0;this.polledAt=0
   this.status='V3 socket connected'
  }catch(e){
   this.disconnect();this.status=e instanceof FeedFailure?safeFailure(e)+' Retry scheduled.':e.message==='Unresolved prior position'?'Prior paper position unresolved':'Check credentials or storage · retry scheduled'
   if(this.status.includes('HTTP 403'))this.streamRetry=Date.now()+60000
   await this.ctx.storage.setAlarm(Date.now()+60000)
  }
 }
}
const dashboardBuild=html.match(/id=uiBuild data-build="([a-z0-9-]+)"/)[1]
function stub(env){return env.DESK.get(env.DESK.idFromName('owner'))}
export default {
 async fetch(req,env){
  if(new URL(req.url).protocol!=='https:')return reply({},403)
  if(new URL(req.url).pathname==='/slack/commands'){
   if(!slackReady(env)||req.method!=='POST'||!req.headers.has('x-slack-signature'))return reply({},403)
   return stub(env).fetch(req)
  }
  const password=env.DASHBOARD_PASSWORD
  const invalid=error=>reply({error,fix:'Open Production > Settings > Variables and Secrets. Set DASHBOARD_PASSWORD as a runtime Secret with at least 24 printable ASCII characters without spaces, then deploy.'},503)
  if(typeof password!=='string'||!password)return invalid('DASHBOARD_PASSWORD is missing or empty in the running Worker.')
  if(!/^[!-~]+$/.test(password))return invalid('DASHBOARD_PASSWORD contains whitespace or unsupported characters.')
  if(password.length<24)return invalid('DASHBOARD_PASSWORD is too short.')
  const digest=s=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))
  if(new URL(req.url).pathname===notifierPath)return req.method==='POST'?stub(env).fetch(req):reply({},405)
  const actual=await digest(req.headers.get('authorization')||''),expected=await digest('Basic '+btoa('owner:'+password))
  if(!crypto.subtle.timingSafeEqual(actual,expected))return new Response('Authentication required',{status:401,headers:{'x-pulsesuper-build':dashboardBuild,'www-authenticate':'Basic realm="PulseSuper"','cache-control':'no-store'}})
  const path=new URL(req.url).pathname
  // Serve the bundled UI after owner authentication, independent of the running trading object.
  if(path==='/'&&req.method==='GET'){
   const page=await backend.fetch(new Request(req.url),{})
   page.headers.set('x-pulsesuper-build',dashboardBuild)
   return page
  }
  if(path==='/wake')return reply({},404)
  const headers=new Headers(req.headers);headers.delete('authorization')
  headers.set('x-pulse-bindings',slackPresence(env))
  const response=await stub(env).fetch(new Request(req,{headers}))
  if(path!=='/state')return response
  const state=new Response(response.body,response)
  state.headers.set('x-pulsesuper-build',dashboardBuild)
  return state
 },
 async scheduled(event,env,ctx){ctx.waitUntil(stub(env).fetch('https://internal.invalid/wake'+(event.cron==='20 3 * * 1-5'?'?preflight':'')).then(r=>r.text()))}
}
