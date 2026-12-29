"""Frightened voices for ordinary riders (src/fear.js).

  python fear_say.py say <worker> <workers>   speak every line with Kokoro
  python fear_say.py pack                     synthesise the gasps, then write public/assets/voice-fear.bin and .json
  python fear_say.py check                    measure what was made: length, loudness, pitch

Keys are x:<what>:<w or m>:<n>, and src/fear.js counts them when it loads, so lines can be added here alone.
Needs kokoro-onnx, soundfile and ffmpeg, with kokoro-v1.0.onnx and voices-v1.0.bin in /tmp/w.
A voice model cannot scream. Fear is in the words, the pace and a little extra pitch; the gasps are filtered breath noise.
"""
import hashlib, json, os, subprocess, sys
import numpy as np

ROOT = os.environ.get('GAME', os.path.join(os.path.dirname(os.path.realpath(__file__)), '..', '..'))
OUT, SR = '/tmp/w/fear', 24000
W = ['af_bella', 'af_nova', 'af_heart', 'af_kore', 'af_sarah']
M = ['am_michael', 'am_fenrir', 'am_puck', 'am_liam', 'am_eric']
# what: (speed, semitones up, loudness, voices each line gets, lines)
SAY = {
    'low': (1.05, 0, -22, 2, ["Just don't look.", "Let's move down a little.", 'What is going on?', 'Come on, not again.', 'Stay by me, okay?', 'Sorry, can I get by? Sorry.', "Let's go down the other end.", 'Is he okay?']),
    'scared': (1.2, 1.2, -16, 2, ['Oh my god, oh my god.', 'Back up, back up!', 'Somebody do something!', 'Move, move, move!', 'Go, go, go to the other end!', 'Please, just stop!', 'Somebody pull the brake!', "Don't pull the brake! We'll be stuck in here with them!", 'Somebody call nine one one!', "There's no signal down here!", 'Watch out, watch out!', 'Stop it! Just stop!']),
    'knife_he': (1.25, 1.8, -13, 2, ["He's got a knife!", 'He has a knife! Back up!']),
    'knife_she': (1.25, 1.8, -13, 2, ["She's got a knife!", 'She has a knife! Back up!']),
    'knife': (1.2, 1.8, -13, 2, ["That's a knife. That's a knife!", 'Knife! Knife! Move!']),
    'gun_he': (1.25, 1.8, -13, 2, ["He's got a gun!", 'Oh my god, he has a gun!']),
    'gun_she': (1.25, 1.8, -13, 2, ["She's got a gun!", 'Oh my god, she has a gun!']),
    'gun': (1.2, 1.8, -13, 2, ['Gun! Gun! Get down!', "That's a gun. Get down!"]),
    'shot': (1.2, 1.8, -13, 3, ['Get down! Get down!', 'Everybody down!', 'Stay down, stay down!', "Oh my god, they're shooting!"]),
    'beg': (1.05, 0.8, -20, 2, ['Please, please, please.', "I don't want to die.", 'Please. Please, no.', 'I just want to get off. Please.', 'Oh god. Oh god. Oh god.', 'Lord, please. Please.']),
    'hold': (1.0, 0.3, -20, 2, ['I got you. I got you.', 'Stay behind me.', "It's okay. Look at me. Look at me.", "Hold my hand. Don't let go."]),
    'after': (0.98, 0.3, -20, 2, ['Is it over?', 'Is everybody okay?', "Oh my god. I'm shaking.", 'Are you all right?', "I'm getting off at the next stop.", 'Jesus Christ.']),
    'you': (1.05, 0.6, -18, 2, ['Put it down. Please, put it down.', "Okay. Okay. Nobody wants any trouble.", "What are you doing? What are you doing?", 'Please put that away.']),
    'out': (1.2, 1.2, -15, 2, ['Open the doors! Open the doors!', 'Let me out, let me out!', "Don't get on! Don't get on this car!", 'Go, go, get off!']),
    'yelp': (1.15, 3, -14, 4, ['Oh!', 'Ah!', 'No!', 'Oh my god!']),
}
jobs = {}
for k, (speed, up, lufs, n, lines) in SAY.items():
    for s, vs in (('w', W), ('m', M)):
        i = 0
        for j, t in enumerate(lines):
            for v in range(n):
                jobs[f'x:{k}:{s}:{i}'] = (vs[(j * 2 + v) % len(vs)], speed, t, up, lufs)
                i += 1
path = lambda k: f'{OUT}/{hashlib.md5(json.dumps(jobs[k][:3]).encode()).hexdigest()}.wav'


def say(w, n):
    import onnxruntime as ort, soundfile as sf
    from kokoro_onnx import Kokoro

    so = ort.SessionOptions()
    so.intra_op_num_threads = 1
    k = Kokoro.from_session(ort.InferenceSession('/tmp/w/kokoro-v1.0.onnx', so, providers=['CPUExecutionProvider']), '/tmp/w/voices-v1.0.bin')
    os.makedirs(OUT, exist_ok=True)
    for i, key in enumerate(sorted(jobs)):
        if i % n != w or os.path.exists(path(key)):
            continue
        a, _ = k.create(jobs[key][2], voice=jobs[key][0], speed=jobs[key][1], lang='en-us')
        sf.write(path(key), a, SR)
    print('done', w)


