const assert=require('node:assert/strict'),{PassThrough}=require('node:stream')
const input=new PassThrough(),events=[]
const server=require('./desk.cjs')(input,e=>events.push(JSON.stringify(e)),true)
server.listen(0,'127.0.0.1',async()=>{
 try{
 const url='http://127.0.0.1:'+server.address().port
 const read=async()=> (await fetch(url+'/state')).json()
 const write=(t,p)=>input.write(JSON.stringify([0,p,t])+'\n')
 const day=Math.floor((Date.now()+19800000)/86400000)*86400000
 let t=day+13500000
 for(let k=0;k<31;k++,t+=60000)write(t,100+k*.05)
 write(t-60000,90)
 let state=await read()
 assert.equal(state.book.open.length,1)
 assert.equal(state.rejected,1)
 assert.equal(state.rows[0].signal.score,100)
 assert.equal((await fetch(url+'/halt',{method:'POST'})).status,404)
 assert.equal((await fetch(url+'/halt',{method:'POST',headers:{origin:url,'x-paper':'stop'}})).status,200)
 write(t,101.5)
 assert.equal((await read()).book.log.length,1)
 input.end()
 assert.equal((await read()).ended,true)
 assert.ok(events.length>=34)
 console.log('Private desk checks passed')
 }finally{server.close()}
})
