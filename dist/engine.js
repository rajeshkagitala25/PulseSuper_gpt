const names=['NIFTY 50','BANK NIFTY','SENSEX','RELIANCE','HDFCBANK','ICICIBANK','TCS','INFY','BHARTIARTL','SBIN','ITC','LT','KOTAKBANK']
const base=[25000,53000,81000,1450,990,1340,3200,1550,1800,830,430,3650,415]
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length
function analyse(a){
 const p=a.at(-1), avg=n=>mean(a.slice(-n)), range=a.slice(-21,-1)
 const votes=[avg(5)>avg(20),p>a.at(-6),p>avg(10),p>Math.max(...range),avg(10)>avg(30)]
 const score=votes.filter(Boolean).length*20
 const d=Math.max(p*.002,3*mean(range.map((v,i)=>Math.abs(v-a.at(i-20)))))
 return {votes,score,entry:p,stop:p-d,target:p+2*d}
}
class Book{
 constructor(){this.open=[];this.log=[];this.pnl=0;this.halt=false;this.last={};this.count=0}
 tick(i,p,t,setup,fresh=true){
 if(!fresh||!(p>0)||!Number.isFinite(p)||!(t>(this.last[i]||0)))return
 this.last[i]=t
 const equity=this.pnl+this.open.reduce((sum,x)=>sum+((x.i===i?p:x.mark)-x.entry)*x.qty,0)
 if(equity<=-1500)this.halt=true
 const o=this.open.find(x=>x.i===i)
 if(o){
 o.mark=p
 if(p<=o.stop||p>=o.target||this.halt)this.close(o,p)
 return
 }
 if(this.halt||!setup||setup.score<100||this.open.length>=2||this.count>=5||this.pnl<=-1500||p<setup.entry||p>setup.entry*1.001)return
 const cash=100000+this.pnl-this.open.reduce((s,x)=>s+x.qty*x.entry,0)
 const qty=Math.floor(Math.min(cash/p,500/(p-setup.stop+p*.001)))
 if(qty<1)return
 this.open.push({...setup,i,qty,entry:p,mark:p,t})
 this.count++
 }
 close(o,p){
 const net=(p-o.entry-(p+o.entry)*.0005)*o.qty
 this.pnl+=net;this.log.unshift({...o,exit:p,net});this.open=this.open.filter(x=>x!==o)
 if(this.pnl<=-1500||this.log.length>=3&&this.log.slice(0,3).every(x=>x.net<0))this.halt=true
 }
}
if(typeof module!='undefined')module.exports={Book,analyse,names}
