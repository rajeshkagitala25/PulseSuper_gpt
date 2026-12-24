const fs=require('node:fs'),read=p=>fs.readFileSync(p,'utf8')
const bridge=read('cloud/bridge.cjs')
const section=(a,b)=>bridge.slice(bridge.indexOf(a),bridge.indexOf(b))
function wrap(path){return '(()=>{const module={exports:{}};'+read(path)+';return module.exports})()'}
const html=read('cloud/mobile.html').replace(/<section id=setup>.*?<\/section>/s,
 '<section id=setup><h2>Upstox V3 · Cloud runner</h2><p id=cloudStatus>Checking worker…</p><button id=verify>Verify broker</button><p id=verification role=status></p></section>')
 .replace('/*MCX_DIRECTORY*/{}',()=>JSON.stringify(Object.fromEntries(Object.values(JSON.parse(read('cloud/mcx.json'))).flat().map(([expiry,key,name,mult])=>[key,{expiry,name,mult}]))))
 .replace('/*EQUITY_KEYS*/[]',()=>JSON.stringify(require('./quotes.cjs').keys))
 .replace('<p id=latency>', '<p id=screenFeed>Connecting quote stream…</p><p id=latency>')
 .replace('<div class=cols>',()=>read('cloud/lab.html')+'<div class=cols>')
 .replace('function draw(){',()=>read('cloud/notifier-ui.js')+'\n'+read('cloud/lab-ui.js')+'\nfunction draw(){queuePaint();drawNotifier(data?.notifier);drawDepth(data?.depth);drawLab(data?.lab);')
 .replace('<div data-view=Settings hidden>',()=>'<div data-view=Settings hidden>'+read('cloud/notifier.html')+read('cloud/audit.html'))
 .replace('<div data-view=Markets',()=>read('cloud/mcx.html').replace('<!-- TRADES -->',()=>{
   const table=read('cloud/mobile.html').match(/<div id=positions .*?<\/table><\/div>/s)[0]
   return table.replace('id=positions','id=mcxPositions').replace('id=tradeRows','id=mcxTradeRows').replace('Execution tracker','MCX trades')
  })+'<div data-view=Markets')
 .replace("'Markets','Model'","'Markets','MCX','Model'")
 .replace('>Stop entries<','>Stop equities<')
 .replace("'Sensex','Equities']","'Sensex','Equities','MCX']")
 .replace('let data,localQuote=null',()=> "let data,localQuote=null\n"+read('cloud/mcx-ui.js').replace('function drawMcx(){','function drawMcx(){queuePaint();')+"\n"+read('cloud/dashboard-feed.js')+"\n")
 .replace("draw()}catch","updateMcx(data.mcx);data.mcx=mcxData;draw();put('cloudStatus',data.runner+' · Weekdays 09:00–15:35 IST. This tab can close.')}catch")
 .replace('refresh();setInterval',`$('verify').onclick=async()=>{
 $('verify').disabled=true;put('verification','Checking V3 authorisation and socket…')
 try{const r=await fetch('/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
 put('verification',r.status===401?'Sign in again.':(await r.json().catch(()=>null))?.message||'Verification failed · HTTP '+r.status)}catch{put('verification','Dashboard request failed. Check connectivity and sign-in.')}
 finally{$('verify').disabled=false}}
refresh();setInterval`)
const init=section('const prior=await api',' const feed=spawn').replace('if(saved)book.restore(saved.book)',`if(saved){
 book.restore(saved.book)
 if(saved.bars)for(const [k,v] of saved.bars)bars.set(k,v)
 }`).replace('const snapshot={rows,book','const snapshot={health:meter.summary(),bars:[...bars].map(([k,b])=>[k,{...b,a:b.a.slice(-120),vol:b.vol.slice(-12)}]),rows,book')
const result=`const html=${JSON.stringify(html)}
const schema=${JSON.stringify(read('drizzle/0000_sessions.sql').replaceAll('CREATE TABLE ','CREATE TABLE IF NOT EXISTS ').split('--> statement-breakpoint'))}
const wire=${wrap('cloud/quotes.cjs')},baseEngine=${wrap('dist/engine.js')},ml=${wrap('cloud/model.cjs')}, {FeedHealth}=${wrap('cloud/latency.cjs')}
const {names}=baseEngine,{train,review,observe,day}=ml
function makeEngine(){const require=s=>s.includes('model')?ml:baseEngine;return ${wrap('runner.cjs')}}
${read('cloud/site.mjs').replace("connect-src 'self'","connect-src 'self' wss://pulsesuper-gpt.rajeshkagitala.workers.dev").replace('export default','const backend=')}
const mcxCatalog=${read('cloud/mcx.json')}
${read('cloud/mcx-paper.mjs')}
${read('cloud/mcx.mjs')}
${read('cloud/communication.mjs')}
${read('cloud/dashboard-feed.mjs')}
${read('cloud/lab.mjs')}
${read('cloud/depth.mjs')+'\n'+read('cloud/notifier.mjs')}\n${read('cloud/always.mjs').replace('// LEARN',section('async function history','async function session')).replace('// SESSION',init)}
`
fs.mkdirSync('standalone',{recursive:true})
fs.writeFileSync('standalone/worker.mjs',result)
