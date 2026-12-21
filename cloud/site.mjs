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
 if(phone&&path==='/authorize'&&req.method==='POST'){
  const {token}=await req.json()
  if(typeof token!=='string'||token.length>8192||!token||/\s/.test(token))return reply({},400)
  try{
   const response=await fetch('https://api.upstox.com/v3/feed/market-data-feed/authorize',{redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/json'}})
   if(!response.ok)return reply({},response.status===401||response.status===403?401:502)
   const uri=new URL((await response.json()).data.authorized_redirect_uri)
   if(uri.protocol!=='wss:'||!uri.hostname.endsWith('.upstox.com'))return reply({},502)
   return reply({uri:uri.href})
  }catch{return reply({},502)}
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
  }else if(!(name==='stop'&&value===today)&&!(name==='active'&&value==='rules'))return reply({},400)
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
