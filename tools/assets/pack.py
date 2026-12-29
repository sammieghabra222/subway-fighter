import sys,os,hashlib,json,subprocess
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,'/tmp/w');from say import jobs
import soundfile as sf
def f(kv):
    k,(v,s,t)=kv;w='/tmp/w/say/'+hashlib.md5((k+t+v).encode()).hexdigest()+'.wav'
    d=subprocess.run(['ffmpeg','-v','error','-i',w,'-af','silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-17:TP=-2','-ar','24000','-ac','1','-b:a','40k','-f','mp3','-'],capture_output=True).stdout
    cap=t.replace(' oh ','0');
    return k,d,cap
import re
def caption(k,t):
    if k[:2] in('f:','n:','c:'): return {'f':'This is ','n':'The next stop is ','c':''}[k[0]]+k[2:]+'.'
    if k[0]=='b': r=k.split(':')[1];return t.replace('Howston','Houston').replace('a 1 68th','a 168th').replace('a 1 45th','a 145th').replace('  ',' ')
    return t.replace('M T A','MTA')
off=0;ix={};out=open('/home/user/subway-fighter/public/assets/voice.bin','wb')
with ThreadPoolExecutor(6) as ex:
    for k,d,_ in ex.map(f,sorted(jobs.items())):
        assert len(d)>500,k
        out.write(d);ix[k]=[off,len(d),caption(k,jobs[k][2])];off+=len(d)
json.dump(ix,open('/home/user/subway-fighter/public/assets/voice.json','w'),separators=(',',':'));print(len(ix),off>>20,'MB')
# the ranting riders' lines are acted out and appended by riders_say.py, which keeps the clips above as they are
print('Now run: python riders_say.py say 0 1 && python riders_say.py pack')
