import bridge from "./bridge.mjs"
import {api} from './api.mjs'
import {page,app} from './assets.mjs'
export function lab(request,env,path){
 if(path==="/lab/bridge.py")return new Response(bridge,{headers:{"Content-Type":"text/plain","Content-Disposition":"attachment; filename=bridge.py"}})
 if(path.startsWith('/lab/api/'))return api(request,env)
 const js=path==='/lab/app.js'
 if(!js&&path!=='/lab'&&path!=='/lab/')return new Response('Missing page',{status:404})
 return new Response(js?app:page,{headers:{'Content-Type':js?'application/javascript; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'unsafe-inline'; media-src blob:; connect-src 'self' wss://generativelanguage.googleapis.com; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}})
}
