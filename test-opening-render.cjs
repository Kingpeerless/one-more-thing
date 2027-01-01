// Real endpoint regression. Run with Node and FFmpeg: node test-opening-render.cjs [path-to-fixture.mp4]
const assert=require('node:assert/strict')
const {spawn}=require('node:child_process')
const {readFileSync}=require('node:fs')
const fixture=readFileSync(process.argv[2]||'sample.mp4')
const child=spawn(process.execPath,['server.mjs'],{stdio:['ignore','pipe','inherit']})
const feedback='Cut the first two seconds. Keep the opening line intact. Make it vertical for Reels.'
async function run(start,review){
 const data={cues:[],feedback,openingReview:review===null?null:{start:review}}
 const prefix=Buffer.from(JSON.stringify(data))
 const q=new URLSearchParams({start:String(start),end:'0',shape:'vertical',sound:'keep',prefix:String(prefix.length)})
 return fetch('http://127.0.0.1:8080/render?'+q,{method:'POST',headers:{'X-OMT':'1'},body:Buffer.concat([prefix,fixture])})
}
;(async()=>{
 try{
  await new Promise((ok,fail)=>{child.stdout.once('data',ok);child.once('error',fail);child.once('exit',()=>fail(Error('server exited')));setTimeout(()=>fail(Error('server startup timeout')),5000).unref()})
  let r=await run(2,null);assert.equal(r.status,400);assert.match(await r.text(),/Opening dialogue protected/)
  r=await run(2.5,2);assert.equal(r.status,400);assert.match(await r.text(),/Opening dialogue protected/)
  r=await run(0,null);assert.equal(r.status,200);let receipt=JSON.parse(r.headers.get('X-Receipt'));assert.ok(Math.abs(receipt.after.seconds-receipt.before.seconds)<0.25);await r.arrayBuffer()
  r=await run(2,2);assert.equal(r.status,200);receipt=JSON.parse(r.headers.get('X-Receipt'));assert.ok(Math.abs(receipt.after.seconds-(receipt.before.seconds-2))<0.25);await r.arrayBuffer()
  console.log('Render endpoint: missing/stale reviews rejected; safe zero and exact reviewed cuts accepted')
 }finally{child.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
