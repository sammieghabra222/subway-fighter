"""Voices for the riders who rant (src/manic.js). The lines live in src/rants.json, which the game reads too.

  python riders_say.py say <worker> <workers>   speak every line with Kokoro, then act it out: shout, sob, laugh, mutter
  python riders_say.py pack                     append the new clips to public/assets/voice.bin and voice.json

Needs kokoro-onnx, soundfile, pyworld and ffmpeg, with kokoro.onnx and voices.bin in /tmp/w. Packing again replaces the
clips that an earlier run added and leaves every other clip alone.
"""
import json, os, sys, subprocess, hashlib
import numpy as np

HERE = os.path.dirname(os.path.realpath(__file__))
ROOT = os.environ.get('GAME', os.path.join(HERE, '..', '..'))
SAY = '/tmp/w/riders/say'
SR = 24000
D = json.load(open(os.path.join(ROOT, 'src/rants.json')))

# mode: speaking rate, pitch in semitones, pitch range, roughness, breath, loudness (LUFS)
MODES = {
    'm': (1.08, -1.5, 0.75, 0.0, 0.30, -21),
    't': (1.04, 0.8, 1.30, 0.06, 0.04, -16),
    'y': (1.02, 5.2, 1.55, 0.42, 0.10, -10.5),
    'l': (1.12, 3.4, 1.70, 0.16, 0.22, -13),
    's': (0.84, 1.8, 1.10, 0.04, 0.34, -17),
}
jobs = {}  # key: (voice, base pitch, mode, text)
for who, c in D.items():
    if who == 'bystanders':
        continue
    for r, rant in enumerate(c['rants']):
        for i, (mode, text) in enumerate(rant['lines']):
            jobs[f'r:{who}:{r}:{i}'] = (c['voice'], c['pitch'], mode, text)
    for k, mode in (('th', 'y'), ('at', 'y'), ('hu', 'y'), ('ou', 's')):
        for i, text in enumerate(c[k]):
            jobs[f'r{k}:{who}:{i}'] = (c['voice'], c['pitch'], mode, text)
for i, (v, text) in enumerate(D['bystanders']):
    jobs[f'cx:0:{i}'] = (v, 1, 'plain', text)
path = lambda k: f"{SAY}/{hashlib.md5(json.dumps([k, jobs[k]]).encode()).hexdigest()}.wav"


