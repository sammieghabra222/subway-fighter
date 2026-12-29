import * as THREE from 'three';
import { Person, CAST, clamp, clips, ease, gait, turn, worldTurn } from './people.js';
import { loudness } from './manic.js';
import { thing } from './visitor-props.js';
import LINES from './visits.json';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  R = (a, b = 0) => b + Math.random() * (a - b),
  I = (n) => (Math.random() * n) | 0,
  pick = (a) => a[I(a.length)],
  mix = (a) => [...a].sort(() => Math.random() - 0.5);

// People who work the trains or ask for help on them: sweet sellers, someone asking for change, a guitar and accordion
// duo, showtime dancers. They live in the state 'visitor', are never angry with anyone and never fight. As in manic.js,
// what one of them does is a generator, and lines and gestures play on top of it.
//
// To use it from elsewhere:
//   dir.visitors.spawn(kind, { place, who, item })   kind: 'candy' | 'ask' | 'music' | 'show'. Returns the lead Person, or null.
//       place: true puts them in the car at once; otherwise they come in by the platform doors, or from the next car.
//       who: 'rosa' | 'luz' | 'nelly' | 'dani' for sellers, 'walt' | 'june' | 'ray' for people asking.
//       item: 'candy' | 'churros' | 'water' for sellers.
//   dir.visitors.rate    how often they turn up by themselves, 0 (never) to 1 (the default: most rides)
//   dir.visitors.cash    dollars the player has. prompt(P) is the hint for the G key and use(P) is what the key does.
//   dir.visitors.glance(p, dt)   where a calm rider is looking because of a visitor, or null. Also moves an arm to pay.
const SELL = ['rosa', 'luz', 'nelly', 'dani'],
  ASK = ['walt', 'june', 'ray'],
  FEM = new Set(['rosa', 'luz', 'nelly', 'june']),
  GOODS = {
    // name in the hint, price, health back when eaten, stamina back
    sweet0: ['chocolate', 2, 12],
    sweet1: ['coconut chocolate', 2, 12],
    sweet2: ['pack of gum', 2, 6],
    sweet4: ['pack of wafers', 2, 14],
    sweet5: ['peanut bar', 2, 14],
    churro: ['churro', 2, 18],
    bottle: ['cold water', 2, 8, 60],
  },
  up = V(0, 1, 0),
  a1 = V(),
  a2 = V(),
  a3 = V(),
  q1 = new THREE.Quaternion();

export class Visitors {
  constructor(dir) {
    this.dir = dir;
    this.rate = 1;
    this.cash = 8 + I(8);
    this.next = R(50, 22);
    this.eyes = new Map(); // riders reacting to a visitor
    this.held = []; // small things in people's hands
    this.loose = []; // small things on their way to the floor
    this.timers = [];
    this.shame = 0;
    this.pa = 0;
    this.ends = [0, 0];
  }
  get all() {
    return this.dir.people.filter((p) => p.visit);
  }
  get trouble() {
    return this.dir.hot.filter((p) => p.state !== 'muttering');
  }
  // which side the platform is on
  get side() {
    return this.dir.crowd?.plat?.side || 1;
  }
  // the end doors on the 75-foot cars are kept locked, so nobody changes cars there
  get through() {
    return !!this.dir.car.ends && this.dir.car.L < 20;
  }

  // ---- who gets on, and when
  plan() {
    const c = this.dir.crowd,
      n = this.dir.people.length,
      late = c?.clock.late ?? 0,
      h = c?.clock.h ?? 12,
      day = h > 7 && h < 21.5 ? 1 : 0.25,
      w = {
        candy: n < 3 ? 0 : (0.25 + Math.min(1, n / 16)) * day * (1 - late * 0.85) * (n > 45 ? 0.6 : 1),
        ask: n < 2 ? 0 : 0.42 + late * 0.2,
        music: n < 4 || n > 42 ? 0 : 0.16 * day,
        show: n < 5 || n > 28 ? 0 : h > 13 && h < 22 ? 0.14 : 0.03,
      };
    let r = Math.random() * Object.values(w).reduce((a, b) => a + b, 0);
    for (const k in w) if ((r -= w[k]) < 0 && w[k] > 0 && k !== this.last) return k;
    return n > 2 && this.last !== 'candy' && !late ? 'candy' : n > 1 ? 'ask' : null;
  }
  spawn(kind = 'candy', { place = false, who, item } = {}) {
    const D = this.dir;
    if (this.all.length || D.over) return null; // one act at a time
    const act = { kind, people: [], phase: '' },
      put = (model, key, v, extra) => {
        const p = new Person(model, v);
        p.fem = FEM.has(key) || model.startsWith('female');
        p.cast = [model, v, key];
        p.dir = D;
        p.state = 'visitor';
        p.idle = 'm_idle_neutral_01';
        p.look3 = { top: new THREE.Vector4(1, 1, 1, 0), leg: new THREE.Vector4(1, 1, 1, 0) };
        p.visit = { who: key, act, L: null, props: [], env: 0, reach: null, rk: 0, asked: new Set(), t: 0, ...extra };
        act.people.push(p);
        D.scene.add(p.root);
        D.people.push(p);
        const bye = p.dispose;
        p.dispose = (s) => {
          this.hush(p);
          if (act.people[0] === p) this.stopTune(act, 0.2);
          for (const o of p.visit.props) o.removeFromParent();
          this.held = this.held.filter((h) => h.who !== p || (h.o.removeFromParent(), false));
          if (p.visit.jaw) p.bn.Bip01_MJaw.quaternion.copy(p.visit.jaw);
          p.root.rotation.z = p.root.position.y = 0;
          bye.call(p, s);
        };
        return p;
      };
    if (kind === 'candy') {
      who = SELL.includes(who) ? who : pick(SELL.filter((k) => k !== this.lastWho));
      const doy = D.crowd?.clock.doy ?? 0;
      if (item === 'water') who = 'dani';
      item ||= who === 'dani' && doy > 150 && doy < 262 ? 'water' : Math.random() < 0.16 ? 'churros' : 'candy';
      const p = put('visitor_' + who, who, 0, { L: LINES.sellers[who], item, hold: item === 'water' ? 'cooler' : 'tray', life: 'sell' });
      p.visit.kit = this.kit(p, item === 'water' ? 'cooler' : item === 'churros' ? 'churrobox' : who === 'luz' || who === 'dani' ? 'carton' : 'tray');
      if (who === 'luz' || who === 'rosa') this.wear(p, 'braid', 'Bip01_Head', 0, 0.02, who === 'rosa' ? -0.1 : -0.095);
      if (who !== 'rosa') this.wear(p, 'backpack', 'Bip01_Spine2', 0, -0.17, -0.165);
      if (who === 'dani') this.wear(p, 'cap', 'Bip01_Head', 0, 0.115, 0.012);
    } else if (kind === 'ask') {
      who = ASK.includes(who) ? who : pick(ASK.filter((k) => k !== this.lastWho));
      const p = put('visitor_' + who, who, 0, { L: LINES.asking[who], hold: 'cup', life: 'ask' });
      p.visit.kit = this.kit(p, 'cup');
      if (who !== 'ray') this.wear(p, 'backpack', 'Bip01_Spine2', 0, -0.17, -0.165);
    } else if (kind === 'music') {
      const a = put('visitor_beto', 'beto', 0, { L: LINES.music, hold: 'guitar', life: 'music' }),
        b = put('visitor_dani', 'beto', 0, { L: LINES.music, hold: 'accordion', life: 'second' });
      const c = new THREE.Color('#5a1f24');
      b.look3 = { top: new THREE.Vector4(c.r, c.g, c.b, 0.92), leg: new THREE.Vector4(0.01, 0.01, 0.012, 0.8) };
      a.visit.kit = this.kit(a, 'guitar');
      b.visit.kit = [this.kit(b, 'boxL'), this.kit(b, 'boxR'), this.kit(b, 'bellows')];
      b.visit.hat = this.wear(b, 'strawhat', 'Bip01_Head', 0, 0.12, 0.01);
      who = 'beto';
    } else if (kind === 'show') {
      const here = new Set(D.people.map((p) => p.name)),
        from = (l) => l.find((n) => !here.has(n)) || l[0],
        voice = (n) => CAST.find((c) => c[0] === n)?.[1] ?? 0,
        m = from(['male_adult_04', 'male_adult_07', 'male_adult_20']),
        f = from(['female_adult_12', 'female_adult_08', 'female_adult_05']),
        a = put(m, 'show', voice(m), { L: LINES.show, tag: 'a', life: 'show' }),
        b = put(f, 'show', voice(f), { L: LINES.show, tag: 'b', life: 'second' });
      a.visit.hat = this.wear(a, 'cap', 'Bip01_Head', 0, 0.115, 0.012);
      b.visit.kit = this.kit(b, 'speaker');
      b.visit.hold = 'speaker';
      who = 'show';
    } else return null;
    this.last = kind;
    this.lastWho = who;
    const [lead] = act.people;
    this.enter(act, place);
    return lead;
  }
  kit(p, n) {
    const o = thing(n);
    this.dir.scene.add(o);
    p.visit.props.push(o);
    return o;
  }
  // something worn: placed on the model in its rest pose, then carried by a bone
  wear(p, n, bone, x, y, z) {
    const o = thing(n),
      b = p.bn[bone];
    p.root.updateMatrixWorld(true);
    a1.setFromMatrixPosition(b.matrixWorld);
    o.position.set(a1.x + x, a1.y + y, a1.z + z);
    this.dir.scene.add(o);
    o.updateMatrixWorld();
    b.attach(o);
    p.visit.props.push(o);
    return o;
  }
  enter(act, place) {
    const D = this.dir,
      { H, L, doorZ } = D.car,
      open = D.crowd ? D.crowd.dwell && !D.crowd.shut : false,
      side = this.side,
      P = this.P,
      ahead = P ? (P.seat ? 0 : -Math.sign(Math.cos(P.yaw))) : 0,
      z0 = !P ? pick([-1, 1]) : ahead && L / 2 - ahead * P.p.z > 4 ? ahead : P.p.z > 0 ? -1 : 1, // the end the player is facing, if it is not too close
      d = pick(doorZ);
    act.people.forEach((p, i) => {
      if (place) {
        p.pos.set(i ? 0.3 : -0.1, 0, z0 * (L / 2 - 1 - i * 0.7));
        p.yaw = z0 > 0 ? Math.PI : 0;
        p.play(p.idle);
        return;
      }
      p.boarding = true;
      const done = () => (p.boarding = false);
      if (open) {
        p.pos.set(side * (H + 1.8 + i * 0.7), -0.03, d + (i ? 0.6 : 0.2));
        p.yaw = (-side * Math.PI) / 2;
        p.walk([{ x: side * (H + 0.5), z: d }, { x: side * (H - 0.3), z: d }, { x: 0, z: d + (i ? 0.5 : -0.2) }], 1.05, 'm_walk_neutral', done);
      } else {
        p.pos.set(0, 0, z0 * (L / 2 + 1.7 + i * 0.8));
        p.yaw = z0 > 0 ? Math.PI : 0;
        p.walk([{ x: 0, z: z0 * (L / 2 + 0.3) }, { x: i ? 0.25 : -0.05, z: z0 * (L / 2 - (i ? 0.9 : 1.5)) }], 0.95, 'm_walk_neutral', done);
      }
    });
  }
  stop(dt) {
    // the doors are open: off go those who are leaving, and now and then somebody new gets on
    const D = this.dir,
      c = D.crowd,
      t = c?.ride.t;
    if (!c?.dwell || c.shut || t < 1.7) {
      this.came = false;
      return;
    }
    let lag = 0;
    for (const p of this.all) {
      const v = p.visit;
      if (p.boarding || p.leaving || (!v.hurt && !v.off)) continue;
      if (t > (v.hurt ? 1.7 : 2.4) + lag) this.off(p, this.side);
      lag += 0.5;
    }
    if (this.came || t < 3.2 || t > 6) return;
    this.came = true;
    if (this.all.length || this.next > 8 || this.rate <= 0 || this.trouble.length || c.ride.i >= c.ride.pat.s.length - 1) return;
    const k = this.plan();
    if (!k) return;
    this.spawn(k);
    this.rest();
  }
  rest() {
    this.next = R(150, 80) / Math.max(0.2, this.rate);
  }
  off(p, side) {
    p.visit.g = null;
    p.visit.reach = null;
    p.root.rotation.z = p.root.position.y = 0;
    p.stopWalk();
    this.dir.leave(p, side, p.visit.hurt ? 'm_walk_fast_01' : 'm_walk_neutral', p.visit.hurt ? 1.5 : 1.05);
  }

