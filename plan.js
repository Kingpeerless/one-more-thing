// Opening dialogue protection is intentionally conservative: it does not
// establish speech timing. The editor must retain the opening or review an exact cut.
function openingProtection(text){
 return text.split(/[.!?;\n]|\band\b|\bbut\b/i).some(phrase=>{
  const p=phrase.toLowerCase()
  const preserve=/\b(?:keep|preserve|protect|retain|leave|save|do not|don't|dont|never|avoid|without|no cutting)\b/.test(p)
  const opening=/\b(?:opening|intro(?:duction)?|first|initial|beginning)\b/.test(p)
  const spoken=/\b(?:line|lines|dialogue|speech|sentence|words|spoken|voice|audio|phrase|opening)\b/.test(p)
  return preserve&&opening&&spoken
 })
}
function openingTrimGate(text,start,reviewedStart=null){
 const detected=openingProtection(text),cut=Number(start),reviewed=reviewedStart!==null&&Number(reviewedStart)===cut
 return {protected:detected,pending:detected&&cut>0&&!reviewed,reviewed:detected&&cut>0&&reviewed}
}
function plan(text){
 const edits={},blocked=new Set(),notes=[]
 const protectOpening=openingProtection(text)
 let pop=false
 const words='zero one two three four five six seven eight nine ten'.split(' ')
 text=text.replace(/^(?:hey|hi|hello)[, ]+(?:stephen|steven|bro|chief)\b[,.! ]*/i,'')
 for(const phrase of text.split(protectOpening?/(?<!\d)\.|[!?,;\n]|\band\b|\bthen\b|\bbut\b/i:/(?<!\d)\.|[!?,;\n]|\band\b|\bthen\b/i)){
 let s=phrase.toLowerCase().trim().replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/g,x=>words.indexOf(x))
 s=s.replace(/^(?:and )?(?:could you |can you |would you |i need you to |i want you to |please )+/,'').replace(/\s+please$/,'').replace(/tik tok/g,'tiktok')
 if(/^(?:make (?:it|this|the video|the colours|the colors) pop|give it some pop)$/.test(s)){pop=true;continue}
 if(!s||/^(hey stephen|1 more thing)$/.test(s))continue
 if(/\b(no|never|not|without|instead|except|but|or|don.t|dont|keep|avoid)\b/.test(s)){notes.push(phrase.trim());continue}
 let m=s.match(/^(?:please )?(?:cut|remove|trim|skip|drop)(?: off)? (?:the )?(first|last|final) (\d+(?:\.\d+)?) (?:seconds?|secs?|s)$/)
 let pair=m?[m[1]==='first'?'start':'end',+m[2]]:null
 if(/^(?:please )?(?:make (?:it|this|the video) |crop (?:it )?to )?(vertical|portrait|9:16|square|1:1|landscape|16:9)(?: for (?:reels|reals|tiktok))?$/.test(s))pair=['shape',/square|1:1/.test(s)?'square':/landscape|16:9/.test(s)?'wide':'vertical']
 if(/^(?:please )?(mute(?: (?:the )?(?:audio|video|sound|it))?|remove (?:the )?(?:audio|sound))$/.test(s))pair=['sound','mute']
 if(/^(?:halve (?:the )?volume|lower (?:the )?volume by 50%)$/.test(s))pair=['sound','half']
 let tail=s.match(/^(?:cut|remove|trim|drop|take) (?:off )?(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|s) (?:off|from|at) (?:the )?(start|beginning|intro|end|outro)$/)
 if(tail)pair=[/end|outro/.test(tail[2])?'end':'start',+tail[1]]
 if(/^(?:make|resize|format|crop) (?:it|this|the video) (?:suitable |ready )?for (?:tiktok|instagram reels|reels|youtube shorts)$/.test(s))pair=['shape','vertical']
 if(/^(?:turn (?:off|down to zero) (?:the )?(?:sound|audio|volume)|silence (?:it|the video))$/.test(s))pair=['sound','mute']
 if(/^(?:turn (?:the )?volume down|lower (?:the )?volume|reduce (?:the )?(?:volume|audio)) by (?:25%|25 percent)$/.test(s))pair=['sound','soft']
 if(/^(?:brighten (?:it|the video)(?: up)?|make it brighter)$/.test(s))pair=['look','bright']
 if(/^(?:boost|increase) (?:the )?(?:saturation|vibrance)$/.test(s))pair=['look','vivid']
 if(/^(?:boost|increase|add) (?:the )?contrast$/.test(s))pair=['look','contrast']
 if(!pair){notes.push(phrase.trim());continue}
 const [key,value]=pair
 if(blocked.has(key)||key in edits&&edits[key]!==value){delete edits[key];blocked.add(key);notes.push('Conflicting '+key+' instructions');continue}
 edits[key]=value
 }
 const result={edits,notes,pop}
 if(protectOpening){
  const requested=edits.start??null
  delete edits.start
  result.opening={requested,reason:'Opening dialogue is protected. Keep the opening or review the exact trim before approving.'}
 }
 return result
}
if(typeof module!=='undefined'){module.exports=plan;module.exports.openingTrimGate=openingTrimGate}

