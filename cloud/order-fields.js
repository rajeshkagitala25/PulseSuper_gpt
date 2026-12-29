// Shared by the two dashboards and the Worker audit writer. Quantities are units.
function orderFields(o,armed=false){
 const units=armed?null:o.initialQty??o.size??o.qty??null
 const lot=o.contract?.lot_size
 const amount=units>0&&Number.isFinite(o.entry)?Math.round(o.entry*units*(o.mult??1)*100)/100:null
 return {
  started_at:armed?null:o.t??null,ended_at:o.closed??null,
  entry:armed?null:o.entry??null,target:o.target??null,
  initial_stop:o.initialStop??(armed?o.stop:null)??null,
  current_stop:o.stop??null,
  trailed_stop:Number.isFinite(o.initialStop)&&o.stop>o.initialStop?o.stop:null,
  lot_size:Number.isInteger(lot)&&lot>0?lot:null,units,
  remaining:o.closed?0:armed?null:o.qty??null,amount_used:amount,
  exit_price:o.closed?o.avg??(Number.isFinite(o.exit)?o.exit:null):null
 }
}
