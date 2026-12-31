const assert=require('node:assert/strict'),plan=require('./plan'),fs=require('node:fs')
assert.deepEqual(plan('Mute the audio. Halve the volume. Do not cut the first 3 seconds.').edits,{})
assert.deepEqual(plan('Trim the last 1.5 seconds and make it square').edits,{end:1.5,shape:'square'})
const ui={}
global.document={getElementById(id){return ui[id]??={classList:{toggle(){}},files:[],play:async()=>{}}}}
const html=fs.readFileSync('index.html','utf8')
new Function('plan',html.split('<script>')[1].split('</script>')[0])(plan)
assert.equal(ui.start.value,2);assert.equal(ui.shape.value,'vertical');assert.equal(ui.sound.value,'mute');assert.match(ui.question.textContent,/Make it pop/)
console.log('Planner and initial UI state passed')
assert.deepEqual(plan('Hey, Steven. Cut the first two seconds. Make it vertical for reals. And one more thing. Mute the audio. Make it pop.'),{edits:{start:2,shape:'vertical',sound:'mute'},notes:[],pop:true})
assert.deepEqual(plan('Can you please take 2 seconds off the intro and make it suitable for TikTok, reduce the volume by 25%, brighten it up').edits,{start:2,shape:'vertical',sound:'soft',look:'bright'})
assert.equal(plan('Do not make it pop').pop,false)
assert.equal(plan('Add subtitles').notes.length,1)
const sample={width:960,height:540,audio:true,seconds:9,cut:2,luma:121}
assert.equal(plan.advise('The intro is dragging',sample)[0].value,2)
assert.equal(plan.advise('Slow opening',{...sample,cut:0})[0].key,undefined)
assert.equal(plan.advise('Do not brighten this',sample)[0].key,undefined)
