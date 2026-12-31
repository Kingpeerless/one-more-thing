import {execFileSync} from 'node:child_process'
import {readFile,writeFile} from 'node:fs/promises'
import {once} from 'node:events'
import plan from './plan.js'
const fixture=process.argv.includes('--fixture')
if(!fixture){
 const result=JSON.parse(execFileSync('sprite-env',['connectors','find','deepgram'],{encoding:'utf8'}))
 const links=[]
 function collect(obj){
 if(!obj||typeof obj!=='object')return
 if(obj.gateway_base_url&&/^http:\/\/sprite\.internal\/v1\/gateway\/deepgram\//.test(obj.gateway_base_url))links.push(obj.gateway_base_url)
 Object.values(obj).forEach(collect)
 }
 collect(result)
 if(links.length!==1)throw Error('Expected a single Deepgram connection. Check Fly access for one-more-thing.')
 process.env.SPRITE_LISTEN_URL=links[0].replace(/\/$/,'')+'/v1/listen?model=nova-3&language=en&punctuate=true'
}
const {server}=await import('./server.mjs')
