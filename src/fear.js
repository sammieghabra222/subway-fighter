// How ordinary riders take fright.
//
// Everybody has p.fear, with a level v from 0 to 1 that rises with what is near and what it is doing, and comes down slowly.
//   0.12  uneasy: stop what they were doing, stiffen, hold on to the bag, look anywhere but there, then steal a glance
//   0.42  scared: up and away down the car, backing off, hands up in front; whoever stays seated pulls in and shields
//   0.7   terrified: down low or against the end of the car, arms over the head
// A gunshot puts everyone on the floor at once. No two people take it the same way (TEMPERS).
//
// tick() runs once a frame: finds what is frightening, moves the levels, and speaks. calm() is asked by Director for each calm
// rider, before the body moves, and takes them over when it returns true. step() is asked by Crowd.press for the ones on their
// feet, which still does the pushing, so that a packed car jams up by itself. fearPre() and fearPose() wrap the posing of the
// body. Whoever is frightened is still state 'calm': none of this makes anyone an attacker, and it hurts nobody.
//
// p.fear, for other code: v; busy = hands and eyes are taken; up = the same, 0 to 1, smoothed; run = has left their place.
import * as THREE from 'three';
import { FRIGHT } from './weapons.js';
import { clamp, ease, worldTurn } from './people.js';
import { reach, frame } from './solo.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  Q = () => new THREE.Quaternion(),
  R = (a, b = 0) => b + Math.random() * (a - b),
  pick = (a) => a[(Math.random() * a.length) | 0],
  UP = V(0, 1, 0);
export const UNEASY = 0.12,
  SCARED = 0.42,
  TERROR = 0.7;
// what each kind of person does to those around them: how bad, how far it reaches (metres), how much room people want
const DOES = {
  mumble: [0.13, 3, 0],
  rant: [0.24, 5, 0], // loud, but everybody knows it is harmless
  down: [0.22, 4, 0],
  muttering: [0.17, 3.6, 0],
  erratic: [0.39, 7, 3.2],
  fixated: [0.52, 7, 4],
  approach: [0.6, 8, 4.5],
  fight: [0.66, 9, 5],
  knife: [FRIGHT.knife[1], FRIGHT.knife[0], 7],
  gun: [FRIGHT.gun[1], FRIGHT.gun[0], 12],
  shot: [FRIGHT.shot[1], FRIGHT.shot[0], 16],
};
// share of riders, and how much of the fear gets through to them
const TEMPERS = { run: [24, 1], flinch: [20, 1.06], back: [18, 0.98], freeze: [15, 1.04], ignore: [12, 0.92], bold: [8, 0.78] };

const temper = () => {
  let x = Math.random() * 97;
  for (const k in TEMPERS) if ((x -= TEMPERS[k][0]) < 0) return k;
  return 'run';
};
const make = (p) => {
  const t = temper();
  return (p.fear = {
    v: 0,
    to: 0, // where it is heading
    src: null, // the worst thing near them
    temper: t,
    nerve: TEMPERS[t][1] * R(1.07, 0.94),
    quick: R(4.2, 1.3), // how fast it hits them
    slow: R(0.05, 0.026), // and how slowly it goes
    films: t !== 'freeze' && Math.random() < 0.26,
    voice: p.fem ? 'w' : 'm',
    s: Math.random() < 0.5 ? 'L' : 'R',
    r: Math.random(),
    n: R(0.2), // next look at what is going on
    d: R(0.8), // next decision
    mode: '', // '', 'flee', 'sit', 'back'
    busy: false,
    up: 0,
    run: false,
    slot: null,
    spot: { x: 0, z: 0, yaw: 0, pri: 9, hold: null, free: false }, // a place of their own, not one of the crowd's
    pace: 0,
    stuck: 0,
    duck: 0, // seconds left on the floor
    low: false,
    lowT: 0,
    jolt: 0, // a flinch, dying away
    shock: 0, // how bad it has been
    gl: 0,
    peek: false,
    eye: V(),
    pose: '',
    was: '',
    hold: 0,
    w: { L: 0, R: 0 },
    at: { L: V(), R: V() }, // hands, relative to the chest, in the body's own directions
    hunch: 0,
    tuck: 0,
    shy: 0,
    t: R(20),
    say: 0, // seconds the mouth stays open
    keep: null,
    quit: -1,
  });
};

