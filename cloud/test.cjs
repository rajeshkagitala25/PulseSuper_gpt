// Isolated unit data only. No external calls or production data writes.
const assert=require('node:assert/strict')
const {test}=require('node:test')
const {features,predict,train,review,day,observe}=require('./model.cjs')
const fs=require('node:fs')
const {DatabaseSync}=require('node:sqlite')
function rows(n=30){
 const result=[]
 for(let k=0;k<n;k++)for(let i=0;i<10;i++){
  const t=Date.UTC(2025,0,1+k,6,i)
  result.push({day:day(t),t,end:t+10000,x:[1,i%2,1,1,1,1,1,1,1,1,1],eligible:true,r:i%2?1:-1})
 }
 return result
}
test('Missing benchmark abstains',()=>assert.equal(features({relative:1,breadth:1,checks:{Benchmark:null}},1,2),null))
test('Empty, incomplete and single class samples do not train',()=>{
 assert.equal(train([]).n,0);assert.ok(!train(rows(29)).weights)
 assert.ok(!train(rows().map(s=>({...s,r:1}))).weights)
 assert.equal(train(rows().map(s=>({...s,end:s.t}))).n,0)
})
test('Rolling folds, chronological holdout and no leakage',()=>{
 const input=rows(),m=train(input)
 assert.equal(m.folds.length,2);assert.equal(m.report.threshold,60)
 assert.ok(m.qualified);assert.ok(predict(m.weights,input[1].x)>.5)
 assert.deepEqual(m.weights,train(input.map(s=>s.day>=m.boundary?{...s,r:-s.r}:s)).weights)
 assert.ok(!train(input.map(s=>s.day>=m.boundary?{...s,r:-s.r}:s)).qualified)
})
test('Forward-only shadow gate fails closed and permits a passing challenger',()=>{
 const m=train(rows())
 const scores=rows(36).map(s=>({...s,version:m.version,p:predict(m.weights,s.x)}))
 assert.equal(review(m,scores.slice(0,300)).shadow.n,0)
 assert.equal(review(m,scores).shadow.n,60)
 assert.ok(review(m,scores).approvedForReview)
 assert.ok(!review(m,scores.map(s=>({...s,p:1-s.p}))).approvedForReview)
})
test('Next ask, bid exit, fees and data gaps',()=>{
 const t=Date.UTC(2026,11,22,6),state={pending:{},samples:[],decisions:[],dropped:0}
 const signal={eligible:true,entry:100,stop:99,target:102,relative:1,breadth:1,votes:[1,1,1,1,1],checks:{Benchmark:true}}
 const tick=(dt,bid,ask,s)=>observe(state,{i:3,t:t+dt,bid,ask,signal:s})
 tick(0,99,100,signal);assert.equal(state.samples.length,0)
 tick(100,100,100.05);tick(200,102,103)
 assert.equal(state.samples[0].fill,100.05);assert.ok(state.samples[0].r<1.95)
 tick(500,100,100,signal);tick(20000,102,103);assert.equal(state.dropped,1)
})
test('Cloud storage, stale writer, authorisation, promotion and rollback',async()=>{
 const db=new DatabaseSync(':memory:')
 db.exec(fs.readFileSync('drizzle/0000_sessions.sql','utf8'))
 const DB={prepare(sql){let args=[];const st=db.prepare(sql);return {
 bind(...a){args=a;return this},first(){return st.get(...args)||null},all(){return {results:st.all(...args)}},run(){return {meta:st.run(...args)}}}}}
 const worker=(await import('./site.mjs')).default
 const call=(p,body,user=false)=>worker.fetch(new Request('https://unit.test/'+p,{method:body?'POST':'GET',headers:{'content-type':'application/json',origin:'https://unit.test',...(user?{'oai-authenticated-user-id':'owner'}:{})},body:body&&JSON.stringify(body)}),{DB})
 const d=day(Date.now()),payload={day:d,snapshot:{book:{}},samples:[],decisions:[],previous:0}
 assert.equal((await call('sync',payload,true)).status,403)
 assert.equal((await call('sync',payload)).status,200)
 assert.equal((await call('sync',payload)).status,409)
 assert.equal((await (await call('state')).json()).day,d)
 const m=train(rows()),select=value=>call('control',{name:'active',value},true)
 await call('report',review(m,[]));assert.equal((await select(m.version)).status,409)
 await call('report',review(m,rows(36).map(s=>({...s,version:m.version,p:predict(m.weights,s.x)}))))
 assert.equal((await select(m.version)).status,200)
 assert.equal((await (await call('state')).json()).active.version,m.version)
 await select('rules');assert.equal((await (await call('state')).json()).active,null)
 assert.equal((await call('control',{name:'stop',value:d},true)).status,200)
 db.close()
})
test('V3 decoder rejects truncated frames and leaves empty packets empty',()=>{
 const {decode,keys}=require('./quotes.cjs')
 assert.equal(new Set(keys).size,16)
 assert.deepEqual(decode(new Uint8Array()),[])
 assert.throws(()=>decode(Uint8Array.from([18,16,1])))
})
test('Private phone authorisation disallows service access and cross-site submission',async()=>{
 const w=(await import('./site.mjs')).default
 for(const headers of [{},{'oai-authenticated-user-id':'owner',origin:'https://other.test'}]){
  const req=new Request('https://unit.test/phone/authorize',{method:'POST',headers:{...headers,'content-type':'application/json'},body:'{}'})
  assert.equal((await w.fetch(req,{})).status,403)
 }
})
test('V3 auth reports broker code without exposing input or upstream message',async t=>{
 const w=(await import('./site.mjs')).default
 const send=()=>w.fetch(new Request('https://unit.test/phone/authorize',{method:'POST',headers:{origin:'https://unit.test','oai-authenticated-user-id':'owner','content-type':'application/json'},body:JSON.stringify({token:'Bearer test-only'})}),{})
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  assert.equal(opts.headers.Authorization,'Bearer test-only')
  return Response.json({errors:[{errorCode:'UDAPI100050',message:'test-only'}]},{status:401})
 })
 const response=await send()
 assert.equal(response.status,401)
 assert.deepEqual(await response.json(),{stage:'authorisation',broker:401,code:'UDAPI100050'})
})
