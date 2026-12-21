const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert')
for(const width of [340,580]){
 const elements={},ctx=new Proxy({},{get:()=>()=>ctx})
 const context={document:{getElementById:id=>elements[id]??={value:60,clientWidth:width,clientHeight:240,getContext:()=>ctx}},window:{},matchMedia:()=>({matches:true}),performance,setInterval(){}}
 const run=s=>vm.runInNewContext(s,context)
 for(const file of ['engine','app'])run(fs.readFileSync('dist/'+file+'.js','utf8'))
 run("selected=2;render()")
 assert.equal(elements.symbol.innerHTML,'SENSEX')
 run("while(time<930){step();render()}")
 assert.equal(run('book.open.length'),0)
 console.log(width,run('book.count'))
}
