// Private dashboard, accessible only through loopback. No broker order endpoints.
const http=require('node:http'),fs=require('node:fs'),readline=require('node:readline')
const consume=require('./runner.cjs'),{book,bars}=consume
const {names}=require('./dist/engine.js')
const day=t=>new Date(t+19800000).toISOString().slice(0,10)
const date=day(Date.now())
function createDesk(input,record,fixture=false){
 let ended=false,rejected=0
 readline.createInterface({input}).on('line',line=>{
  if(!line.startsWith('['))return
  let data
  try{data=JSON.parse(line)}catch{rejected++;return}
  if(!Array.isArray(data)||!Number.isSafeInteger(data[2])||Math.abs(data[2])>8e15||day(data[2])!==date){rejected++;return}
  const event=consume(data,fixture?data[2]:Date.now())
  if(event)record(event)
  else rejected++
 }).on('close',()=>{ended=true;book.halt=true;record({event:'feed ended',book})})
 const html=fs.readFileSync(__dirname+'/private.html','utf8')
 return http.createServer((req,res)=>{
  const host='127.0.0.1:'+req.socket.localPort
  const send=(status,type,value)=>{res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'"});res.end(value)}
  if(req.headers.host!==host)return send(403,'text/plain','Forbidden')
  if(req.url==='/halt'&&req.method==='POST'&&req.headers.origin==='http://'+host&&req.headers['x-paper']==='stop'){
   book.halt=true;record({event:'manual stop',book})
   return send(200,'text/plain','OK')
  }
  if(req.method==='GET'&&req.url==='/')return send(200,'text/html',html)
  if(req.method==='GET'&&req.url==='/state'){
   const rows=names.map((name,i)=>{
    const b=bars.get(i)
    return {name,price:b?.p,age:book.last[i]?Date.now()-book.last[i]:null,minutes:b?.a.length||0,signal:b?.signal,history:b?.a.slice(-60)||[]}
   })
   return send(200,'application/json',JSON.stringify({fixture,ended,rejected,rows,book}))
  }
  send(404,'text/plain','Unavailable')
 })
}
if(require.main===module){
 const fixture=process.argv.includes('--fixture')
 const fd=fs.openSync((fixture?'fixture-':'paper-')+date+'.jsonl',fixture?'w':'wx',0o600)
 createDesk(process.stdin,event=>fs.writeSync(fd,JSON.stringify(event)+'\n'),fixture)
 .listen(8765,'127.0.0.1',()=>console.log('Private paper desk http://127.0.0.1:8765'))
}
module.exports=createDesk
