function currentMonth(expiry,now){
 return Number.isSafeInteger(expiry)&&expiry>now&&day(expiry).slice(0,7)===day(now).slice(0,7)
}
// Use exchange-listed expiries, including holiday shifts and month-end weekly dates.
export function allowedExpiry(symbol,expiry,now){
 if(!Number.isSafeInteger(expiry)||expiry<=now)return false
 if(symbol==='BANKNIFTY'||symbol==='MCX')return currentMonth(expiry,now)
 if(symbol!=='NIFTY'&&symbol!=='SENSEX')return false
 const week=t=>Math.floor((t+19800000+3*86400000)/604800000)
 return week(now)===week(expiry)
}
export function contractsFor(catalog,now){
 return Object.entries(catalog).flatMap(([asset,list])=>{
  const c=list.filter(([end])=>currentMonth(end,now)).sort((a,b)=>a[0]-b[0])[0]
  if(!c)return []
  const [expiry,key,name,mult,tick]=c
  return [{asset,expiry,key,name,mult,tick,count:0}]
 })
}
export function mcxUpdate(list,bytes,now,onQuote){
 const message=wire.fields(bytes),type=message[1]?.[0]??0,frame=message[3]?.[0]
 if(type!==0&&type!==1)return
 const read=(f,n)=>wire.fields(f[n]?.[0]||new Uint8Array())
 for(const raw of message[2]||[]){
  const entry=wire.fields(raw),key=new TextDecoder().decode(entry[1]?.[0])
  const row=list.find(r=>r.key===key)
  if(!row||row.expiry<=now)continue
  const feed=read(entry,2),market=read(read(feed,2),1)
  const lt=feed[2]?read(market,1):read(feed,1),price=lt[1]?.[0],time=lt[2]?.[0]
  if(!Number.isFinite(price)||price<=0||!Number.isSafeInteger(time)||time<=0||time>now+2000)continue
  if(row.time&&(time<row.time||type===0||frame<row.frame||frame===row.frame&&time===row.time&&price===row.price))continue
  const fresh=type===1&&Number.isSafeInteger(frame)&&Math.abs(now-frame)<=5000&&Math.abs(now-time)<=5000
  const trade=time!==row.time||price!==row.price
  if(fresh&&trade)row.count++
  Object.assign(row,{time,price,frame,fresh,initial:type===0})
  if(fresh&&feed[2]&&onQuote){
   const q=read(read(market,2),1)
   onQuote(row,{bid:q[2]?.[0],ask:q[4]?.[0],bidQty:q[1]?.[0],askQty:q[3]?.[0],volume:market[6]?.[0]},frame)
  }
 }
}
function initMcx(desk){
 const sql=desk.ctx.storage.sql
 sql.exec('CREATE TABLE IF NOT EXISTS commodities (id TEXT PRIMARY KEY, payload TEXT)')
 const saved=sql.exec("SELECT payload FROM commodities WHERE id='current'").toArray()[0]
 if(!saved)return
 const m=desk.mcx=JSON.parse(saved.payload)
 cancelPending(desk,m.book.armed,'Restart')
 m.book.armed=[];m.status=m.active?'Recovering':'Disabled'
}
function saveMcx(desk,id='current'){
 const {rows,active,book,attempts}=desk.mcx
 desk.ctx.storage.sql.exec('INSERT OR REPLACE INTO commodities(id,payload) VALUES (?,?)',id,JSON.stringify({rows,active,book,attempts}))
}
function dropMcx(m,reason){
 const ws=m.ws;m.ws=null
 m.book.armed=[];m.status=reason
 try{ws?.close()}catch{}
}
async function scheduleMcx(desk,ms){
 const storage=desk.ctx.storage,at=Date.now()+ms,prior=await storage.getAlarm()
 if(!prior||prior>at||prior<=Date.now())await storage.setAlarm(at)
}
function mcxState(desk){
 const m=desk.mcx,now=Date.now()
 if(!m)return null
 cancelPending(desk,m.book.armed.filter(o=>o.until<now),'Expired')
 expireMcx(m.book,now)
 const rows=m.rows.map(({bars,vol,...r})=>({...r,warm:bars?.length||0}))
 return {rows,status:m.status,active:m.active,connected:!!m.ws,book:m.book,now,lastFrame:m.lastFrame,retry:m.retry,attempts:m.attempts}
}
function retryMcx(desk,m,reason){
 if(desk.mcx!==m||!m.active)return
 cancelPending(desk,m.book.armed,'Feed disconnected')
 labRun(desk,l=>l.disconnect('MCX'))
 dropMcx(m,reason)
 heartbeat(desk)
 m.attempts=(m.attempts||0)+1
 const ms=Math.min(120000,3000*2**Math.min(6,m.attempts-1))
 m.retry=Date.now()+ms
 saveMcx(desk)
 return scheduleMcx(desk,ms)
}
async function maintainMcx(desk){
 const m=desk.mcx,now=Date.now()
 if(!m?.active)return
 await scheduleMcx(desk,15000)
 if(!m.active||m.connecting||desk.mcx!==m)return
 if(m.book.day!==day(now)){
  if(!m.book.open.length){
   saveMcx(desk,m.book.day);m.book=newPaper(now)
   for(const r of m.rows){delete r.min;r.count=0}
  }else for(const o of m.book.open)o.exitReason='Previous session'
 }
 if(labMinute(now)>=1370){
  m.book.armed=[]
  for(const o of m.book.open)o.exitReason??='Time exit'
 }
 const next=contractsFor(mcxCatalog,now)
 // Keep the original quote stream for legacy positions until all books exit.
 const held=new Set([...m.book.open,...(desk.lab?.states.MCX?.books||[]).flatMap(b=>b.open)].map(o=>o.key))
 for(const row of m.rows)if(held.has(row.key)&&row.expiry>now&&!next.some(r=>r.key===row.key))next.push(row)
 if(next.map(r=>r.key).join()!==m.rows.map(r=>r.key).join()){
  cancelPending(desk,m.book.armed,'Rolling contracts')
  labRun(desk,l=>l.disconnect('MCX'))
  dropMcx(m,'Rolling contracts')
  m.rows=next.map(r=>m.rows.find(old=>old.key===r.key)||r)
 }
 if(!m.rows.length){m.status='No current-month MCX contracts available';saveMcx(desk);return}
 if(m.ws&&now-Math.max(m.connectedAt||0,m.lastQuote||0)>90000&&mcxHours(now))return retryMcx(desk,m,'No executable quotes for 90 seconds')
 if(m.ws||m.retry>now){saveMcx(desk);return}
 m.connecting=true;m.status='Connecting to Upstox'
 try{
  const ws=await openSocket(desk.env.UPSTOX_ANALYTICS_TOKEN)
  if(!m.active||desk.mcx!==m){ws.accept();ws.close();return}
  m.ws=ws;m.lastFrame=Date.now();m.retry=0
  const failed=reason=>{if(m.ws===ws)return retryMcx(desk,m,reason)}
  ws.addEventListener('message',event=>{
   if(m.ws!==ws||!m.active)return
   if(typeof event.data==='string')return failed('Broker sent a text response')
   const t=Date.now()
   m.lastFrame=t
   
   if(m.book.day!==day(t)&&!m.book.open.length)return
   try{
    m.book.capped=desk.capped
    const held=new Set(m.book.open.map(o=>o.key)),updates=[]
    mcxUpdate(m.rows,new Uint8Array(event.data),t,(r,q,frame)=>updates.push([r,q,frame,r.min===Math.floor(frame/60000)-1]))
    updates.sort(([a],[b])=>Number(held.has(b.key))-Number(held.has(a.key)))
    for(const update of updates)observeCommodity(desk,...update)
    if(updates.some(([,q])=>positive(q.bid)&&positive(q.bidQty))){
     m.lastQuote=t
     if(t-m.connectedAt>30000)m.attempts=0
    }
    labRun(desk,l=>l.frame('MCX',mcxLabRows(updates),{capped:desk.capped},t))
    publishQuotes(desk,m.rows,true)
   }catch{return failed('MCX processing error')}
  })
  ws.addEventListener('close',e=>failed('Socket closed '+(e.code||'')))
  ws.addEventListener('error',()=>failed('Socket error'))
  m.connectedAt=Date.now()
  subscribe(ws,m.rows.map(r=>r.key),'full')
  if(m.ws===ws)m.status='Listening'
 }catch(e){await retryMcx(desk,m,safeFailure(e))}
 finally{m.connecting=false}
}
function mcxHours(now){
 const d=new Date(now+19800000)
 return d.getUTCDay()%6!==0&&d.getUTCHours()>=9
}
async function setMcx(desk,active){
 const now=Date.now(),old=desk.mcx
 if(old?.active===active){if(active)await scheduleMcx(desk,1000);return}
 if(old){cancelPending(desk,old.book.armed,'Disabled');old.active=false;dropMcx(old,'Disabled')}
 const m=desk.mcx={active,rows:old?.rows||contractsFor(mcxCatalog,now),book:old?.book||newPaper(now),attempts:0,status:active?'Starting':'Disabled'}
 if(!active)labRun(desk,l=>l.pause('MCX','Disabled · close on resume',now))
 if(!active)for(const o of m.book.open)o.exitReason='Disabled · close on resume'
 saveMcx(desk)
 if(active)await maintainMcx(desk)
}
async function mcxControl(desk,req){
 if(req.method!=='POST'||req.headers.get('origin')!==new URL(req.url).origin||req.headers.get('content-type')!=='application/json')return reply({},403)
 const action=(await req.json().catch(()=>null))?.action
 if(!['start','stop'].includes(action))return reply({},400)
 await setMcx(desk,action==='start')
 audit(desk,'MCX','Control',{agent:'Owner',reason:action})
 heartbeat(desk)
 return reply(mcxState(desk))
}
