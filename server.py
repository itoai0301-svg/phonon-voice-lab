import os, time, io, json, re, threading, base64, wave, pathlib, sys
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import numpy as np, ptts
os.environ.setdefault('HF_HUB_OFFLINE','1')
model=os.getenv('MODEL','phonon-31m-en')
tts=ptts.TTS('hf://gradium/'+model,lang='en',quant='q8')
lock=threading.Lock()
asr=None
def hear(data):
    global asr
    if asr is None:
        from faster_whisper import WhisperModel
        asr=WhisperModel('tiny.en',device='cpu',compute_type='int8',local_files_only=True,cpu_threads=4)
    import subprocess
    data=np.frombuffer(subprocess.run(["ffmpeg","-v","error","-protocol_whitelist","pipe","-i","pipe:0","-t","35","-ac","1","-ar","16000","-f","f32le","pipe:1"],input=data.getvalue(),stdout=subprocess.PIPE,check=True,timeout=8).stdout,dtype="<f4").copy()
    return ''.join(s.text for s in asr.transcribe(data,language='en',beam_size=1,condition_on_previous_text=False)[0]).strip()
def words(t):return re.findall('[a-z0-9]+',t.lower().replace("'",""))
def wer(a,b):
    a,b=words(a),words(b)
    d=list(range(len(b)+1))
    for i,x in enumerate(a):
        n=[i+1]
        for j,y in enumerate(b):n.append(min(n[-1]+1,d[j+1]+1,d[j]+(x!=y)))
        d=n
    return round(100*d[-1]/max(1,len(a)),1)
def run(text,send):
    start=time.perf_counter()
    chunks=[]
    with tts.stream(text,voice='Easton',seed=42) as stream:
        rate=stream.sample_rate
        for x in stream:
            if not chunks:first=time.perf_counter()-start
            chunks.append(x)
            send(dict(pcm=base64.b64encode((x.clip(-1,1)*32767).astype('<i2')).decode(),rate=rate))
    elapsed=time.perf_counter()-start
    audio=np.concatenate(chunks)
    dur=len(audio)/rate
    result=dict(text=text,first=round(first*1000),duration=round(dur,2),rtf=round(elapsed/dur,3),clip=round(float(np.mean(abs(audio)>=1))*100,3),ms=round(elapsed*1000),rms=round(float(np.sqrt(np.mean(audio**2))),5),wer=None)
    send(dict(metrics=result))
    try:
        import av
        f=io.BytesIO()
        with wave.open(f,'wb') as w:
            w.setparams((1,2,rate,0,'NONE','NONE'))
            w.writeframes((audio.clip(-1,1)*32767).astype('<i2').tobytes())
        f.seek(0)
        result['heard']=hear(f)
        result['wer']=wer(text,result['heard'])
    except Exception as e:print(str(e)[:160],flush=True)
    return result
cases=['Good morning, how are you today?', 'The train leaves at seven thirty tomorrow morning.', 'Please transfer five thousand rupees to my account.', 'She sells seashells by the seashore.', 'Is the blue suitcase yours or mine?', 'After the rain stopped, we walked through the park and watched the sunset.']
if 'bench' in sys.argv:
    rows=[]
    for s in cases:
        r=run(s,lambda _:None)
        print(r,flush=True)
        rows.append(r)
    pathlib.Path(model+'.json').write_text(json.dumps(rows))
    quit()
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path=='/':
            data=pathlib.Path('index.html').read_bytes()
            self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8')
        elif self.path=='/api/results':
            p=pathlib.Path(model+'.json')
            data=json.dumps(dict(model=model,cases=cases,rows=json.loads(p.read_text()) if p.exists() else [])).encode()
            self.send_response(200);self.send_header('Content-Type','application/json')
        else:return self.send_error(404)
        self.end_headers();self.wfile.write(data)
    def do_POST(self):
        size=int(self.headers.get('Content-Length',0))
        if not 0<size<=2000000 or self.path not in ['/api/speak','/api/listen']:return self.send_error(400)
        data=self.rfile.read(size)
        self.send_response(200);self.send_header('Content-Type','application/x-ndjson');self.send_header('X-Accel-Buffering','no');self.end_headers()
        def send(v):self.wfile.write((json.dumps(v)+'\n').encode())
        try:
            with lock:
                if self.path=='/api/listen':
                    text=hear(io.BytesIO(data))
                    send(dict(text=text))
                else:
                    text=json.loads(data)['text'].strip()
                    if not 0<len(text)<=350:raise ValueError()
                    send(dict(result=run(text,send)))
        except Exception as e:
            print(e,flush=True)
            send(dict(error='Audio processing failed. Try a shorter phrase or type your text.'))
ThreadingHTTPServer(('0.0.0.0',3000),Handler).serve_forever()