  // ---- voice
  hush(p) {
    const v = p.visit;
    v.line = null;
    if (v.src) {
      v.out.gain.setTargetAtTime(0, v.src.context.currentTime, 0.03);
      try {
        v.src.stop(v.src.context.currentTime + 0.15);
      } catch {}
      v.src = null;
    }
  }
  say(p, k, i, vol = 1) {
    // k: which list of lines, i: which one (or -1 for any)
    const v = p.visit,
      A = this.dir.audio,
      list = k[0] === 's' && k.length === 2 ? v.L.scripts[+k[1]] : v.L[k];
    if (i < 0) {
      do i = I(list.length);
      while (list.length > 1 && i === v.said?.[k]);
      (v.said ||= {})[k] = i;
    }
    const raw = list[i],
      text = Array.isArray(raw) ? raw[1] : raw,
      far = vol > 0.9 ? 9 : 4.5,
      line = { t: 0, rate: 1, dur: 0.6 + text.length * 0.058 },
      b = A.c && A.buf(`v:${v.who}:${k}:${i}`);
    this.hush(p);
    v.line = line;
    const show = () => this.P && this.P.p.distanceTo(p.pos) < far && this.dir.hooks.rant?.(text, line.dur);
    if (!b?.then) return show();
    b.then((buf) => {
      if (!buf || p.gone || v.line !== line) return;
      const s = A.c.createBufferSource();
      v.out = A.at(p.headPos(V()), vol * 1.5);
      s.buffer = buf;
      s.connect(v.out);
      s.start();
      v.src = s;
      Object.assign(line, { t: 0, dur: buf.duration, env: loudness(buf) });
      show();
    });
  }
  rider(q, kind, vol = 0.8) {
    // an ordinary rider says something
    const L = LINES.riders[kind],
      i = I(L.length);
    this.dir.audio.speak?.(`vr:${q.voice}:${kind}:${i}`, q.pos, vol);
    if (this.P && this.P.p.distanceTo(q.pos) < (vol > 0.9 ? 9 : 3.5)) this.dir.hooks.rant?.(L[i], 1.8);
  }
  tune(act, name, p) {
    const A = this.dir.audio,
      b = A.c && A.buf('v:tune:' + name);
    act.tune = { name, t: 0, len: name === 'waltz' ? 34.5 : 37 };
    b?.then?.((buf) => {
      if (!buf || !act.tune || p.gone) return;
      const s = A.c.createBufferSource(),
        g = A.at(V(p.pos.x, 1.1, p.pos.z), 1);
      s.buffer = buf;
      s.connect(g);
      s.start();
      Object.assign(act.tune, { s, g, t: 0, len: buf.duration - 0.8 });
    });
  }
  stopTune(act, k = 0.5) {
    const T = act.tune;
    act.tune = null;
    if (!T?.s) return;
    const t = T.s.context.currentTime;
    T.g.gain.setTargetAtTime(0, t, k / 3);
    try {
      T.s.stop(t + k);
    } catch {}
  }

