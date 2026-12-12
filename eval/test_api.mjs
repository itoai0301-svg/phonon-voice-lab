import {api} from './api.mjs'
import assert from 'node:assert/strict'
const env={GEMINI_API_KEY:'fixture',LUMA_ACCESS_CODE:'local',REEL_LIMIT:{limit:async()=>({success:true})}}
const body={model:'gemini-3.1-flash-live-preview',voice:'Aoede',role:'Tutor'}
let request
global.fetch=async (url,init)=>{
 request=JSON.parse(init.body)
 return Response.json(url.endsWith('auth_tokens')?{name:'token'}:{candidates:[{content:{parts:[{text:'{"accuracy":90}'}]}}]})
}
function call(path,code='local',origin='https://example.com',data=body){
 return api(new Request('https://example.com/lab/api/'+path,{method:'POST',headers:{origin,'content-type':'application/json','x-lab-code':code},body:JSON.stringify(data)}),env)
}
assert.equal((await call('token','bad')).status,401)
assert.equal((await call('token','local','https://invalid.test')).status,403)
assert.equal((await call('token','local',undefined,{...body,model:'other'})).status,400)
assert.deepEqual(await (await call('token')).json(),{token:'token'})
assert.equal(request.uses,1)
assert.equal(request.bidiGenerateContentSetup.systemInstruction.parts[0].text,'Tutor')
for(const p of ['generate','judge','simulate'])assert.equal((await (await call(p)).json()).accuracy,90)
console.log('API contract checks passed')
