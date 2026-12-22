const date=t=>new Date(t+19800000).toISOString().slice(0,10)
const reply=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store'}})
export default {async fetch(req,env){
 const db=env.DB,u=new URL(req.url),phone=u.pathname.startsWith("/phone/"),path=phone?u.pathname.slice(6):u.pathname,today=date(Date.now())
 const q=(sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql)
 const service=!req.headers.get('oai-authenticated-user-id')
 // This Site must stay owner-private. Sites authenticates the service bearer before dispatch.
 if(path==='/'&&req.method==='GET')return new Response(html,{headers:{'content-type':'text/html;charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self' wss://*.upstox.com; frame-ancestors 'none'"}})
 if(req.method==='POST'&&(!service&&req.headers.get('origin')!==u.origin||req.headers.get('content-type')!=='application/json'))return reply({},403)
 if(phone&&service)return reply({},403)
 if(phone&&['/authorize','/relay'].includes(path)&&req.method==='POST'){
  const token=String((await req.json()).token||'').trim().replace(/^Bearer\s+/i,'')
  if(typeof token!=='string'||token.length>8192||!token||/\s/.test(token))return reply({},400)
  let stage='authorisation'
  try{
   const response=await fetch('https://api.upstox.com/v3/feed/market-data-feed/authorize',{redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+token,Accept:'application/json'}})
   const json=await response.json().catch(()=>null)
   if(!response.ok){
    const code=String(json?.errors?.[0]?.errorCode||json?.errors?.[0]?.error_code||'')
    return reply({stage,broker:response.status,code:/^UDAPI[0-9]+$/.test(code)?code:''},response.status===401?401:502)
   }
   stage='feed address'
   const uri=new URL(json.data.authorized_redirect_uri||json.data.authorizedRedirectUri)
   if(uri.protocol!=='wss:'||!uri.hostname.endsWith('.upstox.com')||uri.username||uri.password)return reply({stage},502)
   if(path==='/authorize')return reply({uri:uri.href})
   stage='relay socket'
   uri.protocol='https:'
   const upstream=await fetch(uri.href,{headers:{Upgrade:'websocket'},redirect:'error',signal:AbortSignal.timeout(10000)})
   const socket=upstream.webSocket
   if(!socket)return reply({stage,broker:upstream.status},502)
   const encoder=new TextEncoder()
   let closed=false
   const stream=new ReadableStream({
    start(controller){
     const finish=()=>{if(!closed){closed=true;controller.close()}}
     socket.binaryType='arraybuffer'
     socket.addEventListener('close',finish)
     socket.addEventListener('error',finish)
     socket.addEventListener('message',({data})=>{
      if(closed||typeof data==='string')return
      try{
       const ticks=relayWire.decode(new Uint8Array(data))
       if(ticks.length)controller.enqueue(encoder.encode(JSON.stringify(ticks)+'\n'))
      }catch{finish();socket.close()}
     })
     socket.accept()
     socket.send(encoder.encode(JSON.stringify({guid:crypto.randomUUID(),method:'sub',data:{mode:'full',instrumentKeys:relayWire.keys}})))
     controller.enqueue(encoder.encode('[]\n'))
    },
    cancel(){closed=true;socket.close()}
   })
   return new Response(stream,{headers:{'Content-Type':'application/x-ndjson','Cache-Control':'no-store, no-transform'}})
  }catch{return reply({stage},502)}
 }
 if(req.method==='POST'&&!service&&!phone&&['/sync','/report'].includes(path))return reply({},403)
 const controls=async()=>Object.fromEntries((await q('SELECT * FROM controls').all()).results.map(r=>[r.name,r.value]))
 if(path==='/sync'&&(service||phone)&&req.method==='POST'){
  const {day,snapshot,samples,decisions,previous}=await req.json()
  const light=samples===undefined&&decisions===undefined&&previous
  if(day!==today||(!light&&(!Array.isArray(samples)||!Array.isArray(decisions)))||!snapshot?.book)return reply({},400)
  const updated=Date.now()
  const result=light?await q('UPDATE sessions SET updated=?, snapshot=? WHERE day=? AND updated=?',updated,JSON.stringify(snapshot),day,previous).run():await q('INSERT INTO sessions VALUES(?,?,?,?,?) ON CONFLICT(day) DO UPDATE SET updated=excluded.updated,snapshot=excluded.snapshot,samples=excluded.samples,decisions=excluded.decisions WHERE sessions.updated=?',day,updated,JSON.stringify(snapshot),JSON.stringify(samples),JSON.stringify(decisions),previous||0).run()
  if(!result.meta.changes)return reply({error:'concurrent writer'},409)
  return reply({updated,controls:await controls()})
 }
 if(path==='/report'&&(service||phone)&&req.method==='POST'){
  const m=await req.json()
  if(!m.version||m.weights?.length!==11)return reply({},400)
  await q('INSERT INTO models VALUES(?,?) ON CONFLICT(version) DO UPDATE SET payload=excluded.payload',m.version,JSON.stringify(m)).run()
  return reply({ok:true})
 }
 if(path==='/control'&&!service&&req.method==='POST'){
  const {name,value}=await req.json()
  if(name==='active'&&value!=='rules'){
   const row=await q('SELECT payload FROM models WHERE version=?',value).first()
   if(!row||!JSON.parse(row.payload).approvedForReview)return reply({},409)
  }else if(!(name==='limits'&&['capped','unlimited'].includes(value))&&!(name==='stop'&&value===today)&&!(name==='active'&&value==='rules'))return reply({},400)
  await q('INSERT OR REPLACE INTO controls VALUES(?,?)',name,value).run()
  return reply({ok:true})
 }
 if(req.method!=='GET')return reply({},404)
 if(path==='/history'){
  const rows=(await q('SELECT day,samples FROM sessions WHERE day<=? AND day<? ORDER BY day DESC LIMIT 5',today,u.searchParams.get('before')||'9999').all()).results
  return reply(rows.map(r=>({day:r.day,samples:JSON.parse(r.samples)})))
 }
 if(path==='/session'){
  return reply(await q('SELECT * FROM sessions WHERE day=?',u.searchParams.get('day')||today).first())
 }
 if(path==='/state'){
  const c=await controls()
  const latest=await q('SELECT day,updated,snapshot FROM sessions ORDER BY day DESC LIMIT 1').first()
  const model=await q('SELECT payload FROM models ORDER BY version DESC LIMIT 1').first()
  const active=c.active&&c.active!=='rules'?await q('SELECT payload FROM models WHERE version=?',c.active).first():null
  return reply({today,controls:c,day:latest?.day,updated:latest?.updated,snapshot:latest&&JSON.parse(latest.snapshot),model:model&&JSON.parse(model.payload),active:active&&JSON.parse(active.payload)})
 }
 return reply({},404)
}}