def act(x, base, mode, seed):
    """Rebuild the line with the pitch, spectrum and noise of somebody shouting, sobbing, laughing or muttering."""
    import pyworld as pw

    g = np.random.default_rng(seed)
    _, semis, span, rough, breath, _ = MODES[mode]
    x = x.astype(np.float64)
    f0, t = pw.harvest(x, SR, f0_floor=60, f0_ceil=520)
    sp, ap = pw.cheaptrick(x, f0, t, SR), pw.d4c(x, f0, t, SR)
    n, v = len(f0), f0 > 0
    s = np.arange(n) * 0.005
    med = np.median(f0[v]) if v.any() else 120
    lf = np.zeros(n)
    lf[v] = np.log2(f0[v] / med) * span
    u = np.linspace(0, 1, n)
    walk = np.convolve(np.pad(g.normal(size=n), 40, 'wrap'), np.hanning(81) / 40, 'same')[40:-40]
    lf += semis / 12 + np.log2(base) + 0.10 * walk
    warp = base ** 0.5
    if mode == 'y':
        lf += 0.13 * np.sin(np.pi * np.clip(u * 1.15, 0, 1)) + g.normal(size=n) * 0.012  # climbs, then runs out of air
        for _ in range(1 + n // 260):  # the voice breaks
            a = g.integers(n // 6, n)
            w = int(g.integers(8, 20))
            lf[a : a + w] += g.choice([0.42, 0.3, -0.5])
            ap[a : a + w] = np.clip(ap[a : a + w] * 2.2 + 0.12, 0, 1)
        warp *= 1.05
    if mode == 's':
        lf += 0.07 * np.sin(2 * np.pi * 5.6 * s) * np.clip(u * 2, 0.3, 1) - 0.12 * u
    if mode == 'l':
        lf += 0.13 * np.sin(2 * np.pi * 4.7 * s + 1)
    f = np.where(v, med * 2 ** lf, 0)
    cap = 620 if med * base > 150 else 430
    f = np.where(f > cap * 0.8, cap * 0.8 + (f - cap * 0.8) * 0.3, f)
    k = np.arange(sp.shape[1]) * SR / 2 / (sp.shape[1] - 1)
    # a shout opens the mouth (first formant up) and flattens the slope of the spectrum
    sp = np.stack([np.interp(k / warp, k, r) for r in sp])
    tilt = {'y': 11, 'l': 5, 't': 2.5, 's': -1, 'm': -3}[mode]
    db = tilt * np.clip(np.log2(np.maximum(k, 60) / 500), -1.2, 2.6) / 2.6
    sp = sp * 10 ** (db / 10)
    ap = np.clip(ap + breath * np.clip(k / 6000, 0.05, 1)[None], 0, 1)
    stretch = 1.0
    y = pw.synthesize(f.astype(np.float64), np.ascontiguousarray(sp), np.ascontiguousarray(ap), SR, 5.0 * stretch)
    T = np.arange(len(y)) / SR
    if rough:
        # rasp: loudness flutter at 40 to 90 Hz is what the ear hears as screaming
        fr = 62 + 14 * np.interp(T, s, walk)
        ph = 2 * np.pi * np.cumsum(fr) / SR
        env = np.interp(T, s, np.clip(0.55 + 0.6 * walk, 0.15, 1))
        y *= 1 - rough * env * (0.5 + 0.5 * np.sin(ph + 1.5 * np.sin(ph * 0.5)))
    if mode == 's':
        # catches of breath
        gate = np.clip(1.15 + np.sin(2 * np.pi * 3.1 * T + 3 * np.interp(T, s, walk)), 0.12, 1)
        y *= gate
    y /= np.abs(y).max() + 1e-9
    if mode in 'yl':
        d = 3.2 if mode == 'y' else 1.8
        y = np.tanh(y * d + 0.08) - np.tanh(0.08)
    return (y / np.abs(y).max() * 0.8).astype(np.float32)


def say(w, W):
    import onnxruntime as ort, soundfile as sf
    from kokoro_onnx import Kokoro

    so = ort.SessionOptions()
    so.intra_op_num_threads = 1
    k = Kokoro.from_session(ort.InferenceSession('/tmp/w/kokoro.onnx', so, providers=['CPUExecutionProvider']), '/tmp/w/voices.bin')
    os.makedirs(SAY, exist_ok=True)
    for i, key in enumerate(sorted(jobs)):
        voice, base, mode, text = jobs[key]
        f = path(key)
        raw = f.replace('.wav', '.raw.wav')
        if i % W != w or os.path.exists(f):
            continue
        if os.path.exists(raw):
            a = sf.read(raw)[0]
        else:
            style = sum(k.get_voice_style(p.split('*')[0]) * float(p.split('*')[1]) for p in voice.split('+')) if '*' in voice else voice
            a, _ = k.create(text, voice=style, speed=MODES.get(mode, (1.08,))[0], lang='en-us')
            sf.write(raw, a, SR)
        if mode != 'plain':
            a = act(np.asarray(a), base, mode, int(hashlib.md5(key.encode()).hexdigest()[:8], 16))
        sf.write(f, a, SR)
    print('done', w)


def encode(key):
    mode = jobs[key][2]
    lufs = MODES[mode][5] if mode in MODES else -17
    trim = 'silenceremove=start_periods=1:start_threshold=-42dB'
    eq = {
        'y': 'highpass=f=150,equalizer=f=2600:t=q:w=0.9:g=4,acompressor=threshold=-20dB:ratio=6:attack=3:release=70:makeup=4,',
        'l': 'highpass=f=110,acompressor=threshold=-20dB:ratio=4:attack=4:release=90:makeup=3,',
        'm': 'lowpass=f=6500,',
    }.get(mode, '')
    # a one-pass loudness match cannot hit very loud targets on short clips, so measure the gain and limit the peaks
    base = f'{trim},areverse,{trim},areverse,{eq}'
    m = subprocess.run(['ffmpeg', '-i', path(key), '-af', base + 'apad=pad_dur=1,ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
    got = float(m[m.rindex('I:') :].split()[1])
    af = f'{base}volume={min(30, lufs - got):.2f}dB,alimiter=limit=0.66:attack=2:release=40:level=false'
    return subprocess.run(
        ['ffmpeg', '-v', 'error', '-i', path(key), '-af', af, '-ar', str(SR), '-ac', '1', '-b:a', '40k', '-f', 'mp3', '-'], capture_output=True
    ).stdout


def pack():
    from concurrent.futures import ThreadPoolExecutor

    A = os.path.join(ROOT, 'public/assets/')
    ix = json.load(open(A + 'voice.json'))
    old = {k: v for k, v in ix.items() if not (k.split(':')[0] in ('r', 'rth', 'rat', 'rhu', 'rou', 'cx'))}
    off = max(a + n for a, n, _ in old.values())
    data = open(A + 'voice.bin', 'rb').read()[:off]
    add = []
    with ThreadPoolExecutor(2) as ex:
        for k, d in zip(sorted(jobs), ex.map(encode, sorted(jobs))):
            assert len(d) > 500, k
            old[k] = [off, len(d), jobs[k][3]]
            off += len(d)
            add.append(d)
    open(A + 'voice.bin', 'wb').write(data + b''.join(add))
    json.dump(old, open(A + 'voice.json', 'w'), separators=(',', ':'))
    print(len(add), 'clips,', sum(map(len, add)) >> 10, 'KB added,', len(old), 'in all')


if __name__ == '__main__':
    say(int(sys.argv[2]), int(sys.argv[3])) if sys.argv[1] == 'say' else pack()
