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
async function openSocket(token){
 if(!token)throw Error('Missing feed secret')
 const auth=await fetch('https://api.upstox.com/v3/feed/market-data-feed/authorize',{redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:AbortSignal.timeout(8000)})
 if(!auth.ok)throw Error('Broker denied access')
 const url=new URL((await auth.json()).data.authorized_redirect_uri)
 if(url.protocol!=='wss:'||!url.hostname.endsWith('.upstox.com'))throw Error('Invalid feed origin')
 url.protocol='https:'
 const res=await fetch(url.href,{headers:{Upgrade:'websocket'},redirect:'error',signal:AbortSignal.timeout(10000)})
 if(!res.webSocket)throw Error('WebSocket unavailable')
 return res.webSocket
}
function subscribe(ws){
 ws.binaryType='arraybuffer'
 ws.accept()
 ws.send(new TextEncoder().encode(JSON.stringify({guid:crypto.randomUUID(),method:'sub',data:{mode:'full',instrumentKeys:wire.keys}})))
}
export class PaperDesk{
 constructor(ctx,env){
  this.ctx=ctx;this.env=env;this.db=dbAdapter(ctx.storage.sql)
  for(const stmt of schema)ctx.storage.sql.exec(stmt)
  this.status='Waiting for scheduled session'
 }
 async fetch(req){
  const path=new URL(req.url).pathname
  if(path==='/wake'){await this.wake();return reply({ok:true})}
  if(path==='/verify'){
   if(req.method!=='POST'||req.headers.get('origin')!==new URL(req.url).origin)return reply({},403)
   if(this.ws)return reply({message:this.meter.last>Date.now()-5000?'V3 connected · recent market frames received':'Socket connected. Waiting for fresh market frames.'})
   try{
    const ws=await openSocket(this.env.UPSTOX_ANALYTICS_TOKEN)
    try{subscribe(ws)}finally{ws.close()}
    return reply({message:'Authorisation and V3 socket passed. Fresh ticks still require an open market.'})
   }catch{return reply({message:'Unable to authorise or open V3. Check the read-only Worker secret and broker permissions.'},502)}
  }
  if(!['/','/state','/control','/session'].includes(path))return reply({},404)
  if(path==='/state'){
   if(sessionWindow(Date.now())&&!this.ws&&!this.busy&&!await this.ctx.storage.getAlarm())await this.ctx.storage.setAlarm(Date.now()+500)
   const state=await this.api('/state')
   if(this.engine&&state.snapshot){
    state.snapshot.health=this.meter.summary()
    state.snapshot.last=this.meter.last
    for(const [i,b] of this.engine.bars)Object.assign(state.snapshot.rows[i],{price:b.p,t:this.engine.book.last[i]})
   }
   if(state.snapshot)delete state.snapshot.bars
   return reply({...state,runner:this.status})
  }
  const headers=new Headers(req.headers)
  headers.set('oai-authenticated-user-id','owner')
  const result=await backend.fetch(new Request(req,{headers}),{DB:this.db})
  if(path==='/control'&&result.ok&&this.engine&&(await this.api('/state')).controls.stop===day(Date.now()))this.engine.book.halt=true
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
  this.engine=engine;this.meter=meter;this.date=date;this.save=sync
  this.receive=event=>{
   const ticks=wire.decode(new Uint8Array(event.data))
   meter.record(ticks)
   for(const tick of ticks){
    engine.blocked=Date.now()-ok>25000
    const e=engine(tick)
    if(e)observe(state,e,model)
   }
  }
  this.finish=()=>learn(day(Date.now()+86400000))
 }
 async wake(){
  if(this.busy)return this.busy
  this.busy=this.run().finally(()=>this.busy=null)
  return this.busy
 }
 alarm(){return this.wake()}
 disconnect(){
  const old=this.ws;this.ws=null
  try{old?.close()}catch{}
 }
 async run(){
  const now=Date.now(),date=day(now)
  if(!sessionWindow(now)){
   this.disconnect()
   if(this.engine&&this.date===date){await this.save();await this.finish()}
   this.engine=null;this.status='Outside session';return
  }
  await this.ctx.storage.setAlarm(now+10000)
  try{
   if(!this.engine||this.date!==date){
    this.disconnect();this.engine=null;await this.init(date)
   }else await this.save()
   if(this.ws&&Date.now()-this.lastFrame>60000)this.disconnect()
   if(!this.ws){
    this.status='Connecting to Upstox'
    const ws=await openSocket(this.env.UPSTOX_ANALYTICS_TOKEN)
    this.ws=ws;this.lastFrame=Date.now()
    ws.addEventListener('message',e=>{
     if(this.ws!==ws||!sessionWindow(Date.now()))return
     this.lastFrame=Date.now()
     try{this.receive(e)}catch{this.disconnect();this.status='V3 decode error'}
    })
    for(const event of ['close','error'])ws.addEventListener(event,()=>{
     if(this.ws===ws){this.ws=null;this.status='Disconnected · retry scheduled'}
    })
    subscribe(ws)
   }
   this.status='V3 socket connected'
  }catch(e){
   this.disconnect();this.status=e.message==='Unresolved prior position'?'Prior paper position unresolved':'Check credentials or storage · retry scheduled'
   await this.ctx.storage.setAlarm(Date.now()+60000)
  }
 }
}
function stub(env){return env.DESK.get(env.DESK.idFromName('owner'))}
export default {
 async fetch(req,env){
  if(new URL(req.url).protocol!=='https:')return reply({},403)
  const password=env.DASHBOARD_PASSWORD
  const invalid=error=>reply({error,fix:'Open Production > Settings > Variables and Secrets. Set DASHBOARD_PASSWORD as a runtime Secret with at least 24 printable ASCII characters without spaces, then deploy.'},503)
  if(typeof password!=='string'||!password)return invalid('DASHBOARD_PASSWORD is missing or empty in the running Worker.')
  if(!/^[!-~]+$/.test(password))return invalid('DASHBOARD_PASSWORD contains whitespace or unsupported characters.')
  if(password.length<24)return invalid('DASHBOARD_PASSWORD is too short.')
  const digest=s=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))
  const actual=await digest(req.headers.get('authorization')||''),expected=await digest('Basic '+btoa('owner:'+password))
  if(!crypto.subtle.timingSafeEqual(actual,expected))return new Response('Authentication required',{status:401,headers:{'www-authenticate':'Basic realm="PulseSuper"','cache-control':'no-store'}})
  if(new URL(req.url).pathname==='/wake')return reply({},404)
  const headers=new Headers(req.headers);headers.delete('authorization')
  return stub(env).fetch(new Request(req,{headers}))
 },
 async scheduled(event,env,ctx){ctx.waitUntil(stub(env).fetch('https://internal.invalid/wake').then(r=>r.text()))}
}
