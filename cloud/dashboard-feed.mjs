// Display only. Keep broker sockets and trading independent of dashboard clients.
function dashboardSocket(d,req){
 if(req.method!=='GET'||req.headers.get('origin')!==new URL(req.url).origin)return reply({},403)
 if(req.headers.get('upgrade')?.toLowerCase()!=='websocket')return reply({},426)
 d.viewers??=new Set()
 if(d.viewers.size>=12)return reply({},429)
 const [client,ws]=Object.values(new WebSocketPair())
 ws.accept()
 d.viewers.add(ws)
 const drop=()=>d.viewers.delete(ws)
 ws.addEventListener('close',drop)
 ws.addEventListener('error',drop)
 ws.addEventListener('message',event=>{
  try{
   if(event.data==='ping')ws.send('pong')
   else{drop();ws.close(1008,'Read only')}
  }catch{drop()}
 })
 return new Response(null,{status:101,webSocket:client})
}
function publishQuotes(d,ticks,mcx=false){
 if(!d.viewers?.size)return
 try{
  const now=Date.now()
  d.displayBatch??=new Map()
  for(const row of ticks){
   const [key,p,t]=mcx?[row.key,row.price,row.time]:row
   if(mcx&&!row.fresh||!Number.isFinite(p)||p<=0||!Number.isSafeInteger(t)||Math.abs(now-t)>5000)continue
   if((d.displayBatch.get(key)?.[2]||0)>=t)continue
   d.displayBatch.set(key,[key,p,t])
  }
  if(!d.displayBatch.size||d.displayTimer)return
  d.displayTimer=setTimeout(()=>{
   d.displayTimer=null
   const message=JSON.stringify([...d.displayBatch.values()])
   d.displayBatch.clear()
   for(const ws of d.viewers){
    try{ws.send(message)}catch{d.viewers.delete(ws)}
   }
  },100)
 }catch{/* A display error must never disconnect the broker. */}
}