  // ---- every frame, before the body moves
  update(p, dt, P, eye) {
    const v = p.visit;
    this.P = P;
    this.eye = eye;
    p.look = null;
    p.arm.L = p.arm.R = 0;
    p.leg = 0;
    v.t += dt;
    v.way = null;
    if (!p.boarding && !p.leaving) {
      if (this.trouble.length && !v.hurt && !v.scared) {
        v.scared = true;
        v.g = this.duck(p, v.g);
      }
      v.g ||= this[v.life](p);
      if (v.g.next(dt).done) v.g = v.back || this.idle(p);
      if (v.g === v.back) v.back = null;
    }
    v.rk = clamp(v.rk + (v.reach ? dt : -dt) * 3.2);
    if (v.reach) v.rt = (v.rt || V()).copy(v.reach);
    this.pose(p, dt);
  }
  local(p, f, r, y, o) {
    // forward, to their left, height off the floor
    return o.set(p.pos.x + Math.sin(p.yaw) * f + Math.cos(p.yaw) * r, p.pos.y + y, p.pos.z + Math.cos(p.yaw) * f - Math.sin(p.yaw) * r);
  }
  pose(p, dt) {
    const v = p.visit,
      h = v.hold,
      set = (s, f, r, y, k = 1) => {
        this.local(p, f, r, y, p.armT[s]);
        p.arm[s] = k;
      };
    if (v.cower > 0) {
      v.cower -= dt;
      const k = Math.min(1, v.cower * 3);
      set('L', 0.3, 0.12, 1.5, k);
      set('R', 0.32, -0.12, 1.46, k);
      p.lean = 0.16 * k;
      return;
    }
    if (h === 'tray') {
      set('L', 0.25, 0.225, 0.99);
      set('R', 0.25, -0.225, 0.99);
    } else if (h === 'cooler') set('R', 0.3, -0.17, 1.14);
    else if (h === 'cup') set('R', 0.38, -0.12, 1.14 + Math.sin(this.dir.t * 1.3) * 0.01);
    else if (h === 'guitar') {
      const on = v.act.tune && !v.act.hush ? 1 : 0,
        b = this.dir.t * 17.9;
      set('L', 0.3, 0.44 + 0.03 * Math.sin(b * 0.16), 1.25);
      set('R', 0.31, -0.13, 1.08 + on * 0.045 * Math.sin(b));
    } else if (h === 'accordion' && !v.pass) {
      const w = this.squeeze(v);
      set('L', 0.25, 0.17 + w, 1.12);
      set('R', 0.25, -0.2, 1.12);
    } else if (h === 'hat') set('R', 0.46, -0.1, 1.03);
    if (v.rk > 0 && v.rt) {
      const k = ease(v.rk);
      if (p.arm.R) p.armT.R.lerp(v.rt, k);
      else p.armT.R.copy(v.rt);
      p.arm.R = Math.max(p.arm.R, k);
    }
  }
  squeeze(v) {
    return 0.09 + (v.act.tune ? 0.075 : 0) * (0.5 + 0.5 * Math.sin(this.dir.t * 3.1));
  }

  // ---- after the bodies have moved: mouths, hands and belongings, and whoever is due next
  tick(dt, P, inStation) {
    const D = this.dir;
    this.P = P;
    this.pa = D.hooks.pa?.() ? this.pa + dt : 0;
    this.shame = Math.max(0, this.shame - dt);
    for (const j of [...this.timers])
      if ((j.t -= dt) <= 0) {
        this.timers.splice(this.timers.indexOf(j), 1);
        if (!D.over) j.f();
      }
    if (!D.over) this.stop(dt);
    const all = this.all;
    if (!all.length && this.rate > 0 && !D.over) {
      this.next -= dt;
      if (this.next < 0 && !inStation && !this.trouble.length && this.through && !this.pa) {
        const k = this.plan();
        if (k) this.spawn(k);
        this.rest();
      }
    }
    for (const p of all) {
      this.mouth(p, dt);
      this.carry(p, dt);
      const T = p.visit.act.tune;
      if (T && p === p.visit.act.people[0]) {
        T.t += dt;
        T.g?.gain.setTargetAtTime(this.pa ? 0.25 : p.visit.act.kind === 'show' ? 1.3 : 1.1, D.audio.c.currentTime, 0.3); // turned down under announcements
      }
      // nobody walks through them
      if (P.walking && !P.seat && !P.act && !p.leaving && !p.boarding) {
        const dx = P.p.x - p.pos.x,
          dz = P.p.z - p.pos.z,
          d = Math.hypot(dx, dz);
        if (d < 0.42 && d > 0.01) {
          P.p.x += (dx / d) * (0.42 - d);
          P.p.z += (dz / d) * (0.42 - d);
        }
      }
    }
    this.held = this.held.filter((h) => {
      if (h.who?.gone) return h.o.removeFromParent(), false;
      h.who && this.inHand(h.o, h.who === P ? P.body.b : h.who.bn, h.s || 'R', h.who === P ? P.yaw + Math.PI : h.who.yaw, h.n);
      return true;
    });
    this.fall(dt);
    this.eating(dt, P);
    this.gates(dt, all.concat(D.manic.all));
  }
  gates(dt, all) {
    // the doors between cars slide open for whoever is passing through
    const { ends, L } = this.dir.car;
    if (!ends) return;
    [-1, 1].forEach((s, i) => {
      const want = all.some((p) => (p.leaving || p.boarding) && Math.abs(p.pos.x) < 0.5 && s * p.pos.z > L / 2 - 0.75 && s * p.pos.z < L / 2 + 1.5) ? 1 : 0,
        k = this.ends[i];
      if (want && !k) this.dir.audio.noise?.(0.7, 'bandpass', 500, 900, 0.35, 0.7, this.dir.audio.at(V(0, 1.2, (s * L) / 2)));
      if (!want && k === 1) this.timers.push({ t: 0.35, f: () => this.dir.audio.clang?.(0.22, V(0, 1.2, (s * L) / 2)) });
      if (want === k) return;
      this.ends[i] = clamp(k + (want ? dt * 2.6 : -dt * 2.2));
      ends(s, ease(this.ends[i]));
    });
  }
  mouth(p, dt) {
    const v = p.visit,
      l = v.line;
    if (l) {
      l.t += dt;
      const e = l.env ? l.env[(l.t * 50) | 0] || 0 : Math.abs(Math.sin(l.t * 13)) * 0.6;
      v.env += (e - v.env) * (1 - Math.exp(-28 * dt));
      if (l.t > l.dur) v.line = v.src = null;
    } else v.env *= Math.exp(-14 * dt);
    const j = p.bn.Bip01_MJaw;
    if (!j) return;
    v.jaw ||= j.quaternion.clone();
    j.quaternion.copy(v.jaw);
    if (v.env < 0.03) return;
    a1.setFromMatrixPosition(p.bn.Bip01_LEye.matrixWorld);
    a2.setFromMatrixPosition(p.bn.Bip01_REye.matrixWorld);
    a1.sub(a2).normalize();
    j.parent.updateWorldMatrix(true, false);
    worldTurn(j, q1.setFromAxisAngle(a1, v.env * 0.22));
  }
  inHand(o, b, s, yaw, n = o.name) {
    const h = b[`Bip01_${s}_Hand`],
      m = b[`Bip01_${s}_Finger2`] || h;
    o.position.setFromMatrixPosition(h.matrixWorld).lerp(a1.setFromMatrixPosition(m.matrixWorld), 0.95);
    if (n === 'bill') {
      o.position.y += 0.02;
      o.rotation.set(-0.35, yaw, 0.2);
    } else if (n === 'cup') {
      o.position.y += 0.02;
      o.rotation.set(0.06, yaw, 0);
    } else if (n === 'cooler') {
      o.position.y -= 0.41;
      o.rotation.set(0, yaw + Math.PI / 2, 0);
    } else if (n === 'speaker') {
      o.position.y -= 0.4;
      o.rotation.set(0, yaw, 0);
    } else if (n === 'strawhat' || n === 'cap') {
      o.position.y += 0.03;
      o.rotation.set(Math.PI, yaw, 0);
    } else {
      o.position.y += 0.03;
      o.rotation.set(-0.25, yaw, 0.1);
    }
  }
  carry(p, dt) {
    const v = p.visit,
      k = v.kit;
    if (!k || v.dropped) return;
    const at = (o, f, r, y, rx = 0, ry = 0, rz = 0) => {
      this.local(p, f, r, y, o.position);
      o.rotation.set(rx, p.yaw + ry, rz, 'YXZ');
    };
    if (v.hold === 'tray') at(k, 0.31 + p.lean * 0.4, 0, 0.955, 0.06);
    else if (v.hold === 'cooler') this.inHand(k, p.bn, 'L', p.yaw, 'cooler');
    else if (v.hold === 'cup') this.inHand(k, p.bn, 'R', p.yaw, 'cup');
    else if (v.hold === 'speaker' && !v.set) this.inHand(k, p.bn, 'L', p.yaw, 'speaker');
    else if (v.hold === 'guitar') at(k, 0.13, -0.08, 1.08, 0.06, 0, 0.2);
    else if (Array.isArray(k)) {
      const w = v.pass ? 0.03 : this.squeeze(v);
      at(k[0], 0.24, 0.12 + w, 1.15, 0, 0, -0.06);
      at(k[1], 0.24, -0.14, 1.15);
      at(k[2], 0.24, (w - 0.02) / 2, 1.15);
      k[2].scale.x = w + 0.14;
    }
  }
  // give somebody a small object to hold, and take it away again
  hand(who, n, s = 'R') {
    const o = thing(n);
    this.dir.scene.add(o);
    const h = { o, who, s, n };
    this.held.push(h);
    return h;
  }
  drop(h) {
    h.o.removeFromParent();
    this.held = this.held.filter((x) => x !== h);
  }

