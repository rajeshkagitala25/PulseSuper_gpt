// Owner configuration and the last verified token never enter session exports.
const notifierPath='/upstox/notifier'
function activeCredential(d){
 return d.authData?.expires>Date.now()?d.authData.token:(d.env.UPSTOX_ANALYTICS_TOKEN||d.env.UPSTOX_ACCESS_TOKEN)
}
async function notifierKey(d,salt){
 const enc=new TextEncoder()
 const base=await crypto.subtle.importKey('raw',enc.encode(d.env.DASHBOARD_PASSWORD),'HKDF',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt,info:enc.encode('PulseSuper/upstox/v1')},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
async function restoreNotifier(d){
 const sql=d.ctx.storage.sql
 sql.exec('CREATE TABLE IF NOT EXISTS upstox_auth (id INTEGER PRIMARY KEY,payload TEXT)')
 const row=sql.exec('SELECT payload FROM upstox_auth WHERE id=1').toArray()[0]
 if(!row)return
 const [salt,iv,data]=JSON.parse(row.payload).map(a=>new Uint8Array(a))
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},await notifierKey(d,salt),data)
 d.authData=JSON.parse(new TextDecoder().decode(plain))
}
async function saveNotifier(d,a){
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await notifierKey(d,salt),new TextEncoder().encode(JSON.stringify(a)))
 d.ctx.storage.sql.exec('INSERT OR REPLACE INTO upstox_auth VALUES(1,?)',JSON.stringify([[...salt],[...iv],[...new Uint8Array(data)]]))
 d.authData=a;d.authFault=false
}
function notifierState(d){
 const a=d.authData,now=Date.now()
 return {configured:!!a,pending:a?.until>now,expires:a?.expires||0,
 message:d.authFault?'Storage locked. Repeat setup after a dashboard password change.':
 !a?'Renewal disabled.':a.error||(a.until>now?'Approve the request in Upstox.':a.expires>now?'Token verified. Check feed status for live quotes.':'Request approval again.')}
}
async function requestApproval(d,automatic=false){
 const a=d.authData,now=Date.now()
 if(!a||automatic&&(d.tokenBusy||a.until>now||a.expires>now||a.requested&&day(a.requested)===day(now)))return
 if(a.requested>now-60000)return
 d.tokenBusy=true
 try{
  const next={...a,requested:now,until:0,error:'Request interrupted. Retry in one minute.'}
  await saveNotifier(d,next)
  let error='Upstox request failed. Check app settings and retry.',until=0
  try{
   const r=await fetch('https://api.upstox.com/v3/login/auth/token/request/'+encodeURIComponent(a.id),{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),
    headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({client_secret:a.secret})})
   const j=await r.json(),code=j?.errors?.[0]?.errorCode||j?.errors?.[0]?.error_code
   if(r.ok&&j?.status==='success'){
    const t=Number(j.data?.authorization_expiry)
    if(j.data?.notifier_url!==a.origin+notifierPath)error='Do not approve. Correct the notifier URL in Upstox and retry.'
    else if(Number.isSafeInteger(t)&&t>now){until=t;error=''}
   }else if(typeof code==='string'&&/^UDAPI\d{1,10}$/.test(code))error+=' '+code
  }catch{}
  await saveNotifier(d,{...next,error,until})
 }finally{d.tokenBusy=false}
}
async function restartFeeds(d){
 if(d.busy)await d.busy.catch(()=>{})
 d.disconnect()
 if(d.mcx?.active){dropMcx(d.mcx,'Reconnecting feed');d.mcx.retry=0}
 d.streamRetry=d.depthNext=d.snapshotRetry=0
 await d.ctx.storage.setAlarm(Date.now()+500)
}
async function notifierBody(req){
 if(!req.body||Number(req.headers.get('content-length'))>16384)return
 const reader=req.body.getReader(),buf=new Uint8Array(16384)
 let n=0
 while(true){
  const {value,done}=await reader.read()
  if(done)break
  if(n+value.length>buf.length){reader.cancel().catch(()=>{});return}
  buf.set(value,n);n+=value.length
 }
 return JSON.parse(new TextDecoder().decode(buf.subarray(0,n)))
}
async function notifierRoute(d,req){
 const url=new URL(req.url),owner=url.pathname==='/upstox/setup'
 if(req.method!=='POST'||url.search||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return reply({},400)
 if(owner&&req.headers.get('origin')!==url.origin)return reply({},403)
 const b=await notifierBody(req).catch(()=>null)
 if(!b)return reply({},400)
 if(d.tokenBusy)return reply({},409)
 d.tokenBusy=true
 try{
  const a=d.authData,now=Date.now()
  if(owner){
   if(b.action==='disable'){
    d.ctx.storage.sql.exec('DELETE FROM upstox_auth')
    d.authData=null;d.authFault=false
    if(a?.token)await restartFeeds(d)
   }else{
    if(b.action==='save'){
     if(![b.id,b.user].every(x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x))||typeof b.secret!=='string'||!/^[!-~]{1,512}$/.test(b.secret))return reply({message:'Enter the app API key, secret and Upstox user ID.'},400)
     const same=a?.id===b.id&&a.user===b.user&&a.origin===url.origin
     await saveNotifier(d,{...(same?a:{}),id:b.id,secret:b.secret,user:b.user,origin:url.origin})
     if(!same&&a?.token)await restartFeeds(d)
    }else if(b.action!=='request'||!a||a.origin!==url.origin)return reply({},400)
    if(d.authData.requested>now-60000)return reply({message:'Wait one minute before requesting again.'},429)
    await requestApproval(d)
   }
   return reply(notifierState(d))
  }
  const issued=Number(b.issued_at),expires=Number(b.expires_at)
  if(!a||a.origin!==url.origin||!(a.until>now)||b.client_id!==a.id||b.user_id!==a.user||
     b.message_type!=='access_token'||b.token_type!=='Bearer'||!Number.isSafeInteger(issued)||!Number.isSafeInteger(expires)||
     issued<a.requested-30000||issued>now+30000||issued<=(a.issued||0)||expires<=Math.max(now,issued)||expires>now+2*86400000||
     typeof b.access_token!=='string'||!/^[!-~]{1,8192}$/.test(b.access_token)||b.access_token===a.token)return reply({},403)
  const token=feedToken(b.access_token)
  try{
   const r=await brokerFetch('Profile','https://api.upstox.com/v2/user/profile',{Authorization:'Bearer '+token,Accept:'application/json'})
   const j=await r.json()
   if(!r.ok||j?.status!=='success'||j.data?.user_id!==a.user)throw new Error()
   await openSocket(token,true)
  }catch{
   await saveNotifier(d,{...a,error:'Delivery failed account or V3 verification. Check user ID and request again.'})
   return reply({},403)
  }
  if(expires<=Date.now()||a.until<=Date.now())return reply({},403)
  await saveNotifier(d,{...a,issued,expires,token,until:0,error:''})
  await restartFeeds(d)
  return reply({ok:true})
 }catch{return reply({},503)}
 finally{d.tokenBusy=false}
}
