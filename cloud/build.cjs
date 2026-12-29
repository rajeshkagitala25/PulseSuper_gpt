const fs=require('node:fs'),read=f=>fs.readFileSync(f,'utf8')
const bridge=read('cloud/bridge.cjs')
const section=(a,b)=>bridge.slice(bridge.indexOf(a),bridge.indexOf(b))
function wrap(path){return '(()=>{const module={exports:{}};'+read(path)+';return module.exports})()'}
const phone=`(()=>{
 const {FeedHealth}=${wrap('cloud/latency.cjs')}
 const wire=${wrap('cloud/quotes.cjs')},baseEngine=${wrap('dist/engine.js')},ml=${wrap('cloud/model.cjs')}
 const {names}=baseEngine,{train,review,observe,day}=ml
 function makeEngine(){const require=s=>s.includes('model')?ml:baseEngine;return ${wrap('runner.cjs')}}
 ${section('async function history','async function session')}
 ${read('cloud/phone.js').replace('// SHARED_SESSION',section('const {model,progress}=await learn(date)','\n await sync()'))}
})()`
new Function(phone)
const html=read('cloud/mobile.html').replace('/*ORDER_FIELDS*/',()=>read('cloud/order-fields.js')).replace('</html>','<script>'+phone+'</script></html>')
fs.mkdirSync('dist/server',{recursive:true})
fs.mkdirSync('dist/.openai',{recursive:true})
if(!process.argv.includes('--ui-test'))fs.copyFileSync('.openai/hosting.json','dist/.openai/hosting.json')
fs.cpSync('drizzle','dist/drizzle',{recursive:true})
fs.writeFileSync('dist/server/index.js','const html='+JSON.stringify(html)+';\nconst relayWire='+wrap('cloud/quotes.cjs')+';\n'+read('cloud/site.mjs'))
