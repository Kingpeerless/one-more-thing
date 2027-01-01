import http from 'node:http'
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import plan from './plan.js'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const run=promisify(execFile), dg=process.env.SPRITE_LISTEN_URL
const types={'index.html':'text/html; charset=utf-8','note.wav':'audio/wav','sample.mp4':'video/mp4','plan.js':'text/javascript'}
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
async function inspect(path){
 const {stdout}=await run('ffprobe',['-v','error','-protocol_whitelist','file','-format_whitelist','mov,matroska,webm','-show_streams','-show_format','-of','json',path],{timeout:10000})
 const {streams,format}=JSON.parse(stdout),v=streams.find(s=>s.codec_type==='video')
 check(v&&+format.duration<=90&&v.width*v.height<=9000000,'Choose an MP4 or WebM under 90 seconds and 9 megapixels.')
 return {seconds:+format.duration,width:v.width,height:v.height,audio:streams.some(s=>s.codec_type==='audio')}
}
let busy=false
export const server=http.createServer(async(req,res)=>{
 let dir,locked=false
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Frame-Options','DENY')
 try{
 const u=new URL(req.url,'http://localhost'),file=u.pathname.slice(1)||'index.html'
 if(req.method==='GET'&&Object.hasOwn(types,file)){
 const b=await readFile(file)
 res.setHeader('Content-Type',types[file])
 const m=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
 if(m){const a=+m[1],z=Math.min(+(m[2]||b.length-1),b.length-1);res.writeHead(206,{'Content-Range':'bytes '+a+'-'+z+'/'+b.length});return res.end(b.subarray(a,z+1))}
 return res.end(b)}
 check(req.method==='POST'&&req.headers['x-omt']==='1','Unsupported request')
 check(!busy,'Another export is running. Try again shortly.')
 busy=locked=true
 if(file==='listen')check(dg,'Voice transcription needs the Fly Deepgram connector. Paste a transcript or load the example.')
 let n=0,parts=[]
 for await(const p of req){n+=p.length;check(n<=(file==='listen'?15000000:60065536),'Upload too large');parts.push(p)}
 if(file==='listen'){
 const url=new URL(dg);url.searchParams.set('smart_format','true')
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':req.headers['content-type']||'application/octet-stream'},body:Buffer.concat(parts),signal:AbortSignal.timeout(119000)})
 check(response.ok,'Connector rejected transcription. Check the Sprite grant and Deepgram balance.')
 const transcript=(await response.json()).results.channels[0].alternatives[0].transcript
 check(transcript,'No speech detected.');return res.end(transcript)}
 check(file==='render'||file==='captions'||file==='analyse'||file==='vision','Unknown request')
 dir=await mkdtemp(tmpdir()+'/omt-')
 const src=dir+'/source',out=dir+'/out.mp4'
 const bytes=Buffer.concat(parts),count=Number(u.searchParams.get('prefix')||0)
 check(Number.isInteger(count)&&count>=0&&count<=65536&&bytes.length-count<=60000000,'Invalid caption or video size.')
 const payload=count?JSON.parse(bytes.subarray(0,count).toString()):[]
 const cues=Array.isArray(payload)?payload:payload.cues
 if(!Array.isArray(payload))check(typeof payload.feedback==='string'&&payload.feedback.length<=20000,'Invalid review context.')
 check(Array.isArray(cues)&&cues.length<=400,'Invalid captions.')
 await writeFile(src,bytes.subarray(count))
 const before=await inspect(src),q=Object.fromEntries(u.searchParams)
 if(file==='vision'){
 const query=Buffer.from(req.headers['x-query']||'','base64').toString('utf8')
 check(query.length<=140&&!query.includes('\0'),'Use a short visual description.')
 try{
 const {stdout}=await run(process.env.OMT_PYTHON||'./.vision/bin/python',['vision.py',src,String(before.seconds),query.trim()],{timeout:130000,maxBuffer:3000000})
 const result=JSON.parse(stdout)
 res.setHeader('Content-Type','application/json')
 return res.end(JSON.stringify({...result,seconds:before.seconds}))
 }catch{throw Error('Visual search unavailable. Check the CLIP installation or try a shorter clip. Text editing still works.')}
 }
 if(file==='analyse'){
 const args=['-hide_banner','-nostdin','-protocol_whitelist','file','-format_whitelist','mov,matroska,webm','-i',src,'-t','10','-vf',"scale=160:90,signalstats,metadata=print:key=lavfi.signalstats.YAVG,select='gt(scene,0.28)',showinfo"]
 if(before.audio)args.push('-af','silencedetect=n=-38dB:d=0.4')
 const {stderr}=await run('ffmpeg',[...args,'-f','null','-'],{timeout:45000,maxBuffer:4000000})
 const y=[...stderr.matchAll(/YAVG=([0-9.]+)/g)].map(m=>Number(m[1]))
 const cut=Number((+(stderr.match(/showinfo.*pts_time:\s*([0-9.]+)/)?.[1]||0)).toFixed(2))
 const silence=stderr.match(/silence_start: 0(?:\.0+)?\s[\s\S]*?silence_end: ([0-9.]+)/)
 const quiet=silence?Number((+silence[1]).toFixed(2)):0
 res.setHeader('Content-Type','application/json')
 return res.end(JSON.stringify({...before,cut,quiet,luma:y.length?Math.round(y.reduce((x,z)=>x+z,0)/y.length):null}))
 }
 const start=+q.start,end=+q.end,d=before.seconds-start-end
 check(start>=0&&end>=0&&d>=.5,'Keep at least half a second of footage.')
 if(file==='render'&&!Array.isArray(payload)){
  const reviewed=payload.openingReview?.start
  check(!plan.openingTrimGate(payload.feedback,start,typeof reviewed==='number'?reviewed:null).pending,'Opening dialogue protected. Review the exact opening trim before export.')
 }
 if(file==='captions'){
 check(before.audio,'This video has no audio track.')
 check(dg,'Deepgram is not connected.')
 const audio=dir+'/voice.wav'
 await run('ffmpeg',['-v','error','-nostdin','-protocol_whitelist','file','-format_whitelist','mov,matroska,webm','-ss',String(start),'-i',src,'-t',d.toFixed(4),'-vn','-ac','1','-ar','16000',audio],{timeout:60000})
 const url=new URL(dg);url.searchParams.set('punctuate','true')
 const resp=await fetch(url,{method:'POST',headers:{'Content-Type':'audio/wav'},body:await readFile(audio),signal:AbortSignal.timeout(119000)})
 check(resp.ok,'Deepgram could not process the source audio.')
 const words=(await resp.json()).results.channels[0].alternatives[0].words||[]
 const lines=[]
 for(const w of words){
 const t=(w.punctuated_word||w.word||'').trim(),a=Math.max(0,w.start),b=Math.min(d,w.end)
 if(!t||!(b>a))continue
 const last=lines.at(-1)
 if(!last||a-last.b>.55||b-last.a>3||last.t.length+t.length>29||/[!?.]$/.test(last.t))lines.push({a,b,t})
 else {last.b=b;last.t+=' '+t}
 }
 check(lines.length,'No speech detected in the selected footage.')
 res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(lines))
 }
 const dims={vertical:[540,960],square:[720,720],wide:[960,540]}[q.shape]
 const vf=dims?'scale='+dims.join(':')+':force_original_aspect_ratio=increase,crop='+dims.join(':'):'scale=trunc(iw/2)*2:trunc(ih/2)*2'
 const effects=new Map([['bright',',eq=brightness=0.06'],['vivid',',eq=saturation=1.28'],['contrast',',eq=contrast=1.12']])
 let subtitle=''
 if(cues.length){
 function stamp(v){return new Date(Math.round(v*1000)).toISOString().slice(11,23).replace('.',',')}
 let previous=0
 const srt=cues.map(({a,b,t},i)=>{
 check(Number.isFinite(a)&&Number.isFinite(b)&&a>=previous&&b>a&&b<=d+.01&&typeof t==='string'&&t.trim()&&t.length<=80,'Review caption text and times.')
 previous=b
 return (i+1)+'\n'+stamp(a)+' --> '+stamp(b)+'\n'+t.replace(/[\r\n<>\\{}]/g,' ')+'\n\n'
 }).join('')
 await writeFile(dir+'/captions.srt',srt)
 const vertical=dims?dims[1]>dims[0]:before.height>before.width
 subtitle=",subtitles="+dir+"/captions.srt:force_style='FontName=DejaVu Sans,FontSize="+(vertical?11:15)+",Bold=1,Outline=1,Shadow=0,MarginV=56,Alignment=2'"
 }
 const args=['-v','error','-nostdin','-protocol_whitelist','file','-format_whitelist','mov,matroska,webm','-ss',String(start),'-i',src,'-t',d.toFixed(4),'-map','0:v:0','-map','0:a:0?','-vf',vf+',setsar=1'+(effects.get(q.look)||'')+subtitle,'-c:v','libx264','-threads','3','-preset','veryfast','-pix_fmt','yuv420p','-map_metadata','-1','-movflags','+faststart']
 if(q.sound==='mute')args.push('-an')
 else args.push('-c:a','aac','-af',q.sound==='half'?'volume=0.5':q.sound==='soft'?'volume=0.75':'anull')
 await run('ffmpeg',[...args,out],{timeout:150000})
 const after=await inspect(out)
 check(Math.abs(after.seconds-d)<.25&&after.audio===(before.audio&&q.sound!=='mute')&&(!dims||dims[0]===after.width&&dims[1]===after.height),'Export failed verification. Check source timing.')
 res.setHeader('X-Receipt',JSON.stringify({before,after}))
 res.setHeader('Content-Type','video/mp4');res.end(await readFile(out))
 }catch(e){res.statusCode=400;res.end(e.code?'Could not process this file. Check FFmpeg and media format.':e.message)}
 finally{if(locked)busy=false;if(dir)await rm(dir,{recursive:true,force:true})}
}).listen(8080,process.env.HOST||'127.0.0.1',()=>console.log('Open http://127.0.0.1:8080'))
