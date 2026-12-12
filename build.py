import json
s=open('index.html').read()
s=s[:s.index('async function test')]+open('browser.js').read()+s[s.index('data.push(result)'):]
s=s[:s.index("let r=await (await fetch('/api/listen")]+"let r={text:await transcribe(await ctx.decodeAudioData(await new Blob(pieces).arrayBuffer()))};"+s[s.index("if(!r.text)"):]
s=s[:s.index("fetch('/api/results')")]+"""suite=baseline.map(x=>x.text);$('model').textContent='Phonon 31M';$('online').textContent='On device';draw()
$('reference').onclick=()=>{let table=$('base');table.hidden=!table.hidden;table.textContent=baseline.map(r=>r.text+' — '+r.first+' ms · '+r.rtf+'× · WER '+r.wer+'% · '+verdict(r)).join('\\n')}
</script></html>"""
s=s.replace('<script>','<script>const baseline='+open('phonon-31m-en.json').read()+';').replace('server time','device time').replace('on this server','on the original server').replace('Recordings are sent to this server for transcription.','Audio is processed locally in this browser.').replace('<p style="margin-bottom:16px">Baseline','<button id=reference>Show / hide original server benchmark</button><div id=base hidden style="white-space:pre-line;line-height:2"></div><p style="margin-bottom:16px">Server baseline').replace('Test the voice model and track performance in real time.','On-device testing · First use downloads Phonon and Whisper.').replace("if(busy){stop=true;return}","if(busy){stop=true;return}").replace("state('Generating…',text)","state('Loading voice…',text)").replace("let stream=await navigator","let stream=await navigator").replace('data.filter(r=>verdict', 'data.filter(r=>verdict')
open('cloud.js','w').write('const html='+json.dumps(s)+';export default {fetch(req){if(new URL(req.url).pathname==="/phonon.js")return new Response(\'import "https://cdn.jsdelivr.net/npm/phonon-tts@0.8.5/worker.js"\',{headers:{"content-type":"application/javascript"}});return new Response(html,{headers:{"Content-Type":"text/html;charset=utf-8","X-Robots-Tag":"noindex","Permissions-Policy":"microphone=(self)"}})}}')
p='cloud.js'
s=open(p).read().replace('fetch(req){','''async fetch(req){const path=new URL(req.url).pathname;
if(/^\\/(gradium\\/(phonon-31m-en|phonon-voices)|onnx-community\\/whisper-tiny\\.en)\\/resolve\\/[a-z0-9]+\\/[a-zA-Z0-9._/-]+$/.test(path)){
const r=await fetch("https://huggingface.co"+path,{redirect:"follow"});
return new Response(r.body,{status:r.status,headers:{"Content-Type":"application/octet-stream","Cache-Control":"public,max-age=86400"}})}
''')
open(p,'w').write(s)