// Small example-based text classifier. Weight rare terms and ignore filler.
const library={
 intro:'intro dragging|intro drags|beginning too long|slow opening|start sooner|skip intro|cut the leader|remove dead air at start|takes forever to start|get to the point faster|shorten the intro',
 vertical:'tiktok|instagram reels|reels|youtube shorts|vertical video|portrait crop|tik tok|phone screen',
 dark:'dark|dim|too dark|brighten|brighter|underexposed|poor lighting',
 vivid:'dull|washed out|flat colours|lifeless|more vibrant|richer colors|vivid|saturation|colours look muted',
 soft:'too loud|sound is loud|turn down volume|quieter|reduce volume|lower audio|turn it down',
 captions:'captions|subtitles|subtitle|caption|words on screen|closed captions|read along|watch without sound',
 preserve:'keep my voice clear|keep the sound|preserve speech|leave audio alone|keep voice'
}
function tokens(s){return [...new Set((s.toLowerCase().match(/[a-z]+/g)||[]).filter(w=>!('a the an for to it this that video is looks can could you my me please add make more too really i want like just on at'.split(' ').includes(w))))]}
const corpus=Object.entries(library).flatMap(([k,v])=>v.split('|').map(x=>[k,tokens(x)]))
const df=new Map()
for(const [,words] of corpus)for(const w of words)df.set(w,1+(df.get(w)||0))
const wt=w=>Math.log((1+corpus.length)/(1+(df.get(w)||0)))**2
const norm=a=>Math.sqrt(a.reduce((n,w)=>n+wt(w),0))||1
function classify(phrase){
 const q=tokens(phrase),scores={}
 for(const [k,v] of corpus){
 const score=v.reduce((n,w)=>n+(q.includes(w)?wt(w):0),0)/(norm(q)*norm(v))
 scores[k]=Math.max(scores[k]||0,score)
 }
 const ranking=Object.entries(scores).sort((a,b)=>b[1]-a[1])
 return ranking[0][1]>=.42&&ranking[0][1]-ranking[1][1]>.065?ranking[0][0]:null
}
function advise(text,media){
 const tips=[],seen=new Set()
 function add(title,why,key,value){
 if(!seen.has(title)){tips.push({title,why,key,value});seen.add(title)}
 }
 const protect=/\b(keep|preserve|leave)\b[^.!?]*(voice|audio|sound|speech)/i.test(text)
 const negative=/\b(no|not|never|avoid|don.t|dont|except|instead|without|leave out|skip the captions)\b/i
 const explicit=plan(text)
 const conflicts=explicit.notes.filter(n=>n.startsWith('Conflicting'))
 for(const phrase of text.split(/(?<!\d)\.|[!?,;\n]|\b(?:and|then|but)\b/i)){
 const p=phrase.trim()
 if(!p||/^(hey|steven|stephen|one more thing|hi|bro)$/i.test(p))continue
 const parsed=plan(p)
 if(Object.keys(parsed.edits).length)continue
 const kind=classify(p)
 if(negative.test(p)||/\b(or|unless)\b/i.test(p)) {add('Confirm the restriction',p);continue}
 if(kind==='intro'&&!/\d|seconds?/i.test(p)){
 const t=media.quiet>0.55?Math.floor((media.quiet-.18)*10)/10:media.cut
 if(t>=.3&&t<=Math.min(6,media.seconds*.4)&&!explicit.edits.start)
 add('Start at '+t+'s',media.quiet>.55?'Opening silence ends at '+media.quiet+'s. This leaves a small buffer. Check the picture before cutting.':'First scene change at '+t+'s. Review the opening for speech before cutting.','start',t)
 else add('Choose the opening cut','No clear short lead-in. Set Trim start manually if needed.')
 }else if(kind==='dark'||kind==='vivid'||parsed.pop){
 const dark=media.luma!=null&&media.luma<90
 const bright=kind==='dark'||(parsed.pop&&dark)
 add(bright?'Lift brightness':'Enrich colour',(media.luma==null?'':('Average brightness '+media.luma+'/255. '))+(bright?'Try a small lift and check highlights.':'Try 28% more saturation. Check skin tones.'),'look',bright?'bright':'vivid')
 }else if(kind==='vertical'){
 const loss=Math.round(100*Math.max(0,1-Math.min(media.width/media.height/(9/16),(9/16)/(media.width/media.height))))
 add('Use a vertical frame','9:16 centre crop removes about '+loss+'% of the frame. Check the edges.','shape','vertical')
 }else if(kind==='soft'&&media.audio&&!protect&&!/music|background|\d/i.test(p)){
 add('Set volume to 75%','This lowers the entire soundtrack, including dialogue.','sound','soft')
 }else if(kind==='captions'&&media.audio){
 add('Prepare subtitles','Review the trim first. Open CC and generate from the retained audio using Deepgram credits.','cc',true)
 }else if(kind==='preserve'||protect&&/voice|audio|sound|music/i.test(p)){
 add('Protect the voice','The editor adjusts all audio together. Keep original audio to preserve speech.','sound','keep')
 }else add('Review “'+p.slice(0,64)+'”','No reliable automatic edit. Check with the client.')
 }
 for(const n of conflicts)add(n,'Choose a value manually before exporting.')
 if(explicit.opening){
  for(const t of tips)if(t.key==='start'){delete t.key;t.why+=' Opening dialogue is protected; this trim needs explicit review.'}
  add('Opening dialogue protected',explicit.opening.reason+(explicit.opening.requested!=null?' Requested cut: '+explicit.opening.requested+'s.':''))
 }
 const blocked=new Set(tips.filter(t=>t.key&&(explicit.edits[t.key]!==undefined||conflicts.some(n=>n.includes(t.key))||tips.some(u=>u.key===t.key&&u.value!==t.value))).map(t=>t.key))
 for(const t of tips)if(blocked.has(t.key)){delete t.key;t.why+=' Check the existing setting manually.'}
 return tips
}
if(typeof module!=='undefined')module.exports.advise=advise
