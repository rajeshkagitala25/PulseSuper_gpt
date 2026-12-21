// Headless paper account. One invocation per IST trading day.
const {Book,analyse}=require('./dist/engine'),fs=require('node:fs')
const book=new Book(),bars=new Map()
function consume([i,p,t],now=Date.now()){
 if(!Number.isInteger(i)||i<0||i>=13||!Number.isFinite(p)||p<=0||!Number.isSafeInteger(t)||Math.abs(now-t)>5000)return
 const min=Math.floor(t/60000)+330,daytime=min%1440
 if(daytime<555||daytime>930||t<=(book.last[i]||0))return
 const b=bars.get(i)||{a:[],min}
 if(min>b.min+1){b.a=[];b.signal=null}
 if(min===b.min+1)b.a.push(b.p)
 const signal=min>b.min&&b.a.length>=30?analyse(b.a):null
 bars.set(i,{a:b.a,min,p,signal:signal||b.signal})
 if(daytime>=910)book.halt=true
 book.tick(i,p,t,daytime<885?signal:null)
 return {i,p,t,signal,book}
}
if(require.main===module){
 const file='paper-'+new Date(Date.now()+19800000).toISOString().slice(0,10)+'.jsonl'
 const fd=fs.openSync(file,'wx',0o600)
 require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
 if(!line.startsWith('['))return
 const event=consume(JSON.parse(line))
 if(event)fs.writeSync(fd,JSON.stringify(event)+'\n')
 }).on('close',()=>console.log('Feed ended. Check simulated positions:',book.open))
}
module.exports=Object.assign(consume,{book,bars})
