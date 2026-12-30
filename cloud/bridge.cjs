// Single-writer process. Credentials go only to their respective destinations.
const {spawn}=require('node:child_process'),readline=require('node:readline')
const {day,train,observe,review}=require('./model.cjs')
const {names}=require('../dist/engine.js')
const base='https://pulsesuper-rk-beta.neattoucan64.chatgpt.site'
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function api(path,body){
 const res=await fetch(base+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),
 headers:{'OAI-Sites-Authorization':'Bearer '+process.env.PULSE_SITE_TOKEN,'Content-Type':'application/json'},
 body:body?JSON.stringify(body):undefined})
 if(!res.ok)throw Error('Cloud sync '+res.status)
 if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Check Site access')
 return res.json()
}
async function history(before){
 const rows=[]
 for(let page=0;page<24;page++){
  const batch=await api('/history?before='+before)
  for(const row of batch)rows.push(...row.samples)
  if(batch.length<5)break
  before=batch.at(-1).day
 }
 return rows
}
async function learn(date){
 const rows=await history(date)
 const {model}=await api('/state')
 let m=model&&review(model,rows)
 if(m)await api('/report',m)
 const next=train(rows)
 if(next.weights&&(!m||(!m.approvedForReview&&(m.complete||!m.qualified)&&next.version>m.version))){
  m=review(next,rows)
  await api('/report',m)
 }
 return {model:m,progress:{days:next.days,n:next.n}}
}
const ist=()=>new Date(Date.now()+19800000)
const minutes=()=>ist().getUTCHours()*60+ist().getUTCMinutes()
async function session(date){
 delete require.cache[require.resolve('../runner.cjs')]
 const engine=require('../runner.cjs'),{book,bars}=engine
 const {model,progress}=await learn(date)
 const prior=await api('/state')
 const same=prior.day===date
 if(!same&&prior.snapshot?.book.open.length){
  book.open=prior.snapshot.book.open.map(o=>({...o,carried:true,exiting:'Prior close pending'}))
 }
 const old=same?await api('/session?day='+date):null
 const saved=old?JSON.parse(old.snapshot):null
 if(saved)book.restore(saved.book)
 engine.active=saved?saved.active:prior.active
 book.setLimits(prior.controls.limits==='capped')
 if(prior.controls.stop===date)book.userStop=book.halt=true
 const state={samples:old?JSON.parse(old.samples):[],decisions:old?JSON.parse(old.decisions):[],pending:{},dropped:(saved?.dropped||0)+(saved?.pendingCount||0)}
 let previous=old?.updated||0,ok=0,sent=-1
 async function sync(){
  const now=Date.now()
  if(day(now)===date&&Math.floor(now/60000+330)%1440>=930)book.closeSession(now)
  const rows=names.slice(0,13).map((name,i)=>{
   const b=bars.get(i)
   return {name,t:b?.priceTime??book.last[i],price:b?.p,history:b?.a.slice(-60)||[],signal:b?.signal}
  })
  const snapshot={rows,book,progress,active:engine.active,policy:engine.active?.version||'Rules',pendingCount:Object.keys(state.pending).length,
   dropped:state.dropped,last:Math.max(0,...Object.values(book.last)),recent:state.decisions.slice(-6).reverse()}
  const size=state.samples.length+state.decisions.length
  const result=await api('/sync',{previous,day:date,snapshot,...(size!==sent?{samples:state.samples,decisions:state.decisions}:{})})
  sent=size
  previous=result.updated;ok=Date.now()
  book.setLimits(result.controls.limits==='capped')
  if(result.controls.stop===date)book.userStop=book.halt=true
 }
 await sync()
 const feed=spawn('python',['-u','feed.py','--session'],{env:{PATH:process.env.PATH,UPSTOX_ANALYTICS_TOKEN:process.env.UPSTOX_ANALYTICS_TOKEN},stdio:['ignore','pipe','inherit']})
 const input=readline.createInterface({input:feed.stdout})
 input.on('line',line=>{
  if(!line.startsWith('['))return
  engine.blocked=Date.now()-ok>15000
  const e=engine(JSON.parse(line))
  if(e)observe(state,e,model)
 })
 try{
  while(day(Date.now())===date&&minutes()<935){
   await sleep(5000)
   if(feed.exitCode!==null||feed.signalCode)throw Error('Broker feed ended')
   try{await sync()}catch(e){
    engine.blocked=true
    if(e.message.includes('409')||Date.now()-ok>60000)throw e
   }
  }
  await sync()
 }finally{input.close();feed.kill()}
 await learn(day(Date.now()+86400000))
}
async function main(){
 if(!process.env.PULSE_SITE_TOKEN||!process.env.UPSTOX_ANALYTICS_TOKEN)throw Error('Missing worker secrets')
 while(true){
  const d=ist().getUTCDay()
  if(d>0&&d<6&&minutes()>=540&&minutes()<935)await session(day(Date.now()))
  await sleep(30000)
 }
}
if(require.main===module)main().catch(err=>{console.error('Worker stopped:',err.message.slice(0,80));process.exitCode=1})
module.exports={learn,history}
