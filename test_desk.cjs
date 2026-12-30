// Unit inputs never enter the running application.
const assert=require('node:assert/strict'),{PassThrough}=require('node:stream')
const input=new PassThrough(),events=[]
let t=Math.floor((Date.now()+19800000)/86400000)*86400000+13500000
const server=require('./desk.cjs')(input,e=>events.push(JSON.stringify(e)),()=>t)
server.listen(0,'127.0.0.1',async()=>{
 try{
 const url='http://127.0.0.1:'+server.address().port
 const read=async()=> (await fetch(url+'/state')).json()
 const mode=m=>fetch(url+'/mode',{method:'POST',headers:{origin:url,'x-mode':m}})
 assert.equal((await mode('manual')).status,200)
 assert.equal((await read()).mode,'manual')
 assert.equal((await mode('live')).status,409)
 await mode('paper')
 for(let k=0;k<=30;k++,t+=60000){
  for(const i of [0,1,3,4,5,6,7,8,9,13,14]){
   const p=100+k*.05
   input.write(JSON.stringify([i,p,t,p-.01,p,k*100,20,20])+'\n')
  }
 }
 const first=await read()
 assert.equal(first.book.open.length,0)
 assert.equal(first.rows.length,13)
 assert.equal(first.book.queue.length,0)
 t-=59000
 for(const i of [0,1,3,4,5,6,7,8,9,13,14])input.write(JSON.stringify([i,101.5,t,101.49,101.5,3100,20,20])+'\n')
 t+=1000
 const state=await read()
 assert.equal(state.book.open.length,0)
 assert.equal(state.book.count,0)
 assert.equal((await mode('manual')).status,200)
 assert.equal((await fetch(url+'/halt',{method:'POST'})).status,404)
 assert.equal((await fetch(url+'/halt',{method:'POST',headers:{origin:url,'x-paper':'stop'}})).status,200)
 for(const x of state.book.open)input.write(JSON.stringify([x.i,101,t,101,101.01,3200,50,50])+'\n')
 assert.equal((await read()).book.log.length,0)
 input.end()
 assert.equal((await read()).ended,true)
 console.log('Private desk checks passed')
 }finally{server.close()}
})
