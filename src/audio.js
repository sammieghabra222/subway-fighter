import { bytes, json } from './assets.js';
const PACKS = ['voice', 'voice-groups', 'voice-vendors', 'voice-fear'];
// Train, station and fight sounds are synthesised; every spoken line comes from the voice pack.
export class Sound {
  async init() {
    const C = (this.c = new AudioContext());
    this.out = C.createGain();
    this.out.gain.value = 0.9;
    const cp = C.createDynamicsCompressor();
    cp.threshold.value = -14;
    this.out.connect(cp).connect(C.destination);
    const mk = (sec, f) => {
      const b = C.createBuffer(2, C.sampleRate * sec, C.sampleRate);
      for (let k = 0; k < 2; k++) f(b.getChannelData(k));
      return b;
    };
    this.white = mk(3, (d) => {
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    });
    this.brown = mk(5, (d) => {
      let l = 0;
      for (let i = 0; i < d.length; i++) {
        l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        d[i] = l * 3.4;
      }
    });
    const ir = (sec, p) =>
      mk(sec, (d) => {
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, p);
      });
    this.car = C.createConvolver();
    this.car.buffer = ir(0.5, 5);
    this.carG = C.createGain();
    this.carG.gain.value = 0.3;
    this.car.connect(this.carG).connect(this.out);
    this.bus = C.createGain();
    this.bus.connect(this.out);
    this.bus.connect(this.car);
    // announcement speakers: narrow band, a little overdriven, with the car's echo
    const pa = (this.pa = C.createGain()),
      hp = C.createBiquadFilter(),
      lp = C.createBiquadFilter(),
      ws = C.createWaveShaper();
    hp.type = 'highpass';
    hp.frequency.value = 330;
    lp.type = 'lowpass';
    lp.frequency.value = 4300;
    this.paLP = lp;
    ws.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 2.1));
    this.paDrive = C.createGain();
    this.paOut = C.createGain();
    this.paOut.gain.value = 0.5;
    pa.connect(hp).connect(lp).connect(this.paDrive).connect(ws).connect(this.paOut).connect(this.bus);
    this.loops = {};
    const loop = (n, buf, type, f, q = 0.7) => {
      const s = C.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      const b = C.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      const g = C.createGain();
      g.gain.value = 0;
      s.connect(b).connect(g).connect(this.out);
      s.start();
      this.loops[n] = { s, b, g };
    };
    loop('rumble', this.brown, 'lowpass', 160);
    loop('roar', this.brown, 'bandpass', 520, 0.5);
    loop('hiss', this.white, 'bandpass', 2300, 0.4);
    loop('squeal', this.white, 'bandpass', 3150, 60);
    loop('squeal2', this.white, 'bandpass', 4420, 70);
    loop('air', this.brown, 'bandpass', 320, 0.6);
    loop('crowd', this.brown, 'bandpass', 700, 1.2);
    const osc = (n, type) => {
      const o = C.createOscillator();
      o.type = type;
      const f = C.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 900;
      const g = C.createGain();
      g.gain.value = 0;
      o.connect(f).connect(g).connect(this.out);
      o.start();
      this.loops[n] = { o, b: f, g };
    };
    osc('m1', 'sawtooth');
    osc('m2', 'triangle');
    this.rec = {};
    await Promise.all(
      ['ride', 'depart', 'arrive', 'chime', 'shut'].map(async (n) => {
        try {
          this.rec[n] = await C.decodeAudioData(await bytes(`sfx/${n}.mp3`));
        } catch (e) {
          console.warn('No recording for', n, e);
        }
      }),
    );
    if (this.rec.ride) {
      // blend the end of the recording into its start so the loop has no seam
      const b = this.rec.ride,
        X = (C.sampleRate * 3) | 0,
        off = 2400,
        N = b.length - off * 2 - X,
        o = C.createBuffer(b.numberOfChannels, N, b.sampleRate);
      for (let k = 0; k < b.numberOfChannels; k++) {
        const a = b.getChannelData(k),
          d = o.getChannelData(k);
        for (let i = 0; i < N; i++) {
          const u = i / X;
          d[i] = u < 1 ? a[off + i] * Math.sqrt(u) + a[off + N + i] * Math.sqrt(1 - u) : a[off + i];
        }
      }
      loop('real', o, 'lowpass', 6000);
    }
    // voice.bin first, then any extra packs. In every index a clip is [offset, length, caption]
    this.ix = {};
    await Promise.all(
      PACKS.map(async (n) => {
        const [ix, bin] = await Promise.all([json(n + '.json'), bytes(n + '.bin')]);
        for (const k in ix) this.ix[k] = [...ix[k], bin];
      }),
    );
    this.cache = {};
    this.q = Promise.resolve();
    this.joint = 0;
    this.token = 0;
  }
  setCar(spec) {
    this.spec = spec;
    const o = spec.era === 'old';
    this.paLP.frequency.value = o ? 2500 : 4300;
    this.paDrive.gain.value = o ? 2.3 : 1;
    this.paOut.gain.value = o ? 0.42 : 0.55;
  }
  async buf(k) {
    const e = this.ix[k];
    if (!e) return null;
    return (this.cache[k] ||= this.c.decodeAudioData(e[3].slice(e[0], e[0] + e[1])));
  }
  // queue lines on the train's speakers, one after another
  announce(list, onLine) {
    const tk = this.token;
    this.q = this.q
      .then(async () => {
        for (const it of list) {
          if (tk !== this.token) return;
          if (it === 'chime') {
            this.chime();
            await wait(1150);
            continue;
          }
          if (typeof it === 'number') {
            await wait(it);
            continue;
          }
          const b = await this.buf(it);
          if (!b) continue;
          onLine?.(this.ix[it][2], b.duration);
          const s = this.c.createBufferSource();
          s.buffer = b;
          s.connect(this.pa);
          s.start();
          await wait(b.duration * 1000 - 120);
        }
      })
      .catch(() => {});
    return this.q;
  }
  hush() {
    this.token++;
  }
  async speak(k, pos, vol = 1, rate = 1) {
    const b = await this.buf(k);
    if (!b) return 0;
    const C = this.c,
      s = C.createBufferSource(),
      p = this.at(pos, vol * 1.5);
    s.buffer = b;
    s.playbackRate.value = rate;
    s.connect(p);
    s.start();
    return b.duration / rate;
  }
  at(pos, vol = 1) {
    const C = this.c,
      g = C.createGain();
    g.gain.value = vol;
    if (!pos) {
      g.connect(this.bus);
      return g;
    }
    const p = C.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 1.6;
    p.rolloffFactor = 0.9;
    p.positionX.value = pos.x;
    p.positionY.value = pos.y || 1.6;
    p.positionZ.value = pos.z;
    g.connect(p).connect(this.bus);
    return g;
  }
  listener(p, f) {
    const L = this.c.listener;
    if (L.positionX) {
      L.positionX.value = p.x;
      L.positionY.value = p.y;
      L.positionZ.value = p.z;
      L.forwardX.value = f.x;
      L.forwardY.value = f.y;
      L.forwardZ.value = f.z;
    } else {
      L.setPosition(p.x, p.y, p.z);
      L.setOrientation(f.x, f.y, f.z, 0, 1, 0);
    }
  }
  noise(dur, type, f0, f1, vol, q = 1, dst = this.bus, buf = this.white) {
    const C = this.c,
      t = C.currentTime,
      s = C.createBufferSource(),
      b = C.createBiquadFilter(),
      g = C.createGain();
    s.buffer = buf;
    b.type = type;
    b.Q.value = q;
    b.frequency.setValueAtTime(f0, t);
    b.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(b).connect(g).connect(dst);
    s.start(t, Math.random() * 2, dur + 0.05);
  }
  tone(f0, f1, dur, vol, type = 'sine', dst = this.bus, dl = 0) {
    const C = this.c,
      t = C.currentTime + dl,
      o = C.createOscillator(),
      g = C.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(dst);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  clip(n, vol, dst = this.bus) {
    const b = this.rec[n];
    if (!b) return null;
    const s = this.c.createBufferSource(),
      g = this.c.createGain();
    s.buffer = b;
    g.gain.value = vol;
    s.connect(g).connect(dst);
    s.start();
    return s;
  }
  depart() {
    if (this.spec.era === 'new') this.busy = this.clip('depart', 0.55) ? this.c.currentTime + 10.5 : 0;
  }
  arrive() {
    if (this.spec.era === 'new') this.busy = this.clip('arrive', 0.5) ? this.c.currentTime + 9 : 0;
  }
  chime() {
    if (this.clip('chime', 2.2)) return;
    for (const [f, d] of [
      [556, 0],
      [441.6, 0.46],
    ]) {
      this.tone(f, f, 1.0, 0.2, 'sine', this.bus, d);
      this.tone(f * 2, f * 2, 0.5, 0.05, 'sine', this.bus, d);
      this.tone(f * 3, f * 3, 0.3, 0.025, 'sine', this.bus, d);
    }
  }
  doors(open) {
    if (!open) setTimeout(() => this.clip('shut', 0.8), 700);
    this.noise(0.55, 'bandpass', open ? 900 : 1500, open ? 2600 : 700, 0.22, 0.8);
    this.noise(1.1, 'lowpass', 420, 240, 0.3, 0.7, this.bus, this.brown);
    setTimeout(
      () => {
        this.noise(0.16, 'lowpass', 300, 90, 1.1, 1, this.bus, this.brown);
        this.tone(95, 50, 0.16, 0.3);
      },
      open ? 900 : 1050,
    );
  }
  brake() {
    this.noise(1.3, 'highpass', 3500, 1800, 0.16, 0.4);
  }
  whoosh(v = 0.6, f = 1) {
    // lower and longer for the heavier strikes
    this.noise(0.2 / f, 'bandpass', 500 * f, 1500 * f, 0.24 * v, 1.3);
  }
  thud(v = 1, pos, zone) {
    // a crack for the head, a duller thump for the body
    const h = zone === 'head' ? 1 : zone === 'body' ? -1 : 0;
    const d = this.at(pos, 1.3 * v);
    this.noise(0.1, 'lowpass', 1700 + h * 700, 240, 0.95, 0.8, d);
    this.tone(150 + h * 30, 46, 0.19 - h * 0.03, 0.85, 'sine', d);
    this.noise(0.035, 'highpass', 2200, 1800, 0.28 + h * 0.16, 0.7, d);
  }
  clang(v = 1, pos) {
    const d = this.at(pos, v);
    for (const [f, g] of [
      [412, 0.16],
      [1093, 0.13],
      [1777, 0.1],
      [2690, 0.06],
      [3811, 0.04],
    ])
      this.tone(f, f * 0.996, 0.5 + 90 / f, g, 'sine', d);
    this.noise(0.03, 'highpass', 3000, 2500, 0.2, 1, d);
  }
  drop(pos) {
    const d = this.at(pos, 1.5);
    this.noise(0.3, 'lowpass', 460, 80, 1, 0.8, d, this.brown);
    this.tone(86, 34, 0.32, 0.9, 'sine', d);
  }
  // weapons
  shot(pos, v = 1) {
    const d = this.at(pos, 2.2 * v);
    this.noise(0.05, 'highpass', 1200, 900, 1.2, 0.5, d);
    this.noise(0.5, 'lowpass', 3800, 120, 1.3, 0.6, d);
    this.tone(170, 38, 0.24, 1.1, 'sine', d);
  }
  slash(pos, v = 1) {
    this.noise(0.16, 'bandpass', 2600, 5200, 0.3 * v, 2, this.at(pos, 1));
  }
  stab(pos, v = 1) {
    this.thud(0.7 * v, pos, 'body');
  }
  draw(pos, kind) {
    this.noise(0.1, 'highpass', kind === 'gun' ? 1800 : 4200, 6000, 0.25, 1.5, this.at(pos, 1));
  }
  click(pos) {
    this.noise(0.03, 'highpass', 3000, 2600, 0.35, 1, this.at(pos, 1));
  }
  reload(pos) {
    this.click(pos);
    setTimeout(() => this.click(pos), 350);
    setTimeout(() => this.click(pos), 900);
  }
  clatter(pos) {
    this.clang(0.3, pos);
  }
  heart() {
    this.tone(62, 44, 0.15, 0.5);
    this.tone(56, 40, 0.15, 0.36, 'sine', this.bus, 0.22);
  }
  // called each frame with the train's motion
  ride(dt, v, a, out, near) {
    const L = this.loops,
      t = this.c.currentTime,
      set = (p, x, k = 0.08) => p.setTargetAtTime(x, t, k),
      n = v / 16,
      old = this.spec?.era === 'old',
      enc = 1 - out * 0.55,
      r = L.real ? 0.4 : 1,
      sing = t < (this.busy || 0) ? 0.12 : 1;
    if (L.real) {
      set(L.real.g.gain, Math.min(1, n * 1.25) * (0.85 - out * 0.25));
      set(L.real.s.playbackRate, 0.72 + n * 0.32);
    }
    set(L.rumble.g.gain, 0.1 + n * 1.15 * r);
    set(L.rumble.b.frequency, 90 + n * 170);
    set(L.roar.g.gain, n * n * 0.62 * enc * r);
    set(L.hiss.g.gain, n * n * 0.05 * enc);
    set(L.air.g.gain, 0.09);
    set(L.crowd.g.gain, near * 0.06);
    const br = a < -0.3 && v > 0.4 && v < 8 ? Math.sin(Math.min(1, v / 8) * Math.PI) : 0;
    set(L.squeal.g.gain, br * (old ? 1.2 : 0.6), 0.15);
    set(L.squeal2.g.gain, br * (old ? 0.5 : 0.2), 0.2);
    set(L.squeal.b.frequency, 2850 + v * 60 + Math.sin(t * 3) * 40);
    const pow = a > 0.2 ? 1 : a < -0.2 ? 0.7 : 0.2;
    if (old) {
      set(L.m1.o.frequency, 34 + v * 21);
      set(L.m1.b.frequency, 380 + v * 40);
      set(L.m1.g.gain, Math.min(1, v / 2) * 0.05 * pow);
      set(L.m2.o.frequency, 60 + v * 47);
      set(L.m2.g.gain, Math.min(1, v / 2) * 0.05 * pow);
    } else {
      let f = 90 + v * 62;
      if (this.spec?.song && a > 0.2 && v < 3.6) f = v < 1.1 ? 233 : v < 2.2 ? 415 : 392;
      set(L.m1.o.frequency, f, 0.012);
      set(L.m1.b.frequency, 1500);
      set(L.m1.g.gain, v > 0.03 && v < 14 ? 0.028 * pow * sing : 0, 0.05);
      set(L.m2.o.frequency, f * 2.01, 0.012);
      set(L.m2.g.gain, v > 0.03 ? 0.035 * pow * sing : 0, 0.05);
    }
    this.joint += v * dt;
    const J = 11.9;
    if (this.joint > J && v > 1) {
      this.joint -= J;
      const g = Math.min(1, 0.3 + n) * 0.5,
        gap = Math.min(260, 2100 / v);
      for (const d of [0, gap])
        setTimeout(() => {
          this.noise(0.07, 'lowpass', 520, 130, g * 1.7, 1.2, this.out, this.brown);
          this.tone(118, 62, 0.07, g * 0.3, 'sine', this.out);
        }, d);
      return true;
    }
  }
  quiet() {
    for (const l of Object.values(this.loops)) l.g.gain.setTargetAtTime(0, this.c.currentTime, 0.2);
  }
}
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