  // ---- riders: a look up from the phone, a shake of the head, a dollar held out
  glance(q, dt) {
    const e = this.eyes.get(q);
    if (!e) return null;
    e.t -= dt;
    if (e.t < 0 || e.who.gone) {
      this.eyes.delete(q);
      if (e.at) q.arm[e.s] = 0;
      return null;
    }
    if (e.at) {
      e.k = clamp((e.k || 0) + (e.t > 0.45 ? dt * 3 : -dt * 3));
      q.armT[e.s].copy(e.at);
      q.arm[e.s] = ease(e.k);
    }
    if (e.mode === 'shake') {
      const y = Math.atan2(e.who.pos.x - q.pos.x, e.who.pos.z - q.pos.z) * 1,
        w = y + Math.sin(e.t * 13) * 0.3;
      return e.v.set(q.pos.x + Math.sin(w) * 2, 1.35, q.pos.z + Math.cos(w) * 2);
    }
    return e.mode === 'player' ? this.eye : e.who.headPos(e.v);
  }
  watch(q, who, t, mode = 'look') {
    const e = { who, t, mode, v: V(), s: 'R' };
    this.eyes.set(q, e);
    return e;
  }
  riders(p, r) {
    return this.dir.people.filter((q) => q.state === 'calm' && !q.leaving && !q.boarding && !q.path.length && !q.slide && Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < r);
  }
  // a free right hand: not holding on to anything
  free(q) {
    return !q.hold && !q.fallTo;
  }

  // ==== what they do
  *wait(t) {
    while (t > 0) t -= yield;
  }
  *hushed(max = 7) {
    // let the announcement finish
    for (let t = 0; this.pa && t < max;) t += yield;
  }
  *spoken(p) {
    while (p.visit.line) yield;
  }
  *idle(p) {
    p.play(p.idle);
    for (;;) yield;
  }
  *face(p, x, z, t = 0.5) {
    for (; t > 0;) {
      const dt = yield;
      t -= dt;
      p.face(x, z, 1 - Math.exp(-7 * dt));
    }
  }
  walkClip(p, v) {
    const n = 'm_walk_neutral',
      c = p.fem && clips.f_walk_neutral ? 'f_walk_neutral' : n;
    p.play(n, { speed: v / gait(c), fade: 0.25 });
  }
  // a standing rider steps aside for a visitor coming through (called from crowd.js)
  makeWay(p, away, dt) {
    for (const q of this.all) {
      if (Math.abs(q.pos.x) > this.dir.car.H || q.leaving) continue;
      away(q.pos.x, q.pos.z, 0.44, 1.6);
      const w = q.visit.way;
      if (!w || !(w.s > 0)) continue;
      const ex = p.pos.x - q.pos.x,
        ez = p.pos.z - q.pos.z,
        al = ex * w.x + ez * w.z,
        la = ez * w.x - ex * w.z;
      if (al < -0.1 || al > 0.95 || Math.abs(la) > 0.54) continue;
      const m = (Math.sign(la) || 1) * Math.min(0.54 - Math.abs(la), 2 * dt);
      p.pos.x -= w.z * m;
      p.pos.z += w.x * m;
    }
  }
  // along the car at an easy pace, round the poles, waiting for people to make room. 'player' or 'stuck' if there is none
  *go(p, x, z, sp = 0.75, each) {
    const D = this.dir,
      v = p.visit,
      { H, L } = D.car;
    x = clamp(x, -H + 0.55, H - 0.55);
    z = clamp(z, -L / 2 + 0.7, L / 2 - 0.7);
    let slow = 0, // seconds without getting any nearer
      best = 1e9,
      jam = 0,
      s = 0;
    for (let t = 0; t < 40;) {
      const dt = yield;
      t += dt;
      let dx = (Math.abs(z - p.pos.z) > 0.8 ? clamp(p.pos.x, -0.12, 0.12) : x) - p.pos.x,
        dz = z - p.pos.z,
        d = Math.hypot(dx, dz);
      if (d < 0.1) return 'there';
      if (d < best - 0.12) {
        best = d;
        slow = 0;
      } else slow += dt;
      const thin = clamp((slow - 1.6) / 1.5); // held up: turn sideways and squeeze by
      dx /= d;
      dz /= d;
      const wx = dx,
        wz = dz;
      let room = 1;
      const round = (qx, qz, r, k) => {
        const ex = p.pos.x - qx,
          ez = p.pos.z - qz,
          e = Math.hypot(ex, ez) || 0.01,
          ahead = -(ex * wx + ez * wz) / e;
        if (e < r && ahead > -0.3) {
          k *= 1 - thin * 0.8;
          dx += (ex / e) * k * (1 - e / r) * 2.2;
          if (Math.abs(ex) < 0.07) dx += (qx > 0 ? -1 : 1) * k * 0.6;
          if (ahead > 0.5) room = Math.min(room, clamp((e - 0.26) * 2.6, 0.35 + thin * 0.3));
        }
        return ahead > 0.4 ? e : 9;
      };
      for (const o of D.car.poles) round(o.x, o.z, 0.55, 1.1);
      for (const q of D.people) if (q !== p && !q.sit && !q.leaving && Math.abs(q.pos.x) < H) round(q.pos.x, q.pos.z, 0.75, 0.8);
      const P = this.P,
        e = P.seat ? 9 : round(P.p.x, P.p.z, 0.95, 0.9);
      if (e < 0.85) {
        jam += dt;
        if (jam > 0.9 && !v.line && this.dir.t - (v.par || -9) > 6 && !v.hurt) {
          v.par = this.dir.t;
          this.say(p, 'pardon', -1, 0.8);
        }
        if (jam > 3.2) return 'player';
        if (e < 0.62) room = 0;
      }
      s += (sp * room - s) * (1 - Math.exp(-5 * dt));
      v.way = { x: wx, z: wz, s: 0.2 };
      const n = Math.hypot(dx, dz) || 1,
        bx = p.pos.x,
        bz = p.pos.z;
      p.pos.x += (dx / n) * s * dt;
      p.pos.z += (dz / n) * s * dt;
      for (const q of D.people) {
        // shoulder to shoulder at the closest, never through
        if (q === p || q.sit || q.path.length || Math.abs(q.pos.x) > H) continue;
        const ex = p.pos.x - q.pos.x,
          ez = p.pos.z - q.pos.z,
          c = Math.hypot(ex, ez);
        const near = 0.32 - thin * 0.13;
        if (c < near && c > 0.01) {
          p.pos.x += (ex / c) * (near - c);
          p.pos.z += (ez / c) * (near - c);
        }
      }
      D.clampP(p);
      const got = Math.hypot(p.pos.x - bx, p.pos.z - bz) / dt;
      if (slow > 1.3 && jam === 0 && !v.line && !v.hurt && this.dir.t - (v.par || -9) > 7) {
        v.par = this.dir.t;
        this.say(p, 'pardon', -1, 0.8);
      }
      if (slow > 8) return 'stuck';
      p.yaw = turn(p.yaw, Math.atan2(wx * 0.6 + dx / n, wz * 0.6 + dz / n), 1 - Math.exp(-6 * dt));
      if (s > 0.12) this.walkClip(p, Math.max(0.35, Math.min(s, got * 1.15)));
      else p.play(p.idle);
      each?.(dt);
    }
    return 'stuck';
  }
  // through the car from one end to the other, stopping by people on the way
  *walkThrough(p, stop, sp) {
    const { L } = this.dir.car;
    let s = p.pos.z > 0 ? -1 : 1;
    for (let turns = 0; turns < 2;) {
      const end = s * (L / 2 - 1.1);
      if ((end - p.pos.z) * s < 0.5) return s;
      const how = yield* this.go(p, R(0.12, -0.12), p.pos.z + s * Math.min(R(2.4, 1.3), Math.abs(end - p.pos.z)), sp);
      if (how !== 'there') {
        // no way past: turn round and try the other direction
        turns++;
        s = -s;
        continue;
      }
      yield* this.hushed();
      yield* stop();
    }
    return s;
  }
  // on to the next car if the door between them opens, or off at the next stop
  *exit(p, s = p.pos.z > 0 ? 1 : -1) {
    const D = this.dir,
      v = p.visit,
      { L, doorZ, H } = D.car;
    v.reach = null;
    if (D.crowd?.dwell && !D.crowd.shut && D.crowd.ride.t < 6) return this.off(p, this.side);
    if (this.through && !D.crowd?.dwell && this.dir.car.ends) {
      const how = yield* this.go(p, 0, s * (L / 2 - 0.75), 0.85);
      if (how === 'there') {
        p.leaving = true;
        const d = v.act.people.indexOf(p) * 0.2;
        p.walk([{ x: 0, z: s * (L / 2 + 0.4) }, { x: 0, z: s * (L / 2 + 2.6 + d) }], 0.85, 'm_walk_neutral', () => D.remove(p));
        return;
      }
    }
    const z = doorZ.reduce((a, b) => (Math.abs(b - p.pos.z) < Math.abs(a - p.pos.z) ? b : a));
    v.off = true;
    yield* this.go(p, pick([-1, 1]) * (H - 0.75), z + R(0.3, -0.3), 0.8);
    p.play(p.idle);
    for (;;) {
      const dt = yield;
      p.face(p.pos.x * 0.2, p.pos.z + 0.2, 1 - Math.exp(-3 * dt));
    }
  }

