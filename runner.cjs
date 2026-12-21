const {Book,analyse,names}=require('./dist/engine.js')
const {features,predict}=require('./cloud/model.cjs')
const book=new Book(),bars=new Map()
function evaluate(i,b,t,bid,ask){
 const s=analyse(b.a),index=i>=13?i-13:0,bench=bars.get(index)
 const benchmark=bench&&Math.abs(t-book.last[index])<=5000&&bench.a.length>=10
   ?bench.a.at(-1)>bench.a.at(-10):null
 const freshStocks=[...bars].filter(([k,v])=>k>=3&&k<13&&Math.abs(t-book.last[k])<=5000&&v.a.length>=6)
 const breadth=freshStocks.length>=6?freshStocks.filter(([,v])=>v.a.at(-1)>v.a.at(-6)).length/freshStocks.length:null
 const volume=b.vol.slice(-11,-1)
 const relative=volume.length===10&&volume.every(v=>v>0)?b.vol.at(-1)*10/volume.reduce((x,y)=>x+y,0):null
 const checks={'Trend':s.votes[0]&&s.votes[4],'Momentum':s.votes[1],'Above mean':s.votes[2],'Breakout':s.votes[3],
 'Volume':relative===null?null:relative>=1,'Benchmark':benchmark,'Breadth':breadth===null?null:breadth>=.5,
 'Volatility':(s.entry-s.stop)/s.entry<=.015,'Spread':i<3?null:(ask-bid)/bid<=.001}
 const reasons=Object.keys(checks).filter(k=>checks[k]!==true)
 const eligible=i>=3&&!reasons.length
 return {...s,checks,breadth,relative,eligible,reason:i<3?'Index reference only':eligible?'Candidate':reasons.join(', ')}
}
function consume([i,p,t,bid,ask,volume,askSize,bidSize],now=Date.now()){
 if(!Number.isInteger(i)||i<0||i>=names.length||!Number.isFinite(p)||p<=0||!Number.isSafeInteger(t)||Math.abs(now-t)>5000)return
 const min=Math.floor(t/60000)+330,daytime=min%1440
 if(daytime<555||daytime>=930||t<=(book.last[i]||0))return
 if(i>=3&&(![bid,ask,volume,askSize,bidSize].every(Number.isFinite)||bid<=0||ask<bid||bidSize<=0||askSize<=0||volume<0))return
 let b=bars.get(i)
 if(!b||min>b.min+1)b={a:[],vol:[],min,start:volume}
 const closed=min===b.min+1
 if(closed){
  b.a.push(b.p)
  b.vol.push(i>=3?Math.max(0,b.volume-b.start):0)
  b.start=b.volume
 }
 Object.assign(b,{min,p,volume,bid,ask})
 bars.set(i,b)
 if(daytime>=910)book.halt=true
 const signal=closed&&b.a.length>=30?evaluate(i,b,t,bid,ask):null
 if(signal)b.signal=signal
 const existing=book.open.find(x=>x.i===i)
 let veto=false
 if(signal&&consume.active&&signal.eligible){
  const x=features(signal,bid,ask)
  signal.probability=x?predict(consume.active.weights,x):null
  veto=!x||signal.probability<.5
  if(veto)signal.reason='Model veto'
 }
 const setup=!veto&&!consume.blocked&&!book.manual&&signal?.eligible&&daytime<885?{...signal,askSize}:null
 const before=book.count
 if(i<3)book.last[i]=t
 else book.tick(i,existing?bid:ask,t,setup)
 if(signal)signal.action=book.count>before?'Paper buy':existing?'Manage position':book.manual?'Manual review':book.halt?'Locked':daytime>=885?'Entry window closed':setup?'Price or account limit':'Wait'
 return {i,p,t,bid,ask,volume,signal,book}
}
module.exports=Object.assign(consume,{book,bars})
