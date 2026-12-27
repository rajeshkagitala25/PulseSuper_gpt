// Paint prices without rebuilding the full dashboard on every broker frame.
const livePrices=new Map()
let screenSocket,screenRetry,screenFrame,lastReply=0,lastQuote=0,backoff=1000
const quoteFormat=new Intl.NumberFormat('en-IN',{maximumFractionDigits:2})
const quoteClock=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit'})
function screenPaint(){
 screenFrame=null
 const now=Date.now()
 const set=(el,text)=>{if(el&&el.textContent!==text)el.textContent=text}
 for(const [key,[price,t]] of livePrices){
  const fresh=Math.abs(now-t)<=5000
  if(now-t>30000){livePrices.delete(key);continue}
  const row=data?.snapshot?.rows?.[key]
  if(row?.t>t||backupQuote(equityKeys[key],t))continue
  const value=quoteFormat.format(price)
  const watch=$('watch').children[key]?.querySelector('span')
  set(watch,value)
  if(watch)watch.className=fresh?'pos':''
  if(key<3){
   const card=$('ticker').children[key]
   set(card?.querySelector('strong'),value)
   set(card?.lastElementChild,(fresh?'':'Stale · ')+quoteClock.format(t))
  }
  if(+$('pick').value===key)set($('quote'),value+' · '+quoteClock.format(t)+(fresh?'':' · stale'))
 }
 const age=now-lastQuote
 set($('screenFeed'),data?.depth?.active&&data.depth.eq?'Sampled V3 depth · only validated books enter paper trading':data?.backup?'Backup prices excluded from trading and P&L':screenSocket?.readyState!==1?'Quotes · snapshot fallback':
  !lastQuote?'Dashboard connected · waiting for ticks':age>5000?'Quote stream · no fresh ticks':
  'Live quotes · frame age ~'+Math.max(0,Math.round(age/100)*100)+' ms ago')
}
function queuePaint(){
 if(!screenFrame)screenFrame=requestAnimationFrame(screenPaint)
}
function connectScreen(){
 clearTimeout(screenRetry)
 if(document.hidden||screenSocket)return
 try{
  const ws=new WebSocket('wss://'+location.host+'/quotes')
  screenSocket=ws;lastReply=Date.now()
  ws.onopen=()=>{lastReply=Date.now();queuePaint()}
  ws.onmessage=e=>{
   if(screenSocket!==ws)return
   lastReply=Date.now();backoff=1000
   if(e.data==='pong')return
   try{
    for(const [key,p,t] of JSON.parse(e.data)){
     if(!Number.isFinite(p)||p<=0||!Number.isSafeInteger(t)||Math.abs(lastReply-t)>5000||t<=(livePrices.get(key)?.[1]||0))continue
     livePrices.set(key,[p,t]);lastQuote=Math.max(lastQuote,t)
    }
    queuePaint()
   }catch{ws.close()}
  }
  ws.onclose=()=>{if(screenSocket===ws)resetScreen()}
 }catch{resetScreen()}
}
function resetScreen(){
 const ws=screenSocket;screenSocket=null
 clearTimeout(screenRetry)
 ws?.close()
 if(!document.hidden){
  screenRetry=setTimeout(connectScreen,backoff)
  backoff=Math.min(30000,2*backoff)
 }
 queuePaint()
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)resetScreen()
 else{connectScreen();refresh()}
})
setInterval(()=>{
 if(document.hidden)return
 const ws=screenSocket
 if(ws&&Date.now()-lastReply>30000)resetScreen()
 else if(ws?.readyState===1&&Date.now()-lastReply>10000)ws.send('ping')
},10000)
setInterval(()=>{if(!document.hidden)queuePaint()},1000)
connectScreen()

function drawStream(s){
 if(!s)return
 const ist=t=>new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST'
 const stamp=(t,fresh)=>t?(fresh?'fresh':'stale')+' · '+ist(t):'unconfirmed'
 const f=s.lastFailure
 put('streamInfo',[
  'V3 stream · '+(s.route||'disconnected')+' · attempts in 60s '+s.attempts,
  'Last tick · '+stamp(s.tickAt,s.tickFresh),
  'Two-sided stock depth · '+stamp(s.depthAt,s.depthFresh),
  'Continuous fresh depth · '+Math.floor((s.stableMs||0)/60000)+' min · '+(s.stable?'60 min passed':'60 min required'),
  f?'Last failed attempt '+ist(f.at)+' · '+f.route+' · '+f.reason:''
 ].filter(Boolean).join('\n'))
}
