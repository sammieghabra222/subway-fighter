"""Voices and tunes for the sellers, people asking for change, musicians and dancers (src/visitors.js, src/visits.json).

  python visitors_say.py say <worker> <workers>    speak every line with Kokoro
  python visitors_say.py pack                      compose the two tunes and write public/assets/voice-vendors.bin and .json

Both tunes are original, written as notes below and synthesised here: no recordings or samples.
Needs kokoro-onnx, soundfile and ffmpeg, with kokoro.onnx and voices.bin in /tmp/w.
"""
import hashlib, json, os, re, subprocess, sys
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.realpath(__file__)), '..', '..')
OUT, SR = '/tmp/w/vendors/say', 24000
D = json.load(open(os.path.join(ROOT, 'src/visits.json')))
SPANISH = re.compile(r'[¿¡áéíóúñ]|\b(chicles?|chocolates|galletas|dulces|gracias|churros|agua|permis(it)?o|dólares|buen|igual|tranquilo|importa|basta|canción|amable|caramelo|frescos|para|dulcecito|calientitos)\b', re.I)
RIDER = ['am_adam', 'am_fenrir', 'bm_george', 'af_nova', 'af_bella']  # the same voices the riders already have

jobs = {}  # key: (voice, speed, text, loudness)
for who, c in D['sellers'].items():
    for k, v in c.items():
        if isinstance(v, list):
            for i, t in enumerate(v):
                jobs[f'v:{who}:{k}:{i}'] = (c['voice'], c['speed'], t, -21 if k in ('call', 'offer', 'offerw', 'churros', 'water', 'pardon', 'no') else -18)
for who, c in D['asking'].items():
    for i, s in enumerate(c['scripts']):
        for j, t in enumerate(s):
            jobs[f'v:{who}:s{i}:{j}'] = (c['voice'], c['speed'], t, -17)
    for k in ('give', 'ty', 'bye', 'pardon', 'broke', 'hurt'):
        for i, t in enumerate(c[k]):
            jobs[f'v:{who}:{k}:{i}'] = (c['voice'], c['speed'], t, -18)
for k, v in D['music'].items():
    if isinstance(v, list):
        for i, t in enumerate(v):
            jobs[f'v:beto:{k}:{i}'] = (D['music']['voice'], D['music']['speed'], t, -17)
for k, v in D['show'].items():
    if isinstance(v, list):
        for i, (w, t) in enumerate(v):
            jobs[f'v:show:{k}:{i}'] = (D['show'][w]['voice'], D['show'][w]['speed'], t, -15)
for n, voice in enumerate(RIDER):
    for k, v in D['riders'].items():
        for i, t in enumerate(v):
            jobs[f'vr:{n}:{k}:{i}'] = (voice, 1.12 if k in ('she', 'he', 'they') else 1.05, t, -15 if k in ('she', 'he', 'they') else -20)
path = lambda k: f'{OUT}/{hashlib.md5(json.dumps([k, jobs[k][:3]]).encode()).hexdigest()}.wav'


def say(w, W):
    import onnxruntime as ort, soundfile as sf
    from kokoro_onnx import Kokoro

    so = ort.SessionOptions()
    so.intra_op_num_threads = 1
    k = Kokoro.from_session(ort.InferenceSession('/tmp/w/kokoro.onnx', so, providers=['CPUExecutionProvider']), '/tmp/w/voices.bin')
    os.makedirs(OUT, exist_ok=True)
    for i, key in enumerate(sorted(jobs)):
        if i % W != w or os.path.exists(path(key)):
            continue
        voice, speed, text, _ = jobs[key]
        style = sum(k.get_voice_style(p.split('*')[0]) * float(p.split('*')[1]) for p in voice.split('+')) if '*' in voice else voice
        # each sentence in its own language, so "Two dollars" after "Chicle, caramelo" is said in English
        parts, out = [], []
        for q in re.findall(r'[^.?!]+[.?!]+', text):
            es = bool(SPANISH.search(q)) and key[:3] != 'vr:'
            if parts and parts[-1][0] == es:
                parts[-1][1] += q
            else:
                parts.append([es, q])
        for es, q in parts:
            a, _ = k.create(q.strip(), voice=style, speed=speed, lang='es-419' if es else 'en-us')
            out += [a, np.zeros(int(SR * 0.08), np.float32)]
        sf.write(path(key), np.concatenate(out[:-1]), SR)
    print('done', w)