export class Fear {
  constructor(dir) {
    this.dir = dir;
    this.src = new Map(); // who or what is frightening, by person, or 'you', or 'shot'
    this.list = [];
    this.t = 0;
    this.dw = 0;
    this.stop = 0;
    this.gap = 0; // until the next voice
    this.lines = []; // things about to be said: {t, k, p}
    this.last = {};
    this.level = 0; // how frightened the car is as a whole
  }
  // Something frightening happened, or is still going on: kind is a key of FRIGHT in weapons.js, by is the Person who did it,
  // or null for the player. Safe to call every frame.
  alarm(kind, pos, by) {
    const S = this.source(by || 'you', by ? by.pos : pos);
    if (S.kind !== 'shot' || kind === 'shot') this.set(S, kind);
    S.until = this.t + (kind === 'shot' ? 5 : 1.2);
    S.person = by || null;
    if (kind !== 'shot') return;
    // where it was fired stays frightening for a while, whoever fired it
    const E = this.source('shot', (this.bang ||= V()).copy(pos));
    this.set(E, 'shot');
    E.until = this.t + 7;
    this.startle(pos);
  }
  // the player hit this one: they want to be anywhere else, and so do the people beside them
  struck(p, P) {
    this.alarm('fight', P.p);
    this.source('you', P.p).until = this.t + 6;
    const f = p.fear || make(p);
    f.v = Math.max(f.v, 0.85);
    f.shock = f.jolt = 1;
    f.d = f.n = 0;
  }
  source(who, pos) {
    let S = this.src.get(who);
    if (!S) this.src.set(who, (S = { who, pos, person: null, kind: '', sev: 0, rad: 1, room: 0, until: 0, on: 0, armed: '', since: this.t, idle: 1 }));
    S.pos = pos;
    return S;
  }
  set(S, kind) {
    const [sev, rad, room] = DOES[kind];
    S.kind = kind;
    S.sev = sev;
    S.rad = rad;
    S.room = room;
    S.hot = room > 0;
    S.on = this.t;
    if (kind !== 'knife' && kind !== 'gun') return;
    if (S.armed !== kind) this.spotted(S, kind);
    S.armed = kind;
  }
  startle(pos) {
    // everybody at once: a shot in a steel box is not something you hear, it hits you
    for (const p of this.dir.people) {
      if (p.state !== 'calm') continue;
      const f = p.fear || make(p),
        d = Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z);
      f.v = Math.max(f.v, clamp((1.02 - d * 0.012) * f.nerve, 0.72, 1));
      f.shock = 1;
      f.jolt = 1;
      f.duck = Math.max(f.duck, R(3.6, 1.5) + (f.temper === 'freeze' ? 2 : 0));
      f.d = R(0.5, 0.1);
      f.n = 0.1;
    }
    if (this.t - (this.last.bang ?? -9) < 2.5) return;
    this.last.bang = this.t;
    const l = this.near(pos, 7);
    l.slice(0, 3).forEach((p, i) => this.lines.push({ t: 0.12 + i * R(0.22, 0.08), k: 'yelp', p }));
    if (l[3]) this.lines.push({ t: R(1.1, 0.7), k: 'shot', p: l[3] });
    if (l[5]) this.lines.push({ t: R(2.1, 1.5), k: 'shot', p: l[5] });
  }
  spotted(S, kind) {
    // the first to see it says so
    const l = this.near(S.pos, 6),
      who = S.person ? (S.person.fem ? '_she' : '_he') : '';
    if (!l.length || this.t - (this.last[kind] ?? -9) < 7) return;
    this.last[kind] = this.t;
    this.lines.push({ t: R(0.35, 0.15), k: 'gasp', p: l[0] });
    if (l[1]) this.lines.push({ t: R(0.6, 0.3), k: Math.random() < 0.5 ? 'gasp' : 'yelp', p: l[1] });
    this.lines.push({ t: R(1.2, 0.7), k: kind + who, p: l[2] || l[0] });
    if (l[4]) this.lines.push({ t: R(2.9, 2.1), k: kind + (Math.random() < 0.5 ? who : ''), p: l[4] });
    this.gap = Math.max(this.gap, 3);
  }
  near(pos, n) {
    return this.dir.people
      .filter((p) => p.state === 'calm' && p.fear && Math.abs(p.pos.x) < this.dir.car.H)
      .sort((a, b) => a.pos.distanceToSquared(pos) - b.pos.distanceToSquared(pos))
      .slice(0, n);
  }
  // too frightened to be the next one to start something
  shaken(p) {
    const f = p.fear;
    return !!f && (f.v > 0.55 || f.run || f.duck > 0);
  }

  // -- once a frame, after everybody has moved
  tick(dt, P) {
    this.t += dt;
    this.P = P;
    const D = this.dir,
      C = D.crowd;
    this.look(P);
    const open = !!C && C.dwell && !C.shut && !!C.openSide;
    if (open && !this.open) {
      this.stop++;
      this.dw = 0;
    }
    this.open = open;
    if (open) this.dw += dt;
    let sum = 0,
      n = 0;
    for (const p of D.people) {
      const f = p.fear || make(p);
      f.t += dt;
      f.jolt *= Math.exp(-4.5 * dt);
      f.say -= dt;
      if (p.state !== 'calm' || p.leaving) {
        if (f.mode || f.slot) this.release(p, f);
        f.busy = p.leaving && p.state === 'calm' && f.v > SCARED;
        f.up = f.busy ? f.up : 0;
        f.duck = 0;
        f.low = false;
        if (p.state !== 'calm') {
          f.v = 0;
          f.src = null;
          f.pose = '';
          continue;
        }
        f.v = Math.max(0, f.v - dt * f.slow);
        if (f.hurry && C.shut && Math.abs(p.pos.x) < D.car.H - 0.3) this.shutIn(p, f);
        continue;
      }
      if ((f.n -= dt) < 0) {
        f.n = R(0.24, 0.14);
        this.sense(p, f);
      }
      f.duck -= dt;
      if (f.to > f.v) f.v += (f.to - f.v) * (1 - Math.exp(-dt * f.quick));
      else f.v = Math.max(f.to, f.v - dt * f.slow * (f.shock < SCARED ? 2.4 : 1));
      f.shock = Math.max(f.v, f.shock - dt * 0.012);
      f.busy = f.v > 0.2 && !(f.src && !f.src.hot && f.v < 0.3) && !(f.films && f.v < TERROR && f.duck <= 0 && p.solo?.film > 0);
      f.up = clamp(f.up + (f.busy ? dt * 2 : -dt * 0.8));
      sum += f.v;
      n++;
    }
    this.level = n ? sum / n : 0;
    if (C) {
      this.talkers(C, dt);
      if (open) this.doors(C);
    }
    this.speak(dt);
  }
  // everything worth being afraid of right now
  look(P) {
    const D = this.dir,
      t = this.t;
    let fight = false;
    for (const p of D.people) {
      let k = p.state === 'manic' ? (D.manic.loud.length && (p.manic?.line ? p.manic.line.mode !== 'm' : p.manic?.heat > 0.75) ? 'rant' : 'mumble') : p.state;
      if (k === 'calm' || k === 'visitor' || k === 'beaten' || p.leaving) k = '';
      if (k === 'fight' || k === 'approach') fight = true;
      const drawn = p.weapon?.drawn && p.state !== 'down' && p.state !== 'beaten';
      if (drawn) k = p.weapon.kind === 'gun' ? 'gun' : 'knife';
      if (!k || !DOES[k]) continue;
      const S = this.source(p, p.pos);
      S.person = p;
      if (S.until < t || (drawn && S.kind !== 'shot')) this.set(S, k); // or still under the last alarm
      S.on = t;
      if (drawn) S.until = Math.max(S.until, t + 1); // it does not stop being frightening the moment it is out of sight
    }
    const w = P.weapon;
    if (w?.drawn) {
      const S = this.source('you', P.p);
      if (S.kind !== 'shot' || S.until < t) this.set(S, w.kind === 'gun' ? 'gun' : 'knife');
      // someone holding a weapon while nobody is after them is bad. Someone defending themselves with one is worse
      S.idle = fight || S.until > t ? 0.95 : S.kind === 'gun' ? 0.7 : 0.56;
      S.on = t;
    }
    this.list.length = 0;
    for (const [who, S] of this.src)
      if ((S.on < t && S.until < t) || who.gone) {
        if (t - S.on > 6 || who.gone) this.src.delete(who); // forgotten, so the next time is a shock again
      } else this.list.push(S);
  }
  sense(p, f) {
    let best = null,
      bs = 0;
    for (const S of this.list) {
      const d = Math.hypot(S.pos.x - p.pos.x, S.pos.z - p.pos.z),
        x = d / S.rad,
        k = x < 1 ? 1 - 0.32 * x * x : Math.max(0, 0.68 - (x - 1) * 0.9),
        v = S.sev * k * S.idle * (S.kind === 'shot' ? clamp((S.until - this.t) / 3, 0.75, 1) : 1) + (S === f.src ? 0.02 : 0);
      if (v > bs) {
        bs = v;
        best = S;
      }
    }
    // nobody knows what to do with their face alone in a car with one, and there is comfort in numbers
    const alone = this.dir.people.length < 6 ? 1.1 : 1;
    f.to = best ? Math.min(1, bs * f.nerve * (best.hot ? alone : 1)) : 0;
    if (f.to < 0.08) f.to = 0;
    f.src = best;
    if (best) f.last = (f.last || V()).copy(best.pos);
  }

  // -- one rider. True: their body is ours this frame
  calm(p, dt, P) {
    const f = p.fear;
    if (!f) return false;
    if (p.idle === 'm_crouch_idle') {
      // kneeling by a friend who went down: see parties.js. Nothing is more important
      if (f.mode) this.release(p, f, true);
      f.pose = '';
      return false;
    }
    const S = f.src,
      hot = S?.hot;
    if (!f.mode && (f.v < UNEASY || (!hot && f.v < 0.3 && f.shock < SCARED))) {
      f.low = false;
      f.pose = S && f.v > 0.16 && !p.path.length ? this.wary(p, f) : '';
      if (hot) this.eyes(p, f, dt);
      return !!hot;
    }
    this.hush(p, dt);
    if (f.duck > 0 && f.mode !== 'flee' && !p.sit && Math.abs(p.pos.x) < this.dir.car.H - 0.15) {
      // down, right here, whatever they were on their way to
      p.stopWalk();
      this.unseat(p);
      this.stay(p, f);
    }
    if ((f.d -= dt) < 0) {
      f.d = R(1.1, 0.6);
      this.decide(p, f, P);
    }
    this.eyes(p, f, dt);
    const near = S ? Math.hypot(S.pos.x - p.pos.x, S.pos.z - p.pos.z) : 9,
      bad = f.v > TERROR || f.duck > 0,
      hug = p.sit && p.carry?.at === 'lap'; // no room to fold over with a bag there: they wrap themselves round it
    // how low they get. Not everyone goes down, but nobody stands up straight either
    if (f.duck > 0 || (f.v > TERROR && f.r < (f.temper === 'freeze' ? 0.75 : f.temper === 'bold' ? 0 : 0.5) && f.arrived)) {
      f.low = true;
      f.lowT = R(3, 1.4);
    } else if (f.low && (f.lowT -= dt) < 0) f.low = false;
    if (p.sit) {
      p.lean += ((bad && !hug ? (f.duck > 0 || f.r < 0.62 ? 0.5 + 0.18 * f.r : 0.26) : f.v > SCARED ? 0.16 : 0.08) - p.lean) * (1 - Math.exp(-(f.jolt > 0.3 ? 14 : 3.5) * dt));
      if (f.mode === 'sit' && !p.slide && !p.path.length) p.play(p.fem && f.r < 0.5 ? 'f_sit_chair_breathe_01' : 'm_sit_chair_idle_nervous_01', { fade: 0.5, speed: f.v > SCARED ? 1.25 : 1 });
    } else p.lean += ((f.low ? 0.05 : bad ? 0.24 : f.v > SCARED ? 0.07 : 0) - p.lean) * (1 - Math.exp(-5 * dt));
    f.pose = this.pose(p, f, near);
    if (f.mode === 'flee') this.steer(p, f, dt);
    else if (!f.mode && !p.sit && !p.path.length && !p.step && p.nerve !== undefined) p.nerve = f.v > 0.3 ? 1.1 : 0.6; // stands stiffly: see Crowd.press
    return true;
  }
  // stop talking, let go of the camera and the map
  hush(p, dt) {
    const m = p.party || p.asked,
      A = this.dir.crowd?.parties;
    if (!m || !A) return;
    if (m.g.scene || (m.g.line && !m.g.line.loud)) A.cut(m.g);
    m.g.hush = Math.max(m.g.hush, 5);
    A.rest(p, m, dt);
  }
  talkers(C, dt) {
    // friends move off together by themselves when somebody is too close. Not while we are moving them
    for (const g of C.parties.list)
      for (const m of g.all)
        if (m.p?.fear?.mode) {
          g.cool = Math.max(g.cool, 2.5);
          g.nerve = 0;
        }
  }
  wary(p, f) {
    // small things: a hand goes to the bag, or across the body
    if (p.party?.act || p.carry?.at === 'roll' || p.carry?.at === 'push') return '';
    if (p.solo && p.solo.k > 0.1) return ''; // still on the phone. Very much on the phone
    return f.temper === 'bold' || (f.temper === 'ignore' && f.v < 0.3) ? '' : 'clutch';
  }
  eyes(p, f, dt) {
    const S = f.src;
    if ((f.gl -= dt) < 0) {
      f.peek = !f.peek;
      const v = f.v;
      // uneasy: mostly anywhere else, with a glance now and then. Scared: cannot look away for long
      if (v < SCARED) f.gl = f.peek ? R(1.1, 0.35) * (f.temper === 'ignore' ? 0.6 : 1) : R(4.5, 1.4) * (f.temper === 'ignore' ? 1.6 : 1);
      else f.gl = f.peek ? R(4.5, 1.6) : R(0.9, 0.35);
      f.aim = R(1, -1);
    }
    const mate = f.mate && !f.mate.gone ? f.mate : null;
    if (S && f.peek && !(f.low && f.pose === 'cover' && f.r < 0.5)) {
      const q = S.person;
      if (q && q.b && !q.gone) q.headPos(f.eye);
      else f.eye.set(S.pos.x, 1.45, S.pos.z);
    } else if (S && f.v > SCARED && mate && f.aim > 0) mate.headPos(f.eye);
    else if (S) {
      // down, and off to the side the trouble is not on
      const s = Math.sign(p.pos.z - S.pos.z) || 1;
      f.eye.set(p.pos.x * 0.3 + f.aim * 0.5, f.v > SCARED ? 1.1 : 0.7, p.pos.z + s * 1.6);
      if (p.sit) f.eye.set(p.pos.x * 0.2, 0.55, p.pos.z + s * 0.9);
    } else {
      // it is over, or somewhere else. Is it over?
      const y = p.yaw + (f.peek ? f.aim * 1.1 : f.aim * -0.4);
      f.eye.set(p.pos.x + Math.sin(y) * 2, 1.4, p.pos.z + Math.cos(y) * 2);
      if (f.peek && f.last && f.r < 0.7) f.eye.copy(f.last).setY(1.4);
    }
    p.look = f.eye;
  }

  // -- where to go
  slots() {
    // places to stand up and down the whole car, closer together than people like
    if (this.room) return this.room;
    const { H, L, blocks, poles } = this.dir.car,
      out = [];
    for (let z = -L / 2 + 0.42; z < L / 2 - 0.38; z += 0.43)
      for (let x = -Math.floor((H - 0.3) / 0.43) * 0.43; x < H - 0.28; x += 0.43) {
        const a = clamp(x + R(0.05, -0.05), -H + 0.32, H - 0.32),
          b = z + R(0.05, -0.05);
        if (blocks.some(([x0, x1, z0, z1]) => Math.hypot(a - clamp(a, x0, x1), b - clamp(b, z0, z1)) < 0.2)) continue;
        if (poles.some((o) => o.center && Math.hypot(o.x - a, o.z - b) < 0.24)) continue;
        out.push({ x: a, z: b, by: null });
      }
    return (this.room = out);
  }
  side(p, f, S) {
    // which way is away. Beside them it could be either: then toward the emptier, longer end
    const dz = p.pos.z - S.pos.z,
      L = this.dir.car.L / 2;
    if (f.way && f.from === S && Math.abs(dz) < 1.2) return f.way;
    f.from = S;
    return (f.way = Math.abs(dz) > 0.45 ? Math.sign(dz) : L - S.pos.z > L + S.pos.z ? 1 : -1);
  }
  choose(p, f, P, room) {
    // The best place on the safe side. Never one that means going past the trouble
    const S = f.src,
      L = this.dir.car.L / 2,
      s = this.side(p, f, S),
      m = p.party?.g.all,
      fight = S.who === 'you' || S.hot,
      wild = f.v > TERROR;
    let best = null,
      bs = 1e9;
    for (const o of this.slots()) {
      if (o.by && o.by !== p) continue;
      const d = s * (o.z - S.pos.z);
      if (d < 0.5 || s * (o.z - p.pos.z) < -0.35) continue;
      let c = Math.max(0, room - d) * 3 + Math.abs(o.z - p.pos.z) * (wild ? 0.12 : 0.42) + Math.abs(o.x - p.pos.x) * 0.25 + f.r * 0.2 * Math.abs(o.x);
      if (wild) c += (L - s * o.z) * 0.5;
      // leave the player room to fight, and do not stand in the line of fire
      const e = Math.hypot(o.x - P.p.x, o.z - P.p.z);
      if (fight && e < 2.2) c += (2.2 - e) * 7;
      for (const T of this.list) if (T !== S && T.hot && Math.hypot(o.x - T.pos.x, o.z - T.pos.z) < 2.8) c += 6;
      if (m) for (const q of m) if (q.p && q.p !== p && q.p.fear?.slot) c += Math.min(4, Math.hypot(q.p.fear.slot.x - o.x, q.p.fear.slot.z - o.z)) * 0.9;
      if (o === f.slot) c -= 0.8;
      if (c < bs) {
        bs = c;
        best = o;
      }
    }
    return best;
  }
  want(f) {
    const S = f.src,
      t = f.temper;
    if (f.v < SCARED) return 3.2;
    return S.room * (t === 'bold' ? 0.55 : t === 'freeze' ? 0.8 : 1) * (f.films ? 0.8 : 1);
  }
  decide(p, f, P) {
    const S = f.src,
      D = this.dir;
    if (f.mode === 'back') {
      if (f.v < 0.3 || !S?.hot) return;
      p.stopWalk();
      this.unseat(p);
      f.mode = '';
    }
    if (!S?.hot) {
      // nothing left to run from. They stay where they are until their nerves settle
      if (f.mode && f.v < 0.2 && f.duck <= 0) this.goBack(p, f);
      return;
    }
    if (p.path.length && !f.mode && !p.party?.act) {
      if (Math.abs(p.pos.x) > D.car.H - 0.15) return; // still in the doorway
      if (f.v < SCARED) return;
      p.stopWalk();
      this.unseat(p);
      p.boarding = false;
    }
    if (p.path.length || p.slide) return; // getting up, or half way down
    f.mate = this.friend(p);
    const d = Math.hypot(S.pos.x - p.pos.x, S.pos.z - p.pos.z),
      packed = D.people.length > 34;
    if (p.sit) {
      // up and away if it is close; further off, make yourself small and hope
      const gun = S.kind === 'gun' || S.kind === 'shot',
        reachy = f.v < SCARED ? 1.7 : (gun ? 6 : S.kind === 'knife' ? 4.6 : 3.4) * (packed ? 0.62 : 1),
        still = f.temper === 'freeze' || (f.temper === 'ignore' && f.v < 0.6) || (gun && f.r < 0.4);
      if (!still && f.duck <= 0 && d < reachy * (0.75 + 0.5 * f.r)) {
        const o = this.choose(p, f, P, this.want(f));
        if (o && Math.abs(o.z - S.pos.z) > Math.abs(p.pos.z - S.pos.z) + 1.2) return this.getUp(p, f, o);
      }
      if (f.v >= SCARED) f.mode = 'sit';
      return;
    }
    if (!f.mode && f.v < SCARED) {
      // edging off, as if they had meant to move anyway
      if (!f.films && (d > 2.9 || f.temper === 'bold' || (f.temper === 'ignore' && d > 1.8))) return;
    } else if (f.temper === 'freeze' && !f.run && f.v < 0.85 && (f.frozen = (f.frozen || 0) + 1) < 5 && d > 1.4) {
      // rooted to the spot
      if (!f.mode) this.stay(p, f);
      return;
    }
    this.unseat(p);
    const need = this.want(f),
      o = this.choose(p, f, P, need);
    if (o && o !== f.slot && f.mode === 'flee' && f.slot) {
      // good enough already? People do not keep shuffling
      const s = f.way,
        now = s * (f.slot.z - S.pos.z);
      if (now > need - 0.6 && !(f.v > TERROR && s * (o.z - f.slot.z) > 0.8)) return;
      if (s * (o.z - f.slot.z) < 0.5) return;
    }
    if (o) this.take(p, f, o);
    else if (!f.mode) this.stay(p, f);
  }
  unseat(p) {
    // give up the seat they were on their way to
    if (!p.seat || p.sit) return;
    p.seat.free = true;
    p.seat = null;
  }
  friend(p) {
    let b = null,
      bd = 1.3;
    if (p.party)
      for (const m of p.party.g.all) {
        if (!m.p || m.p === p || m.p.state !== 'calm' || m.p.leaving) continue;
        const d = Math.hypot(m.p.pos.x - p.pos.x, m.p.pos.z - p.pos.z);
        if (d < bd) {
          bd = d;
          b = m.p;
        }
      }
    return b;
  }
  stay(p, f) {
    // no better place to be than here
    this.drop(f);
    this.letGo(p, f);
    this.dir.crowd?.freeUp(p);
    f.spot.x = p.pos.x;
    f.spot.z = p.pos.z;
    p.spot = f.spot;
    p.stand = f.spot;
    f.goal = f.here = { x: p.pos.x, z: p.pos.z };
    f.mode = 'flee';
    f.arrived = true;
    f.busy = true;
  }
  take(p, f, o) {
    this.drop(f);
    o.by = p;
    f.slot = f.goal = o;
    this.letGo(p, f);
    if (p.spot !== f.spot) {
      this.dir.crowd?.freeUp(p);
      f.spot.x = p.pos.x;
      f.spot.z = p.pos.z;
    }
    p.spot = f.spot;
    p.stand = f.spot;
    f.mode = 'flee';
    f.run = true;
    f.arrived = false;
    f.stuck = 0;
  }
  letGo(p, f) {
    // the hand comes away from the pole, rather than vanishing from it
    const h = p.hold;
    if (h && p.holdW > 0.2) {
      const { left, fwd } = frame(p),
        s = h.s;
      chest.setFromMatrixPosition(p.b.chest.matrixWorld);
      p.b[s + 'hand'].matrixWorld.decompose(a, hq, b);
      a.sub(chest);
      f.at[s].set(a.dot(left), a.y, a.dot(fwd));
      (f['q' + s] ||= Q()).setFromAxisAngle(UP, -p.yaw).multiply(hq);
      (f['h' + s] ||= V()).set(s === 'L' ? 0.7 : -0.7, -0.8, 0);
      f.w[s] = 1;
      f.curl ??= 0.6;
    }
    p.hold = null;
  }
  drop(f) {
    if (f.slot) f.slot.by = null;
    f.slot = null;
  }
  getUp(p, f, o) {
    const e = this.dir.seatFront(p.seat);
    p.seat.free = true;
    p.seat = null;
    p.sit = false;
    p.slide = null;
    this.take(p, f, o);
    p.walk([e], f.v > SCARED ? 1.5 : 0.95, 'm_walk_fast_01', null);
    p.sp0 = p.speed;
  }
  release(p, f, stay) {
    // somebody else has them now
    this.drop(f);
    if (p.spot === f.spot && !stay) p.spot = null;
    if (p.stand === f.spot) p.stand = { x: p.pos.x, z: p.pos.z, yaw: p.yaw }; // f.spot will move with their next fright
    f.mode = '';
    f.run = false;
    f.arrived = false;
    f.frozen = 0;
  }
  steer(p, f, dt) {
    // down the middle of the car and out to the side at the end of it. Crowd.press walks them to f.spot
    const g = f.goal,
      dx = g.x - p.pos.x,
      dz = g.z - p.pos.z,
      w = this.dir.car.H > 1.4 ? 0.45 : 0.36,
      v = f.v;
    if (p.path.length) return;
    f.pace = v < SCARED ? 0.75 : f.temper === 'back' || f.temper === 'bold' ? 1.15 : f.temper === 'freeze' ? 1.5 : 1.55 + f.r * 0.6;
    if (v > TERROR) f.pace *= 1.15;
    if (f.duck > 0) f.pace = f.r < 0.45 && f.duck < 2 && f.temper !== 'freeze' ? 0.9 : 0; // flat where they are, or scuttling
    if (f.arrived) {
      // pushed out of place? Only go back if it is away from there
      f.spot.x = g.x;
      f.spot.z = g.z;
      if (Math.hypot(dx, dz) > 0.5 && !(f.src && Math.sign(dz) === -f.way)) f.arrived = false;
      return;
    }
    if (Math.abs(dz) < 0.32) {
      f.spot.x = g.x;
      f.spot.z = g.z;
      if (Math.hypot(dx, dz) < 0.16) f.arrived = true;
    } else {
      const lane = clamp(g.x * 0.7 + (f.r - 0.5) * 0.3, -w, w),
        off = Math.abs(p.pos.x) > w + 0.12 ? 1 : 0;
      f.spot.x = lane;
      f.spot.z = p.pos.z + clamp(dz, off ? -0.25 : -1.2, off ? 0.25 : 1.2);
    }
    const s = p.vel ? Math.hypot(p.vel.x, p.vel.z) : 1;
    f.stuck = f.pace > 0 && s < 0.2 ? f.stuck + dt : 0;
    if (f.stuck > 1.1) {
      // wedged in behind everybody else: this will have to do
      this.stay(p, f);
      f.d = R(3.2, 1.8);
    }
  }
  // Crowd.press has moved them; v is how fast they are going. True: the feet and the facing are done
  step(p, v, s, dt) {
    const f = p.fear;
    if (f?.mode !== 'flee') return false;
    const S = f.src,
      at = S ? S.pos : f.last,
      dist = at ? Math.hypot(at.x - p.pos.x, at.z - p.pos.z) : 9;
    if (s > 0.36 && !p.step) p.step = true;
    else if (s < 0.16 && p.step) p.step = false;
    // turn and go, or back away with their eyes on it. Near the end everyone turns round to see
    const left = Math.abs(f.goal.z - p.pos.z),
      watch = f.arrived || !p.step || f.v < SCARED || f.temper === 'back' || f.temper === 'bold' || (f.temper === 'flinch' && dist > 4) || left < 1.3;
    if (watch && at) {
      // shoulder toward it rather than square on, when they would rather not be noticed
      const y = Math.atan2(at.x - p.pos.x, at.z - p.pos.z) + (f.v < SCARED && !f.films ? (f.r - 0.5) * 2.2 : (f.r - 0.5) * 0.7);
      p.face(p.pos.x + Math.sin(y), p.pos.z + Math.cos(y), 1 - Math.exp(-(f.v > SCARED ? 5 : 2.2) * dt));
    } else if (s > 0.3) p.face(p.pos.x + v.x, p.pos.z + v.z, 1 - Math.exp(-7 * dt));
    // one change of clip has to finish blending before the next, or the arms jump
    const was = p.cur,
      wait = f.t - (f.clipT ?? -9) < 0.5;
    if (wait && f.jolt < 0.3) return true;
    if (p.step) {
      const fw = v.x * Math.sin(p.yaw) + v.z * Math.cos(p.yaw), // backward steps are the walk run backward
        dir = fw < -0.12 * s ? -1 : 1;
      if (s > 2.1 && dir > 0) p.play('m_run_neutral', { speed: s / 3.07, fade: 0.25 });
      else p.play(f.v > SCARED ? 'm_walk_fast_01' : 'm_walk_neutral', { speed: dir * clamp(s / 1.45, 0.35, 1.6), fade: 0.2 });
    } else if (f.low) p.play('m_crouch_idle', { fade: f.jolt > 0.2 ? 0.2 : 0.55 });
    else p.play(f.v > SCARED || f.shock > TERROR ? 'm_idle_nervous_02' : 'm_idle_neutral_01', { fade: 0.45 });
    if (p.cur !== was) f.clipT = f.t;
    return true;
  }
  goBack(p, f) {
    // back to a seat or a place to hold on, a little sheepish
    const C = this.dir.crowd,
      g = p.party?.g;
    if (this.list.some((S) => S.hot)) return;
    if (p.sit) {
      f.mode = '';
      p.play(p.fem ? 'f_sit_chair_breathe_01' : 'm_sit_chair_breathe_01', { fade: 0.9 });
      return;
    }
    if (!C) return this.release(p, f);
    if (g) {
      const l = C.parties.here(g);
      if (l.some((m) => m.p.fear?.v > 0.25)) return; // when everybody is ready
      if (l.length > 1 && C.parties.shift(g)) {
        for (const m of l) if (m.p.fear) this.release(m.p, m.p.fear, true);
        return;
      }
    }
    this.release(p, f);
    C.next = { door: p.pos.z }; // somewhere near here
    C.assign(p);
    C.next = null;
    p.idle = p.hold || !/cell_phone|headphones/.test(p.idle || '') ? p.idle : 'm_idle_neutral_01';
    const e = p.seat ? this.dir.seatFront(p.seat) : p.stand,
      x = clamp(e.x, -0.3, 0.3);
    f.mode = 'back';
    p.walk(Math.abs(e.z - p.pos.z) > 0.6 ? [{ x: clamp(p.pos.x, -0.4, 0.4), z: p.pos.z }, { x, z: e.z }, e] : [e], R(1.1, 0.85), 'm_walk_neutral', () => {
      f.mode = '';
      this.dir.sitDown(p);
    });
    p.sp0 = p.speed;
  }

  // -- at a station
  door(p, d, side = this.dir.crowd.openSide) {
    // Crowd.leave asks: the door they would use, or another if getting to it means going past the trouble. Null: stay put
    const S = p.fear?.src;
    if (!S?.hot || p.fear.v < 0.3) return d;
    const s = Math.sign(p.pos.z - S.pos.z) || 1;
    let b = null,
      bd = 1e9;
    for (const z of this.dir.car.doorZ) {
      if (s * (z - S.pos.z) < 1.1) continue;
      const e = Math.abs(z - p.pos.z);
      if (e < bd) {
        bd = e;
        b = z;
      }
    }
    // right next to them, with the trouble no nearer the door than they are: take it
    if (b === null && Math.abs(d - p.pos.z) < 0.5 && Math.abs(p.pos.z - S.pos.z) > 1.2) return d;
    if (b === null) p.exit = undefined;
    return b;
  }
  doors(C) {
    const D = this.dir;
    if (this.dw < 1.5 || D.over || C.ride.i === C.ride.pat.s.length - 1) return;
    const left = 8.2 + C.extra - this.dw;
    if (this.quotaAt !== this.stop) {
      // some always stay, stuck or stubborn: a car that empties for good at the first fight leaves nobody to ride with
      this.quotaAt = this.stop;
      const n = D.people.filter((p) => p.state === 'calm' && !p.leaving && !p.boarding).length;
      this.quota = Math.round(Math.min(n * 0.3, Math.max(0, n - 5)));
    }
    for (const p of [...D.people]) {
      const f = p.fear;
      if (p.state !== 'calm' || p.leaving || f.v < 0.3) continue;
      if (p.boarding) {
        // had one foot on the train
        if (f.v > SCARED && Math.abs(p.pos.x) > D.car.H - 0.1) this.turnBack(p, f, C);
        continue;
      }
      if (f.v < 0.5 || f.duck > 0.6 || f.quit === this.stop || Math.abs(p.pos.x) > D.car.H || p.idle === 'm_crouch_idle') continue;
      const d = this.door(p, 99);
      if (d === null || d === 99) continue;
      const eta = Math.abs(d - p.pos.z) / 1.7 + 1.2;
      if (eta > left || (this.quota < 1 && p.party?.g.quit !== this.stop)) continue;
      f.quit = this.stop;
      // friends go together, or not at all
      const g = p.party?.g,
        go = g ? (g.quit === this.stop ? g.quits : ((g.quit = this.stop), (g.quits = Math.random() < 0.8))) : f.films ? Math.random() < 0.3 : Math.random() < 0.8;
      if (!go) continue;
      this.quota--;
      f.wait = this.dw + R(1.2, 0.05);
      C.jobs.push({ t: f.wait - this.dw, f: () => !p.gone && p.state === 'calm' && !p.leaving && !p.boarding && !C.shut && this.hurry(p, C, d) });
    }
  }
  hurry(p, C, d) {
    const f = p.fear;
    this.release(p, f);
    C.leave(p, C.openSide, d);
    if (!p.leaving) return;
    f.hurry = true;
    p.speed = p.sp0 = R(2.3, 1.65);
    p.play('m_walk_fast_01', { speed: p.speed / 1.49, fade: 0.2 });
    if (Math.random() < 0.3) this.lines.push({ t: 0.2, k: 'out', p });
  }
  shutIn(p, f) {
    // the doors closed on them
    f.hurry = false;
    p.stopWalk();
    p.leaving = false;
    p.exit = undefined;
    p.pos.x = clamp(p.pos.x, -this.dir.car.H + 0.3, this.dir.car.H - 0.3);
    this.stay(p, f);
    f.d = 0.3;
  }
  turnBack(p, f, C) {
    const side = C.openSide;
    this.release(p, f);
    C.freeUp(p);
    if (p.seat) p.seat.free = true;
    p.seat = null;
    p.boarding = false;
    p.leaving = true;
    p.slide = null;
    const x = side * (this.dir.car.H + R(3, 2)),
      s = Math.sign(p.pos.z - (f.src?.pos.z ?? 0)) || 1;
    p.walk([{ x: side * (this.dir.car.H + 0.9), z: p.pos.z }, { x, z: p.pos.z + s * 1.5 }, { x, z: p.pos.z + s * R(16, 9) }], R(2, 1.5), 'm_walk_fast_01', () => this.dir.remove(p));
    p.sp0 = p.speed;
  }
  balk(w, d) {
    // Crowd.board asks for each one waiting: with that going on in there? 0 get on, 1 hang back a moment, 2 not a chance
    let worst = 0;
    for (const S of this.list) if (S.hot) worst = Math.max(worst, S.sev * S.idle * (1 - 0.055 * Math.abs(S.pos.z - d)));
    if (worst < 0.3) return 0;
    const m = w?.member,
      o = m ? m.g : w || {};
    if (o.balk === undefined || worst > o.balkAt + 0.15) {
      o.balkAt = worst;
      o.balk = Math.random() < Math.min(0.35, (worst - 0.22) * 0.6) ? 2 : 1;
      o.wait = 0;
    }
    if (o.balk === 1 && ++o.wait > (m ? 6 : 3)) o.balk = 0;
    return o.balk;
  }

  // -- voices: a murmur that thickens, never a wall
  speak(dt) {
    this.gap = Math.min(this.gap - dt, this.level > 0.6 ? 2.6 : this.level > SCARED ? 4.6 : 13);
    const l = this.lines;
    for (let i = l.length - 1; i >= 0; i--)
      if ((l[i].t -= dt) < 0) {
        const { k, p } = l[i];
        l.splice(i, 1);
        this.utter(p, k);
      }
    if (this.gap > 0 || this.dir.over) return;
    // someone at random; the loudest fear in the car sets the pace
    let p = null,
      n = 0,
      top = 0;
    for (const q of this.dir.people) {
      const f = q.fear;
      if (!f || q.state !== 'calm' || q.boarding || f.v < 0.26 || f.temper === 'ignore' || (f.src && !f.src.hot && f.v < 0.3)) continue;
      if (f.src) top = Math.max(top, f.v);
      if (f.hushed > this.t) continue;
      const w = f.v * f.v * (f.src ? 1 : 0.35);
      n += w;
      if (Math.random() * n < w) p = q;
    }
    if (!p) return void (this.gap = 0.8);
    const f = p.fear,
      v = f.v,
      S = f.src,
      busy = this.dir.hooks.announcing?.() && v < TERROR;
    this.gap = v > TERROR ? R(2.6, 1.1) : v > SCARED ? R(4.6, 2.2) : R(13, 7);
    if (this.dir.people.length < 12) this.gap *= 1.5;
    if (busy) return;
    let k;
    if (!S) k = f.shock > SCARED ? 'after' : null;
    else if (v < SCARED) k = S.hot ? 'low' : null;
    else if (f.mate && Math.random() < 0.55) k = 'hold';
    else if (S.who === 'you' && S.kind !== 'shot') k = Math.random() < 0.6 ? 'you' : 'beg';
    else if (v > TERROR) k = f.low || p.sit ? (Math.random() < 0.7 ? 'beg' : 'gasp') : pick(['beg', 'scared', 'scared', 'gasp']);
    else k = pick(['scared', 'scared', 'gasp']);
    if (k) this.utter(p, k);
  }
  utter(p, k) {
    const f = p.fear;
    if (!f || p.gone || p.state !== 'calm') return;
    const A = this.dir.audio;
    f.hushed = this.t + R(14, 8);
    f.say = k === 'gasp' ? 0.45 : k === 'yelp' ? 0.6 : 1.5;
    f.said = k;
    this.count = (this.count || 0) + 1;
    if (!A.ix) return;
    const n = (this.n ||= count(A.ix))[`${k}:${f.voice}`];
    if (!n) return;
    let i = (Math.random() * n) | 0;
    if (this.last[k + f.voice] === i) i = (i + 1) % n;
    this.last[k + f.voice] = i;
    A.speak(`x:${k}:${f.voice}:${i}`, p.headPos(V()), k === 'low' || k === 'beg' || k === 'hold' ? 0.7 : 0.95, R(1.05, 0.97))?.then?.((s) => s && (f.say = s));
  }

  // -- what the arms do
  pose(p, f, near) {
    const c = p.carry,
      v = f.v,
      t = f.temper;
    if (c && (c.at === 'push' || c.at === 'roll')) return f.duck > 0 ? 'duck' : ''; // both hands are on the child's stroller
    if (p.sit && c?.at === 'lap' && (f.duck > 0 || v > SCARED)) return 'hug';
    if (f.duck > 0) return 'cover';
    if (f.films && p.solo?.film > 0 && v < TERROR) return '';
    if (p.solo && p.solo.k > 0.6 && p.solo.k < 1.9 && v < TERROR) return ''; // putting the phone away first
    if (v < SCARED) return f.src ? this.wary(p, f) : f.shock > TERROR ? (f.r < 0.5 ? 'mouth' : 'clutch') : '';
    if (p.path.length && !p.sit) return '';
    if (f.mode === 'flee' && p.step && !f.arrived) return t === 'back' || t === 'bold' ? 'hands' : t === 'flinch' && near < 3 ? 'shield' : '';
    if (f.mate && t !== 'freeze' && (v < TERROR || f.r < 0.5) && !f.low) return 'hold';
    if (v > TERROR) return f.low || (p.sit && f.r < 0.62) ? 'cover' : t === 'bold' || t === 'back' ? 'hands' : f.r < 0.45 ? 'mouth' : 'shield';
    if (p.sit) return near < 3 || t === 'flinch' ? 'shield' : f.r < 0.4 ? 'mouth' : 'clutch';
    if (t === 'bold') return near < 3.5 ? 'hands' : 'clutch';
    return { run: f.r < 0.5 ? 'clutch' : 'mouth', flinch: near < 3.5 ? 'shield' : 'mouth', back: 'hands', freeze: near < 4 ? 'hands' : 'clutch', ignore: 'clutch' }[t];
  }
}
const count = (ix) => {
  const n = {};
  for (const k in ix)
    if (k.startsWith('x:')) {
      const j = k.slice(2, k.lastIndexOf(':'));
      n[j] = (n[j] || 0) + 1;
    }
  return n;
};

