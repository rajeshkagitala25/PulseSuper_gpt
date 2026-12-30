// Private dashboard, accessible only through loopback. No broker order endpoints.
const http=require('node:http'),fs=require('node:fs'),readline=require('node:readline')
const consume=require('./runner.cjs'),{book,bars}=consume
const {names}=require('./dist/engine.js')
const day=t=>new Date(t+19800000).toISOString().slice(0,10)
const date=day(Date.now())
let serverReady=true
function createDesk(input,record,clock=Date.now){
 let ended=false,rejected=0
 readline.createInterface({input}).on('line',line=>{
  if(!serverReady||!line.startsWith('['))return
  let data
  try{data=JSON.parse(line)}catch{rejected++;return}
  if(!Array.isArray(data)||!Number.isSafeInteger(data[2])||Math.abs(data[2])>8e15||day(data[2])!==date){rejected++;return}
  const event=consume(data,clock())
  if(event)record(event)
  else rejected++
 }).on('close',()=>{ended=true;if(Object.keys(book.last).length)record({event:'feed ended',book})})
 const html=fs.readFileSync(__dirname+'/private.html','utf8')
 return http.createServer((req,res)=>{
  const host='127.0.0.1:'+req.socket.localPort
  const send=(status,type,value)=>{res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'"});res.end(value)}
  if(req.headers.host!==host)return send(403,'text/plain','Forbidden')
  if(req.url==='/mode'&&req.method==='POST'&&req.headers.origin==='http://'+host){
   const mode=req.headers['x-mode']
   if(!['paper','manual'].includes(mode)||book.open.length)return send(409,'text/plain','Mode unavailable')
   book.manual=mode==='manual'
   record({event:'mode',mode,book})
   return send(200,'text/plain','OK')
  }
  if(req.url==='/halt'&&req.method==='POST'&&req.headers.origin==='http://'+host&&req.headers['x-paper']==='stop'){
   book.halt=true;record({event:'manual stop',book})
   return send(200,'text/plain','OK')
  }
  if(req.method==='GET'&&req.url==='/')return send(200,'text/html',html)
  if(req.method==='GET'&&req.url==='/state'){
   const rows=names.slice(0,13).map((name,i)=>{
    const b=bars.get(i)
    return {name,bid:b?.bid,ask:b?.ask,price:b?.p,age:book.last[i]?Date.now()-book.last[i]:null,minutes:b?.a.length||0,signal:b?.signal,history:b?.a.slice(-60)||[]}
   })
   return send(200,'application/json',JSON.stringify({mode:book.manual?'manual':'paper',ended,rejected,rows,book}))
  }
  send(404,'text/plain','Unavailable')
 })
}
if(require.main===module){
 const file='paper-v3-'+date+'.jsonl'
 let fd
 function record(e){
  if(!fd)fd=fs.openSync(file,'a',0o600)
  const {book:account,...data}=e
  const snapshot=JSON.stringify([book.count,book.log.length,book.halt,book.sequence])
  if(snapshot!==record.last||e.event){data.account=book;record.last=snapshot}
  fs.writeSync(fd,JSON.stringify(data)+'\n')
 }
 serverReady=false
 const server=createDesk(process.stdin,record)
 if(process.argv.includes('--session'))process.stdin.once('end',()=>server.close())
 server.listen(8765,'127.0.0.1',()=>{
  try{
   if(fs.existsSync(file)){
    const lines=fs.readFileSync(file,'utf8').trim().split('\n')
    for(const line of lines.reverse()){
     const entry=JSON.parse(line)
     if(entry.account){book.restore(entry.account);break}
    }
    if(!book.last||!lines.some(line=>line.includes('"account"')))throw Error('Missing account state')
   }
   serverReady=true
   console.log('Private paper desk http://127.0.0.1:8765')
  }catch(err){console.error('Journal recovery failed. Trading stopped.');process.exit(1)}
 })
}
module.exports=createDesk
