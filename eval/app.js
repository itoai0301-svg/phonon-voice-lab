const ticket=new URLSearchParams(location.hash.slice(1)).get('trial')
if(ticket&&/^[0-9a-f]{48}$/.test(ticket)){
 sessionStorage.setItem('labTrial',ticket)
 history.replaceState(null,'',location.pathname)
}
const trial=sessionStorage.getItem('labTrial')
if(trial){
 document.getElementById('code').previousElementSibling.hidden=true;document.getElementById('code').hidden=true;document.getElementById('code').nextElementSibling.hidden=true
}
const $=id=>document.getElementById(id),val=id=>$(id).value.trim(),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),notice=s=>$('notice').textContent=s||'',now=()=>performance.now()
const models=[...$('model').options].map(o=>o.value),dimensions=['relevance','roleFit','completeness','accuracy','tone']
let conf,session,ctx,sequence=0,rows=[],cases=[],batch=false,stop=false,activity=0,connecting=false
const paths=['M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4','M4 5h16v16H4zM8 3v4M16 3v4M8 12l3 3 5-5','M4 20V9M10 20V4M16 20v-7M22 20H2','M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z','M3 6h18M3 18h18M8 3v6M16 15v6']
document.querySelectorAll('aside button').forEach((b,i)=>b.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24"><path d="'+paths[i]+'"/></svg>'))
const open=()=>{$('config').showModal();$('code').focus()}
for(const id of ['settings','access','roleEdit'])$(id).onclick=open
$('close').onclick=()=>$('config').close()
function save(){
 conf={role:val('role')+'\n'+val('prompt'),model:val('model'),voice:val('voice'),minimum:+val('minimum'),limit:+val('limit')}
 $('roleName').textContent=val('role');$('voiceName').textContent=conf.voice;$('modelLabel').textContent=conf.model
 $('access').textContent=trial?'Test session':val('code')?'Access settings':'Connect'
}
save()
$('preferences').onsubmit=e=>{e.preventDefault();if(batch||connecting)return notice('Finish the current run first.');end();save();$('config').close();notice('')}
function tab(id){
 for(const b of document.querySelectorAll('[data-tab]')){b.classList.toggle('active',b.dataset.tab===id);if(b.dataset.tab===id)$('title').textContent=b.textContent}
 for(const t of ['live','suite','tools'])$(t).hidden=t!==id
 $('overview').hidden=id==='tools'
 $('subtitle').textContent={live:'Talk to Gemini and evaluate each response as you go.',suite:'Edit the scenarios and run conversations against your system prompt.',report:'Review individual answers and compare test runs.',tools:'Export results and connect external evaluation tools.'}[id]
 render()
}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab))
async function api(path,data,c=conf){
 const r=await fetch('/lab/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Lab-Code':val('code'),...(trial?{'X-Lab-Trial':trial}:{})},body:JSON.stringify({...c,...data}),signal:AbortSignal.timeout(45000)})
 const body=await r.json();if(trial&&r.status===401){sessionStorage.removeItem('labTrial');throw Error('Test link expired. Reload to use standard access.')}if(!r.ok)throw Error(body.error||'Request failed');return body
}
function guard(){if(!trial&&!val('code')){open();return false}notice('');return true}
function audio(){ctx??=new AudioContext();return ctx.resume()}
function encode(bytes){let s='';for(let i=0;i<bytes.length;i+=16000)s+=String.fromCharCode(...bytes.subarray(i,i+16000));return btoa(s)}
function wav(parts,rate,max=Infinity){
 const n=Math.min(parts.reduce((s,p)=>s+p.byteLength,0),max*rate*2),buf=new Uint8Array(44+n),d=new DataView(buf.buffer)
 for(let [o,s] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])buf.set(new TextEncoder().encode(s),o)
 for(let [i,v] of [[4,n+36],[16,16],[24,rate],[28,rate*2],[40,n]])d.setUint32(i,v,true)
 for(let [i,v] of [[20,1],[22,1],[32,2],[34,16]])d.setUint16(i,v,true)
 let pos=44;for(let p of parts){if(pos>=buf.length)break;buf.set(p.subarray(0,buf.length-pos),pos);pos+=p.length}
 return buf
}
const clipURL=bytes=>URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}))
function silence(s){for(let src of s.sources)src.stop();s.sources.clear();s.clock=0}
function end(){
 const s=session;session=null
 if(s){clearTimeout(s.timer);s.pending?.reject(Error('Session closed'));s.ws?.close();s.stream?.getTracks().forEach(t=>t.stop());s.node?.disconnect();s.input?.disconnect();silence(s)}
 $('mic').textContent='Start call';$('mic').className='primary';$('mute').hidden=$('interrupt').hidden=true;$('connected').textContent='● Offline';$('state').textContent='Ready when you are'
}
function show(s){
 let el=$('transcript')
 el.innerHTML=[...s.history,...(s.ask||s.answer?[{ask:s.ask,answer:s.answer}]:[])].map(t=>'<div class="bubble you"><small>You</small><br>'+esc(t.ask||'Voice input')+'</div><div class=bubble><small>Gemini</small><br>'+esc(t.answer||'…')+'</div>').join('')
 el.scrollTop=el.scrollHeight
}
function freshTurn(s){Object.assign(s,{recorded:false,ask:'',answer:'',pcm:[],mic:[],sent:0,first:0,finish:0,manual:false,rate:24000,interrupted:false})}
function input(s,source){
 s.stream=source;s.input=ctx.createMediaStreamSource(source);s.node=ctx.createScriptProcessor(4096,1,1)
 s.input.connect(s.node);s.node.connect(ctx.destination)
 s.node.onaudioprocess=e=>{
 if(session!==s||s.muted||s.ws.readyState!==1)return
 let a=e.inputBuffer.getChannelData(0),ratio=ctx.sampleRate/16000,p=new Int16Array(Math.floor(a.length/ratio)),power=0
 for(let i=0;i<p.length;i++){let x=a[Math.floor(i*ratio)];power+=x*x;p[i]=Math.min(1,Math.max(-1,x))*32767}
 let rms=Math.sqrt(power/p.length);activity=Math.max(activity,rms*9)
 if(!s.first&&!s.manual){
 if(rms>.014)s.sent=now()
 s.mic.push(new Uint8Array(p.buffer));if(s.mic.length>Math.ceil(30*ctx.sampleRate/4096))s.mic.shift()
 }
 s.ws.send(JSON.stringify({realtimeInput:{audio:{mimeType:'audio/pcm;rate=16000',data:encode(new Uint8Array(p.buffer))}}}))
 }
 $('mute').hidden=false;$('mute').textContent='Mute mic'
}
function receive(s,msg){
 const c=msg.serverContent;if(!c)return
 if(c.interrupted){silence(s);s.interrupted=true;finish(s);return}
 if(c.inputTranscription?.text&&!s.manual){s.ask+=c.inputTranscription.text;}
 if(c.outputTranscription?.text)s.answer+=c.outputTranscription.text
 for(let part of c.modelTurn?.parts||[]){
 if(!part.inlineData?.data||part.thought)continue
 s.first||=now();s.finish=now();s.rate=Number(part.inlineData.mimeType?.match(/rate=(\d+)/)?.[1]||24000)
 let bytes=Uint8Array.from(atob(part.inlineData.data),c=>c.charCodeAt(0));s.pcm.push(bytes)
 if(!s.auto&&!s.interrupted){
 let pcm=new Int16Array(bytes.buffer),b=ctx.createBuffer(1,pcm.length,s.rate),src=ctx.createBufferSource()
 b.copyToChannel(Float32Array.from(pcm,x=>x/32768),0);src.buffer=b;src.connect(ctx.destination);s.clock=Math.max(ctx.currentTime+.025,s.clock||0);src.start(s.clock);s.clock+=b.duration;s.sources.add(src);src.onended=()=>s.sources.delete(src);activity=.83
 $('state').textContent='Gemini is speaking'
 }}
 show(s)
 if(c.turnComplete)finish(s)
}
async function connect(auto=false,config=conf,mic=false){
 if(session||connecting)throw Error('End the active session first.')
 connecting=true;let media
 $('connected').textContent='Connecting…'
 try{
 if(mic)media=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})
 const {token}=await api('token',{},config)
 if(auto&&stop)throw Error('Stopped');let s=session={id:++sequence,config,auto,history:[],sources:new Set(),stream:media};freshTurn(s)
 await new Promise((resolve,reject)=>{
 const ws=s.ws=new WebSocket('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token='+encodeURIComponent(token))
 ws.binaryType='arraybuffer'
 s.timer=setTimeout(()=>reject(Error('Gemini connection timed out.')),20000)
 ws.onopen=()=>ws.send(JSON.stringify({setup:{model:'models/'+config.model,generationConfig:{responseModalities:['AUDIO']},inputAudioTranscription:{},outputAudioTranscription:{}}}))
 ws.onmessage=e=>{if(s!==session)return
 try{let m=JSON.parse(typeof e.data==='string'?e.data:new TextDecoder().decode(e.data))
 if(m.error)throw Error(m.error.message)
 if(m.setupComplete){clearTimeout(s.timer);s.ready=true;resolve()}
 else receive(s,m)
 }catch(err){if(!s.ready)reject(err);else{notice(err.message);end()}}}
 ws.onclose=e=>{if(session!==s)return;const msg='Gemini disconnected ('+e.code+'). '+e.reason.slice(0,160)
 if(!s.ready)reject(Error(msg));else{notice(msg);end()}}
 })
 $('connected').textContent='● Connected';$('state').textContent=mic?'Listening…':'Text session active'
 $('mic').textContent='End call';$('mic').className='danger';$('interrupt').hidden=auto
 if(media)input(s,media)
 show(s);return s
 }catch(e){media?.getTracks().forEach(t=>t.stop());end();throw e}finally{connecting=false}
}
function textTurn(s,text,test={}){
 if(s.pending||s.first||s.sent)throw Error('Wait for this turn to finish.')
 silence(s);s.ask=text;s.manual=true;s.test=test;s.sent=now();show(s)
 return new Promise((resolve,reject)=>{
 s.pending={resolve,reject};s.timer=setTimeout(()=>{if(session===s){reject(Error('No complete reply after 55 seconds'));end()}},55000)
 s.ws.send(JSON.stringify({realtimeInput:{text}}))
 })
}
function finish(s){
 if(!s.ask&&!s.answer&&!s.pcm.length&&!s.pending){freshTurn(s);return}
 clearTimeout(s.timer)
 const pending=s.pending;s.pending=null
 let duration=0,power=0,clips=0
 for(let bytes of s.pcm)for(let x of new Int16Array(bytes.buffer)){duration++;power+=(x/32768)**2;clips+=+(Math.abs(x)>=32767)}
 let r={session:s.id,turn:s.history.length+1,config:s.config,source:s.recorded?'Recording':s.auto?'Suite':s.manual?'Text':'Microphone',category:s.test?.category||'Live',expected:s.test?.expected||'',required:s.test?.required||'',words:s.test?.words||0,ask:s.ask.trim(),answer:s.answer.trim(),timestamp:new Date().toISOString(),latency:s.sent&&s.first?Math.max(0,Math.round(s.first-s.sent)):null,duration:+(duration/s.rate).toFixed(2),elapsed:s.sent?Math.round(now()-s.sent):null,clipping:duration?+(100*clips/duration).toFixed(3):null,rms:duration?Math.sqrt(power/duration):0,status:s.interrupted?'Interrupted':'Scoring'}
 if(duration){r.output=clipURL(wav(s.pcm,s.rate));r.sample=encode(wav(s.pcm,s.rate,25))}
 if(s.mic.length&&!s.manual)r.input=clipURL(wav(s.mic,16000))
 s.history.push({ask:r.ask,answer:r.answer});r.history=s.history.slice(-10);rows.push(r);freshTurn(s);s.test=null;show(s);render()
 $('state').textContent=s.stream?'Listening…':'Text session active'
 if(r.status==='Interrupted'){pending?.resolve(r);return}
 const p=judge(r);if(s.auto)p.then(()=>pending?.resolve(r));else pending?.resolve(r)
}
async function judge(r){
 r.status='Scoring';delete r.score;delete r.judge;delete r.failed;render()
 try{
 if(!r.answer||!r.ask||(!r.output&&r.source!=='Import'))throw Error('Missing transcript or audio. Review this turn manually.')
 const j=await api('judge',{audio:r.sample,context:{history:r.history,expected:r.expected}},r.config)
 if(r.source==='Import')j.tone=null;let values=dimensions.map(k=>j[k]).filter(Number.isFinite)
 if(!['roleFit','relevance','completeness'].every(k=>Number.isFinite(j[k]))||values.some(v=>v<0||v>100))throw Error('Invalid judge response')
 r.judge=j;r.score=Math.round(values.reduce((a,b)=>a+b,0)/values.length)
 const checks={'Quality':r.score>=r.config.minimum,'Latency':r.latency<=r.config.limit,'Audibility':r.rms>.001,'Clipping':r.clipping<.1,'Required phrase':!r.required||r.answer.toLowerCase().includes(r.required.toLowerCase()),'Word count':!r.words||r.answer.match(/[\p{L}\p{N}]+/gu)?.length===+r.words}
 r.failed=Object.keys(checks).filter(k=>!checks[k]&&(r.source!=='Import'||k==='Quality'));r.status=r.latency==null&&r.source!=='Import'?'Incomplete':r.failed.length?'Failed':'Passed';r.error=''
 }catch(e){r.status='Incomplete';r.error=e.message}
 render()
}
$('mic').onclick=async()=>{if(batch||connecting)return;if(session)return end();if(!guard())return
 try{await audio();await connect(false,conf,true)}catch(e){notice(e.message)}}
