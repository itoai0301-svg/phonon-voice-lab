"""Optional local adapters. Run with Python 3.11+ and only install tools you need."""
import argparse, asyncio, json, os, re, sys, urllib.request
from pathlib import Path

def dump(obj):
    print(json.dumps(obj,ensure_ascii=False,indent=2,default=str))

def coval():
    req=urllib.request.Request("https://api.coval.dev/v1/conversations/simulated?page_size=100",headers={"X-API-Key":os.environ["COVAL_API_KEY"]})
    with urllib.request.urlopen(req,timeout=35) as res:
        dump(json.load(res))

def messages(obj):
    if isinstance(obj,dict):
        for key in ['items','messages','transcript','history','conversation','turns','data']:
            if key in obj and isinstance(obj[key],(list,dict)):
                yield from messages(obj[key])
                return
        role=obj.get('role',obj.get('speaker',''))
        content=obj.get('content',obj.get('text',obj.get('message','')))
        if isinstance(content,list):
            content=' '.join(str(x if isinstance(x,str) else x.get('text','')) for x in content if isinstance(x,(str,dict)))
        if role and isinstance(content,str) and content:
            yield str(role).lower(),content
    elif isinstance(obj,list):
        for item in obj:yield from messages(item)

def transcript(obj):
    pairs=[];question=''
    for role,text in messages(obj):
        if role in ('user','customer','caller','human'):question=(question+' '+text).strip()
        elif role in ('assistant','agent','ai','bot','model') and question:
            pairs.append(dict(ask=question,answer=text));question=''
    if not pairs:raise ValueError('Provide one conversation as a list of role/content or speaker/text messages.')
    return pairs

def promptfoo(rows):
    # The JS provider returns captured answers. No calls to the target model.
    Path('captured.cjs').write_text("""module.exports=class Captured{
 id(){return 'captured-voice-turn'}
 async callApi(prompt,context){return {output:context.vars.reply}}
}""")
    tests=[]
    for x in rows:
        assertions=[{'type':'javascript','value':'output.trim().length > 0'}]
        if x.get('required'):assertions.append({'type':'icontains','value':x['required']})
        if x.get('words'):assertions.append({'type':'javascript','value':"output.trim().split(/\\s+/).length === "+str(int(x['words']))})
        tests.append({'vars':{'question':x['ask'],'reply':x['answer']},'assert':assertions})
    dump({'prompts':['{{question}}'],'providers':['file://captured.cjs'],'tests':tests})

def deepeval(rows):
    from deepeval.metrics import GEval
    from deepeval.test_case import LLMTestCase, LLMTestCaseParams
    result=[]
    for r in rows:
        case=LLMTestCase(input=json.dumps([r.get('config',{}).get('role'),r.get('history',[])[:-1],r['ask']]),actual_output=r['answer'],expected_output=r.get('expected') or 'Answer the question and follow the role.')
        metric=GEval(name='Role and answer quality',criteria='Evaluate whether the response answers the last request accurately and follows the role, prior turns and expected behavior.',evaluation_params=[LLMTestCaseParams.INPUT,LLMTestCaseParams.ACTUAL_OUTPUT,LLMTestCaseParams.EXPECTED_OUTPUT],threshold=.8)
        metric.measure(case)
        result.append(dict(question=r['ask'],score=metric.score,reason=metric.reason))
    dump(result)

async def ragas(rows):
    from ragas import SingleTurnSample
    from ragas.metrics import AnswerCorrectness
    from ragas.llms import LangchainLLMWrapper
    from langchain_openai import ChatOpenAI, OpenAIEmbeddings
    from ragas.embeddings import LangchainEmbeddingsWrapper
    metric=AnswerCorrectness(llm=LangchainLLMWrapper(ChatOpenAI(model="gpt-4o-mini")),embeddings=LangchainEmbeddingsWrapper(OpenAIEmbeddings()))
    results=[]
    for r in rows:
        if r.get('expected'):
            sample=SingleTurnSample(user_input=r['ask'],response=r['answer'],reference=r['expected'])
            results.append(dict(question=r['ask'],score=await metric.single_turn_ascore(sample)))
    if not results:raise ValueError('Ragas requires reference answers in expected.')
    dump(results)

def langfuse(rows):
    from langfuse import get_client
    client=get_client()
    if not client.auth_check():raise RuntimeError('Check Langfuse credentials.')
    for r in rows:
        with client.start_as_current_span(name='Voicebench turn') as span:
            span.update(input=r['ask'],output=r['answer'],metadata={k:r.get(k) for k in ('session','turn','latency','status','category')})
            if r.get('score') is not None:span.score_trace(name='quality',value=float(r['score'])/100)
    client.flush()

def whisper(path,reference):
    from faster_whisper import WhisperModel
    import subprocess,numpy as np
    audio=subprocess.check_output(['ffmpeg','-v','error','-protocol_whitelist','file,pipe','-i',str(path.resolve()),'-ac','1','-ar','16000','-f','f32le','-'])
    m=WhisperModel(os.getenv('WHISPER_MODEL','tiny.en'),device='cpu',compute_type='int8')
    text=' '.join(x.text.strip() for x in m.transcribe(np.frombuffer(audio,dtype='<f4').copy())[0])
    out={'text':text}
    if reference:
        from jiwer import wer
        normalize=lambda t:' '.join(re.findall(r'\w+',t.lower()))
        out['wer']=wer(normalize(reference),normalize(text))
    dump(out)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode',choices='deepeval ragas langfuse promptfoo whisper livekit pipecat hamming coval transcript'.split())
    parser.add_argument('file',nargs='?',type=Path)
    parser.add_argument('--reference')
    args=parser.parse_args()
    if args.mode=='coval' and not args.file:return coval()
    if not args.file:parser.error('Provide a JSON file or a WAV for Whisper')
    if args.mode=='whisper':return whisper(args.file,args.reference)
    obj=json.loads(args.file.read_text())
    if args.mode in ('livekit','pipecat','hamming','coval','transcript'):return dump(transcript(obj))
    rows=[r for r in obj if r.get('answer') and r.get('ask')]
    if not rows:parser.error('No completed turns')
    if args.mode=='ragas':return asyncio.run(ragas(rows))
    return {'deepeval':deepeval,'langfuse':langfuse,'promptfoo':promptfoo}[args.mode](rows)
if __name__=='__main__':main()