  // -- the seller
  pickItem(v) {
    return v.item === 'water' ? 'bottle' : v.item === 'churros' ? 'churro' : pick(['sweet0', 'sweet0', 'sweet1', 'sweet2', 'sweet4', 'sweet5']);
  }
  call(p) {
    const v = p.visit;
    if (!v.line && !this.pa) this.say(p, v.item === 'candy' ? 'call' : v.item, -1, 0.75);
  }
  *sell(p) {
    const v = p.visit;
    p.play(p.idle);
    v.good = this.pickItem(v);
    yield* this.wait(R(1, 0.4));
    yield* this.hushed();
    this.call(p);
    let calls = 0;
    const s = yield* this.walkThrough(
      p,
      function* () {
        if (yield* this.offer(p)) return;
        if (calls++ % 2 === 0) this.call(p);
      }.bind(this),
      0.62,
    );
    yield* this.exit(p, s);
  }
  playerNear(p, r = 1.75) {
    const P = this.P;
    return !this.shame && !this.trouble.length && Math.hypot(P.p.x - p.pos.x, P.p.z - p.pos.z) < r;
  }
  *offer(p) {
    // one person at a time, quietly, and no pressing
    const v = p.visit,
      you = this.playerNear(p) && !v.asked.has('you'),
      l = this.riders(p, 1.5).filter((q) => !v.asked.has(q)),
      q = you ? null : pick(l);
    if (!you && !q) return false;
    v.asked.add(you ? 'you' : q);
    const at = you ? this.P.p : q.pos,
      eye = V();
    p.play(p.idle);
    v.good = this.pickItem(v);
    yield* this.face(p, at.x, at.z, 0.45);
    const h = this.hand(p, v.good);
    v.reach = this.toward(p, at, 0.44, 1.12, V());
    this.say(p, v.item === 'water' ? 'offerw' : v.item === 'churros' ? 'churros' : 'offer', -1, you ? 0.95 : 0.7);
    const look = (dt) => {
      p.look = you ? this.eye : q.headPos(eye);
      p.face(at.x, at.z, 1 - Math.exp(-6 * dt));
    };
    for (let t = you ? 3 : R(2.3, 1.5); t > 0;) {
      const dt = yield;
      look(dt);
      t -= dt * (you && this.facing(p) ? 0.45 : 1); // somebody who is looking gets a moment longer
      if (you && !this.playerNear(p, 2.2)) break;
    }
    if (you) {
      v.reach = null;
      this.drop(h);
      if (Math.random() < 0.5) this.say(p, 'no', -1, 0.75);
      yield* this.wait(0.4);
      return true;
    }
    const r = Math.random();
    if (r < 0.2 && this.free(q)) {
      const M = this.toward(q, p.pos, 0.42, q.sit ? 1.0 : 1.15, V()),
        e = this.watch(q, p, 3.8);
      e.at = M;
      if (Math.random() < 0.4) this.rider(q, 'buy', 0.7);
      const b = this.hand(q, 'bill', e.s);
      v.reach = M;
      for (let t = 0; t < 1.1;) {
        const dt = yield;
        t += dt;
        look(dt);
      }
      b.who = p;
      b.s = 'L';
      h.who = q;
      this.say(p, 'thanks', -1, 0.85);
      for (let t = 1.3; t > 0;) {
        const dt = yield;
        t -= dt;
        look(dt);
        if (t < 0.7) v.reach = null;
      }
      this.drop(b);
      this.timers.push({ t: 1.4, f: () => this.drop(h) }); // into a pocket for later
    } else {
      if (r < 0.5) {
        this.watch(q, p, 1.3, 'shake');
        if (Math.random() < 0.35) this.rider(q, 'no', 0.6);
        for (let t = 0.9; t > 0;) {
          const dt = yield;
          t -= dt;
          look(dt);
        }
        if (Math.random() < 0.5) this.say(p, 'no', -1, 0.7);
      }
      this.drop(h);
      v.reach = null;
    }
    yield* this.wait(0.35);
    return true;
  }
  toward(a, at, d, y, o) {
    const dx = at.x - a.pos.x,
      dz = at.z - a.pos.z,
      l = Math.hypot(dx, dz) || 1;
    return o.set(a.pos.x + (dx / l) * d, y, a.pos.z + (dz / l) * d);
  }

  // -- somebody asking
  *ask(p) {
    const v = p.visit,
      n = I(v.L.scripts.length),
      talk = (p.fem ? 'f' : 'm') + '_gestic_talk_relaxed_01';
    p.play(p.idle);
    yield* this.wait(R(1.2, 0.6));
    yield* this.hushed(12);
    const s = p.pos.z > 0 ? -1 : 1,
      to = V(0, 1.35, p.pos.z + s * 5);
    // to the whole car first
    for (let i = 0; i < v.L.scripts[n].length; i++) {
      yield* this.hushed(12);
      this.say(p, 's' + n, i, 1.15);
      if (i < 2) for (const q of mix(this.riders(p, 6)).slice(0, 2)) if (Math.random() < 0.5) this.watch(q, p, R(2.4, 1.2));
      p.play(talk, { fade: 0.5, speed: 0.9 });
      to.x = R(0.8, -0.8);
      to.z = p.pos.z + s * R(6, 2);
      while (v.line) {
        const dt = yield;
        p.look = to;
        p.face(to.x * 0.5, p.pos.z + s * 4, 1 - Math.exp(-3 * dt));
      }
      p.play(p.idle, { fade: 0.5 });
      yield* this.wait(R(0.55, 0.25));
    }
    let gave = 0;
    const s2 = yield* this.walkThrough(
      p,
      function* () {
        gave += yield* this.cup(p, gave ? 0.16 : 0.26);
      }.bind(this),
      0.68,
    );
    p.play(p.idle);
    yield* this.hushed();
    this.say(p, 'bye', -1, 1.05);
    yield* this.spoken(p);
    yield* this.exit(p, s2);
  }
  // hold out the cup, or the hat, to whoever is here
  *cup(p, chance) {
    const v = p.visit,
      you = this.playerNear(p) && !v.asked.has('you'),
      q = you ? null : pick(this.riders(p, 1.5).filter((q) => !v.asked.has(q)));
    if (!you && !q) return 0;
    v.asked.add(you ? 'you' : q);
    const at = you ? this.P.p : q.pos,
      eye = V();
    p.play(p.idle);
    v.reach = this.toward(p, at, 0.42, 1.08, V());
    let give = !you && this.free(q) && Math.random() < chance,
      b = null;
    if (give) {
      const e = this.watch(q, p, 3);
      e.at = this.toward(q, p.pos, 0.4, q.sit ? 1.05 : 1.2, V());
      b = this.hand(q, 'bill', e.s);
      v.reach = e.at.clone().setY(e.at.y - 0.12);
      if (Math.random() < 0.4) this.rider(q, 'give', 0.7);
    } else if (q && Math.random() < 0.22) this.watch(q, p, 1.1, 'shake');
    for (let t = you ? 2.6 : give ? 1.5 : R(1.5, 0.8); t > 0;) {
      const dt = yield;
      t -= dt * (you && this.facing(p) ? 0.4 : 1);
      p.look = you ? this.eye : q.headPos(eye);
      p.face(at.x, at.z, 1 - Math.exp(-6 * dt));
    }
    if (b) this.drop(b);
    if (!v.line && !this.pa && (give || you || Math.random() < 0.3)) this.say(p, 'ty', -1, 0.85);
    v.reach = null;
    yield* this.wait(give ? 0.7 : 0.25);
    return give ? 1 : 0;
  }

