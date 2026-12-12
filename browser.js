const cdn='https://cdn.jsdelivr.net/npm/phonon-tts@0.8.5/'
let synth,asr
function loadVoice(){
 return synth??=import(cdn+'index.js').then(({PhononTTS})=>{
 const base=''+location.origin+'/gradium/phonon-31m-en/resolve/0a1604157a6c659480e779361a61f809451d0d49/'
 return PhononTTS.load({lang:'en',workerUrl:location.origin+'/phonon.js',threads:1,model:{weights:{q8:base+'model.q8.gguf'},config:base+'config.json',tokenizer:base+'tokenizer.json',voices:{Easton:''+location.origin+'/gradium/phonon-voices/resolve/a0637bef1714e5a42545a52932fedd71ed9ed522/voices/LMDIYE0Oa377Qh6Z.safetensors'},defaultVoice:'Easton'},onProgress:({loaded})=>{$('online').textContent='Loading '+Math.round(loaded/1e6)+' MB'}})
 }).then(m=>{$('online').textContent='Model ready';return m}).catch(e=>{synth=null;$('online').textContent='Retry required';console.error(e);throw e})
}
async function transcribe(audio){
 const pipe=await(asr??=import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.3').then(async m=>{
 m.env.remoteHost=location.origin+'/';m.env.allowLocalModels=false;m.env.backends.onnx.wasm.numThreads=1
 return m.pipeline('automatic-speech-recognition','onnx-community/whisper-tiny.en',{dtype:'q8',device:'wasm'})
 }).catch(e=>{asr=null;throw e}))
 const off=new OfflineAudioContext(1,Math.ceil(audio.duration*16000),16000),source=off.createBufferSource()
 source.buffer=audio;source.connect(off.destination);source.start()
 return (await pipe((await off.startRendering()).getChannelData(0),{chunk_length_s:25,stride_length_s:3})).text.trim()
}
function errors(a,b){
 const words=x=>x.toLowerCase().replaceAll("'","").match(/[a-z0-9]+/g)||[]
 a=words(a);b=words(b);let d=Array.from({length:b.length+1},(_,i)=>i)
 a.forEach((x,i)=>{let n=[i+1];b.forEach((y,j)=>n.push(Math.min(n[j]+1,d[j+1]+1,d[j]+ +(x!==y))));d=n})
 return Math.round(1000*d.at(-1)/Math.max(1,a.length))/10
}
async function test(text,play){
 const voice=await loadVoice(),rate=voice.sampleRate,start=performance.now()
 let time=0,parts=[],first,total=0,clip=0,power=0
 for await(const pcm of voice.stream(text,{seed:42})){
 first??=Math.round(performance.now()-start)
 let p=new Int16Array(pcm.length)
 for(let i=0;i<pcm.length;i++){let x=pcm[i];clip+=+(Math.abs(x)>=1);power+=x*x;p[i]=32767*Math.max(-1,Math.min(1,x))}
 parts.push(new Uint8Array(p.buffer));total+=pcm.length
 if(play){
 let audio=ctx.createBuffer(1,pcm.length,rate);audio.copyToChannel(pcm,0)
 let src=ctx.createBufferSource();src.buffer=audio;src.connect(ctx.destination);time=Math.max(time,ctx.currentTime+.035);src.start(time);time+=audio.duration
 state('Playing Phonon',text)
 }}
 if(!total)throw Error('No audio generated')
 const ms=Math.round(performance.now()-start),result={text,first,ms,duration:+(total/rate).toFixed(2),rtf:+(ms*rate/total/1000).toFixed(3),clip:+(clip*100/total).toFixed(3),rms:+Math.sqrt(power/total).toFixed(5),wer:null}
 draw(result)
 let buffer=new AudioBuffer({length:total,sampleRate:rate,numberOfChannels:1}),offset=0
 for(let p of parts){buffer.copyToChannel(Float32Array.from(new Int16Array(p.buffer),x=>x/32768),0,offset);offset+=p.length/2}
 state('Checking pronunciation…','Whisper downloads once for local scoring.')
 try{result.heard=await transcribe(buffer);result.wer=errors(text,result.heard)}catch(e){console.error(e);result.errorDetail=e.message}
