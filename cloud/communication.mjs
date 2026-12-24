// Owner-only SQLite journal. Outbound delivery is optional and never awaited by a feed.
const istTime=t=>new Date(t+19800000).toISOString().slice(0,19).replace('T',' ')+' IST'
const tradeRef=o=>o.id||'M-'+o.key.split('|').pop()+'-'+o.created
function slackConfig(env){
 const raw=env.SLACK_WEBHOOK_URL
 if(raw==null)return {issue:'SLACK_WEBHOOK_URL missing. Add it in pulsesuper-gpt → Production → Settings → Variables and Secrets, then deploy.'}
 if(typeof raw!=='string')return {issue:'Use a runtime Secret for SLACK_WEBHOOK_URL.'}
 const url=raw.trim()
 if(!url)return {issue:'SLACK_WEBHOOK_URL is empty. Paste the full incoming webhook URL and deploy.'}
 if(!/^https:\/\/hooks\.slack\.com\/services\/[\w-]+\/[\w-]+\/[\w-]+$/.test(url))
  return {issue:'SLACK_WEBHOOK_URL has an invalid format. Copy the full https://hooks.slack.com/services/… URL from Incoming Webhooks without quotes or a curl command.'}
 return {url}
}
const slackHook=env=>!!slackConfig(env).url
const slackReady=env=>!!(env.SLACK_SIGNING_SECRET&&env.SLACK_TEAM_ID&&env.SLACK_USER_IDS?.trim())
const slackKeys=['SLACK_WEBHOOK_URL','SLACK_TEAM_ID','SLACK_USER_IDS','SLACK_SIGNING_SECRET']
function slackPresence(env){
 return slackKeys.map(k=>typeof env[k]==='string'&&env[k].trim()?'1':'0').join('')
}
function slackDiagnostics(d,req){
 const worker=req.headers.get('x-pulse-bindings'),desk=slackPresence(d.env)
 const missing=bits=>slackKeys.filter((k,i)=>bits[i]!=='1').join(', ')||'none'
 const edge=/^[01]{4}$/.test(worker||'')?missing(worker):'unknown'
 return 'desk-8 · Missing in Worker — '+edge+' · Missing in runner — '+missing(desk)
}
function auditInit(d){
 const sql=d.ctx.storage.sql
 sql.exec("CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY, ts INTEGER, segment TEXT, action TEXT, ref TEXT, detail TEXT, delivery TEXT, tries INTEGER DEFAULT 0, due INTEGER, priority INTEGER)")
 sql.exec("CREATE INDEX IF NOT EXISTS pending_notifications ON audit(delivery,due)")
 sql.exec("CREATE INDEX IF NOT EXISTS audit_times ON audit(ts)")
 sql.exec("CREATE TABLE IF NOT EXISTS slack_requests(signature TEXT PRIMARY KEY, expires INTEGER)")
 sql.exec("CREATE TABLE IF NOT EXISTS slack_rate(id INTEGER PRIMARY KEY, next INTEGER)")
 sql.exec("UPDATE audit SET delivery='local',priority=0 WHERE delivery='queued' AND action='Health'")
 d.seenHealth={}
}
function guarded(d,fn){
 try{return fn()}catch{d.auditFault=true}
}
function audit(d,segment,action,data={},ref='',priority=1,id=crypto.randomUUID(),ts=Date.now()){
 guarded(d,()=>{
  const send=priority&&slackHook(d.env)
  const detail=JSON.stringify({agent:segment==='System'?'Communication':segment==='MCX'?'MCX rules':'Lead',
   policy:d.capped?'capped':'unlimited',model:segment==='Equity'?d.engine?.active?.version||'Rules':undefined,...data})
  d.ctx.storage.sql.exec('INSERT OR IGNORE INTO audit(id,ts,segment,action,ref,detail,delivery,due,priority) VALUES(?,?,?,?,?,?,?,?,?)',
   id,ts,segment,action,ref,detail,send?'queued':'local',Date.now(),priority)
  if(send)kickSlack(d)
 })
}
function tradeAudit(d,segment,action,o,t,reason){
 const ref=tradeRef(o),entry=o.entry??o.trigger
 const close=action==='Closed',partial=action==='Partial exit'
 const units=o.mult??(partial?o.initialQty-o.qty:o.qty)
 const proceeds=close?o.exit*units:partial?o.proceeds:undefined
 const data={instrument:o.name||names[o.i],side:'Long',strategy:o.strategy,reason,entry,stop:o.stop,target:o.target,
  score:o.quality??o.score,checks:o.checks,probability:o.probability,method:o.plan?.method,qty:o.qty,mult:o.mult,
  trigger:o.trigger,slippage:o.trigger!=null&&o.entry!=null?entry-o.trigger:undefined,
  exit:o.exit,net:o.net,costs:proceeds!=null?(entry*units+proceeds)*.0005:undefined}
 audit(d,segment,action,data,ref,close?2:1,[segment,ref,action,t].join('/'),t)
}
function equityEvents(d,e){
 const b=e.book
 for(const x of e.transitions){
  const o=b.queue.find(v=>v.id===x.id)||b.open.find(v=>v.id===x.id)||b.log.find(v=>v.id===x.id)
  tradeAudit(d,'Equity',x.action,{...o,...x},x.t,x.reason)
 }
 d.lastEvent=b.sequence
 const s=e.signal
 if(s&&e.i>=3&&!['Armed','Manage position'].includes(s.action))
  rejection(d,'Equity',names[e.i],e.t,s.action+' · '+s.reason,s)
}
function rejection(d,segment,instrument,t,reason,s={}){
 const k=segment+instrument
 d.reasons??=new Map()
 if(d.reasons.get(k)===reason)return
 d.reasons.set(k,reason)
 audit(d,segment,'Filtered',{instrument,reason,score:s.quality,checks:s.checks,strategy:s.strategy},'',0,k+'/'+t,t)
}
function cancelPending(d,orders,reason){
 guarded(d,()=>{
  for(const o of orders)tradeAudit(d,'MCX','Cancelled',o,Date.now(),reason)
 })
}
function observeCommodity(d,r,q,t){
 const b=d.mcx.book,match=x=>x.key===r.key
 const pending=b.armed,prior=pending.find(match),open=b.open.find(match),stop=open?.stop,min=r.min
 const changed=mcxPaper(b,r,q,t)
 if(changed)saveMcx(d)
 guarded(d,()=>{
  const after=b.open.find(match),armed=b.armed.find(match)
  for(const x of pending)if(!b.armed.includes(x)&&!(after?.key===x.key&&after.created===x.created))
   tradeAudit(d,'MCX','Cancelled',x,t,x.until<t?'Expired':x===prior?r.reason:b.lock||'Removed')
  if(open&&!after)tradeAudit(d,'MCX','Closed',b.log[0],t,b.log[0].exitReason)
  else if(!open&&after)tradeAudit(d,'MCX','Opened',after,t,r.reason)
  else if(open&&stop!==open.stop)tradeAudit(d,'MCX','Trailing',open,t,'Cost cover')
  else if(armed&&!prior)tradeAudit(d,'MCX','Armed',armed,t,r.reason)
  else if(!open&&!armed&&min!==r.min&&r.bars?.length>=30)rejection(d,'MCX',r.name,t,r.reason)
 })
}
function feedState(d,segment,now){
 const equity=segment==='Equity',f=equity?d:d.mcx,b=equity?d.engine?.book:f?.book
 const live=equity?sessionWindow(now):f?.active&&mcxHours(now)
 const last=equity?d.meter?.last:Math.max(0,...(f?.rows||[]).map(r=>r.processed||0))
 const stale=b?.open.some(o=>(!f?.ws&&!depthFresh(f,now))||!(Math.abs(now-(equity?b.last[o.i]:o.time))<=5000))
 const status=stale?'Stale open position':!live?(equity||f?.active?'Outside session':'Disabled'):
  !f?.ws?(depthFresh(f,now)?'Sampled V3 depth':'Offline'):!last?'Waiting for ticks':now-last>5000?'Stale feed':'Receiving ticks'
 return {status,reason:f?.status,ageMs:last?now-last:undefined,p95:d.meter&&equity?d.meter.summary().p95:undefined,
  lock:b?.lock||b?.lockReason||(b?.userStop?'User stop':undefined),open:b?.open.length||0}
}
function heartbeat(d){
 guarded(d,()=>{
  const now=Date.now()
  const book=d.engine?.book
  if(book){
   const pending=book.events.filter(x=>x.seq>(d.lastEvent??0)).reverse()
   if(pending.length)equityEvents(d,{book,transitions:pending})
  }
  for(const segment of ['Equity','MCX']){
   const info=feedState(d,segment,now),key=info.status+' '+info.lock
   if(d.seenHealth[segment]!==key){
    d.seenHealth[segment]=key
    audit(d,segment,'Health',{...info,agent:'Feed monitor'},'',0)
   }
  }
  const minute=Math.floor(now/60000+330)%1440
  for(const [segment,end] of [['Equity',935],['MCX',1435]]){
   const key=segment+'/'+day(now)
   if(minute<end||d[segment+'Report']===key||new Date(now+19800000).getUTCDay()%6===0)continue
   const report=ledgerReport(d,1,segment)
   audit(d,segment,'Daily report',{reason:report,agent:'Reporter'},'',1,key)
   d[segment+'Report']=key
  }
  if(slackHook(d.env))kickSlack(d)
 })
}
function describe(row){
 const v=JSON.parse(row.detail)
 const labels=['instrument','side','strategy','status','reason','lock','score','trigger','entry','qty','mult','stop','target','slippage','exit','costs','net','method','ageMs','p95']
 return [istTime(row.ts),row.segment,row.action,row.ref,...labels.filter(k=>v[k]!=null).map(k=>
  (['instrument','side','strategy','status','reason'].includes(k)?'':k+' ')+(typeof v[k]==='number'?+v[k].toFixed(4):v[k]))].filter(Boolean).join(' · ')
}
function kickSlack(d){
 if(d.sending)return
 d.sending=Promise.resolve().then(()=>deliver(d)).catch(()=>{d.auditFault=true}).finally(()=>{d.sending=null})
 d.ctx.waitUntil?.(d.sending)
}
async function deliver(d){
 const {url}=slackConfig(d.env)
 if(!url)return
 const sql=d.ctx.storage.sql,now=Date.now()
 const next=()=>sql.exec("SELECT MIN(due) AS due FROM audit WHERE delivery='queued'").toArray()[0]?.due
 const rate=()=>sql.exec('SELECT next FROM slack_rate WHERE id=1').toArray()[0]?.next||0
 if(next()==null)return
 if(rate()<=now){
  const batch=sql.exec("SELECT * FROM audit WHERE delivery='queued' AND due<=? ORDER BY priority DESC,ts,rowid LIMIT 4",now).toArray()
  if(batch.length){
   sql.exec('INSERT OR REPLACE INTO slack_rate VALUES(1,?)',now+1100)
   await scheduleMcx(d,8000)
   let ok=false,retry=true,delay=0,outcome='Network error'
   try{
    const text='PulseSuper · PAPER ONLY\n'+batch.map(describe).join('\n')
    const res=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},
     body:JSON.stringify({text,mrkdwn:false}),redirect:'manual',signal:AbortSignal.timeout(4000)})
    // Workers before 2026-12-22 reject redirect mode "error" before sending.
    const redirected=res.status>=300&&res.status<400
    const body=redirected?'':(await res.text()).trim()
    ok=res.ok&&body==='ok'
    const known=['invalid_payload','no_service','no_service_id','no_team','invalid_token','channel_not_found','channel_is_archived','action_prohibited','team_disabled','no_active_hooks','no_text','posting_to_general_channel_denied']
    outcome='HTTP '+res.status+(redirected?' · redirect blocked':known.includes(body)?' · '+body:res.ok&&!ok?' · unexpected response':'')
    retry=res.status===429||res.status>=500||res.status===408
    if(res.status===429)delay=Math.max(1,Number(res.headers.get('retry-after'))||1)*1000
   }catch(e){if(['TimeoutError','AbortError'].includes(e?.name))outcome='Request timeout'}
   const at=Date.now()
   if(delay)sql.exec('INSERT OR REPLACE INTO slack_rate VALUES(1,?)',at+delay)
   for(const x of batch)sql.exec('UPDATE audit SET delivery=?,tries=tries+1,due=?,detail=? WHERE id=?',
    ok?'sent':retry&&x.tries<4?'queued':'failed',at+Math.max(delay,2000*2**x.tries),JSON.stringify({...JSON.parse(x.detail),transport:outcome}),x.id)
  }
 }
 const due=next()
 if(due!=null)await scheduleMcx(d,Math.max(1100,Math.max(due,rate())-Date.now()))
}