def gasp(woman, seed):
    """A sharp breath in: noise through the throat's resonances, rising, cut off short."""
    r = np.random.default_rng(seed)
    dur = r.uniform(0.28, 0.42)
    n = int(SR * dur)
    t = np.arange(n) / n
    x = r.normal(size=n)
    out = np.zeros(n)
    k = (1.16 if woman else 1.0) * r.uniform(0.95, 1.06)
    for f0, f1, bw, g in ((620, 820, 180, 1.0), (1250, 1500, 220, 0.8), (2650, 2900, 380, 0.55), (3900, 4100, 600, 0.3)):
        y1 = y2 = 0.0
        for i in range(n):  # one resonance, gliding upward as the mouth opens
            w0 = 2 * np.pi * (f0 + (f1 - f0) * t[i]) * k / SR
            q = np.exp(-np.pi * bw / SR)
            y = x[i] * (1 - q) + 2 * q * np.cos(w0) * y1 - q * q * y2
            y2, y1 = y1, y
            out[i] += g * y
    env = np.minimum(1, t / 0.45) ** 1.6 * np.minimum(1, (1 - t) / 0.12)
    out *= env
    return out / np.abs(out).max() * 0.6


def ff(src, af):
    return subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-af', af, '-ar', str(SR), '-ac', '1', '-b:a', '24k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', '-'], capture_output=True, check=True).stdout


def encode(key):
    trim = 'silenceremove=start_periods=1:start_threshold=-42dB'
    if key.startswith('x:gasp'):
        return ff(f'{OUT}/{key.replace(":", "_")}.wav', 'highpass=f=250,loudnorm=I=-24:TP=-5')
    _, _, _, up, lufs = jobs[key]
    r = 2 ** (up / 12)
    pitch = f'asetrate={SR * r:.0f},aresample={SR},atempo={1 / r:.5f},' if up else ''  # a raised voice is a tight throat
    loud = 'equalizer=f=2600:t=q:w=0.9:g=4,acompressor=threshold=-22dB:ratio=6:attack=3:release=70:makeup=5,' if lufs > -17 else ''
    return ff(path(key), f'{trim},areverse,{trim},areverse,{pitch}highpass=f=120,{loud}loudnorm=I={lufs}:TP=-2')


def pack():
    import soundfile as sf
    from concurrent.futures import ThreadPoolExecutor

    keys = sorted(jobs)
    for s in 'wm':
        for i in range(5):
            k = f'x:gasp:{s}:{i}'
            sf.write(f'{OUT}/{k.replace(":", "_")}.wav', gasp(s == 'w', i + 10 * (s == 'm')), SR)
            keys.append(k)
    A, ix, at = os.path.join(ROOT, 'public/assets/voice-fear'), {}, 0
    with ThreadPoolExecutor(2) as ex, open(A + '.bin', 'wb') as out:
        for key, b in zip(keys, ex.map(encode, keys)):
            assert len(b) > 400, key
            out.write(b)
            ix[key] = [at, len(b), '']
            at += len(b)
    json.dump(ix, open(A + '.json', 'w'), separators=(',', ':'))
    print(len(ix), at >> 10, 'KB')


def check():
    A = os.path.join(ROOT, 'public/assets/voice-fear')
    ix, b = json.load(open(A + '.json')), open(A + '.bin', 'rb').read()
    by = {}
    for k, (o, n, _) in ix.items():
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'mp3', '-i', '-', '-f', 'f32le', '-ar', str(SR), '-'], input=b[o : o + n], capture_output=True).stdout
        x = np.frombuffer(raw, np.float32)
        f0 = []
        for i in range(0, len(x) - 1024, 512):
            w = x[i : i + 1024]
            if np.sqrt((w**2).mean()) < 0.03:
                continue
            c = np.correlate(w, w, 'full')[1023:]
            lo, hi = SR // 600, SR // 70
            j = lo + int(c[lo:hi].argmax())
            if c[j] > 0.45 * c[0]:
                f0.append(SR / j)
        by.setdefault(':'.join(k.split(':')[1:3]), []).append((len(x) / SR, np.sqrt((x**2).mean()), np.abs(x).max(), np.median(f0) if f0 else 0))
    for k, l in sorted(by.items()):
        l = np.array(l)
        print(f'{k:14} n={len(l):2} length {l[:,0].min():.2f}-{l[:,0].max():.2f}s rms {l[:,1].mean():.3f} peak {l[:,2].max():.2f} pitch {l[:,3].min():.0f}-{l[:,3].max():.0f} Hz')


if __name__ == '__main__':
    {'say': lambda: say(int(sys.argv[2]), int(sys.argv[3])), 'pack': pack, 'check': check}[sys.argv[1]]()
