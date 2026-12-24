put('renewURL',location.origin+'/upstox/notifier')
function drawNotifier(a){
 if(!a)return
 put('renewStatus',a.message+(a.expires>Date.now()?' · Expires '+new Date(a.expires).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST':''))
 $('renewRequest').hidden=$('renewDisable').hidden=!a.configured
}
for(const [key,action] of [['renewSave','save'],['renewRequest','request'],['renewDisable','disable']]){
 $(key).onclick=async()=>{
  if(action==='disable'&&!confirm('Remove saved Upstox credentials and return to the configured fallback?'))return
  const body={action}
  if(action==='save'){
   body.id=$('renewKey').value.trim();body.user=$('renewUser').value.trim();body.secret=$('renewSecret').value.trim()
   $('renewSecret').value=''
  }
  $(key).disabled=true;put('renewResult','Please wait…')
  try{
   const r=await fetch('/upstox/setup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
   const result=await r.json()
   if(!r.ok){put('renewResult',result.message||'Request failed. Check sign-in and retry.');return}
   $('renewKey').value=$('renewUser').value='';$('renewConfig').open=false
   put('renewResult','');drawNotifier(result)
  }catch{put('renewResult','Could not reach the worker. Check sign-in and retry.')}
  finally{$(key).disabled=false}
 }
}
