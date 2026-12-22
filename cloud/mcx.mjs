// Read-only, bounded MCX monitoring. Independent of the equity engine and its journal.
export function contractsFor(catalog,now){
 return Object.values(catalog).map(list=>list.find(([end])=>end>now)).filter(Boolean)
  .map(([expiry,key,name])=>({expiry,key,name,count:0}))
}
export function mcxUpdate(list,bytes,now){
 const message=wire.fields(bytes),type=message[1]?.[0]??0,frame=message[3]?.[0]
 if(type!==0&&type!==1)return
 const read=(f,n)=>wire.fields(f[n]?.[0]||new Uint8Array())
 for(const raw of message[2]||[]){
  const entry=wire.fields(raw),key=new TextDecoder().decode(entry[1]?.[0])
  const row=list.find(r=>r.key===key)
  if(!row||row.expiry<=now)continue
  const lt=read(read(entry,2),1),price=lt[1]?.[0],time=lt[2]?.[0]
  if(!Number.isFinite(price)||price<=0||!Number.isSafeInteger(time)||time<=0||time>now+2000)continue
  if(row.time&&(time<row.time||type===0||time===row.time&&price===row.price))continue
  const fresh=type===1&&Number.isSafeInteger(frame)&&Math.abs(now-frame)<=5000&&Math.abs(now-time)<=5000
  if(fresh)row.count++
  Object.assign(row,{time,price,frame,fresh,initial:type===0})
 }
}
function endMcx(desk,status){
 const m=desk.mcx
 if(!m)return
 m.status=status;m.active=false
 clearTimeout(m.timer)
 const ws=m.ws;m.ws=null
 try{ws?.close()}catch{}
}
function mcxState(desk){
 const m=desk.mcx,now=Date.now()
 if(!m)return null
 if(m.active&&now>=m.until)endMcx(desk,'Monitor finished')
 return {rows:m.rows,status:m.status,active:m.active,until:m.until,now}
}
async function mcxControl(desk,req){
 if(req.method!=='POST'||req.headers.get('origin')!==new URL(req.url).origin||req.headers.get('content-type')!=='application/json')return reply({},403)
 const action=(await req.json().catch(()=>null))?.action
 if(action==='stop'){endMcx(desk,'Stopped');return reply(mcxState(desk))}
 if(action!=='start')return reply({},400)
 if(mcxState(desk)?.active)return reply(mcxState(desk))
 const now=Date.now(),rows=contractsFor(mcxCatalog,now)
 if(!rows.length)return reply({status:'Refresh the MCX instrument calendar.'},503)
 const m=desk.mcx={rows,active:true,status:'Connecting to Upstox',until:now+600000}
 const finish=status=>{if(desk.mcx===m&&m.active)endMcx(desk,status)}
 m.timer=setTimeout(()=>finish('Monitor finished'),600000)
 try{
  const ws=await openSocket(desk.env.UPSTOX_ANALYTICS_TOKEN)
  if(!m.active||desk.mcx!==m){ws.accept();ws.close();return reply(mcxState(desk))}
  m.ws=ws
  ws.addEventListener('message',event=>{
   if(!m.active||desk.mcx!==m)return
   if(Date.now()>=m.until)return finish('Monitor finished')
   if(typeof event.data==='string')return finish('Unexpected broker message. Check MCX access.')
   try{mcxUpdate(rows,new Uint8Array(event.data),Date.now())}
   catch{finish('MCX frame could not be decoded')}
  })
  for(const type of ['error','close'])ws.addEventListener(type,()=>finish('MCX disconnected. Start again.'))
  subscribe(ws,rows.map(r=>r.key),'ltpc')
  if(m.active)m.status='V3 connected'
 }catch(e){finish(safeFailure(e))}
 return reply(mcxState(desk))
}
