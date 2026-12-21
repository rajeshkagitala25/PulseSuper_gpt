const $=id=>document.getElementById(id),fmt=x=>x.toLocaleString('en-IN',{maximumFractionDigits:2,minimumFractionDigits:2}),put=(id,v)=>$(id).innerHTML=v
let book=new Book(),selected=0,time=675,paused=false,seed=33,historyData=base.map(x=>[x]),journal=[]
const rand=()=> (seed=seed*16807%2147483647)/2147483647
function step(init=false){
 time++
 historyData.forEach((a,i)=>{
 const s=a.length>=30?analyse(a):null
 const p=a.at(-1)*(1+(rand()-.5)*.0027+.00032*Math.sin(time/9+i))
 a.push(p)
 if(!init){
 if(time>=930)book.halt=true
 book.tick(i,p,time,time<885?s:null)
 journal.push({time,i,p,score:s.score})
 }
 })
}
for(let k=0;k<119;k++){time=k+555;step(true)}
function canvas(id){
 const c=$(id),w=c.clientWidth,h=c.clientHeight
 if(c.width!==2*w||c.height!==2*h){c.width=2*w;c.height=2*h}
 const g=c.getContext('2d');g.setTransform(2,0,0,2,0,0);g.clearRect(0,0,w,h)
 return [g,w,h]
}
function draw(a){
 const [g,w,h]=canvas('chart'),n=+$('windowSize').value,b=a.slice(-n),l=Math.min(...b),m=Math.max(...b)
 const X=i=>i*(w-76)/(n-1),Y=p=>15+(m-p)/(m-l||1)*(h-54)
 g.fillStyle='#95aabc';g.font='11px system-ui'
 for(let i=0;i<=4;i++){
 let v=l+(m-l)*i/4
 g.fillText(fmt(v),w-69,Y(v)+4);g.fillRect(0,Y(v),w-74,.17)
 g.fillText(clock(time-n+1+Math.round((n-1)*i/4)),X((n-1)*i/4)-i*6,h-4)
 }
 function path(data,color){
 g.beginPath();data.forEach((p,i)=>g.lineTo(X(i),Y(p)));g.strokeStyle=color;g.lineWidth=1.8;g.stroke()
 }
 path(b,'#5cf2c5');let gradient=g.createLinearGradient(0,0,0,h)
 gradient.addColorStop(0,'#42eaba44');gradient.addColorStop(1,'#42eaba00')
 g.lineTo(X(n-1),h-24);g.lineTo(0,h-24);g.fillStyle=gradient;g.fill()
 g.setLineDash([4,5]);path(b.map((_,i)=>mean(a.slice(Math.max(0,a.length-n+i-19),a.length-n+i+1))),'#92abf7');g.setLineDash([])
}
function wave(){
 const [g,w,h]=canvas('wave'),t=performance.now()/1300
 for(let j=-9;j<=9;j++){
 g.beginPath()
 for(let i=-35;i<=35;i++){
 let x=i/35,y=j/10,z=Math.sin(5*x+t+2*y)*Math.exp(-2*x*x-y*y),depth=1/(1.4-.32*y)
 g.lineTo(w/2+w*.56*x*depth,h/2+(32*y+33*z)*depth)
 }
 g.strokeStyle='rgba(85,241,201,'+(.55+j*.04)+')';g.stroke()
 }
}
wave();if(!matchMedia('(prefers-reduced-motion: reduce)').matches)setInterval(()=>{if(!paused&&!document.hidden)wave()},60)
const clock=t=>Math.floor(t/60)+':'+String(t%60).padStart(2,'0')
const fields=obj=>Object.entries(obj).map(([k,v])=>'<label>'+k+'<span>'+v+'</span></label>').join('')
function render(){
 const a=historyData[selected],s=analyse(a),o=book.open.find(x=>x.i===selected),blocked=book.halt||time>=885||book.count>=5||book.open.length>=2
 put('clock',clock(time)+' IST · Simulated session · '+(book.halt?'Stopped':paused?'Paused':'Running'))
 put('list',names.map((n,i)=>{
 const b=historyData[i],d=(b.at(-1)/b[0]-1)*100
 return '<button data-i="'+i+'" class="'+(selected===i?'on':'')+'">'+n+'<span>'+fmt(b.at(-1))+'<small style="color:'+(d>=0?'#58eac0':'#ff8996')+'">'+(d>=0?'+':'')+fmt(d)+'%</small></span></button>'
 }).join(''))
 put('symbol',names[selected]);put('price',fmt(s.entry));put('change',fmt(s.entry-a[0])+' since open · 1 min')
 draw(a);put('score',s.score+'/100');put('decision',o?'Position open':blocked?'Entries locked':s.score===100?'Long candidate':'Wait')
 put('reason',o?'Monitoring target and stop':blocked?'Session or risk limit reached':s.votes.filter(Boolean).length+' of 5 breakout checks passed')
 put('votes',['Short trend','Momentum','Above 10 min mean','20 min breakout','Longer trend'].map((n,i)=>'<div class="row line">'+n+'<b>'+(s.votes[i]?'✓ Pass':'— Wait')+'</b></div>').join(''))
 const v=o||s
 put('type',names[selected]+(o?' · open trade':' · preview'))
 put('levels',fields({Entry:fmt(v.entry),Target:fmt(v.target),Stop:fmt(v.stop)}))
 put('metrics',fields({'Equity':'₹'+fmt(100000+book.pnl+book.open.reduce((x,y)=>x+(y.mark-y.entry)*y.qty,0)),'Realised':'₹'+fmt(book.pnl),'Trades':book.count+' / 5'}))
 put('positions',[...book.open,...book.log].map(x=>'<div class="line row">'+names[x.i]+' × '+x.qty+'<small>'+fmt(x.entry)+' → '+fmt(x.exit||x.mark)+'</small><b>'+(x.exit?'₹'+fmt(x.net):'Open')+'</b></div>').join('')||'<small>Waiting for the first eligible setup.</small>')
}
$('list').onclick=e=>{selected=+e.target.closest('button').dataset.i;render()}
$('pause').onclick=()=>{paused=!paused;$('pause').textContent=paused?'▶ Resume':'Ⅱ Pause';render()}
$('kill').onclick=()=>{book.halt=true;for(const x of [...book.open])book.close(x,x.mark);render()}
$('reset').onclick=()=>{if(confirm('Clear this paper session and its journal?'))location.reload()}
$('exportLog').onclick=()=>{let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({names,book,journal})],{type:'application/json'}));a.download='PulseSuper.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
$('windowSize').onchange=window.onresize=render
render()
setInterval(()=>{if(!paused&&time<930){for(let i=0;i<+$('speed').value&&time<930;i++)step();render()}},2000)
