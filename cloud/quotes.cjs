// Decode only the V3 full-feed fields the paper engine consumes.
function fields(a){
 const d=new DataView(a.buffer,a.byteOffset,a.byteLength),out={}
 let i=0
 function num(){
  let v=0,k=1
  for(let j=0;j<10&&i<a.length;j++){
   const b=a[i++];v+=(b&127)*k
   if(b<128)return v
   k*=128
  }
  throw Error('Malformed integer')
 }
 while(i<a.length){
  const tag=num(),wire=tag%8,n=Math.floor(tag/8)
  let v
  if(wire===0)v=num()
  else if(wire===1){v=d.getFloat64(i,true);i+=8}
  else if(wire===2){const l=num();if(l>a.length-i)throw Error('Truncated data');v=a.subarray(i,i+l);i+=l}
  else if(wire===5){v=d.getFloat32(i,true);i+=4}
  else throw Error('Invalid field')
  ;(out[n]??=[]).push(v)
 }
 return out
}
// Preserve the original indices for exit-only holdings and historic journals.
const allKeys=['NSE_INDEX|Nifty 50','NSE_INDEX|Nifty Bank','BSE_INDEX|SENSEX',...'INE002A01018 INE040A01034 INE090A01021 INE467B01029 INE009A01021 INE397D01024 INE062A01020 INE154A01025 INE018A01030 INE237A01036 INF204KB14I2 INF204KB15I9 INF769K01KT9'.split(' ').map(x=>'NSE_EQ|'+x)]
const keys=allKeys.slice(0,13)
function decode(a,universe=keys){
 const msg=fields(a),t=msg[3]?.[0],events=[]
 function child(f,k){return f[k]?.[0]?fields(f[k][0]):{}}
 for(const raw of msg[2]||[]){
  const entry=fields(raw),i=universe.indexOf(new TextDecoder().decode(entry[1]?.[0]))
  if(i<0)continue
  const feed=child(child(child(entry,2),2),i<3?2:1),lt=child(feed,1),p=lt[1]?.[0]
  if(!p||!t)continue
  if(i<3)events.push([i,p,t])
  else if(Math.abs(t-lt[2]?.[0])<=5000){
   const q=child(child(feed,2),1)
   events.push([i,p,t,q[2]?.[0],q[4]?.[0],feed[6]?.[0],q[3]?.[0],q[1]?.[0]])
  }
 }
 return events
}
module.exports={keys,allKeys,decode,fields}