  // -- guitar and accordion
  *music(p) {
    const v = p.visit,
      A = v.act,
      m = A.people[1],
      s = p.pos.z > 0 ? -1 : 1;
    yield* this.go(p, -0.25, p.pos.z + s * 1.3, 0.8);
    p.play(p.idle);
    yield* this.hushed(12);
    yield* this.face(p, 0, p.pos.z + s * 4, 0.6);
    this.say(p, 'open', 0, 1.1);
    yield* this.spoken(p);
    yield* this.wait(0.3);
    this.tune(A, 'waltz', p);
    A.phase = 'play';
    for (const q of mix(this.riders(p, 7)).slice(0, 3)) this.watch(q, p, R(5, 2));
    const T = A.tune;
    while (A.tune && T.t < T.len) {
      const dt = yield;
      p.face(Math.sin(this.dir.t * 0.4), p.pos.z + s * 4, 1 - Math.exp(-2 * dt));
      p.leanS = Math.sin(this.dir.t * 3.65) * 0.05;
      p.lean = 0.03 + 0.03 * Math.sin(this.dir.t * 1.8);
      if (Math.random() < dt * 0.14) {
        const q = pick(this.riders(p, 7));
        if (q) this.watch(q, p, R(4, 1.5));
      }
    }
    p.leanS = p.lean = 0;
    this.stopTune(A, 0.6);
    const q = pick(this.riders(p, 6));
    if (q && Math.random() < 0.6) this.rider(q, 'clap', 0.8);
    yield* this.wait(0.8);
    this.say(p, 'bye', -1, 1);
    A.phase = 'hat';
    A.way = s;
    for (let t = 0; A.phase === 'hat' && t < 60;) t += yield;
    if (m && !m.gone) yield* this.wait(0.8);
    yield* this.exit(p, s);
  }
  // the other half of a duo
  *second(p) {
    const v = p.visit,
      A = v.act,
      a = A.people[0],
      show = A.kind === 'show';
    if (!show) {
      yield* this.wait(0.7);
      yield* this.go(p, 0.33, a.pos.z + Math.sign(a.pos.z) * 0.2, 0.9);
      p.play(p.idle);
      while (A.phase !== 'hat' && !a.gone) {
        const dt = yield,
          s = a.pos.z > 0 ? -1 : 1;
        if (A.tune) {
          p.leanS = Math.sin(this.dir.t * 3.65 + 0.6) * 0.07;
          p.lean = 0.04 + 0.03 * Math.sin(this.dir.t * 1.8);
        } else p.leanS = p.lean = 0;
        p.face(Math.sin(this.dir.t * 0.3 + 1), p.pos.z + s * 4, 1 - Math.exp(-2 * dt));
      }
      p.leanS = p.lean = 0;
    } else yield* this.partner(p, A, a);
    if (a.gone) return yield* this.exit(p);
    yield* this.passHat(show ? a : p, p);
    A.phase = 'done';
    if (!a.gone && !show) yield* this.wait(0.2);
    yield* this.exit(p, A.way);
  }
  *passHat(owner, p) {
    // off the head and round the car, upside down
    const v = p.visit,
      hat = owner.visit.hat;
    v.pass = true;
    v.reach = p.headPos(V()).add(a1.set(0, 0.1, 0));
    yield* this.wait(0.35);
    hat.removeFromParent();
    const h = { o: hat, who: p, s: 'R', n: hat.name };
    this.dir.scene.add(hat);
    this.held.push(h);
    v.reach = null;
    const was = v.hold;
    v.hold = 'hat';
    v.keep = was;
    yield* this.wait(0.4);
    let gave = 0;
    yield* this.walkThrough(
      p,
      function* () {
        gave += yield* this.cup(p, gave ? 0.2 : 0.4);
      }.bind(this),
      0.85,
    );
  }

  // -- showtime
  *show(p) {
    const v = p.visit,
      A = v.act,
      D = this.dir,
      s = p.pos.z > 0 ? -1 : 1,
      c = D.car.poles.filter((o) => o.center && Math.abs(o.z) < D.car.L / 2 - 2).sort((a, b) => Math.abs(a.z - p.pos.z) - Math.abs(b.z - p.pos.z))[0],
      z = c ? c.z - s * 1.25 : p.pos.z + s * 2;
    A.way = s;
    yield* this.go(p, 0, z, 1.1);
    p.play(p.idle);
    yield* this.hushed(12);
    for (let i = 0; i < 3; i++) {
      const q = v.L.open[i][0] === 'a' ? p : A.people[1];
      if (!q || q.gone) break;
      yield* this.face(p, 0, p.pos.z + s * 4, 0.12);
      this.say(q, 'open', i, 1.25);
      p.play('m_cheer_01', { fade: 0.25, speed: 0.8 });
      yield* this.spoken(q);
    }
    A.phase = 'play';
    this.tune(A, 'beat', p);
    for (const q of mix(this.riders(p, 6)).slice(0, 4)) this.watch(q, p, R(7, 3));
    const T = A.tune,
      on = () => A.tune && T.t < T.len;
    let k = 0;
    while (on()) {
      // a few bars each, turn about
      A.turn = 0;
      if (k % 2 === 1 && c && this.clear(c, p)) yield* this.spin(p, c, on);
      else if (k % 2 === 1) yield* this.toss(p);
      else yield* this.freestyle(p, k ? 'm_dancing_aggressive' : 'm_dancing_cool', 5, on);
      p.play(p.idle, { fade: 0.3 });
      if (!on()) break;
      yield* this.go(p, 0.4, z, 1.4);
      p.play(p.idle, { speed: 1.4 });
      A.turn = 1;
      for (let t = 0; A.turn === 1 && t < 9 && on();) {
        const dt = yield;
        t += dt;
        this.clap(p, A.people[1], dt);
      }
      k++;
    }
    A.turn = 0;
    p.play('m_cheer_03', { fade: 0.25, at: 0 });
    this.stopTune(A, 0.4);
    const q = pick(this.riders(p, 6));
    if (q && Math.random() < 0.7) this.rider(q, 'clap', 0.8);
    yield* this.wait(1.1);
    this.say(p, 'bye', 0, 1.2);
    yield* this.spoken(p);
    A.phase = 'hat';
    p.play(p.idle);
    for (let t = 0; A.phase === 'hat' && t < 60;) t += yield;
    yield* this.exit(p, s);
  }
  *partner(p, A, a) {
    const v = p.visit;
    yield* this.wait(0.5);
    const s = a.pos.z > 0 ? -1 : 1;
    // speaker on the floor, out of the way
    yield* this.go(p, 0.6, clamp(a.pos.z, -this.dir.car.L / 2 + 2, this.dir.car.L / 2 - 2) - s * 0.9, 1.1);
    yield* this.wait(0.2);
    v.set = true;
    v.kit.position.set(Math.sign(p.pos.x || 1) * (this.dir.car.H - 0.75), 0, p.pos.z - s * 0.35);
    v.kit.rotation.set(0, (-Math.sign(p.pos.x || 1) * Math.PI) / 2, 0);
    p.play(p.idle);
    while (A.phase !== 'hat' && !a.gone) {
      if (A.turn === 1 && A.tune) {
        const T = A.tune;
        yield* this.freestyle(p, pick(['m_dancing_silly', 'm_dancing_cool']), 4.6, () => A.tune === T);
        p.play(p.idle, { fade: 0.3 });
        A.turn = 0;
      } else {
        const dt = yield;
        if (A.tune) this.clap(p, a, dt);
      }
    }
  }
  clap(p, who, dt) {
    // on the two and the four
    const b = this.dir.t * (104 / 60) * Math.PI,
      w = 0.05 + 0.1 * Math.abs(Math.cos(b / 2));
    this.local(p, 0.34, w, 1.3, p.armT.L);
    this.local(p, 0.34, -w, 1.3, p.armT.R);
    p.arm.L = p.arm.R = 0.95;
    p.look = who.headPos((p.visit.see ||= V()));
    p.face(who.pos.x, who.pos.z, 1 - Math.exp(-4 * dt));
    p.lean = 0.05 + 0.03 * Math.sin(b);
  }
  *freestyle(p, clip, t, on) {
    p.lean = 0;
    p.play(clip, { fade: 0.35, speed: 1.12 });
    for (const y0 = p.yaw; t > 0 && on();) {
      const dt = yield;
      t -= dt;
      p.yaw = y0 + Math.sin(t * 1.3) * 0.9;
    }
  }
  clear(o, p) {
    return !this.dir.people.some((q) => q !== p && !q.sit && Math.hypot(q.pos.x - o.x, q.pos.z - o.z) < 1.15) && Math.hypot(this.P.p.x - o.x, this.P.p.z - o.z) > 1.25;
  }
  // both hands on the pole, feet off the floor and out, three times round
  *spin(p, o, on) {
    yield* this.go(p, o.x + 0.42, o.z + Math.sign(p.pos.z - o.z) * 0.3, 1.5);
    let a = Math.atan2(p.pos.x - o.x, p.pos.z - o.z);
    const L = 3.1;
    p.play('m_idle_neutral_01', { fade: 0.3 });
    this.dir.audio.clang?.(0.25, V(o.x, 1.5, o.z));
    for (let t = 0; t < L && on();) {
      const dt = yield;
      t += dt;
      const k = ease(clamp(Math.min(t * 2.2, (L - t) * 2.4))),
        tilt = 0.62 * k,
        r = 0.36 + 0.95 * Math.sin(tilt);
      a += dt * (2.2 + 4.2 * k);
      p.pos.x = o.x + Math.sin(a) * r;
      p.pos.z = o.z + Math.cos(a) * r;
      p.root.position.y = 0.42 * k;
      p.yaw = Math.atan2(Math.cos(a), -Math.sin(a));
      p.root.rotation.z = -tilt;
      p.arm.L = p.arm.R = Math.min(1, t * 4);
      p.armT.L.set(o.x, 1.62 + 0.3 * k, o.z);
      p.armT.R.set(o.x, 1.28 + 0.3 * k, o.z);
      p.leg = k * 0.9;
      p.legT.set(p.pos.x + Math.sin(a) * 0.35 - Math.cos(a) * 0.25, 0.75 * k + 0.1, p.pos.z + Math.cos(a) * 0.35 + Math.sin(a) * 0.25);
    }
    p.root.rotation.z = p.root.position.y = p.leg = 0;
    p.play('m_cheer_01', { fade: 0.3, at: 0 });
    yield* this.wait(0.9);
  }
  // the cap goes up, turns over twice and lands back on
  *toss(p) {
    const hat = p.visit.hat,
      b = hat.parent,
      pos = hat.position.clone(),
      q = hat.quaternion.clone();
    p.play(p.idle, { fade: 0.3 });
    for (let n = 0; n < 2; n++) {
      p.visit.reach = p.headPos(V()).add(a1.set(0, 0.12, 0));
      yield* this.wait(0.35);
      this.dir.scene.attach(hat);
      p.visit.reach = null;
      const y = hat.position.y;
      for (let t = 0; t < 0.62 && !p.gone;) {
        t += yield;
        const h = p.headPos(a3);
        hat.position.set(h.x, y + 2.9 * t - 4.7 * t * t, h.z);
        hat.rotation.set(0, p.yaw, t * (Math.PI * 4) / 0.62);
        p.look = (p.visit.see ||= V()).copy(hat.position);
      }
      b.add(hat);
      hat.position.copy(pos);
      hat.quaternion.copy(q);
      yield* this.wait(0.4);
    }
  }

