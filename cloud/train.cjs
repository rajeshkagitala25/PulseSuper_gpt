// Standalone reproducible training on exported sessions. No deployment side effects.
const fs=require('node:fs'),{train,review}=require('./model.cjs')
if(process.argv.length<3)throw Error('Pass one or more exported daily session JSON files')
const sessions=new Map()
for(const path of process.argv.slice(2)){
 const session=JSON.parse(fs.readFileSync(path,'utf8'))
 if(!session||sessions.has(session.day))throw Error('Missing or duplicate trading day')
 const rows=JSON.parse(session.samples)
 if(rows.some(r=>r.day!==session.day))throw Error('Incorrect session label')
 sessions.set(session.day,rows)
}
const rows=[...sessions.values()].flat()
const m=train(rows)
console.log(JSON.stringify(m.weights?review(m,rows):m,null,2))
