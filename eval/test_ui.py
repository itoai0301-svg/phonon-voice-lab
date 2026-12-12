"""Offline browser contract test; no credentials or Google traffic."""
from pathlib import Path
from playwright.sync_api import sync_playwright
here=Path(__file__).parent
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    p=b.new_page(viewport={'width':1360,'height':900})
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    def route(r):
        path=r.request.url.split('/')[-1]
        if path in ('lab','app.js'):
            return r.fulfill(path=here/('lab.html' if path=='lab' else path))
        r.fulfill(json={'token':{'token':'fixture'},'judge':{'roleFit':92,'accuracy':99,'completeness':90,'tone':85,'relevance':92,'reason':'fixture'},'generate':[{'category':'Test case','turns':['Capital of India?','Are you sure?'],'expected':'New Delhi'}],'simulate':{'message':'Please repeat'}}[path])
    p.route('https://fixture.test/**',route)
    p.add_init_script("""window.WebSocket=class{
      constructor(){this.readyState=1;setTimeout(()=>this.onopen(),10)}
      close(){this.readyState=3}
      send(s){let q=JSON.parse(s);let event=x=>this.onmessage({data:JSON.stringify(x)})
        if(q.setup)return event({setupComplete:{}})
        if(!q.realtimeInput?.text)return
        setTimeout(()=>event({serverContent:{outputTranscription:{text:"New Delhi"},modelTurn:{parts:[{inlineData:{data:btoa('XY'.repeat(6000))}}]},turnComplete:true}}),20)
      }
    }""")
    p.goto('https://fixture.test/lab')
    p.set_default_timeout(6000)
    p.screenshot(path='/tmp/lab.png')
    p.click('#mic');p.fill('#code','local-test');p.click('#preferences .primary')
    p.click('#mic');p.wait_for_selector('#mute');p.click('#mute');p.click('#mic')
    for msg in ['Capital of India?','Repeat']:
        p.fill('#message',msg);p.click('#send button');p.wait_for_function('document.querySelector("#message").value===""')
    p.wait_for_function('document.querySelectorAll("#results .pass").length===2')
    p.click('#generate');p.wait_for_selector('#run')
    p.on('dialog',lambda d:d.accept())
    p.check('#adapt');p.check('#compare');p.click('#run')
    p.wait_for_function('document.querySelector("#progress").innerText.includes("4 of 4")')
    p.click('[data-tab=report]')
    p.locator('#results summary').first.click()
    p.locator('[data-retry]').first.click()
    p.wait_for_function('document.querySelectorAll("#results .pass").length===6')
    p.locator("[data-case]").first.click()
    assert "Replay" in p.inner_text("#cases")
    p.set_viewport_size({'width':390,'height':840})
    for t in ['live','suite','report','tools']:
        p.click('[data-tab='+t+']')
        assert p.evaluate('document.body.scrollWidth')<=390,t
    assert not errors,errors
    print('Live controls, two turns, generated suite, adaptive comparison, rescoring and mobile widths passed with fixture responses')
