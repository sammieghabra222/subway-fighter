# Lines for the ranting riders are in src/rants.json and spoken by riders_say.py
import json,re,sys,os,subprocess,numpy as np
from concurrent.futures import ThreadPoolExecutor
D=json.load(open('/tmp/w/lines.json'));S=D['stops']
AB={'St':'Street','Sts':'Streets','Av':'Avenue','Avs':'Avenues','Sq':'Square','Pkwy':'Parkway','Blvd':'Boulevard','Rd':'Road','Pl':'Place','Hwy':'Highway','Hts':'Heights','Ctr':'Center','Tpke':'Turnpike','Dr':'Drive','Ln':'Lane','Pk':'Park','Wash':'Washington','Ft':'Fort','Pt':'Point','W':'West','E':'East','N':'North','NY':'New York','NYU':'N Y U','JFK':'J F K','WTC':'W T C','Houston':'Howston','8':'8th','DeKalb':'De Kalb','Kosciuszko':'Kosciusko','Schermerhorn':'Skermerhorn','Hoyt-Schermerhorn':'Hoyt Skermerhorn','Jr':'Junior'}
def nice(n):
    n=n.replace('Kew Gardens-Union','Kew Gardens, Union').replace('47-50 Sts','47th to 50th Streets').replace('182-183 Sts','182nd, 183rd Streets').replace('174-175 Sts','174th, 175th Streets').replace('/',', ').replace('(','').replace(')','')
    n=re.sub(r'\bSt (?=George|Lawrence|Mary)','Saint ',n)
    def o(m):
        x=int(m[1]);suf='th' if 10<x%100<14 else {1:'st',2:'nd',3:'rd'}.get(x%10,'th')
        if x>=100:
            r=x%100; return f"{x//100} oh {r}{suf}" if 0<r<10 else (f"{x//100} hundredth" if r==0 else f"{x//100} {r}{suf}")
        return f"{x}{suf}"
    if re.match(r'^Beach \d+ St',n) or True: n=re.sub(r'\b(\d+)(?= (St|Av|Rd|Dr|Pl|Sts)\b)',o,n)
    n=n.replace('-',', ')
    n=re.sub(r"[A-Za-z0-9']+",lambda m:AB.get(m[0],m[0]) if not (m[0]=='8') else m[0],n)
    return n
jobs={}
for i,s in enumerate(sorted({v['n'] for v in S.values()})):
    k=nice(s); jobs['f:'+s]=('af_sarah',.98,f"This is, {k}."); jobs['n:'+s]=('af_sarah',.98,f"The next stop is, {k}."); jobs['c:'+s]=('am_onyx',1.18,f"{k}, next stop, {k}." if False else f"{k}.")
NAME={'GS':'42nd Street shuttle','FS':'Franklin Avenue shuttle','H':'Rockaway Park shuttle','SI':'Staten Island Railway','6X':'6 express','7X':'7 express','FX':'F express'}
KIND={**{r:'local' for r in 'C E M G J L R W 1 6 7'.split()},**{r:'express' for r in 'A B D N Q Z 2 3 4 5'.split()},'F':''}
for r in D['routes']:
    for p in r['p']:
        i=r['id'];nm=NAME.get(i) or f"{i} {KIND.get(i,'')} train"
        if i in('SI','GS','FS','H'):nm=NAME[i]+' train'
        elif i in NAME:nm=NAME[i]+' train'
        art='an' if i[0] in 'AEFLMNRX8' and i!='R' or i in('A','E','F','FX','L','M','N','R') else 'a'
        jobs[f"b:{i}:{p['to']}"]=('af_sarah',.98,re.sub(r'  +',' ',re.sub(r'^This is a (?=[AEIO8])','This is an ',f"This is a {nice(p['to']).split(', ')[0]} bound {nm}.")).replace('shuttle train','shuttle'))
for k,(v,sp,t) in {'doors':('am_michael',1.0,"Stand clear of the closing doors, please."),'held':('am_michael',1.0,"Ladies and gentlemen, we are being held momentarily by the train's dispatcher. Please be patient."),'traffic':('am_michael',1.0,"Ladies and gentlemen, we are delayed because of train traffic ahead of us. We apologize for any inconvenience."),
 'panhandle':('am_michael',1.0,"Ladies and gentlemen, please keep your belongings in sight at all times."),
 'cdoors':('am_onyx',1.25,"Stand clear of the closing doors!"),'cnext':('am_onyx',1.18,"Next stop."),'cthis':('am_onyx',1.18,"This is."),'clast':('am_onyx',1.1,"This is the last stop on this train. Everyone please leave the train. Thank you for riding with M T A New York City Transit."),'last':('af_sarah',.98,"This is the last stop on this train. Everyone please leave the train. Thank you for riding with M T A New York City Transit.")}.items(): jobs['m:'+k]=(v,sp,t)
MU=["They're in the walls. They're in the walls, man.","No, no, no, no. Not today. Not today!","I told him. I told him! And he still did it!","Who said that? Who said that?","Every day! Every single day with this!","Seventeen. Seventeen. Eighteen. No! Seventeen!","Ha ha ha! You all see this? You all see this, right?","I own this train! This is my train!","Don't look at me. Nobody look at me!","The pigeons know. Ask the pigeons."]
TH=["What are you looking at?","Hey! You! Yeah, you!","You got a problem?","You're the one! I knew it was you!","Say it to my face!","You think that's funny?","Back up! Back up off me!","You stepped on my shoe!"]
AT=["Come here!","Raaah!","I got you now!","Get off my train!","That's it!"]
HU=["Ow!","Agh!","Ugh!"]; OUT=["Okay, okay. I'm done.","This is my stop anyway.","Oh, my back."]
CR=["Yo, what is happening?","Oh my god.","Nope. Switching cars.","Showtime!","Can somebody pull the, no, don't pull the brake!","Every morning, I swear.","Get him!"]
for vi,v in enumerate(['am_adam','am_fenrir','bm_george','af_nova','af_bella']):
    for nm,L in(('mu',MU),('th',TH),('at',AT),('hu',HU),('ou',OUT)):
        for i,t in enumerate(L): jobs[f"{nm}:{vi}:{i}"]=(v,1.12 if nm!='mu' else 1.0,t)
for i,t in enumerate(CR): jobs[f"cr:0:{i}"]=(['am_puck','af_bella','am_liam','am_puck','af_nova','am_eric','am_fenrir'][i],1.05,t)
if __name__=='__main__':
    import onnxruntime as ort
    from kokoro_onnx import Kokoro
    w,W=int(sys.argv[1]),int(sys.argv[2]);so=ort.SessionOptions();so.intra_op_num_threads=1
    k=Kokoro.from_session(ort.InferenceSession('kokoro.onnx',so,providers=['CPUExecutionProvider']),'voices.bin')
    os.makedirs('say',exist_ok=True);import soundfile as sf
    items=sorted(jobs.items());import hashlib
    for i,(key,(v,sp,t)) in enumerate(items):
        if i%W!=w: continue
        f='say/'+hashlib.md5((key+t+v).encode()).hexdigest()+'.wav'
        if os.path.exists(f): continue
        a,sr=k.create(t,voice=v,speed=sp,lang='en-us');sf.write(f,a,sr)
    print('done',w)
