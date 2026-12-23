// Separate unleveraged one-lot paper ledger. No broker order path.
function newPaper(now){
 return {day:day(now),count:0,net:0,losses:0,open:[],log:[],armed:[]}
}
const mcxGroup=key=>key.replace(/PETAL$|MIC$|OILM$/g,x=>x==='OILM'?'OIL':'').replace('NATGASMINI','NATURALGAS')
const mcxNet=(o,bid)=>(bid-o.entry-.0005*(bid+o.entry))*o.mult
function guardPaper(b){
 const equity=b.net+b.open.reduce((n,o)=>n+mcxNet(o,o.bid),0)
 if(b.capped&&(equity<=-1500||b.losses>=3))b.lock='Loss lock'
 if(b.lock){b.armed=[];for(const o of b.open)o.exitReason??=b.lock}
}
function paperGate(b,r,ask,t){
 const min=Math.floor(t/60000+330)%1440
 if(b.lock)return b.lock
 if(day(t)!==b.day||min<540||min>=1350)return 'Outside entry window'
 if(!currentMonth(r.expiry,t))return 'Outside current month'
 if(r.expiry-t<=86400000)return 'Expiry guard'
 if(b.open.length>=2||(b.capped&&b.count>=5))return 'Position or daily limit'
 if(b.open.some(o=>o.group===mcxGroup(r.asset)))return 'Related contract already open'
 if(b.open.some(o=>t-o.time>5000))return 'Stale position'
 if(t<(r.cooldown||0))return 'Cooldown'
 if(!(r.mult>0&&r.tick>0))return 'Unknown lot terms'
 if(ask*r.mult*1.0005+b.open.reduce((n,o)=>n+o.entry*o.mult,0)>500000+b.net)return 'One lot exceeds available paper cash'
 return ''
}
function expireMcx(b,t){
 b.armed=b.armed.filter(x=>x.until>=t)
}
export function mcxPaper(b,r,q,t){
 const {bid,ask,bidQty,askQty,volume}=q
 const minute=Math.floor(t/60000),m=(minute+330)%1440
 if(t<=(r.processed||0))return
 r.processed=t
 expireMcx(b,t)
 const o=b.open.find(x=>x.key===r.key)
 const hasBid=Number.isFinite(bid)&&bid>0&&bidQty>=1
 if(o&&hasBid){
  o.bid=bid;o.time=t
  guardPaper(b)
  if(day(t)!==b.day||m>=1370)o.exitReason??='Time exit'
  if(bid<=o.stop||bid>=o.target)o.exitReason??=bid<=o.stop?'Stop':'Target'
  if(o.exitReason){
   const net=mcxNet(o,bid)
   b.net+=net;b.losses=net<0?b.losses+1:0
   b.log.unshift({...o,net,exit:bid,closed:t})
   b.open=b.open.filter(x=>x!==o)
   r.cooldown=t+180000;r.reason=o.exitReason
   guardPaper(b);return true
  }
  if(bid>=o.entry+o.risk)o.stop=Math.max(o.stop,Math.ceil(o.entry*1.00101/r.tick)*r.tick)
 }
 if(r.min!==minute){
  if(r.min!==minute-1){r.bars=[];r.vol=[];r.ranges=[];r.base=volume}
  else{
   r.ranges=[...(r.ranges||[]),Math.max(r.high??r.close,r.bars.at(-1)??r.close)-Math.min(r.low??r.close,r.bars.at(-1)??r.close)].slice(-14)
   r.bars=[...r.bars,r.close].slice(-120)
   r.vol=[...r.vol,Math.max(0,r.volume-r.base)].slice(-11)
   r.base=r.volume
  }
 }
 const boundary=r.min!==minute
 if(boundary)r.high=r.low=r.price
 r.high=Math.max(r.high??r.price,r.price);r.low=Math.min(r.low??r.price,r.price)
 Object.assign(r,{min:minute,close:r.price,volume:volume||0})
 if(o){r.reason=hasBid?'Managing position':'Waiting for exit bid';return}
 const good=hasBid&&Number.isFinite(ask)&&ask>=bid&&askQty>=1&&(ask-bid)/bid<=.001
 const gate=good?paperGate(b,r,ask,t):'Waiting for tight bid and ask'
 const a=b.armed.find(x=>x.key===r.key)
 if(a&&t>a.created){
  b.armed=b.armed.filter(x=>x!==a)
  if(gate||ask<a.trigger||ask>a.trigger*1.001){r.reason=gate||'Trigger moved';return}
  const risk=ask-a.stop
  if(ask>=a.target){r.reason='Target passed';return}
  if(b.capped&&(risk+.001*ask)*r.mult>500){r.reason='One lot exceeds risk cap';return}
  b.open.push({...a,entry:ask,risk,bid,time:t,filledAt:t})
  b.count++;r.reason='Paper fill';return true
 }
 if(b.lock){r.reason=b.lock;return}
 if(r.bars.length<30){r.reason='Warm-up '+r.bars.length+'/30';return}
 if(!boundary){if(r.reason==='Waiting for next ask')r.reason='Trigger expired';return}
 const s=baseEngine.analyse(r.bars,r.ranges),avg=r.vol.slice(0,-1).reduce((x,y)=>x+y,0)/10
 const stop=Math.floor(s.stop/r.tick)*r.tick,target=Math.ceil(s.target/r.tick)*r.tick
 r.reason=gate||(!s.votes[0]||!s.votes[1]||!s.votes[2]||!s.votes[4]||s.regime!=='Uptrend'?'Trend or momentum':
  s.strategy==='Watch'?'Waiting for breakout or pullback':!(avg>0&&r.vol.at(-1)>=avg)?'Low relative volume':
  !(stop>0&&stop<s.entry)||(b.capped&&(s.entry-stop+s.entry*.001)*r.mult>500)?'Risk cap':'')
 if(r.reason)return
 b.armed.push({key:r.key,name:r.name,group:mcxGroup(r.asset),mult:r.mult,trigger:s.entry,stop,target,plan:s.plan,created:t,until:t+15000,strategy:s.strategy})
 r.reason='Waiting for next ask'
}