// ---- the body, after the clip, the phone and the bag. left and fwd are the body's own directions
const PARTS = ['spine', 'chest', 'neck', 'head', 'Larm', 'Lfore', 'Lhand', 'Rarm', 'Rfore', 'Rhand'];
export function fearPre(p) {
  // put back what fearPose turned, wherever the clip has not moved it since, or it would add up
  const k = p.fear?.keep;
  if (!k || !p.fear.kept) return;
  for (const [b, i, o] of k) if (b.quaternion.equals(o)) b.quaternion.copy(i);
  p.fear.kept = false;
}
const chest = V(),
  head = V(),
  a = V(),
  b = V(),
  c = V(),
  F = V(),
  N = V(),
  hint = V(),
  q1 = Q(),
  hq = Q(),
  m4 = new THREE.Matrix4();
export function fearPose(p, dt) {
  const f = p.fear;
  if (!f) return;
  const v = p.state === 'calm' ? f.v : 0,
    walk = p.path.length > 0 || p.step,
    want = p.state === 'calm' ? f.pose : '';
  if (v < 0.02 && !want && f.w.L < 0.01 && f.w.R < 0.01 && f.hunch < 0.004 && f.jolt < 0.02 && f.tuck < 0.004) return;
  const B = p.b,
    { left, fwd } = frame(p),
    fast = f.jolt > 0.25 ? 16 : 5,
    k = 1 - Math.exp(-fast * dt),
    cover = want === 'cover' || want === 'duck',
    hug = want === 'hug';
  if (!f.keep) f.keep = PARTS.map((n) => [B[n], Q(), Q()]);
  for (const [o, i] of f.keep) i.copy(o.quaternion);
  // shoulders come up and forward, away from it
  f.hunch += ((cover ? (p.sit ? 0.42 : f.low ? 0.3 : 0.34) : v > SCARED ? 0.13 : v > UNEASY ? 0.05 : 0) - f.hunch) * k;
  f.tuck += ((cover ? 0.62 : hug ? 0.4 : v > SCARED && !walk ? 0.06 : 0) - f.tuck) * k;
  let sh = 0;
  if (f.src?.hot && v > UNEASY && !cover) {
    const dx = f.src.pos.x - p.pos.x,
      dz = f.src.pos.z - p.pos.z,
      d = Math.hypot(dx, dz) || 1;
    sh = ((dx * left.x + dz * left.z) / d) * clamp(1.6 - d / 4) * (v > SCARED && !p.sit ? 0.24 : 0.12);
  }
  f.shy += (sh - f.shy) * (1 - Math.exp(-3 * dt));
  // breath: quick and shallow at the height of it, deep for a while after
  const puff = clamp((f.shock - 0.4) * 2),
    br = Math.sin(f.t * (v > SCARED ? 9.5 : 6.2)) * 0.022 * puff + Math.sin(f.t * 47) * 0.004 * clamp((v - 0.6) * 3);
  const bend = f.hunch + f.jolt * 0.22 + br;
  if (Math.abs(bend) > 0.002) worldTurn(B.spine, q1.setFromAxisAngle(left, bend));
  if (Math.abs(f.shy) > 0.004) worldTurn(B.spine, q1.setFromAxisAngle(fwd, f.shy)); // leaning off to the other side
  if (f.tuck > 0.004) worldTurn(B.neck, q1.setFromAxisAngle(left, f.tuck));
  if (v > 0.2 && p.level === 0) {
    // the eyes go first
    const e = Math.sin(f.t * 2.3 + f.r * 9) + Math.sin(f.t * 5.1);
    const y = (e > 0.9 ? 0.3 : e < -0.9 ? -0.3 : 0) * clamp(v * 2);
    f.dart = (f.dart || 0) + (y - (f.dart || 0)) * (1 - Math.exp(-30 * dt));
    for (const n of ['Bip01_LEye', 'Bip01_REye']) {
      const o = p.bn[n];
      if (!o) continue;
      o.userData.q ||= o.quaternion.clone();
      o.quaternion.copy(o.userData.q);
      o.updateWorldMatrix(false, true);
      worldTurn(o, q1.setFromAxisAngle(UP, f.dart));
    }
  }
  jaw(p, f, left, dt);
  arms(p, f, want, left, fwd, dt);
  for (const [o, , x] of f.keep) x.copy(o.quaternion);
  f.kept = true;
}
function jaw(p, f, left, dt) {
  const j = p.bn.Bip01_MJaw;
  if (!j || p.level > 1) return;
  const to = f.say > 0 ? (f.said === 'gasp' ? 0.24 : 0.1 + 0.2 * Math.abs(Math.sin(f.t * 11) * Math.sin(f.t * 4.3))) : f.v > TERROR ? 0.07 : 0;
  f.mouth = (f.mouth || 0) + (to - (f.mouth || 0)) * (1 - Math.exp(-18 * dt));
  if (f.mouth < 0.004) {
    if (f.jaw) j.quaternion.copy(f.jaw);
    f.jaw = null;
    return;
  }
  f.jaw ||= j.quaternion.clone();
  j.quaternion.copy(f.jaw);
  j.updateWorldMatrix(false, true);
  a.setFromMatrixPosition(p.bn.Bip01_LEye.matrixWorld).sub(b.setFromMatrixPosition(p.bn.Bip01_REye.matrixWorld)).normalize();
  worldTurn(j, q1.setFromAxisAngle(a, f.mouth));
}
function arms(p, f, want, left, fwd, dt) {
  const B = p.b,
    held = p.state === 'calm' && p.holdW > 0.4 && p.hold ? p.hold.s : '',
    snap = f.jolt > 0.25;
  if (want && want !== f.was) f.was = want;
  chest.setFromMatrixPosition(B.chest.matrixWorld);
  head.setFromMatrixPosition(B.head.matrixWorld);
  for (const s of 'LR') {
    const m = s === 'L' ? 1 : -1,
      lead = s === f.s,
      on = want && want !== 'duck' && s !== held && place(p, f, want, s, m, lead, left, fwd),
      w = (f.w[s] = clamp(f.w[s] + (on ? dt * (snap ? 6 : 2.4) : -dt * (p.state === 'calm' ? 1.9 : 6))));
    if (w < 0.005) continue;
    const L = f.at[s];
    if (on) {
      // where the hand should be, kept in the body's own directions so that it turns and sways with them
      a.sub(chest);
      c.set(a.dot(left), a.y, a.dot(fwd));
      if (w < 0.05) L.copy(c);
      else L.lerp(c, 1 - Math.exp(-(snap ? 18 : 6) * dt));
      f['q' + s] ||= Q();
      (w < 0.05 ? f['q' + s].copy(hq) : f['q' + s].slerp(hq, 1 - Math.exp(-7 * dt)));
      f['h' + s] = (f['h' + s] || V()).lerp(hint, w < 0.05 ? 1 : 1 - Math.exp(-7 * dt));
      f.curl = want === 'clutch' || want === 'hold' ? 0.7 : want === 'hands' ? 0.12 : 0.35;
    }
    const tr = clamp((f.v - 0.55) * 2) * 0.006;
    b.copy(chest).addScaledVector(left, L.x + Math.sin(f.t * 41 + m) * tr).addScaledVector(fwd, L.z + Math.sin(f.t * 37) * tr);
    b.y += L.y + Math.sin(f.t * 33 + m) * tr;
    // the hand's turn is kept the same way
    q1.setFromAxisAngle(UP, p.yaw).multiply(f['q' + s]);
    hint.copy(f['h' + s]);
    c.copy(left).multiplyScalar(hint.x).addScaledVector(UP, hint.y).addScaledVector(fwd, hint.z);
    reach(p, s, b, ease(w) * 0.97, q1, f.curl, f.curl * 0.7, c);
  }
}
// a = where the wrist goes; hq = how the hand is turned (fingers, palm); hint = where the elbow points. False: leave that arm alone.
// hq and hint are in the body's own directions: x to their left, y up, z ahead
function turnHand(fx, fy, fz, nx, ny, nz) {
  F.set(fx, fy, fz).normalize();
  N.set(nx, ny, nz);
  N.addScaledVector(F, -N.dot(F)).normalize();
  hq.setFromRotationMatrix(m4.makeBasis(F, N, c.crossVectors(F, N)));
}
function put(o, left, fwd, x, y, z) {
  a.copy(o).addScaledVector(left, x).addScaledVector(fwd, z);
  a.y += y;
}
function place(p, f, want, s, m, lead, left, fwd) {
  hint.set(0.6 * m, -0.85, -0.1);
  if (want === 'hands') {
    // palms out: stay back, no trouble
    put(chest, left, fwd, 0.2 * m, (p.sit ? -0.07 : 0.03) + (lead ? 0.05 : 0) + (f.r - 0.5) * 0.08, 0.36 + (lead ? 0.05 : 0));
    turnHand(-0.12 * m, 1, 0.25, 0, -0.2, 1);
    hint.set(0.75 * m, -0.7, -0.1);
    return true;
  }
  if (want === 'cover') {
    // both hands over the back of the head, elbows shut in front of the face
    put(head, left, fwd, 0.075 * m, 0.13, 0.0 + (lead ? 0.02 : -0.02));
    turnHand(-0.55 * m, 0.25, -0.8, -0.1 * m, -0.9, -0.4);
    hint.set(0.5 * m, -0.25, 0.8);
    return true;
  }
  if (want === 'shield') {
    // one forearm up in front of the face, the other across the body
    if (lead) {
      put(head, left, fwd, 0, 0, 0.24);
      turnHand(-0.7 * m, 0.7, 0.05, 0.1 * m, 0.1, 1);
      hint.set(0.85 * m, -0.5, 0.35);
    } else {
      put(chest, left, fwd, -0.04 * m, -0.1, 0.27);
      turnHand(-0.95 * m, 0.3, 0.1, 0, 0.1, -1);
    }
    return true;
  }
  if (want === 'mouth') {
    if (lead) {
      put(head, left, fwd, 0.065 * m, -0.115, 0.13);
      turnHand(-0.75 * m, 0.65, 0.05, -0.15 * m, 0.1, -1);
      hint.set(0.35 * m, -1, 0.1);
      return true;
    }
    put(chest, left, fwd, -0.07 * m, -0.13, 0.24);
    turnHand(-0.95 * m, 0.2, 0.1, 0, 0.1, -1);
    return true;
  }
  if (want === 'hold') {
    // an arm round whoever is with them, the other hand on their arm
    const q = f.mate;
    if (!q || q.gone || !q.b) return false;
    b.setFromMatrixPosition(q.b.chest.matrixWorld);
    c.copy(b).sub(chest);
    const x = c.dot(left) * m;
    b.y += 0.02;
    if (x > 0) {
      // the near arm goes behind their back
      a.copy(b).addScaledVector(fwd, -0.17);
      a.addScaledVector(left, 0.05 * m);
      turnHand(0.95 * m, 0, 0.3, 0, 0, 1);
      hint.set(0.3 * m, -0.7, -0.6);
    } else {
      put(chest, left, fwd, -0.13 * m, -0.09, 0.28);
      turnHand(-0.95 * m, 0.25, 0.15, 0, 0, -1);
    }
    return true;
  }
  if (want === 'clutch' || want === 'hug') {
    const at = p.carry?.at,
      n = p.carry?.n;
    if (at === 'lap') {
      put(chest, left, fwd, 0.1 * m, -0.24 + (n === 'tote' ? -0.08 : 0), 0.3);
      turnHand(-0.9 * m, 0.1, 0.3, 0, -0.3, -1);
    } else if (at === 'side' || at === 'back') {
      // a hand on the strap
      const t = at === 'side' ? (p.carry.s === 'L' ? 1 : -1) : m;
      if (at === 'side' ? m !== t : !lead) return false;
      put(chest, left, fwd, 0.13 * t, 0.0, 0.17);
      turnHand(-0.5 * m, 0.85, 0, -0.2 * m, 0, -1);
    } else if (lead) {
      // arms folded in, holding on to themselves
      put(chest, left, fwd, -0.07 * m, -0.12, 0.25);
      turnHand(-0.95 * m, 0.25, -0.1, 0, 0, -1);
    } else {
      put(chest, left, fwd, -0.03 * m, -0.18, 0.21);
      turnHand(-0.95 * m, 0.1, -0.1, 0, 0, -1);
    }
    return true;
  }
  return false;
}
