// currentTs is the broker message time. Device clock skew affects these estimates.
class FeedHealth{
 constructor(){this.samples=[];this.symbols=new Set();this.late=0;this.last=0}
 record(events,now=Date.now()){
  if(!events.length)return
  const ts=events[0][2],delay=now-ts
  if(!Number.isSafeInteger(ts)||Math.abs(delay)>5000){this.late++;return}
  this.samples.push(delay)
  if(this.samples.length>120)this.samples.shift()
  this.last=ts
  for(const [i,p] of events)if(Number.isFinite(p)&&p>0)this.symbols.add(i)
 }
 summary(){
  const a=[...this.samples].sort((a,b)=>a-b)
  return {last:this.last,count:a.length,coverage:this.symbols.size,late:this.late,median:a[Math.floor(a.length*.5)],p95:a[Math.ceil(a.length*.95)-1]}
 }
}
module.exports={FeedHealth}