  // -- a fight nearby: stop, get out of its way, carry on when it is over
  *duck(p, was) {
    const v = p.visit,
      L = this.dir.car.L / 2 - 0.9;
    this.hush(p);
    this.stopTune(v.act, 0.3);
    v.reach = null;
    p.leanS = p.lean = 0;
    p.root.rotation.z = p.root.position.y = 0;
    for (const h of this.held.filter((h) => h.who === p && h.o !== v.hat && !v.act.people.some((q) => q.visit.hat === h.o))) this.drop(h);
    let calm = 0;
    while (calm < 3) {
      const foe = this.trouble[0];
      if (foe && Math.abs(foe.pos.z - p.pos.z) < 4.5) {
        const s = Math.sign(p.pos.z - foe.pos.z) || 1,
          to = Math.abs(s * L - p.pos.z) > 1 ? s * L : p.pos.z;
        if (Math.abs(to - p.pos.z) > 0.5) yield* this.go(p, 0.3 * (p.id % 2 ? 1 : -1), clamp(p.pos.z + s * 2, -L, L), 1.25);
      }
      p.play('m_idle_nervous_02');
      const dt = yield;
      if (foe) {
        p.face(foe.pos.x, foe.pos.z, 1 - Math.exp(-3 * dt));
        p.look = foe.headPos((v.see ||= V()));
        calm = 0;
      } else calm += dt;
    }
    v.scared = false;
    if (v.life === 'sell' && was) while (!was.next(yield).done); // by hand: yield* would start it off without a time step
    if (v.life === 'sell') return;
    // speeches and songs are not picked up again half way
    if (v.life === 'ask') this.say(p, 'bye', -1, 0.9);
    yield* this.exit(p);
  }

  // ==== the player
  facing(p, r = 1.8, c = 0.8) {
    const P = this.P,
      dx = p.pos.x - P.p.x,
      dz = p.pos.z - P.p.z,
      d = Math.hypot(dx, dz);
    return d < r && (-Math.sin(P.yaw) * dx - Math.cos(P.yaw) * dz) / (d || 1) > c;
  }
  target() {
    if (!this.P || this.P.act || this.trouble.length) return null;
    return this.all.find((p) => {
      const v = p.visit;
      if (v.hurt || v.deal || p.boarding || p.leaving || v.scared || !this.facing(p)) return false;
      if (v.act.kind === 'candy' || v.act.kind === 'ask') return true;
      return v.act.phase === 'hat' && v.hold === 'hat';
    });
  }
  prompt() {
    if (this.reach || this.eat) return ' '; // hands full: no other hints
    const p = this.target();
    if (!p) return '';
    const v = p.visit;
    if (v.act.kind === 'candy') {
      const [n, c] = GOODS[(v.good ||= this.pickItem(v))];
      return this.cash >= c ? `G: buy ${/^(pack|churro|choc|coco|pean)/.test(n) ? 'a ' : ''}${n}, $${c}` : 'Not enough cash';
    }
    return this.cash ? 'G: give a dollar' : 'You are out of cash';
  }
  use() {
    const p = this.target();
    if (!p || this.eat) return false;
    const v = p.visit,
      sell = v.act.kind === 'candy',
      cost = sell ? GOODS[(v.good ||= this.pickItem(v))][1] : 1;
    if (this.cash < cost) {
      if (!v.line) this.say(p, 'broke', -1, 0.9);
      return false;
    }
    v.asked.add('you');
    for (const h of this.held.filter((h) => h.who === p && h.o !== v.hat && h.n !== 'cap' && h.n !== 'strawhat')) this.drop(h);
    v.deal = { cost, good: sell ? v.good : null };
    v.back = v.g;
    v.g = this.deal(p, v.deal);
    return true;
  }
  *deal(p, d) {
    const v = p.visit,
      P = this.P,
      M = V(),
      meet = () => {
        const dx = P.p.x - p.pos.x,
          dz = P.p.z - p.pos.z,
          l = Math.hypot(dx, dz) || 1,
          k = Math.min(0.52, l * 0.5);
        return M.set(p.pos.x + (dx / l) * k, 1.2, p.pos.z + (dz / l) * k);
      },
      here = () => !P.act && Math.hypot(P.p.x - p.pos.x, P.p.z - p.pos.z) < 2.3 && !this.trouble.length,
      hold = function* (t, f) {
        for (; t > 0 && here();) {
          const dt = yield;
          t -= dt;
          p.look = this.eye;
          p.face(P.p.x, P.p.z, 1 - Math.exp(-7 * dt));
          const c = Math.hypot(P.p.x - p.pos.x, P.p.z - p.pos.z);
          if (c < 0.95) {
            // keep a polite distance
            p.pos.x -= Math.sin(p.yaw) * dt * 0.6;
            p.pos.z -= Math.cos(p.yaw) * dt * 0.6;
            this.dir.clampP(p);
          }
          meet();
          f?.();
        }
        return here();
      }.bind(this);
    if (this.dir.crowd?.shut === false) this.dir.crowd.extra = Math.min(9, this.dir.crowd.extra + 1.5);
    p.play(p.idle);
    const bill = this.hand(P, 'bill');
    this.reach = { at: M, k: 0 };
    v.reach = null;
    const cup = () => (v.reach = (v.cupT ||= V()).copy(M).setY(d.good ? 1.16 : 1.06));
    let ok = yield* hold(0.55);
    if (ok) ok = yield* hold(0.5, cup);
    if (!ok) {
      this.drop(bill);
      this.reach = null;
      v.reach = null;
      v.deal = null;
      return;
    }
    // money changes hands
    this.cash -= d.cost;
    this.dir.hooks.cash?.(this.cash);
    this.spent = (this.spent || 0) + d.cost;
    if (!d.good) {
      this.drop(bill);
      this.dir.audio.noise?.(0.09, 'highpass', 2600, 3800, 0.12, 0.7, this.dir.audio.at(M));
      this.reach = null;
      this.say(p, 'give', -1, 1.1);
      yield* hold(0.5);
      v.reach = null;
      yield* hold(1.6);
      v.deal = null;
      return;
    }
    bill.who = p;
    v.reach = null;
    this.reach.idle = true;
    yield* hold(0.4);
    this.drop(bill);
    const g = this.hand(p, d.good);
    yield* hold(0.2);
    this.reach && (this.reach.idle = false);
    yield* hold(0.6, cup);
    // paid for, so it is theirs even if they have turned away
    g.who = P;
    this.say(p, 'thanks', -1, 1.05);
    this.dir.audio.noise?.(0.12, 'highpass', 3000, 5200, 0.14, 0.7, this.dir.audio.at(M));
    this.reach = null;
    this.eat = { h: g, t: 0, n: 0, good: GOODS[d.good], drink: d.good === 'bottle' };
    yield* hold(0.35);
    v.reach = null;
    yield* hold(1);
    v.deal = null;
    v.good = this.pickItem(v);
  }
  eating(dt, P) {
    const e = this.eat;
    if (!e) return;
    e.t += dt;
    const bite = () => {
      const [, , hp, st] = e.good;
      e.n++;
      P.hp = Math.min(100, P.hp + hp / 2);
      if (st) P.st = Math.min(100, P.st + st / 2);
      const A = this.dir.audio;
      e.drink ? A.tone?.(240, 180, 0.12, 0.12) : A.noise?.(0.06, 'bandpass', 2400, 1300, 0.3, 0.9);
      if (!e.drink) e.h.o.scale.y = e.n === 1 ? 0.62 : 0.3;
    };
    if (e.n < 1 && e.t > 2) bite();
    if (e.n < 2 && e.t > 3.3) bite();
    if (e.t > 3.8) {
      this.drop(e.h);
      this.eat = null;
    }
  }
  // called by the player's body each frame, to move the right hand (camera space)
  arm(h, cam, body) {
    const r = this.reach,
      e = this.eat,
      P = this.P;
    if ((!r && !e) || !P || P.act || P.block) {
      this.ak = 0;
      return;
    }
    this.ak = Math.min(1, (this.ak || 0) + 0.06);
    const to = a2;
    if (r && !r.idle) {
      to.copy(r.at).applyMatrix4(cam.matrixWorldInverse);
      to.z = Math.min(to.z, -0.3);
      if (to.length() > 0.62) to.setLength(0.62);
      to.y = Math.max(to.y, -0.34);
    } else if (r) to.set(0.13, -0.26, -0.44);
    else {
      // look at it, bite, look at it, finish it
      const t = e.t,
        m = Math.max(ease(clamp((t - 1.55) * 3)) * (1 - ease(clamp((t - 2.15) * 3))), ease(clamp((t - 2.85) * 3)) * (1 - ease(clamp((t - 3.45) * 3))));
      to.set(0.1, -0.185, -0.42).lerp(a3.set(0.035, -0.15, -0.2), m);
      if (t > 3.5) to.y -= (t - 3.5) * 0.9;
    }
    h.R.lerp(to, ease(this.ak));
    body.grip = 0.62;
  }

