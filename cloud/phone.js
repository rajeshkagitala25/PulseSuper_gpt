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
 if(!token)return status('Enter an Analytics Token first.')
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
  ws=new WebSocket(uri);ws.binaryType='arraybuffer'
  ws.onopen=()=>{
   ws.send(new TextEncoder().encode(JSON.stringify({guid:crypto.randomUUID(),method:'sub',data:{mode:'full',instrumentKeys:keys}})))
   status('Connected on this device. Keep the screen awake and this page visible.')
  }
  ws.onmessage=evt=>{
   if(closed||!(evt.data instanceof ArrayBuffer))return
   try{
    for(const tick of decode(new Uint8Array(evt.data))){
     engine.blocked=Date.now()-ok>15000||document.hidden
     const e=engine(tick)
     if(e)observe(state,e,model)
    }
   }catch{ws.close()}
  }
  ws.onclose=()=>{if(!closed){closed=true;clearTimeout(timer);status('Feed closed. Reload and reconnect. Check open positions.');sync().catch(()=>status('Feed closed. Last save unconfirmed.'))}}
  async function loop(){
   if(closed)return
   try{
    await sync()
    if(date!==day(Date.now())||minutes()>=935){
     closed=true;ws.close();await learn(day(Date.now()+86400000));status('Session ended. Review the journal.');return
    }
    timer=setTimeout(loop,5000)
   }catch(err){closed=true;ws.close();status(err.message+' Feed stopped. Reload before reconnecting.')}
  }
  timer=setTimeout(loop,5000)
 }catch(err){if(ws)ws.close();running=false;document.getElementById('connect').disabled=false;status(err.message)}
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
