"""Voices for people riding together (src/parties.js). The lines live in src/talk.json, which the game reads too.

  python talk_say.py say <worker> <workers>   speak every line with Kokoro, each language with its own voices
  python talk_say.py pack                     write public/assets/voice-groups.bin and .json

Needs kokoro-onnx, soundfile, misaki[zh,ja] and ffmpeg, with kokoro.onnx and voices.bin in /tmp/w.
"""
import json, os, sys, subprocess, hashlib

HERE = os.path.dirname(os.path.realpath(__file__))
ROOT = os.environ.get('GAME', os.path.join(HERE, '..', '..'))
SAY = '/tmp/w/groups/say'
SR = 24000
D = json.load(open(os.path.join(ROOT, 'src/talk.json')))
LANG = {'en': 'en-us', 'es': 'es', 'fr': 'fr-fr', 'it': 'it', 'pt': 'pt-br', 'hi': 'hi'}
PACE = {'ja': 1.05, 'zh': 1.05, 'fr': 1.05}
asks = D['asks']
jobs = {}  # key: (voice, language, text)
one = lambda x: x if isinstance(x, str) else x[0]
for who, e in D.items():
    if who == 'asks':
        continue
    lang = e.get('lang', 'en')
    v = [r['v'] for r in e['roles']]
    for s, sc in enumerate(e['scenes']):
        for i, l in enumerate(sc):
            jobs[f't:{who}:{s}:{i}'] = (v[l[0]], lang, l[1])
    for k in ('hey', 'stop'):
        for i, l in enumerate(e[k]):
            jobs[f't{k}:{who}:{i}'] = (v[i], lang, one(l))
for s, sc in enumerate(asks['scenes']):
    for i, (r, text) in enumerate(sc['lines']):
        jobs[f'ta:{s}:{i}'] = (asks['local'][sc['s']] if r == 'L' else D[sc['who']]['roles'][r]['v'], 'en', text)
for i, y in enumerate(asks['you']):
    for k in ('q', 'yes', 'no'):
        jobs[f'ty:{i}:{k}'] = (D[y['who']]['roles'][y.get('r', 0)]['v'], 'en', y[k])
path = lambda k: f"{SAY}/{hashlib.md5(json.dumps(jobs[k]).encode()).hexdigest()}.wav"


def say(w, W):
    import onnxruntime as ort, soundfile as sf
    from kokoro_onnx import Kokoro

    so = ort.SessionOptions()
    so.intra_op_num_threads = 1
    k = Kokoro.from_session(ort.InferenceSession('/tmp/w/kokoro.onnx', so, providers=['CPUExecutionProvider']), '/tmp/w/voices.bin')
    g2p = {}
    os.makedirs(SAY, exist_ok=True)
    for i, key in enumerate(sorted(jobs)):
        voice, lang, text = jobs[key]
        f = path(key)
        if i % W != w or os.path.exists(f):
            continue
        style = sum(k.get_voice_style(p.split('*')[0]) * float(p.split('*')[1]) for p in voice.split('+')) if '*' in voice else voice
        fast = PACE.get(lang, 1.12)
        if lang in ('zh', 'ja'):
            # espeak gets the tones and pitch accents wrong; misaki is what the voices were trained with
            from misaki import zh, ja

            g2p.setdefault(lang, zh.ZHG2P() if lang == 'zh' else ja.JAG2P())
            ph = g2p[lang](text)
            ph = (ph[0] if isinstance(ph, tuple) else ph).translate(str.maketrans('。、，！？', '.,,!?'))
            a, _ = k.create(ph, voice=style, speed=fast, is_phonemes=True)
        else:
            a, _ = k.create(text, voice=style, speed=fast, lang=LANG[lang])
        sf.write(f, a, SR)
    print('done', w)


def encode(key):
    trim = 'silenceremove=start_periods=1:start_threshold=-42dB'
    loud = key.startswith(('they:', 'tstop:'))
    # shouts are pushed a little harder; talk is levelled so that nobody mumbles
    eq = 'highpass=f=140,equalizer=f=2600:t=q:w=0.9:g=4,acompressor=threshold=-22dB:ratio=6:attack=3:release=70:makeup=5,' if loud else 'highpass=f=80,'
    af = f'{trim},areverse,{trim},areverse,{eq}loudnorm=I={-13 if loud else -18}:TP=-2'
    return subprocess.run(
        ['ffmpeg', '-v', 'error', '-i', path(key), '-af', af, '-ar', str(SR), '-ac', '1', '-b:a', '24k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', '-'],
        capture_output=True,
    ).stdout


def pack():
    from concurrent.futures import ThreadPoolExecutor

    A = os.path.join(ROOT, 'public/assets/voice-groups')
    keys, ix, at = sorted(jobs), {}, 0
    with ThreadPoolExecutor(3) as ex, open(A + '.bin', 'wb') as out:
        for key, b in zip(keys, ex.map(encode, keys)):
            assert len(b) > 400, key
            out.write(b)
            ix[key] = [at, len(b), '']  # the captions come from talk.json, with their translations
            at += len(b)
    json.dump(ix, open(A + '.json', 'w'), separators=(',', ':'))
    print(len(ix), at >> 10, 'KB')


if __name__ == '__main__':
    say(int(sys.argv[2]), int(sys.argv[3])) if sys.argv[1] == 'say' else pack()