  // ==== somebody hits one of them. They never hit back, and the car takes their side
  struck(p, o, P) {
    const v = p.visit,
      D = this.dir,
      d = V(p.pos.x - P.p.x, 0, p.pos.z - P.p.z).normalize();
    p.knock = (p.knock || V()).copy(d).multiplyScalar(Math.min(2.2, o.knock || 1.5));
    p.recoil = 0.42;
    p.recoilS = R(0.4, -0.4);
    p.root.rotation.z = p.root.position.y = 0;
    D.audio.thud(0.6, p.pos, o.zone);
    v.cower = 1.6;
    if (D.t - (v.cried || -9) > 1.6) {
      v.cried = D.t;
      this.say(p, 'hurt', -1, 1.2);
    }
    this.shame = 240;
    this.reach = null;
    if (v.hurt) return;
    this.stopTune(v.act, 0.15);
    for (const q of v.act.people) {
      const w = q.visit;
      w.hurt = true;
      w.deal = w.back = w.reach = null;
      w.scared = false;
      w.g = this.flee(q, P);
      this.spill(q, d);
    }
    this.outrage(p, P);
    D.hooks.msg?.('Nobody on this train is on your side');
  }
  *flee(p, P) {
    p.lean = p.leanS = 0;
    p.play('m_idle_nervous_02', { fade: 0.15 });
    yield* this.wait(0.7);
    const L = this.dir.car.L / 2 - 0.8,
      s = Math.sign(p.pos.z - P.p.z) || 1,
      room = L - s * p.pos.z;
    yield* this.go(p, 0.3 * (p.id % 2 ? 1 : -1), (room > 1.2 ? s : Math.abs(P.p.x - p.pos.x) > 0.5 ? -s : s) * L, 1.5);
    for (;;) {
      p.play('m_idle_nervous_02');
      const dt = yield;
      p.face(P.p.x, P.p.z, 1 - Math.exp(-3 * dt));
      p.look = this.eye;
    }
  }
  spill(p, d) {
    // whatever they carried goes on the floor
    const v = p.visit;
    v.dropped = true;
    const go = (o, n = 1) => {
      this.loose.push({ o, v: V(d.x * R(1.4, 0.3) + R(0.7, -0.7) * n, R(1.6, 0.6), d.z * R(1.4, 0.3) + R(0.7, -0.7) * n), w: V(R(7, -7), R(4, -4), R(7, -7)), t: 0 });
    };
    if (['tray', 'cooler', 'cup'].includes(v.hold)) go(v.kit, 0.4);
    if (v.hold === 'tray' || v.hold === 'cooler')
      for (let i = 0; i < 12; i++) {
        const o = thing(v.item === 'candy' ? 'sweet' + (i % 6) : v.item === 'water' ? 'bottle' : 'churro');
        o.position.copy(v.kit.position).add(a1.set(R(0.18, -0.18), 0.08, R(0.12, -0.12)));
        this.dir.scene.add(o);
        go(o);
      }
    if (v.hold === 'cup')
      for (let i = 0; i < 3; i++) {
        const o = thing('bill');
        o.position.copy(v.kit.position);
        this.dir.scene.add(o);
        go(o);
      }
    for (const h of this.held.filter((h) => h.who === p)) {
      this.held.splice(this.held.indexOf(h), 1);
      go(h.o);
    }
    if (['guitar', 'accordion'].includes(v.hold)) v.dropped = false; // they hold on to those
    else v.hold = null;
  }
  fall(dt) {
    const { H, L } = this.dir.car;
    this.loose = this.loose.filter((l) => {
      const o = l.o;
      l.t += dt;
      if (l.t > 90) return o.removeFromParent(), false;
      if (l.rest) return true;
      l.v.y -= 9.5 * dt;
      o.position.addScaledVector(l.v, dt);
      o.rotation.x += l.w.x * dt;
      o.rotation.y += l.w.y * dt;
      o.rotation.z += l.w.z * dt;
      o.position.x = clamp(o.position.x, -H + 0.3, H - 0.3);
      o.position.z = clamp(o.position.z, -L / 2 + 0.2, L / 2 - 0.2);
      const big = ['tray', 'carton', 'churrobox', 'cooler'].includes(o.name),
        y = big ? 0.01 : o.name === 'cup' ? 0.035 : 0.012;
      if (o.position.y < y) {
        o.position.y = y;
        if (l.v.y < -1.4 && !big) {
          l.v.set(l.v.x * 0.45, -l.v.y * 0.25, l.v.z * 0.45);
          l.w.multiplyScalar(0.4);
        } else {
          l.rest = true;
          o.rotation.set(big ? 0 : o.name === 'bill' ? -Math.PI / 2 : Math.PI / 2, o.rotation.y, big ? 0 : R(6), 'YXZ');
        }
        if (l.t < 1.5) this.dir.audio.noise?.(0.05, 'lowpass', 1500, 300, big ? 0.6 : 0.14, 0.8, this.dir.audio.at(o.position));
      }
      return true;
    });
  }
  outrage(p, P) {
    const near = this.riders(p, 11).sort((a, b) => a.pos.distanceTo(P.p) - b.pos.distanceTo(P.p)),
      who = p.visit.act.people.length > 1 ? 'they' : p.fem ? 'she' : 'he';
    for (const q of near) this.watch(q, p, R(11, 6), 'player');
    const kinds = [who, who, who, 'they', who, 'they'];
    mix(near.slice(0, 9))
      .slice(0, 5)
      .forEach((q, i) => this.timers.push({ t: 1.5 + i * 1.75 + R(0.3), f: () => !q.gone && q.state === 'calm' && this.rider(q, kinds[i], 1.15) }));
  }
}