# ---- the tunes
midi = lambda n: 440 * 2 ** ((n - 69) / 12)
NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def num(s):
    return 12 * (int(s[-1]) + 1) + NOTE[s[0]] + ('#' in s) - ('b' in s[1:])


def pluck(f, dur, bright=0.5, rng=np.random.default_rng(1)):
    n, N = int(SR * dur), int(SR / f)
    x = np.zeros(n)
    x[:N] = np.convolve(rng.uniform(-1, 1, N), np.ones(3) / 3, 'same')
    y = np.concatenate([np.zeros(N + 1), x])
    for i in range(N + 1, len(y), N):  # one trip along the string at a time
        m = len(y[i : i + N])
        y[i : i + N] += 0.996 * (bright * y[i - N : i - N + m] + (1 - bright) * y[i - N - 1 : i - N - 1 + m])
    y = y[N + 1 :]
    return y * np.minimum(1, np.linspace(dur * 12, 0, n))


def reed(f, dur, gain=1):
    t = np.arange(int(SR * dur)) / SR
    y = 0
    for det in (0.9975, 1.0, 1.004):  # three reeds a few cents apart: the wet, beating sound of a button accordion
        for h in range(1, 14):
            if f * h < 7000:
                y = y + np.sin(2 * np.pi * f * det * h * t + h) * (1 / h**1.05) * (1.5 if 900 < f * h < 2400 else 1)
    env = np.minimum(1, t / 0.025) * np.minimum(1, (dur - t) / 0.05)
    return y * env * gain * 0.16


def add(b, at, y, g=1):
    i = int(at * SR)
    y = y[: len(b) - i]
    b[i : i + len(y)] += y * g


def waltz():
    """Thirty-two bars in G for accordion in thirds, guitar and bass."""
    beat = 60 / 172
    A = 'D5 1 B4 1 D5 1|G5 2 F#5 1|E5 1 C5 1 A4 1|F#4 3|A4 1 C5 1 E5 1|D5 2 C5 1|B4 1 D5 .5 C5 .5 B4 1|G4 3|B4 1 D5 1 G5 1|F5 2 D5 1|E5 1 G5 1 E5 1|C5 3|D5 1 C5 1 A4 1|F#4 1 A4 1 C5 1|B4 1 A4 .5 B4 .5 A4 1|G4 3'
    B = 'E5 .5 F#5 .5 G5 2|E5 1 D5 1 C5 1|D5 .5 E5 .5 D5 2|B4 3|C5 .5 D5 .5 C5 1 A4 1|F#4 1 A4 1 D5 1|B4 2 A4 1|G4 1 A4 1 B4 1|C5 1 E5 1 G5 1|A5 2 G5 1|G5 1 F#5 .5 G5 .5 D5 1|E5 3|C#5 1 E5 1 A5 1|F#5 1 E5 1 C5 1|B4 1 D5 .5 B4 .5 A4 1|G4 3'
    CA, CB = 'G G D D D D G G G G7 C C D D G G'.split(), 'C C G G D D G G7 C C G E A D G G'.split()
    CH = {'G': ('G2', 'D3', 'G3 B3 D4'), 'G7': ('G2', 'D3', 'G3 B3 F4'), 'D': ('D3', 'A2', 'A3 C4 F#4'), 'C': ('C3', 'G2', 'G3 C4 E4'), 'E': ('E2', 'B2', 'G#3 B3 E4'), 'A': ('A2', 'E3', 'A3 C#4 G4')}
    scale = [7, 9, 11, 0, 2, 4, 6]
    b = np.zeros(int(SR * (96 + 5) * beat))
    for i, (bar, ch) in enumerate(zip((A + '|' + B).split('|'), CA + CB)):
        t0 = i * 3 * beat
        lo, hi, c = CH[ch]
        add(b, t0, pluck(midi(num(lo if i % 2 == 0 else hi)), 0.9, 0.42), 0.75)
        for q in (1, 2):
            for s, n in enumerate(c.split()):
                add(b, t0 + q * beat + s * 0.011, pluck(midi(num(n)), 0.34, 0.55), 0.30)
        t = t0
        w = bar.split()
        for n, d in zip(w[::2], w[1::2]):
            d = float(d) * beat
            m = num(n)
            add(b, t, reed(midi(m), d * 0.93), 0.62)
            k = m - 3 if (m - 3) % 12 in scale else m - 4
            add(b, t, reed(midi(k), d * 0.93), 0.36)
            t += d
    for s, n in enumerate('G2 D3 G3 B3 D4 G4'.split()):
        add(b, 96 * beat + s * 0.02, pluck(midi(num(n)), 1.5, 0.5), 0.5)
    return b


