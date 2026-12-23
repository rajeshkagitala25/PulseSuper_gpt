// Isolated SQLite, Slack transport and market fixtures. Never contacts a workspace.
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createHmac} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {Book} from '../dist/engine.js'
const code=readFileSync('standalone/worker.mjs','utf8')+'\nexport {heartbeat,equityEvents,observeCommodity,newPaper,queryDesk}'
const {PaperDesk,default:worker,heartbeat,equityEvents,observeCommodity,newPaper,queryDesk}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
const base='https://desk.test',secret='test key'
function fixture(t,hook=false){
 let now=Date.UTC(2026,11,22,5),alarm
 t.mock.method(Date,'now',()=>now)
 const db=new DatabaseSync(':memory:')
 const ctx={storage:{getAlarm:async()=>alarm,setAlarm:async a=>alarm=a,sql:{exec(s,...args){
  const rows=db.prepare(s).all(...args);return {toArray:()=>rows,one:()=>rows[0]}
 }}}}
 const env={SLACK_TEAM_ID:'T1',SLACK_USER_IDS:'U1,U2',SLACK_SIGNING_SECRET:secret}
 if(hook)env.SLACK_WEBHOOK_URL='https://hooks.slack.com/services/A/B/mock'
 const d=new PaperDesk(ctx,env)
 env.DESK={idFromName:()=>1,get:()=>d}
 const command=(text,fields={},delta=0,key=secret)=>{
  const ts=Math.floor(now/1000)+delta
  const body=new URLSearchParams({command:'/pulse',team_id:'T1',user_id:'U1',text,response_url:'ignore-this',...fields}).toString()
  const sig=createHmac('sha256',key).update('v0:'+ts+':'+body).digest('hex')
  return worker.fetch(new Request(base+'/slack/commands',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded','x-slack-signature':'v0='+sig,'x-slack-request-timestamp':String(ts)},body}),env)
 }
 const send=()=>d.fetch(new Request(base+'/slack/test',{method:'POST',headers:{origin:base,'content-type':'application/json'},body:'{}'}))
 return {ctx,env,d,command,send,advance:n=>now+=n,events:()=>db.prepare('SELECT * FROM audit ORDER BY rowid').all()}
}
test('Require valid Slack signature, time, team, caller and slash command. Reject replays across restart.',async t=>{
 const {command,ctx,env,events}=fixture(t)
 for(const args of [['status',{team_id:'T2'}],['status',{user_id:'U3'}],['status',{command:'/other'}],['health',{},301],['health',{},-301],['pnl',{},0,'wrong']])
  assert.equal((await command(...args)).status,403)
 assert.equal((await command('status')).status,200)
 const restored=new PaperDesk(ctx,env);env.DESK.get=()=>restored
 assert.equal((await command('status')).status,403)
 assert.equal(events().length,1)
 assert.doesNotMatch(JSON.stringify(events()),/ignore-this|test key/)
 delete env.SLACK_TEAM_ID
 assert.equal((await command('health')).status,403)
})
test('Commands are ephemeral and cannot activate MCX, mutate controls or execute orders',async t=>{
 const {d,command,events}=fixture(t)
 for(const text of ['positions','accuracy','pnl','report weekly','trend nifty','trend naturalgas','health','rejected','explain PS-001','stop','start mcx','buy gold','pause secret-data']){
  const r=await (await command(text)).json()
  assert.equal(r.response_type,'ephemeral')
  if(/^(stop|start|buy|pause)/.test(text))assert.match(r.text,/Read only/)
 }
 assert.equal(d.mcx,undefined);assert.deepEqual((await d.api('/state')).controls,{})
 assert.doesNotMatch(JSON.stringify(events()),/secret-data/)
})
test('429 respects retry-after and restart. Test messages deduplicate. Permanent error stops retries.',async t=>{
 const {d,send,events,advance,ctx,env}=fixture(t,true)
 let calls=0
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  assert.equal(url,env.SLACK_WEBHOOK_URL);assert.doesNotMatch(opts.body,/hooks.slack|test key/)
  calls++
  return calls===1?new Response('',{status:429,headers:{'Retry-After':'10'}}):calls===2?new Response('ok'):new Response('',{status:403})
 })
 await send();await d.sending;await send();await d.sending
 assert.equal(events().length,1);assert.equal(events()[0].delivery,'queued')
 const other=new PaperDesk(ctx,env)
 advance(9000);heartbeat(other);await other.sending;assert.equal(calls,1)
 advance(1100);heartbeat(other);await other.sending;assert.equal(events()[0].delivery,'sent')
 advance(60000);await send();await d.sending;assert.equal(events().at(-1).delivery,'failed')
})
test('Local audit links both ledgers, partial exits and costs. Daily reports stay unique.',async t=>{
 const {d,events,advance,ctx,env}=fixture(t),now=Date.now(),b=new Book()
 d.engine={book:b};d.date='2026-12-22'
 const record=()=>equityEvents(d,{book:b,transitions:[b.events[0]]})
 b.propose(3,now,{entry:100,target:105,stop:97,eligible:true,askSize:2});record()
 b.tick(3,100.05,now+1,b.queue.shift());record()
 b.tick(3,106,now+2,null,true,106,1);record()
 b.tick(3,105,now+3);record()
 assert.deepEqual(events().map(e=>e.action),['Armed','Opened','Partial exit','Closed'])
 assert.match(queryDesk(d,'explain '+b.log[0].id),/slippage 0.05/)
 const r={asset:'GOLD',key:'MCX_FO|5',name:'Gold',mult:1,expiry:now+5*86400000,tick:1,price:100}
 const book=newPaper(now)
 d.mcx={book,active:true,rows:[r]}
 book.armed.push({...r,created:now,until:now+5000,trigger:100,stop:95,target:111})
 for(const [k,bid] of [100,106,112].entries())observeCommodity(d,r,{bid,ask:bid,bidQty:1,askQty:1,volume:1},now+k+1)
 assert.deepEqual(events().slice(-3).map(e=>e.action),['Opened','Trailing','Closed'])
 assert.ok(JSON.parse(events().at(-1).detail).costs>0)
 assert.match(queryDesk(d,'report weekly'),/MCX · 1 entries · 1 closed · 1 wins/)
 advance(48500000);heartbeat(d);heartbeat(new PaperDesk(ctx,env))
 assert.equal(events().filter(e=>e.action==='Daily report').length,2)
 assert.ok(events().every(e=>e.delivery==='local'))
})
test('Webhook network failure stays isolated and retries stop after five attempts',async t=>{
 const {d,send,events,advance}=fixture(t,true)
 t.mock.method(globalThis,'fetch',async()=>{throw Error('private diagnostics')})
 await send();await d.sending
 for(let i=0;i<6;i++){advance(60000);heartbeat(d);await d.sending}
 assert.equal(events()[0].tries,5);assert.equal(events()[0].delivery,'failed')
 assert.doesNotMatch(JSON.stringify(events()),/private diagnostics/)
})
test('Missing, blank and malformed webhook diagnostics never reveal credentials or send',async t=>{
 const {d,env,send,events}=fixture(t)
 let calls=0
 t.mock.method(globalThis,'fetch',async()=>{calls++;return new Response('ok')})
 for(const [value,pattern] of [[undefined,/missing/],['   ',/empty/],['https://hooks.slack.com.example.org/services/A/B/hidden',/invalid format/],['"https://hooks.slack.com/services/A/B/hidden"',/invalid format/]]){
  env.SLACK_WEBHOOK_URL=value
  const res=await send()
  assert.equal(res.status,409)
  const {message}=await res.json()
  assert.match(message,pattern)
  const data=await (await d.fetch(new Request(base+'/audit'))).json()
  assert.equal(data.alertIssue,message)
  assert.doesNotMatch(JSON.stringify(data),/hidden/)
 }
 assert.equal(events().length,0);assert.equal(calls,0)
})
test('Webhook alone works with surrounding whitespace and no user ID',async t=>{
 const {d,env,send,events}=fixture(t,true)
 delete env.SLACK_USER_IDS
 const expected=env.SLACK_WEBHOOK_URL
 env.SLACK_WEBHOOK_URL=' \n'+expected+'\r\n'
 let target
 t.mock.method(globalThis,'fetch',async url=>{target=url;return new Response('ok')})
 assert.equal((await send()).status,200);await d.sending
 assert.equal(target,expected);assert.equal(events()[0].delivery,'sent')
})
test('Authenticated audit compares Worker and runner without exposing or trusting caller bindings',async t=>{
 const {env}=fixture(t)
 crypto.subtle.timingSafeEqual=(a,b)=>Buffer.from(a).equals(Buffer.from(b));t.after(()=>delete crypto.subtle.timingSafeEqual)
 const outer={...env,DASHBOARD_PASSWORD:'z'.repeat(32),SLACK_WEBHOOK_URL:'https://hooks.slack.com/services/A/B/private'}
 const req=new Request(base+'/audit',{headers:{authorization:'Basic '+btoa('owner:'+outer.DASHBOARD_PASSWORD),'x-pulse-bindings':'0000'}})
 const body=await (await worker.fetch(req,outer)).json()
 assert.match(body.diagnostics,/Worker — none · Missing in runner — SLACK_WEBHOOK_URL$/)
 assert.doesNotMatch(JSON.stringify(body),/private|test key|U1,U2|hooks.slack.com/)
})
test('Delivery diagnostics retain only status or recognised Slack errors',async t=>{
 const {send,d,events,advance}=fixture(t,true)
 let body='no_service'
 t.mock.method(globalThis,'fetch',async()=>new Response(body,{status:404}))
 await send();await d.sending
 assert.equal(JSON.parse(events()[0].detail).transport,'HTTP 404 · no_service')
 advance(60000);body='sensitive upstream message'
 await send();await d.sending
 assert.equal(JSON.parse(events()[1].detail).transport,'HTTP 404')
 assert.doesNotMatch(JSON.stringify(events()),/sensitive/)
})
test('Cloudflare deployments retain dashboard variables',()=>{
 assert.equal(JSON.parse(readFileSync('wrangler.jsonc','utf8')).keep_vars,true)
})
test('Workers-compatible Slack transport refuses redirects without disclosure or retries',async t=>{
 const {send,d,events}=fixture(t,true)
 let calls=0,mode
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  calls++;mode=options.redirect
  return new Response('private response',{status:307,headers:{location:'https://example.invalid/private'}})
 })
 await send();await d.sending
 assert.equal(mode,'manual');assert.equal(calls,1)
 assert.equal(events()[0].delivery,'failed')
 assert.equal(JSON.parse(events()[0].detail).transport,'HTTP 307 · redirect blocked')
 assert.doesNotMatch(JSON.stringify(events()),/private response|example.invalid/)
})
test('Overnight Slack commands distinguish status, socket age, realised net, win rate and summary',async t=>{
 const {d,advance,command}=fixture(t)
 advance(-9*3600000)
 d.mcx={active:true,ws:{},rows:[{processed:Date.now()-5555683}],book:newPaper(Date.now())}
 const replies=[]
 for(const cmd of ['status','health','pnl','accuracy','report'])replies.push((await (await command(cmd)).json()).text)
 assert.equal(new Set(replies).size,5)
 assert.doesNotMatch(replies[0],/Outside session · Outside session/)
 assert.match(replies[1],/1h 32m ago/)
 assert.match(replies[2],/₹0.00 realised/)
 assert.match(replies[3],/win rate unmeasured/)
 d.mcx.book.log=[{net:1},{net:0},{net:-1}]
 assert.match(queryDesk(d,'accuracy'),/1 wins · 1 losses · 1 flat · 33.3%/)
})
test('08:50 IST scheduled broker probe closes temporary socket and reports once without starting a ledger',async t=>{
 const {env,d,events,advance}=fixture(t)
 advance(-100*60000)
 env.UPSTOX_ANALYTICS_TOKEN='fixture'
 let closed=0,subscribed=0,pending
 env.DESK.get=()=>({fetch:url=>d.fetch(new Request(url))})
 t.mock.method(globalThis,'fetch',async url=>String(url).includes('api.upstox.com')?Response.json({data:{authorized_redirect_uri:'wss://stream.upstox.com/probe'}}):
  {webSocket:{accept(){},send(){subscribed++},close(){closed++}}})
 const cron=JSON.parse(readFileSync('wrangler.jsonc','utf8')).triggers.crons.find(x=>x==='20 3 * * 1-5')
 assert.ok(cron)
 for(let n=0;n<2;n++){
  await worker.scheduled({cron},env,{waitUntil(p){pending=p}})
  await pending
 }
 assert.equal(closed,1);assert.equal(subscribed,1);assert.equal(events().length,1)
 assert.match(queryDesk(d,'health'),/socket passed/)
 assert.equal(d.engine,undefined);assert.equal(d.mcx,undefined)
 advance(86400000);delete env.UPSTOX_ANALYTICS_TOKEN
 await d.morningCheck()
 assert.match(queryDesk(d,'health'),/Failed · Missing UPSTOX/)
})
test('Only the morning broker check posts health, including across reconnects and restarts',async t=>{
 const {ctx,d,env,events,advance}=fixture(t,true)
 const posts=[]
 t.mock.method(globalThis,'fetch',async(url,opts)=>{posts.push(JSON.parse(opts.body).text);return new Response('ok')})
 await d.morningCheck();await d.sending
 for(const connected of [false,true,false,true]){
  advance(10000)
  d.ws=connected?{}:null
  heartbeat(d);await d.sending
 }
 assert.ok(events().filter(e=>e.action==='Health').length>=4)
 ctx.storage.sql.exec("UPDATE audit SET delivery='queued' WHERE action='Health'")
 const restarted=new PaperDesk(ctx,env)
 await restarted.morningCheck();heartbeat(restarted);await restarted.sending
 assert.ok(events().filter(e=>e.action==='Health').every(e=>e.delivery==='local'))
 assert.equal(posts.length,1);assert.match(posts[0],/Broker check/)
 assert.match(queryDesk(restarted,'health'),/Feed health/)
 advance(86400000);await restarted.morningCheck();await restarted.sending
 assert.equal(posts.length,2)
})