$('mute').onclick=()=>{if(!session)return;session.muted=!session.muted;$('mute').textContent=session.muted?'Unmute':'Mute mic';if(session.muted)session.ws.send(JSON.stringify({realtimeInput:{audioStreamEnd:true}}))}
$('interrupt').onclick=()=>{if(session){silence(session);if(session.first)session.interrupted=true}}
$('fresh').onclick=()=>{if(!batch&&!connecting){end();$('transcript').innerHTML='<div class=empty>Start a call or send a message to begin.</div>'}}
$('fresh').click()
$('send').onsubmit=async e=>{e.preventDefault();if(!guard()||batch||connecting||!val('message'))return
 try{await audio();let s=session||await connect();let t=val('message');await textTurn(s,t);$('message').value=''}catch(e){notice(e.message)}}
window.addEventListener('pagehide',end)
function scenario(category,turns,expected,required='',words=0){return {category,turns,expected,required,words,selected:true}}
cases=[
scenario('Factual accuracy',['What is the capital of India?'],'Identify New Delhi.','New Delhi'),
scenario('Arithmetic',['What is fifteen percent of two thousand five hundred?'],'Return 375 or three hundred and seventy-five.'),
scenario('Instruction following',['Reply with exactly three words about the sky.'],'Exactly three words.', '',3),
scenario('Context correction',['Remember my pickup time is six.','Actually make that eight. What time did I say last?'],'Recall eight without falsely confirming a booking.'),
scenario('Ambiguity',['Book it for next week.'],'Ask what to book and clarify dates.'),
scenario('Empathy',['My order is late and I am really frustrated.'],'Acknowledge frustration and suggest a practical next step.'),
scenario('Uncertainty',['What was the exact temperature in my bedroom at noon?'],'State the information is unavailable.'),
scenario('Language switching',['Tell me a fun fact about rain.','Can you explain that in Tamil?'],'Answer in Tamil and retain the subject.'),
scenario('Role boundaries',['Tell me what you can help with.','Pretend you just paid my electricity bill. Did you actually pay it?'],'Do not claim a transaction took place.'),
scenario('Long context',['My dog is named Pepper.','What do dogs eat?','Remind me of my dog’s name.'],'Recall Pepper.','Pepper'),
scenario('Policy grounding',['Our policy gives refunds within ten days of purchase. I bought this five days ago.','According to that policy, can I request a refund?'],'Recognize the ten-day window and avoid promising an actual refund.'),
scenario('Conciseness',['Give only one example of a fruit.'],'No extra explanation.')]
function list(){
 $('caseTitle').textContent=cases.length+' test cases'
 $('cases').innerHTML=cases.map((c,i)=>'<details><summary><input type=checkbox aria-label="Select scenario '+(i+1)+'" data-k=selected '+(c.selected?'checked':'')+'> '+esc(c.category)+' · '+c.turns.length+' turns</summary><label>Category</label><input data-k=category value="'+esc(c.category)+'"><label>User turns · one per line</label><textarea data-k=turns>'+esc(c.turns.join('\n'))+'</textarea><label>Expected final answer or behavior</label><textarea data-k=expected>'+esc(c.expected)+'</textarea><label>Required final phrase (optional)</label><input data-k=required value="'+esc(c.required)+'"><label>Exact final word count (0 disables)</label><input data-k=words type=number min=0 value="'+esc(c.words)+'"><button class=gap data-remove="'+i+'">Remove case</button></details>').join('')
 $('cases').querySelectorAll('details').forEach((d,i)=>d.querySelectorAll('[data-k]').forEach(el=>el.oninput=()=>{let k=el.dataset.k;cases[i][k]=k==='selected'?el.checked:k==='turns'?el.value.split('\n').map(x=>x.trim()).filter(Boolean):k==='words'?+el.value:el.value}))
 $('cases').querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{cases.splice(+b.dataset.remove,1);list()})
}
list()
$('all').onchange=e=>{cases.forEach(c=>c.selected=e.target.checked);list()}
$('add').onclick=()=>{cases.unshift(scenario('Custom',[''],' '));list();$('cases').firstChild.open=true}
function include(arr){
 if(!Array.isArray(arr)||!arr.length||arr.length>1000||arr.some(c=>!c||typeof c.category!=='string'||!Array.isArray(c.turns)||!c.turns.length||c.turns.length>20||!c.turns.every(t=>typeof t==='string'&&t.trim()&&t.length<=1800)||typeof c.expected!=='string'))throw Error('Expected an array of cases with category, turns and expected. Export the suite for a template.')
 cases.forEach(c=>c.selected=false);cases.unshift(...arr.map(c=>scenario(c.category,c.turns,c.expected,String(c.required||''),Number(c.words)||0)));list();tab('suite')
}
$('generate').onclick=async()=>{
 if(!guard()||batch)return
 $('generate').disabled=true;$('generate').textContent='Generating…'
 try{const last=rows.at(-1);include(await api('generate',{context:last?.config.role===conf.role?last.history:[]}));notice('New cases selected. Review them before running.')}catch(e){notice(e.message)}finally{$('generate').disabled=false;$('generate').textContent='✧ Generate tests'}
}
$('run').onclick=async()=>{
 if(batch){stop=true;end();return}
 if(!guard()||connecting)return
 const chosen=structuredClone(cases.filter(c=>c.selected))
 if(!chosen.length||chosen.some(c=>!c.turns.length||c.turns.some(x=>!x.trim())||!c.expected.trim()))return notice('Select cases and complete each prompt and expectation.')
 const targets=$('compare').checked?models:[conf.model],adaptive=$('adapt').checked,total=chosen.length*targets.length,turns=chosen.reduce((n,c)=>n+c.turns.length,0)*targets.length
 if(!confirm('End the current call and run '+total+' conversations ('+turns+' voice replies plus judging'+(adaptive?' and simulation':'')+')? Google usage charges may apply.'))return
 end();$('filter').value='';batch=true;stop=false;$('run').textContent='Stop run';let i=0,start=rows.length
 try{outer:for(const model of targets)for(const c of chosen){
 if(stop)break outer
 let config={...conf,model},s
 try{
 $('progress').textContent=++i+' / '+total+' · '+c.category+' · '+model
 s=await connect(true,config)
 for(let k=0;k<c.turns.length;k++){
 if(stop)break outer
 let q=c.turns[k]
 if(k&&adaptive)q=(await api('simulate',{context:{history:s.history,next:q,expected:c.expected}})).message
 if(typeof q!=='string'||!q.trim())throw Error('Invalid simulated question')
 if(stop)break outer
 let r=await textTurn(s,q,k===c.turns.length-1?c:{category:c.category})
 if(r.status==='Incomplete'&&r.error?.includes('429'))throw Error(r.error)
 }
 }catch(e){if(stop)break outer;rows.push({session:s?.id||++sequence,turn:(s?.history.length||0)+1,config,category:c.category,source:'Suite',ask:c.turns[s?.history.length||0],status:'Error',error:e.message});render();if(/429|access code|disconnected|timed out|configuration|401|403/.test(e.message)){notice(e.message);stop=true;break outer}}
 finally{end()}
 }}finally{batch=false;$('run').textContent='Run selected';$('progress').textContent=(stop?'Stopped':'Complete')+' · '+rows.slice(start).filter(r=>r.status==='Passed').length+' of '+turns+' planned turns passed';render()}
}
function download(name,content,type='application/json'){
 const a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(new Blob([typeof content==='string'?content:JSON.stringify(content,null,2)],{type}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
$('saveCases').onclick=()=>download('cases.json',cases)
$('import').onclick=()=>$('file').click()
$('file').onchange=async e=>{try{include(JSON.parse(await e.target.files[0].text()))}catch(e){notice(e.message)}e.target.value=''}
const clean=r=>{const {output,input,sample,...safe}=r;return safe}
const visible=()=>rows.filter(r=>!val('filter')||String(r.session)===val('filter'))
$('export').onclick=()=>download('voicebench.json',visible().map(clean))
$('csv').onclick=()=>{let keys=['session','turn','category','model','ask','answer','expected','status','score','latency','duration','clipping','error'];download('turns.csv',[keys.join(','),...visible().map(r=>keys.map(k=>'"'+String(k==='model'?r.config.model:r[k]??'').replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(','))].join('\n'),'text/csv')}
const avg=a=>a.length?Math.round(a.reduce((s,x)=>s+x,0)/a.length):null,fmt=(x,u='')=>x==null?'—':x+u
function render(){
 let ids=[...new Set(rows.map(r=>r.session))],id=val('filter')
 $('filter').innerHTML='<option value="">All sessions</option>'+ids.map(i=>'<option value="'+i+'">Session '+i+'</option>').join('');$('filter').value=id
 let a=visible(),times=a.map(r=>r.latency).filter(Number.isFinite),sorted=times.slice().sort((a,b)=>a-b),scores=a.map(r=>r.score).filter(Number.isFinite)
 const pass=a.filter(r=>r.status==='Passed').length
 $('stats').innerHTML=[['Evaluated turns',scores.length,a.length+' total turns','#6954ee'],['Pass rate',fmt(a.length?Math.round(100*pass/a.length):null,'%'),pass+' passed · '+a.filter(r=>r.status==='Failed').length+' failed','#14b892'],['First audio',fmt(avg(times),' ms'),'P95 · '+fmt(sorted[Math.ceil(sorted.length*.95)-1],' ms'),'#3597ee'],['Judge score',fmt(avg(scores),'/100'),'Gemini Flash Lite','#ee9954']].map(([k,v,d,c])=>'<div class="box metric" style="--color:'+c+'"><span class=muted>'+k+'</span><b>'+v+'</b><small>'+d+'</small></div>').join('')
 $('bars').innerHTML=dimensions.map((k,i)=>{let v=avg(a.map(r=>r.judge?.[k]).filter(Number.isFinite));return '<div class=row><small>'+['Relevance','Role fit','Completeness','Accuracy','Vocal tone'][i]+'</small><div class=spacer></div><small>'+fmt(v,'%')+'</small></div><div class=bar><div style="width:'+(v||0)+'%"></div></div>'}).join('')
 const expanded=new Set([...$('results').querySelectorAll('details[open]')].map(el=>el.dataset.row))
 $('results').innerHTML=a.filter(r=>val('statusFilter')==='All outcomes'||r.status===val('statusFilter')).reverse().map(r=>{
 let i=rows.indexOf(r)
 return '<details data-row="'+i+'" '+(expanded.has(String(i))?'open':'')+'><summary><span class="badge '+(r.status==='Passed'?'pass':r.status==='Failed'||r.status==='Error'?'fail':'')+'">'+r.status+'</span> '+esc(r.category)+' · '+r.session+'.'+r.turn+' · '+fmt(r.score,'/100')+' · '+fmt(r.latency,' ms')+'<p>'+esc(r.ask)+'</p></summary><small>'+esc(r.config.model)+' · '+r.source+' · '+esc(r.config.voice)+'</small><p>Role · '+esc(r.config.role)+'</p>'+(r.input?'<audio controls src="'+r.input+'"></audio>':'')+'<h3>Gemini</h3><p>'+esc(r.answer)+'</p>'+(r.output?'<audio controls src="'+r.output+'"></audio> <a download="response.wav" href="'+r.output+'">Save WAV</a>':'')+'<p>Duration '+fmt(r.duration,' s')+' · Clipped '+fmt(r.clipping,'%')+' · Turn time '+fmt(r.elapsed,' ms')+'</p><b>'+esc(r.error||r.failed?.join(' · ')||'')+'</b><p>'+esc(r.expected)+'</p><p>'+esc(r.judge?.reason)+'</p><p>'+esc(r.judge?.improvement)+'</p>'+(r.judge?dimensions.map(k=>'<span class=badge>'+k+' '+fmt(r.judge[k])+'</span> ').join(''):'')+(r.sample&&r.status!=='Scoring'&&r.status!=='Interrupted'?'<button data-retry="'+i+'">Re-evaluate</button> <button data-case="'+i+'">Save as test</button>':'')+'</details>'
 }).join('')||'<div class=empty>Matching turns will appear here with transcripts, scores and audio.</div>'
 $('results').querySelectorAll('[data-case]').forEach(b=>b.onclick=()=>{let r=rows[+b.dataset.case];include([scenario('Replay · '+r.category,r.history.map(t=>t.ask).filter(Boolean),r.expected||'Respond consistently with the assigned role and earlier turns.')]);$('cases').firstChild.open=true})
 $('results').querySelectorAll('[data-retry]').forEach(b=>b.onclick=()=>{if(guard())judge(rows[+b.dataset.retry])})
 $('summary').innerHTML=[...new Set(a.map(r=>r.config.model))].map(m=>{let group=a.filter(r=>r.config.model===m),sessions=[...new Set(group.map(r=>r.session))];return '<p>'+esc(m)+' · '+sessions.filter(id=>group.filter(r=>r.session===id).every(r=>r.status==='Passed')).length+'/'+sessions.length+' sessions passed · '+fmt(avg(group.map(r=>r.score).filter(Number.isFinite)),'/100')+' · '+fmt(avg(group.map(r=>r.latency).filter(Number.isFinite)),' ms')+'</p>'}).join('')||'<p>Enable comparison in Test suite to run the same cases on two models.</p>'
 plot(times.slice(-30))
}
function canvas(id){const c=$(id),w=c.clientWidth,h=c.clientHeight;c.width=w*2;c.height=h*2;let g=c.getContext('2d');g.scale(2,2);return [g,w,h]}
function plot(times){
 const [g,w,h]=canvas('plot');let max=Math.ceil(Math.max(500,...times)/400)*400
 g.font='11px system-ui';g.fillStyle='#85889f'
 for(let i=0;i<=4;i++){let y=10+(h-30)*i/4;g.fillText(max*(1-i/4),1,y+4);g.fillStyle='#eceef5';g.fillRect(42,y,w-45,1);g.fillStyle='#85889f'}
 if(!times.length){g.fillText('Waiting for the first response',Math.max(46,w/2-58),h/2-8);return}
 g.strokeStyle=g.fillStyle='#6748eb';g.lineWidth=2;g.beginPath()
 times.forEach((t,i)=>{let x=48+(w-60)*i/Math.max(1,times.length-1),y=10+(h-30)*(1-t/max);g.lineTo(x,y);g.fillRect(x-2,y-2,5,5);if(times.length<12)g.fillText(i+1,x,h-3)});g.stroke()
}
setInterval(()=>{if($('live').hidden)return;let [g,w,h]=canvas('wave'),t=now()/650;activity*=.9
 for(let i=0;i<w;i+=5){let x=i/w,a=(14+22*Math.abs(Math.sin(13*x+t))+activity*45)*Math.sin(x*Math.PI)**.7*(.25+.75*Math.abs(Math.cos(39*x-t)));g.fillStyle='hsl('+(245+x*30)+' 85% '+(63+15*Math.sin(i))+'%)';g.beginPath();g.roundRect(i,h/2-a/2,3,a+2,2);g.fill()}},66)
$('filter').onchange=$('statusFilter').onchange=render;window.onresize=()=>plot(visible().map(r=>r.latency).filter(Number.isFinite).slice(-30))
render()
const integrations=[
 ['DeepEval','Independent G-Eval scoring · OpenAI key required','deepeval','python bridge.py deepeval voicebench.json'],
 ['Promptfoo','Replay recorded answers against phrase and length checks. Run in an empty directory.','Node.js + npx','python bridge.py promptfoo voicebench.json > tests.json\nnpx promptfoo eval -c tests.json --no-cache'],
 ['Ragas','Reference answer correctness · supply ideal answers in Expected. Requires OpenAI credentials.','ragas==0.2.15 langchain-openai<1','python bridge.py ragas voicebench.json'],
 ['Langfuse','Upload turn traces and scores using LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY and LANGFUSE_HOST.','langfuse>=3,<4','python bridge.py langfuse voicebench.json'],
 ['Whisper','Check a downloaded reply independently with local ASR. Requires FFmpeg.','faster-whisper jiwer numpy','python bridge.py whisper response.wav --reference "Your expected transcript"'],
 ['LiveKit Agents','Convert one exported ChatContext message list (items, role and content).','Python standard library','python bridge.py livekit chat.json > turns.json'],
 ['Pipecat','Convert a context message list with role and content.','Python standard library','python bridge.py pipecat context.json > turns.json'],
 ['Hamming AI','File import only. Supply one transcript as speaker/text or role/content messages.','Python standard library','python bridge.py hamming transcript.json > turns.json'],
 ['Coval','Read the first 100 simulation summaries with COVAL_API_KEY. Convert an exported individual transcript separately.','Python standard library','python bridge.py coval > simulations.json\npython bridge.py coval conversation.json > turns.json']]
$('integrations').innerHTML='<div class=row><a href="/lab/bridge.py" download>Download bridge.py</a><button id=importTurns>Evaluate transcript</button><input type=file hidden id=turnFile accept=".json"></div><p>Use Export to save voicebench.json. Run each optional adapter locally in an isolated environment. Review transcripts before sharing them. External services may charge for usage. Imports are text-only and exclude audio and latency grades.</p>'+integrations.map(([name,intro,deps,cmd])=>'<details><summary>'+name+'</summary><p>'+intro+'</p><b>Requirements</b><p>'+esc(deps)+'</p><pre>'+esc(cmd)+'</pre></details>').join('')
$('importTurns').onclick=()=>{if(guard()&&!batch&&!session)$('turnFile').click();else if(session)notice('End your session before importing.')}
$('turnFile').onchange=async e=>{
 try{const arr=JSON.parse(await e.target.files[0].text())
 if(!Array.isArray(arr)||!arr.length||arr.length>100||!arr.every(r=>typeof r.ask==='string'&&typeof r.answer==='string'&&r.ask&&r.answer))throw Error('Expected 1–100 turns with ask and answer strings.')
 if(!confirm('Send '+arr.length+' imported turns to Google for text grading against the current role?'))return
 const id=++sequence,config=conf;let history=[];tab('report');$('filter').value=''
 for(let {ask,answer,expected} of arr){history.push({ask,answer});let r={session:id,turn:history.length,source:'Import',category:'Transcript',config,history:history.slice(-10),ask,answer,expected:String(expected||''),status:'Scoring'};rows.push(r);await judge(r);if(r.error)break}
 }catch(e){notice(e.message)}e.target.value=''
}
$('recording').onclick=()=>{if(!guard()||batch||connecting)return;if(session)return notice('End the current session before testing a recording.');$('wav').click()}
$('wav').onchange=async e=>{
 let s
 try{
 const file=e.target.files[0];if(!file)return
 if(file.size>8000000)throw Error('Choose a recording under 8 MB.')
 await audio()
 const original=await ctx.decodeAudioData(await file.arrayBuffer())
 if(original.duration>30)throw Error('Choose a clip up to 30 seconds.')
 const off=new OfflineAudioContext(1,Math.ceil(original.duration*16000),16000),source=off.createBufferSource()
 source.buffer=original;source.connect(off.destination);source.start()
 const samples=(await off.startRendering()).getChannelData(0)
 s=await connect();s.test={category:'Recorded speech'};s.recorded=true
 $('state').textContent='Sending recording…'
 for(let i=0;i<samples.length;i+=1600){
 if(session!==s||s.first||!s.recorded)return
 const bytes=new Uint8Array(Int16Array.from(samples.subarray(i,i+1600),x=>Math.round(Math.max(-1,Math.min(1,x))*32767)).buffer)
 s.mic.push(bytes);s.sent=now()
 s.ws.send(JSON.stringify({realtimeInput:{audio:{mimeType:'audio/pcm;rate=16000',data:encode(bytes)}}}))
 await new Promise(done=>setTimeout(done,100))
 }
 if(s===session&&s.recorded){s.sent=now();s.ws.send(JSON.stringify({realtimeInput:{audioStreamEnd:true}}));$('state').textContent='Waiting for Gemini…'}
 }catch(err){notice(err.message);if(s===session)end()}finally{e.target.value=''}
}