def beat():
    """Eight bars at 104, twice: kick, clap, hats and a square-wave hook, as heard from a small speaker."""
    q = 60 / 104
    rng = np.random.default_rng(4)
    b = np.zeros(int(SR * (64 * q + 0.6)))
    T = lambda d: np.arange(int(SR * d)) / SR
    t = T(0.28)
    kick = np.sin(2 * np.pi * (48 * t + 14 * (1 - np.exp(-t * 26)))) * np.exp(-t * 11)
    t = T(0.18)
    clap = np.convolve(rng.normal(size=len(t)), [0.5, 0, -0.5], 'same') * (np.exp(-t * 24) + 0.7 * (np.abs(t - 0.014) < 0.004) + 0.7 * (np.abs(t - 0.028) < 0.004))
    t = T(0.05)
    hat = np.diff(rng.normal(size=len(t) + 1)) * np.exp(-t * 90)
    hook = 'A4 . . E5 . . D5 . C5 . . D5 . A4 . .|A4 . . E5 . . G5 . E5 . D5 . C5 . D5 .'.split('|')
    low = ['A1', 'A1', 'F1', 'G1']
    for bar in range(16):
        t0 = bar * 4 * q
        for s in (0, 0.75, 1.5, 2.5, 3.25) if bar % 2 else (0, 0.75, 2.25, 2.5):
            add(b, t0 + s * q, kick, 0.95)
        for s in (1, 3) if bar % 4 != 3 else (1, 3, 3.5, 3.75):
            add(b, t0 + s * q, clap, 0.34)
        for s in range(8):
            add(b, t0 + s * q / 2 + (0.012 if s % 2 else 0), hat, 0.15 if s % 2 else 0.09)
        t = T(1.4 * q)
        f = midi(num(low[bar // 2 % 4]))
        add(b, t0, np.tanh(2.5 * np.sin(2 * np.pi * f * 2 * t)) * np.exp(-t * 2.2), 0.3)
        if bar >= 2:
            for s, n in enumerate(hook[bar % 2].split()):
                if n != '.':
                    t = T(0.21)
                    add(b, t0 + s * q / 4, np.tanh(5 * np.sin(2 * np.pi * midi(num(n)) * t)) * np.exp(-t * 9), 0.13)
    return b


def encode(wav, lufs, rate, music=False):
    trim = 'silenceremove=start_periods=1:start_threshold=-45dB'
    base = '' if music else f'{trim},areverse,{trim},areverse,'
    m = subprocess.run(['ffmpeg', '-i', wav, '-af', base + 'apad=pad_dur=1,ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
    got = float(m[m.rindex('I:') :].split()[1])
    af = f'{base}volume={min(30, lufs - got):.2f}dB,alimiter=limit=0.8:attack=2:release=40:level=false'
    return subprocess.run(['ffmpeg', '-v', 'error', '-i', wav, '-af', af, '-ar', str(SR), '-ac', '1', '-b:a', rate, '-f', 'mp3', '-'], capture_output=True).stdout


def pack():
    import soundfile as sf
    from concurrent.futures import ThreadPoolExecutor

    ix, out = {}, open(os.path.join(ROOT, 'public/assets/voice-vendors.bin'), 'wb')
    put = lambda k, d, c: (ix.__setitem__(k, [out.tell(), len(d), c]), out.write(d))
    keys = sorted(jobs)
    with ThreadPoolExecutor(2) as ex:
        for k, d in zip(keys, ex.map(lambda k: encode(path(k), jobs[k][3], '24k'), keys)):
            assert len(d) > 500, k
            put(k, d, jobs[k][2])
    for k, y in (('v:tune:waltz', waltz()), ('v:tune:beat', beat())):
        f = f'/tmp/w/vendors/{k[-5:]}.wav'
        sf.write(f, y / np.abs(y).max() * 0.8, SR)
        put(k, encode(f, -16, '40k', True), '')
    json.dump(ix, open(os.path.join(ROOT, 'public/assets/voice-vendors.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
    print(len(ix), out.tell() >> 10, 'KB')


say(int(sys.argv[2]), int(sys.argv[3])) if sys.argv[1] == 'say' else pack()
