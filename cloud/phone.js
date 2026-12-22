const {keys,decode}=wire
let running=false
const button=id=>document.getElementById(id)
function status(msg){button('phoneStatus').textContent=msg}
async function request(path,body,signal){
 const r=await fetch('/phone'+path,{method:body?'POST':'GET',cache:'no-store',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:signal||AbortSignal.timeout(16000)})
 if(r.redirected||r.headers.get('content-type')?.includes('text/html'))throw Error('Session expired. Refresh and sign in again.')
 if(!r.ok){
  const e=await r.json().catch(()=>({}))
  if(e.stage==='authorisation'&&e.broker)throw Error('Upstox authorisation returned '+e.broker+' '+(e.code||'')+'. Check the token and feed access.')
  if(e.stage)throw Error('Failed at '+e.stage+(e.broker?' ('+e.broker+')':'')+'.')
  throw Error(r.status===409?'Another session is writing. Refresh.':path+' failed ('+r.status+').')
 }
 return r
}
async function api(path,body){return (await request(path,body)).json()}

// A fresh grant is required for every new socket. Do not reuse an upgrade URL.
async function transport(token,relay,receive){
 const abort=new AbortController()
 let ws,timeout,ended=false
 const name=relay?'Server relay':'Direct V3'
 return new Promise((resolve,reject)=>{
  function finish(error){
   if(ended)return
   ended=true;clearTimeout(timeout);abort.abort()
   if(ws)ws.close()
   if(error)reject(error);else resolve()
  }
  function watchdog(){clearTimeout(timeout);timeout=setTimeout(()=>finish(Error(name+' received no fresh prices for 20 seconds.')),20000)}
  function deliver(ticks){
   if(ended)return
   try{
    const result=receive(ticks,name)
    if(result==='done')finish()
    else if(result)watchdog()
   }catch{finish(Error('Unexpected market data format.'))}
  }
  watchdog()
  ;(async()=>{
   status(name+' · requesting authorisation…')
   if(!relay){
    const {uri}=await api('/authorize',{token})
    if(ended)return
    ws=new WebSocket(uri);ws.binaryType='arraybuffer'
    ws.onopen=()=>{
     status('V3 authorised · waiting for fresh quotes…')
     ws.send(new TextEncoder().encode(JSON.stringify({guid:crypto.randomUUID(),method:'sub',data:{mode:'full',instrumentKeys:keys}})))
    }
    ws.onmessage=evt=>{
     if(!(evt.data instanceof ArrayBuffer))return
     try{deliver(decode(new Uint8Array(evt.data)))}catch{finish(Error('V3 decode failed.'))}
    }
    ws.onerror=()=>finish(Error('Browser WebSocket failed.'))
    ws.onclose=()=>finish(Error('Broker socket closed.'))
    return
   }
   const response=await request('/relay',{token},abort.signal)
   status('Relay authorised · waiting for fresh quotes…')
   const reader=response.body.getReader(),decoder=new TextDecoder()
   let buffer=''
   while(!ended){
    const {value,done}=await reader.read()
    if(done)break
    buffer+=decoder.decode(value,{stream:true})
    const lines=buffer.split('\n');buffer=lines.pop()
    for(const line of lines)if(line)deliver(JSON.parse(line))
   }
   if(!ended)finish(Error('Relay stream ended.'))
  })().catch(finish)
 })
}
async function startPhone(verifyOnly=false){
 if(running)return
 const token=button('secret').value.trim().replace(/^Bearer\s+/i,'')
 button('secret').value=''
 if(!token)return status('Enter an Upstox token first.')
 running=true;button('verify').disabled=button('connect').disabled=true
 let timer,pending,failed,accepted=false,active=false,verified=false
 try{
  const meter=new FeedHealth()
  let handle=()=>{},save=async()=>{}
  if(!verifyOnly){
   const initial=await api('/state')
   const date=initial.today
   if(initial.snapshot?.last&&Date.now()-initial.updated<20000)throw Error('Recent session detected. Close the other tab and retry in 20 seconds.')
   if(minutes()<540||minutes()>=935||[0,6].includes(ist().getUTCDay()))throw Error('Open on a trading weekday between 09:00 and 15:35 IST.')
   status('Loading paper account…')
   const engine=makeEngine(),{book,bars}=engine
   // SHARED_SESSION
   save=async()=>{await sync();refresh()}
   localQuote=()=>{
    const i=+button('pick').value,b=bars.get(i)
    if(!b)return false
    put('quote',fmt(b.p)+' · '+clock(book.last[i])+(Date.now()-book.last[i]>5000?' · stale':''))
    return true
   }
   handle=ticks=>{
    for(const tick of ticks){
     engine.blocked=Date.now()-ok>15000||document.hidden
     const e=engine(tick)
     if(e){accepted=true;observe(state,e,model)}
    }
    localQuote()
   }
  }
  function checkpoint(){
   if(pending||!accepted||failed)return
   pending=save().catch(err=>{failed=err}).finally(()=>{pending=null})
  }
  function receive(ticks,name){
   if(failed||(!verifyOnly&&minutes()>=935))return 'done'
   meter.record(ticks);health(meter.summary())
   const fresh=ticks.filter(t=>Math.abs(Date.now()-t[2])<=5000&&t[1]>0)
   if(!fresh.length)return false
   if(verifyOnly){
    if(meter.summary().count>=2&&fresh.some(([i,p,t,b,a])=>i>=3&&b>0&&a>=b)){
     verified=true;status(name+' verified · fresh quotes and bid/ask received. Re-enter token to trade.');return 'done'
    }
    return false
   }
   handle(fresh)
   if(!accepted)return false
   if(!active){
    active=true;checkpoint()
    if(!timer)timer=setInterval(checkpoint,5000)
    status(name+' · receiving quotes. Keep this tab visible.')
   }
   return true
  }
  for(const relay of [false,true]){
   try{await transport(token,relay,receive);break}
   catch(err){
    if(failed||relay||/Upstox authorisation returned|Session expired/.test(err.message))throw failed||err
    active=false;status(err.message+' Trying server relay…')
   }
  }
  if(failed)throw failed
  if(verifyOnly&&!verified)throw Error('No fresh bid and ask verified.')
  if(!verifyOnly){
   clearInterval(timer)
   if(pending)await pending
   if(accepted)await save()
   await learn(day(Date.now()+86400000))
   status('Session ended. Review the journal.')
  }
 }catch(err){status('Connection stopped. '+err.message+' Check open paper positions.')}
 finally{
  clearInterval(timer);localQuote=null
  if(pending)await pending
  running=false;button('verify').disabled=button('connect').disabled=false
 }
}
button('connect').onclick=()=>startPhone(false)
button('verify').onclick=()=>startPhone(true)
document.getElementById('train').onclick=async()=>{
 if(running)return status('Training runs after the session.')
 try{
  const prior=await api('/state')
  if(Date.now()-prior.updated<20000)throw Error('A session is active.')
  const {progress}=await learn(day(Date.now()+(minutes()>=935?86400000:0)))
  status('Training review: '+progress.days+' days and '+progress.n+' usable outcomes.');refresh()
 }catch(e){status(e.message)}
}
