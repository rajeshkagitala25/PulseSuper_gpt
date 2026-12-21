const {keys,decode}=wire
let running=false
async function api(path,body){
 const r=await fetch('/phone'+path,{method:body?'POST':'GET',cache:'no-store',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
 if(!r.ok)throw Error(r.status===409?'Another session is writing. Stop and refresh.':r.status===401?'Upstox declined the token.':'Cloud request failed ('+r.status+').')
 return r.json()
}
function status(msg){document.getElementById('phoneStatus').textContent=msg}
async function startPhone(){
 if(running)return
 const token=document.getElementById('secret').value.trim()
 document.getElementById('secret').value=''
 if(!token)return status('Enter an Upstox token first.')
 document.getElementById('verify').disabled=true
 running=true
 document.getElementById('connect').disabled=true
 let ws,timer,closed=false
 try{
  const initial=await api('/state')
  const date=initial.today
  if(Date.now()-initial.updated<20000)throw Error('Another session is already running.')
  if(minutes()<540||minutes()>=935||[0,6].includes(ist().getUTCDay()))throw Error('Open on a trading weekday between 09:00 and 15:35 IST.')
  status('Checking model and connecting…')
  const engine=makeEngine(),{book,bars}=engine
  // SHARED_SESSION
  const {uri}=await api('/authorize',{token})
  const meter=new FeedHealth()
  localQuote=()=>{
   const i=+document.getElementById('pick').value,b=bars.get(i)
   if(!b||closed)return false
   put('quote',fmt(b.p)+' · '+clock(book.last[i])+(Date.now()-book.last[i]>5000?' · stale':''))
   return true
  }
  ws=new WebSocket(uri);ws.binaryType='arraybuffer'
  ws.onopen=()=>{
   ws.send(new TextEncoder().encode(JSON.stringify({guid:crypto.randomUUID(),method:'sub',data:{mode:'full',instrumentKeys:keys}})))
   status('Connected on this device. Keep the screen awake and this page visible.')
  }
  ws.onmessage=evt=>{
   if(closed||!(evt.data instanceof ArrayBuffer))return
   try{
    const ticks=decode(new Uint8Array(evt.data))
    meter.record(ticks)
    health(meter.summary())
    for(const tick of ticks){
     engine.blocked=Date.now()-ok>15000||document.hidden
     const e=engine(tick)
     if(e)observe(state,e,model)
    }
    localQuote()
   }catch{ws.close()}
  }
  ws.onclose=()=>{if(!closed){closed=true;clearTimeout(timer);status('Feed closed. Reload and reconnect. Check open positions.');sync().catch(()=>status('Feed closed. Last save unconfirmed.'))}}
  async function loop(){
   if(closed)return
   try{
    health(meter.summary())
    await sync()
    if(date!==day(Date.now())||minutes()>=935){
     closed=true;ws.close();await learn(day(Date.now()+86400000));status('Session ended. Review the journal.');return
    }
    timer=setTimeout(loop,5000)
   }catch(err){closed=true;ws.close();status(err.message+' Feed stopped. Reload before reconnecting.')}
  }
  timer=setTimeout(loop,5000)
 }catch(err){if(ws)ws.close();running=false;document.getElementById('verify').disabled=false;document.getElementById('connect').disabled=false;status(err.message)}
}
document.getElementById('connect').onclick=startPhone
document.getElementById('train').onclick=async()=>{
 if(running)return status('Training runs after the session.')
 try{
  const prior=await api('/state')
  if(Date.now()-prior.updated<20000)throw Error('A session is active.')
  const {progress}=await learn(day(Date.now()+(minutes()>=935?86400000:0)))
  status('Training review: '+progress.days+' days and '+progress.n+' usable outcomes.');refresh()
 }catch(e){status(e.message)}
}
document.getElementById('verify').onclick=async()=>{
 if(running)return
 const field=document.getElementById('secret'),token=field.value.trim()
 field.value=''
 if(!token)return status('Enter your Upstox token first.')
 const verify=document.getElementById('verify'),connect=document.getElementById('connect')
 verify.disabled=connect.disabled=true
 let socket,timer,opened=false,done=false
 const finish=message=>{
  if(done)return
  done=true;clearTimeout(timer)
  if(socket)socket.close()
  verify.disabled=connect.disabled=false
  status(message)
 }
 try{
  status('Checking V3 authorisation…')
  const {uri}=await api('/authorize',{token})
  const meter=new FeedHealth()
  socket=new WebSocket(uri);socket.binaryType='arraybuffer'
  timer=setTimeout(()=>finish(opened?'Authorised and connected. No fresh quote within 20 seconds. Try during trading hours.':'Authorised. WebSocket connection timed out.'),20000)
  socket.onopen=()=>{
   opened=true
   status('Authorised. Checking for fresh V3 quotes…')
   socket.send(new TextEncoder().encode(JSON.stringify({guid:crypto.randomUUID(),method:'sub',data:{mode:'full',instrumentKeys:keys}})))
  }
  socket.onmessage=event=>{
   if(done||!(event.data instanceof ArrayBuffer))return
   try{
    const ticks=decode(new Uint8Array(event.data))
    meter.record(ticks)
    const summary=meter.summary()
    health(summary)
    if(summary.count>=2&&ticks.some(([i,p,t,b,a])=>i>=3&&b>0&&a>=b&&Math.abs(Date.now()-t)<=5000)){
     finish('V3 verified · fresh quotes and bid/ask received. Test closed. Re-enter your token to start paper trading.')
    }
   }catch{finish('Connected, but the V3 frame could not be decoded.')}
  }
  socket.onclose=()=>finish('V3 closed before verification. Check market hours and subscription limits.')
  socket.onerror=()=>finish('Authorised. WebSocket connection failed.')
 }catch(e){finish(e.message)}
}
