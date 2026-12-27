// Only decoded WebSocket frames can advance this clock. REST never calls it.
export class StreamHealth{
 record(ticks,now){
  for(const [i,p,t,bid,ask,,aq,bq] of ticks){
   if(!Number.isFinite(p)||p<=0||!Number.isSafeInteger(t)||t>now+1000||now-t>5000)continue
   this.tick=Math.max(this.tick||0,t)
   if(i<3||![bid,ask,aq,bq].every(x=>Number.isFinite(x)&&x>0)||ask<bid||t<=(this.depth||0))continue
   if(!this.depth||t-this.depth>5000||now-this.received>5000)this.start=t
   this.depth=t
   this.received=now
  }
 }
 view(now){
  const tickFresh=!!this.tick&&now-this.tick<=5000
  const depthFresh=!!this.depth&&now-this.depth<=5000
  const stableMs=depthFresh?this.depth-this.start:0
  return {tickAt:this.tick||null,depthAt:this.depth||null,tickFresh,depthFresh,stableMs,stable:stableMs>=3600000}
 }
}
