// Fixed-scale features from closed bars. Never train on model decisions or future values.
function features(s,bid,ask){
 if(!s||s.relative==null||s.breadth==null||s.checks.Benchmark==null||!(ask>=bid&&bid>0))return null
 const x=[1,...s.votes.map(Number),Number(s.checks.Benchmark),2*s.breadth-1,
 Math.min(3,s.relative)/3,Math.min(1,(s.entry-s.stop)/s.entry*100),Math.min(1,(ask-bid)/bid*1000)]
 return x.every(Number.isFinite)?x:null
}
function predict(w,x){
 if(!x||w.length!==x.length)throw Error('Feature mismatch')
 return 1/(1+Math.exp(-w.reduce((z,v,i)=>z+v*x[i],0)))
}
function fit(a){
 const weights=a[0].x.map(()=>0)
 for(let k=0;k<120;k++){
  const g=weights.map(()=>0)
  for(const {x,r} of a){
   const d=predict(weights,x)-Number(r>0)
   for(let j=0;j<x.length;j++)g[j]+=x[j]*d
  }
  weights.forEach((v,j)=>weights[j]-=.3*(g[j]/a.length+(j?.015*v:0)))
 }
 return weights
}
function stats(rows,w){
 let wins=0,accepted=0,net=0,base=0,brier=0,threshold=0
 for(const s of rows){
  const p=predict(w,s.x)
  brier+=(p-Number(s.r>0))**2
  if(!s.eligible)continue
  threshold++
  base+=s.r
  if(p>=.5){accepted++;net+=s.r;if(s.r>0)wins++}
 }
 return {wins,accepted,net,base,threshold,brier:brier/rows.length}
}
function train(rows){
 const a=rows.filter(s=>s.x?.length===11&&s.x.every(Number.isFinite)&&Number.isFinite(s.r)&&s.t<s.end&&s.day===day(s.t)&&s.day===day(s.end)).sort((a,b)=>a.t-b.t)
 const days=[...new Set(a.map(s=>s.day))]
 const state={days:days.length,n:a.length}
 if(days.length<30||a.length<200)return state
 const boundary=days.at(-6)
 const dev=a.filter(s=>s.day<boundary),test=a.filter(s=>s.day>=boundary)
 if(!dev.some(s=>s.r>0)||!dev.some(s=>s.r<=0)||dev.length<140||test.length<30)return state
 const folds=[]
 for(const offset of [-14,-10]){
  const start=days.at(offset),stop=days.at(offset+4)
  const before=dev.filter(s=>s.day<start),after=dev.filter(s=>s.day>=start&&s.day<stop)
  folds.push(stats(after,fit(before)))
 }
 const weights=fit(dev),report=stats(test,weights)
 return {...state,version:days.at(-1),boundary,weights,folds,report,
 qualified:report.accepted>=20&&report.net>0&&report.net>report.base&&folds.every(f=>f.net>=f.base&&f.accepted>=5)}
}
function day(t){return new Date(t+19800000).toISOString().slice(0,10)}
// At most one observation per symbol at a time. First subsequent executable ask;
// reject gaps instead of inventing exits. Every policy sees the same candidate set.
function observe(state,e,shadow){
 const {i,t,signal:s,bid,ask}=e
 for(const v of e.transitions||[])state.decisions.push([v.t,v.i,v.action,v.reason,null,v.entry,v.stop,v.target,v.id])
 if(i<3)return
 if(e.exitOnly&&(!state.pending[i]?.fill||Math.floor(t/60000+330)%1440<930)){
  if(state.pending[i]){delete state.pending[i];state.dropped++}
  return
 }
 const m=Math.floor(t/60000+330)%1440
 const o=state.pending[i]
 if(o){
  if(t-o.last>15000){delete state.pending[i];state.dropped++}
  else if(t>o.last){
   o.last=t
   if(!o.fill){
    if(ask<o.entry||ask>o.entry*1.001||m>=915){delete state.pending[i];state.dropped++}
    else o.fill=ask
   }else if(bid>=o.target||bid<=o.stop||m>=930){
    state.samples.push({...o,end:t,r:(bid-o.fill-(bid+o.fill)*.0005)/(o.fill-o.stop)})
    delete state.pending[i]
   }
  }
 }
 if(!s)return
 const x=features(s,bid,ask),p=shadow&&x?predict(shadow.weights,x):null
 state.decisions.push([t,i,s.action,s.reason,p,s.entry,s.stop,s.target])
 if(!x||state.pending[i]||m>=915||!s.votes[3])return
 state.pending[i]={t,last:t,i,x,day:day(t),entry:s.entry,target:s.target,stop:s.stop,eligible:s.eligible,p,version:shadow?.version||null}
}
module.exports={features,predict,fit,train,observe,day,stats}

function review(model,rows){
 const shadowRows=rows.filter(s=>s.version===model.version&&s.day>model.version&&s.eligible&&Number.isFinite(s.p))
 const shadow={days:new Set(shadowRows.map(s=>s.day)).size,n:shadowRows.length,base:0,net:0,wins:0,accepted:0}
 for(const s of shadowRows){
  shadow.base+=s.r
  if(s.p>=.5){shadow.net+=s.r;shadow.accepted++;if(s.r>0)shadow.wins++}
 }
 const complete=shadow.n>=30&&shadow.days>=5
 return {...model,shadow,complete,approvedForReview:!!(model.qualified&&complete&&shadow.accepted>=10&&shadow.net>0&&shadow.net>shadow.base)}
}
module.exports.review=review