function savedEquity(d){
 const row=d.ctx.storage.sql.exec('SELECT snapshot FROM sessions ORDER BY day DESC LIMIT 1').toArray()[0]
 return row?JSON.parse(row.snapshot):{}
}
function ledgerReport(d,days,only,mode){
 const now=Date.now(),today=day(now),from=day(now-86400000*(days-1)),sql=d.ctx.storage.sql
 return [days===1?today:from+' to '+today,...(only?[only]:['Equity','MCX']).map(segment=>{
  const eq=segment==='Equity',books=new Map()
  const rows=sql.exec(eq?'SELECT day AS k,snapshot AS data FROM sessions WHERE day BETWEEN ? AND ?':
   'SELECT id AS k,payload AS data FROM commodities WHERE id BETWEEN ? AND ?',from,today).toArray()
  for(const row of rows)books.set(row.k,JSON.parse(row.data).book)
  const live=eq?d.engine?.book:d.mcx?.book,key=eq?d.date:live?.day
  if(live&&key>=from&&key<=today)books.set(key,live)
  const a=[...books.values()],log=a.flatMap(b=>b.log),wins=log.filter(o=>o.net>0).length
  const net=a.reduce((n,b)=>n+(eq?b.pnl:b.net),0)
  if(mode==='accuracy'){
   const losses=log.filter(o=>o.net<0).length
   return segment+' · '+(!log.length?'No closed trades · win rate unmeasured':
    wins+' wins · '+losses+' losses · '+(log.length-wins-losses)+' flat · '+(wins/log.length*100).toFixed(1)+'% win rate')
  }
  if(mode==='pnl')return segment+' · '+(a.length?'₹'+net.toFixed(2)+' realised · '+(books.get(today)?.open.length||0)+' open':'No session')
  return segment+' · '+(!a.length?'No session':a.reduce((n,b)=>n+b.count,0)+' entries · '+log.length+' closed · '+wins+' wins · '+
   (log.length?(wins/log.length*100).toFixed(1)+'% win rate':'win rate unmeasured')+' · realised ₹'+net.toFixed(2)+' · '+(books.get(today)?.open.length||0)+' open today')
 })].join('\n')
}
function queryDesk(d,text){
 const sql=d.ctx.storage.sql,cmd=text.toLowerCase(),now=Date.now()
 if(cmd==='status'){
  const eq=d.engine?.book||savedEquity(d).book,mcx=d.mcx?.book
  return ['Desk status · '+istTime(now),
   'Equity · '+(sessionWindow(now)?d.status:'Outside session')+' · '+(eq?.open.length||0)+' open'+(eq?.userStop&&d.engine?' · stopped':''),
   'MCX · '+(d.mcx?.active?'listener enabled':'disabled')+' · '+(mcx?.open.length||0)+' open',
   'Paper limits '+(d.capped?'capped':'unlimited')+' · max 2 control positions, 4 per challenger'].join('\n')
 }
 if(cmd==='health'){
  const check=sql.exec("SELECT detail FROM audit WHERE id=?",'preflight/'+day(now)).toArray()[0]
  return ['Feed health · '+istTime(now),'08:50 IST check (historical) · '+(check?JSON.parse(check.detail).reason:'No result today'),...['Equity','MCX'].map(k=>{
   const v=feedState(d,k,now),connected=k==='Equity'?d.ws:d.mcx?.ws
   const seconds=Math.max(0,Math.floor(v.ageMs/1000))
   const age=seconds>=3600?Math.floor(seconds/3600)+'h '+Math.floor(seconds%3600/60)+'m':seconds>=60?Math.floor(seconds/60)+'m '+seconds%60+'s':seconds+'s'
   return [k,v.status,connected?'socket connected':'socket offline',v.reason!==v.status?v.reason:'',v.ageMs!=null?'last tick '+age+' ago':'no ticks observed',v.p95!=null?'p95 '+v.p95+' ms':'',v.lock].filter(Boolean).join(' · ')
  }),d.auditFault?'Audit degraded':''].filter(Boolean).join('\n')
 }
 if(cmd==='accuracy')return 'Closed paper trades · '+ledgerReport(d,1,null,cmd)
 if(cmd==='pnl')return 'Realised P&L excluding open marks · '+ledgerReport(d,1,null,cmd)
 if(['report','report daily','report weekly'].includes(cmd))return 'Paper report · '+ledgerReport(d,cmd==='report weekly'?7:1)
 if(cmd==='positions'){
  const eq=d.engine?.book||savedEquity(d).book
  return [...(eq?.open||[]),...(d.mcx?.book.open||[])].map(o=>[tradeRef(o),o.name||names[o.i],'entry '+o.entry,'stop '+o.stop,'target '+o.target,
   o.qty?o.qty+' remaining':'1 lot',o.exiting||o.exitReason].filter(Boolean).join(' · ')).join('\n')||'No open paper positions'
 }
 if(/^trend [a-z0-9 ]{1,32}$/.test(cmd)){
  let key=cmd.slice(6).replaceAll(' ','').toUpperCase()
  if(key==='NIFTY')key='NIFTY50'
  const i=names.findIndex(n=>n.replaceAll(' ','')===key),b=d.engine?.bars.get(i)
  const r=i<0?d.mcx?.rows.find(x=>x.asset===key):null
  const a=r?.bars||b?.a,t=r?.processed||d.engine?.book.last[i]
  if(!t||!a?.length)return 'No current bars for this instrument'
  return [r?.name||names[i],now-t>5000?'STALE':'Last observation',istTime(t),a.length>=30?baseEngine.analyse(a,r?.ranges||b?.ranges).regime:'Warming up',r?.reason||b?.signal?.reason].filter(Boolean).join(' · ')
 }
 if(cmd==='rejected'||/^explain [a-z0-9-]{1,80}$/.test(cmd)){
  const rows=cmd==='rejected'?sql.exec("SELECT * FROM audit WHERE action IN ('Filtered','Rejected','Cancelled') ORDER BY ts DESC LIMIT 6"):
   sql.exec('SELECT * FROM audit WHERE ref=? COLLATE NOCASE ORDER BY ts DESC LIMIT 6',cmd.slice(8))
  return rows.toArray().map(describe).join('\n')||'No matching audit events'
 }
 return 'Read only · /pulse status | health | positions | pnl | trend nifty | trend naturalgas | explain <trade-id> | accuracy | rejected | report weekly'
}
async function slackCommand(d,req){
 const env=d.env,deny=()=>reply({},403)
 if(!slackReady(env)||req.method!=='POST'||req.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')return deny()
 const sig=req.headers.get('x-slack-signature')||'',ts=req.headers.get('x-slack-request-timestamp')||''
 if(!/^v0=[0-9a-f]{64}$/.test(sig)||!/^\d{10}$/.test(ts)||Math.abs(Date.now()-ts*1000)>300000)return deny()
 const reader=req.body?.getReader()
 if(!reader)return deny()
 let raw='',size=0
 const decoder=new TextDecoder()
 for(;;){
  const {value,done}=await reader.read()
  if(done)break
  if((size+=value.length)>16384){reader.cancel();return deny()}
  raw+=decoder.decode(value,{stream:true})
 }
 raw+=decoder.decode()
 const enc=new TextEncoder(),key=await crypto.subtle.importKey('raw',enc.encode(env.SLACK_SIGNING_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify'])
 const signature=Uint8Array.from(sig.slice(3).match(/../g),x=>parseInt(x,16))
 if(!await crypto.subtle.verify('HMAC',key,signature,enc.encode('v0:'+ts+':'+raw)))return deny()
 const p=new URLSearchParams(raw),user=p.get('user_id')
 if(p.get('command')!=='/pulse'||p.get('team_id')!==env.SLACK_TEAM_ID||!user||!env.SLACK_USER_IDS.split(',').map(x=>x.trim()).includes(user))return deny()
 const sql=d.ctx.storage.sql,now=Date.now()
 if(Math.abs(now-ts*1000)>300000)return deny()
 sql.exec('DELETE FROM slack_requests WHERE expires<?',now)
 if(!sql.exec('INSERT OR IGNORE INTO slack_requests VALUES(?,?) RETURNING expires',sig,ts*1000+300000).toArray().length)return deny()
 const cmd=(p.get('text')||'').trim()
 const result=queryDesk(d,cmd)
 const verb=cmd.split(' ')[0].toLowerCase()
 audit(d,'System','Query',{user,reason:['positions','status','health','trend','pnl','explain','accuracy','report','rejected'].includes(verb)?verb:'help'},'',0)
 return reply({response_type:'ephemeral',text:'PulseSuper · PAPER ONLY\n'+result.slice(0,2800)})
}
function auditPage(d,url,req){
 const q=(url.searchParams.get('q')||'').trim().slice(0,80),before=Number(url.searchParams.get('before'))||Number.MAX_SAFE_INTEGER
 const rows=d.ctx.storage.sql.exec("SELECT rowid AS cursor,* FROM audit WHERE rowid<? AND (?='' OR instr(lower(segment||' '||action||' '||ref||' '||detail||' '||delivery),lower(?))>0) ORDER BY rowid DESC LIMIT 100",before,q,q).toArray()
 return reply({diagnostics:slackDiagnostics(d,req),alerts:slackHook(d.env),alertIssue:slackConfig(d.env).issue,commands:slackReady(d.env),fault:!!d.auditFault,rows:rows.map(r=>({...r,summary:describe(r),detail:JSON.parse(r.detail)}))})
}
