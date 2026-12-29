import * as THREE from 'three';
import { Person, RIDERS, clamp, curl, ease, gait, turn, worldTurn } from './people.js';
import { props } from './manic-props.js';
import LINES from './rants.json';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  R = (a, b = 0) => b + Math.random() * (a - b),
  pick = (a) => a[(Math.random() * a.length) | 0],
  mix = (a) => [...a].sort(() => Math.random() - 0.5);

// The riders who shout at the world. They have been living rough, they have a lot to say, and very little of it is about
// the player. Nobody else on the train ever starts a fight. Each one lives in the state 'manic', working through routines from rants.json: a routine is a generator that
// moves the body, while the lines of the rant play on top of it. Some eventually turn on the player and go into the
// director's usual erratic > fixated > approach > fight chain; hitting one skips straight to the fight.
//
// Knobs for the crowd system: director.manicRate (0 to 1), or director.spawn(place, { manic: true }).
const LOOK = {
  prophet: { voice: 0, kit: ['sack', 'sign'], name: 'He' },
  maestro: { voice: 2, kit: ['case'], hold: 'baton', name: 'He' },
  dispatcher: { voice: 0, kit: ['sack', 'bag'], name: 'He' },
  king: { voice: 1, kit: ['bag'], name: 'He' },
  manager: { voice: 3, kit: ['case', 'bag'], hold: 'phone', fem: true, name: 'She' },
  birdlady: { voice: 4, kit: ['cart'], fem: true, name: 'She' },
};
const VOL = { m: 0.75, t: 0.95, y: 1.3, l: 1.1, s: 0.85 };
// clips that suit each way of talking, on foot and seated
const BODY = {
  m: ['m_idle_nervous_03', 'm_idle_scratch_head_01', 'm_gestic_talk_nervous_01', 'm_idle_drunk_02'],
  t: ['m_gestic_talk_excited_01', 'm_drunk_gestic_02', 'm_gestic_talk_nervous_01', 'm_drunk_gestic_01'],
  y: ['m_gestic_talk_angry_01', 'm_gestic_talk_angry_02', 'm_gestic_talk_excited_01', 'm_idle_angry_01'],
  l: ['m_gestic_laugh_extreme'],
  s: ['m_gestic_talk_sad_01'],
};
const SEAT = {
  m: ['m_sit_chair_idle_nervous_01', 'm_sit_chair_idle_scratch_head'],
  t: ['m_sit_chair_gestic_shrug_01', 'm_sit_chair_idle_nervous_01'],
  y: ['m_sit_chair_idle_nervous_01', 'm_sit_chair_idle_cough'],
  l: ['m_sit_chair_idle_cough'],
  s: ['m_sit_chair_idle_nervous_01'],
};

export class Manic {
  constructor(dir) {
    this.dir = dir;
    this.rate = 0.7;
    this.pool = mix(RIDERS).map((n) => ['rider_' + n, LOOK[n].voice, n]);
    this.seen = 0;
    this.at = -1;
    this.fx = -99;
  }
  get all() {
    return this.dir.people.filter((p) => p.manic);
  }
  // the ones on their feet, or able to be
  get up() {
    return this.all.filter((p) => !p.leaving && p.state !== 'down' && p.state !== 'beaten');
  }
  // the ones making enough noise to be looked at
  get loud() {
    return this.all.filter(
      (p) => p.state === 'manic' && !p.leaving && (p.manic.line ? p.manic.line.mode !== 'm' : p.manic.heat > 0.75),
    );
  }
  // ---- when one gets on
  due(place) {
    if (this.rate <= 0) return false;
    const s = this.dir.stage;
    if (this.at !== s) {
      // one decision for each stop: always somebody from the second one on, and more of them the longer you ride
      this.at = s;
      this.want = s >= 2 || Math.random() < 0.3 + this.rate * 0.7;
      this.cap = (s < 2 ? 1 : s < 5 ? 2 : 3) + (this.rate > 0.75 && Math.random() < this.rate * 0.6 ? 1 : 0);
    }
    return this.want && this.up.length < Math.min(this.cap, 3);
  }
  spawn(place) {
    const c = this.pool.shift(),
      D = this.dir;
    if (!c) return null;
    const p = new Person(c[0], c[1]),
      L = LOOK[c[2]];
    p.fem = !!L.fem;
    p.cast = c;
    p.dir = D;
    p.state = 'manic';
    p.idle = 'm_idle_nervous_03';
    const gentle = Math.random() < 0.2; // harmless, unless you give them a reason
    p.manic = {
      who: c[2],
      L,
      S: LINES[c[2]],
      deck: [],
      heat: 0.2,
      ire: 0,
      gentle,
      fuse: this.fuse() * (gentle ? 5 : 1),
      stare: 0,
      stops: 0,
      hold: [],
      kit: null,
      env: 0,
      id: ++this.seen,
    };
    D.scene.add(p.root);
    D.people.push(p);
    this.stats(p);
    this.home(p);
    const bye = p.dispose;
    p.dispose = (scene) => {
      this.hush(p);
      this.letGo(p);
      p.manic.kit?.remove();
      p.root.position.y = 0;
      const j = p.bn.Bip01_MJaw;
      if (p.manic.jaw) j.quaternion.copy(p.manic.jaw);
      bye.call(p, scene);
    };
    p.manic.kit = props(p, D.scene, D.car);
    if (place) {
      D.settle(p);
      p.manic.kit.park(true);
    }
    return p;
  }
  fuse() {
    return -Math.log(1 - Math.random() * 0.999);
  }
  stats(p) {
    const s = this.dir.stage;
    p.power = 1 + s * 0.13;
    p.hp = p.max = 42 + s * 6;
    p.style = pick(['wild', 'wild', 'shover', 'kicker', 'boxer']);
    p.anger = 0;
  }
  // a seat with an empty one beside it for their things
  home(p) {
    const M = p.manic,
      sleeper = !M.L.kit.includes('cart') && M.S.rants.some((r) => r.act === 'sleep'),
      free = this.dir.car.seats.filter((s) => s.free && Math.abs(Math.sin(s.yaw)) > 0.9),
      pair = mix(free)
        .map((s) => [
          s,
          free.find((q) => q !== s && q.side === s.side && Math.abs(q.z - s.z) < 0.5),
          sleeper && this.bed(s, (q) => q.free),
        ])
        .filter((q) => q[1])
        .sort((a, b) => !!b[2] - !!a[2])[0];
    if (pair) {
      p.seat = pair[0];
      M.spot = pair[1];
      p.seat.free = M.spot.free = false;
      M.hold.push(M.spot);
    } else {
      const f = free[0];
      p.seat = f || null;
      if (f) f.free = false;
      else {
        const z = pick(this.dir.car.doorZ),
          s = pick([-1, 1]);
        p.stand = { x: s * (this.dir.car.H - 0.45), z: z + R(0.4, -0.4) };
      }
    }
  }
  // four usable seats in a row, this one among them
  bed(seat, ok) {
    if (!seat) return null;
    const row = this.dir.car.seats
      .filter((s) => s.side === seat.side && Math.abs(s.yaw - seat.yaw) < 0.1)
      .sort((a, b) => a.z - b.z);
    for (let i = 0; i + 3 < row.length; i++) {
      const q = row.slice(i, i + 4);
      if (q.includes(seat) && q.every(ok) && q[3].z - q[0].z < 1.5) return q;
    }
    return null;
  }
  letGo(p) {
    for (const s of p.manic.hold) s.free = true;
    p.manic.hold = [];
  }
  station(side) {
    for (const p of this.all) {
      if (p.state !== 'manic' || p.boarding || p.leaving) continue;
      const M = p.manic;
      M.stops++;
      this.stats(p);
      if (M.stops > 1 && Math.random() < (M.stops > 5 ? 0.7 : 0.35) && !M.asleep) {
        this.drop(p, 'leave');
        p.state = 'manic';
        setTimeout(() => {
          if (p.gone || p.state !== 'manic') return;
          this.say(p, `rou:${M.who}:${(Math.random() * 2) | 0}`, 's', M.S.ou[0]);
          this.dir.leave(p, side, 'm_walk_neutral', 1.05);
        }, 900);
        p.leaving = true;
      }
    }
  }
  // ---- voice
  hush(p) {
    const M = p.manic;
    M.line = M.script = null;
    if (M.src) {
      M.out.gain.setTargetAtTime(0, M.src.context.currentTime, 0.03);
      try {
        M.src.stop(M.src.context.currentTime + 0.15);
      } catch {}
      M.src = null;
    }
  }
  say(p, key, mode, text) {
    const M = p.manic,
      A = this.dir.audio,
      rate = R(1.04, 0.97),
      line = (M.line = { mode, text, t: 0, dur: 0.5 + text.length * 0.055 }),
      b = A.c && A.buf(key);
    const show = () => {
      const q = this.dir.seenFrom;
      if (q && q.distanceTo(p.pos) < (mode === 'm' ? 3.5 : 9)) this.dir.hooks.rant?.(text, line.dur);
    };
    if (!b?.then) return show();
    b.then((buf) => {
      if (!buf || p.gone || M.line !== line) return;
      const C = A.c,
        s = C.createBufferSource(),
        head = p.headPos(V());
      M.out = A.at(head, (VOL[mode] ?? 1) * 1.5);
      s.buffer = buf;
      s.playbackRate.value = rate;
      s.connect(M.out);
      s.start();
      M.src = s;
      line.t = 0;
      line.dur = buf.duration / rate;
      line.rate = rate;
      line.env = loudness(buf);
      show();
    });
  }
  // the director's own barks, in this rider's voice
  bark(p, k, v) {
    const M = p.manic,
      S = M.S;
    if (k === 'mu') {
      const all = S.rants.flatMap((r, i) => r.lines.map((l, j) => [l, `r:${M.who}:${i}:${j}`])).filter(([l]) => l[0] === 'y');
      const [l, key] = pick(all);
      if (!M.line) this.say(p, key, 'y', l[1]);
      return;
    }
    const i = (Math.random() * S[k].length) | 0;
    this.hush(p);
    this.say(p, `r${k}:${M.who}:${i}`, k === 'ou' ? 's' : 'y', S[k][i]);
  }
  // ---- how they turn on the player, or do not
  temper(p, dt, P, d, inStation) {
    const M = p.manic,
      f = P.forward(),
      stare = d < 8 && (f.x * (p.pos.x - P.p.x) + f.z * (p.pos.z - P.p.z)) / (d || 1) > 0.97;
    M.stare = clamp(M.stare + (stare ? dt : -dt * 1.5), 0, 8);
    let h = P.seat ? 0.0005 : 0.0019; // chance each second that they settle on you for no reason at all
    h += clamp((M.stare - 2.5) / 4) * (P.seat ? 0.003 : 0.011); // being watched
    if (M.blocked) h += 0.035; // being stood in front of
    M.ire += h * dt;
    if (M.asleep || inStation || this.dir.over || this.dir.t < 12 || p.sit) return false;
    if (M.ire < M.fuse || this.dir.hot.length >= Math.min(4, 1 + Math.floor(this.dir.stage / 2))) return false;
    this.turn(p, P);
    return true;
  }
  // somebody who might turn on you now, if there is anybody
  ready(P) {
    const l = this.up.filter((p) => p.state === 'manic' && !p.boarding && !p.manic.asleep && !p.manic.gentle && this.dir.t > (p.manic.calmTill || 0) && Math.abs(p.pos.z - P.p.z) > 1.6);
    return l.length ? pick(l) : null;
  }
  // nobody aboard who would: one may come through from the next car, where the doors between cars are not locked
  fetch() {
    const D = this.dir,
      { L } = D.car;
    if (this.rate <= 0 || !D.visitors.through || D.crowd?.dwell || this.up.length >= 2 || this.up.some((p) => p.boarding || !p.manic.gentle)) return null;
    const p = this.spawn(false);
    if (!p) return null;
    const z0 = this.all.length % 2 ? 1 : -1,
      e = p.seat ? D.seatFront(p.seat) : p.stand,
      x = (Math.sign(e.x) || 1) * 0.3;
    p.pos.set(0, 0, z0 * (L / 2 + 1.7));
    p.yaw = z0 > 0 ? Math.PI : 0;
    p.boarding = true;
    p.walk([{ x: 0, z: z0 * (L / 2 + 0.3) }, { x: 0, z: z0 * (L / 2 - 1.2) }, { x, z: e.z }, e], 1.05, 'm_walk_neutral', () => {
      p.boarding = false;
      D.sitDown(p);
    });
    return p;
  }
  turn(p, P) {
    this.stats(p);
    this.dir.go(p, 'erratic');
    this.dir.wave++;
    p.twitch = 1;
    p.anger = P.seat ? 0.6 : 1.4;
    p.dur = R(10, 7);
    p.nextAct = 0;
    p.rolled = false;
    p.ignored = 0;
  }
  // out of the routine, whatever they were in the middle of
  drop(p, to) {
    const M = p.manic;
    this.hush(p);
    M.g = null;
    M.asleep = M.blocked = false;
    M.grip = 0;
    M.kit?.show(null);
    if (p.seat && to !== 'leave') {
      p.seat.free = true;
      p.seat = null;
    }
    if (to !== 'leave') this.letGo(p);
    p.sit = false;
    p.slide = null;
    p.stopWalk();
    p.lean = 0;
    p.fall = p.fallTo = 0;
    p.root.position.y = 0;
    p.arm.L = p.arm.R = 0;
    if (Math.abs(p.pos.x) > this.dir.car.H - 0.6) p.pos.x = Math.sign(p.pos.x) * (this.dir.car.H - 0.62);
    if (to === 'fight') this.dir.hooks.msg?.(`${M.L.name} was not even talking to you`);
  }
  // lost interest in the player: back to the usual programme
  back(p) {
    const M = p.manic;
    p.stopWalk();
    p.state = 'manic';
    M.ire = 0;
    M.fuse = 0.4 + this.fuse() * 2;
    M.calmTill = this.dir.t + 20;
    this.home(p);
    M.g = null;
    M.heat = 0.5;
  }
  // ---- every frame
  update(p, dt, P, eye, inStation) {
    const M = p.manic;
    this.dir.seenFrom = P.p;
    p.look = null;
    if (p.leaving || p.boarding) return;
    p.arm.L = p.arm.R = 0;
    p.leg = 0;
    M.P = P;
    M.eye = eye;
    M.inStation = inStation;
    const d = Math.hypot(P.p.x - p.pos.x, P.p.z - p.pos.z);
    M.blocked = false;
    // the script: one line after another, with a breath between
    if (M.script && !M.line) {
      M.gap -= dt;
      if (M.gap < 0) {
        const s = M.script,
          l = s.lines[s.i];
        if (l) {
          this.say(p, `r:${M.who}:${s.n}:${s.i}`, l[0], l[1]);
          M.fresh = true;
          s.i++;
          const next = s.lines[s.i]?.[0];
          M.gap = l[0] === 'y' && next === 'y' ? R(0.35, 0.05) : R(0.9, 0.3);
        } else M.script = null;
      }
    }
    const goal = M.line ? ({ m: 0.25, t: 0.5, y: 1, l: 0.85, s: 0.3 }[M.line.mode] ?? 0.5) : 0.15;
    M.heat += (goal - M.heat) * (1 - Math.exp(-(goal > M.heat ? 5 : 0.7) * dt));
    p.twitch = 0.25 + M.heat * 0.35;
    M.g ||= this.life(p);
    M.g.next(dt);
    if (M.g) this.temper(p, dt, P, d, inStation);
  }
  // after the bodies have moved: mouths, hands and belongings
  tick(dt) {
    for (const p of this.all) {
      const M = p.manic;
      if (M.line) {
        const l = M.line;
        l.t += dt;
        const e = l.env ? l.env[(l.t * l.rate * 50) | 0] || 0 : Math.abs(Math.sin(l.t * 13)) * 0.7;
        M.env += (e - M.env) * (1 - Math.exp(-28 * dt));
        if (l.t > l.dur) {
          M.line = null;
          M.src = null;
        }
      } else M.env *= Math.exp(-14 * dt);
      if (M.grip) curl(p.bn, M.grip);
      const j = p.bn.Bip01_MJaw;
      if (j) {
        M.jaw ||= j.quaternion.clone();
        j.quaternion.copy(M.jaw);
        if (M.env > 0.03) {
          const wide = { y: 0.42, l: 0.38, t: 0.22, s: 0.2, m: 0.12 }[M.line?.mode] ?? 0.2;
          a1.setFromMatrixPosition(p.bn.Bip01_LEye.matrixWorld);
          a2.setFromMatrixPosition(p.bn.Bip01_REye.matrixWorld);
          a1.sub(a2).normalize();
          j.parent.updateWorldMatrix(true, false);
          worldTurn(j, q1.setFromAxisAngle(a1, M.env * wide));
        }
      }
      M.kit?.tick(dt);
    }
  }
  // ---- passengers near one: a glance, a study of the floor, and sooner or later a different seat
  witness(p, n, d, dt) {
    const D = this.dir;
    p.gl = (p.gl ?? R(1.5)) - dt;
    if (p.gl < 0) {
      p.peek = !p.peek && d < 9;
      p.gl = p.peek ? R(1.7, 0.6) : R(6, 2);
      p.away = pick([-1, 1]);
    }
    p.lk ||= V();
    if (p.peek) p.look = n.headPos(p.lk);
    else if (d < 3.2 && !p.solo?.strip) {
      // somewhere else to look: down, and off to the side they are not on
      const s = Math.sign(p.pos.z - n.pos.z) || 1;
      p.look = p.lk.set(p.pos.x * 0.2, 0.75, p.pos.z + s * 1.6);
    } else p.look = null;
    p.lean *= 0.95;
    p.nerve = d < 2.6 ? (p.nerve || 0) + dt : Math.max(0, (p.nerve || 0) - dt * 0.3);
    if (p.path.length || p.slide || D.over) return;
    if (p.nerve > (p.sit ? 6 : 1.2) * (p.grit ||= R(2.2, 0.7))) {
      p.nerve = 0;
      p.grit = R(3, 1.2);
      const s = Math.sign(p.pos.z - n.pos.z) || pick([-1, 1]),
        L = D.car.L / 2 - 0.6;
      if (this.dir.t - this.fx > 9 && Math.random() < 0.5) {
        this.fx = this.dir.t;
        const w = pick(n.manic.L.fem ? [0, 1, 3, 4, 5, 6, 7] : [0, 1, 2, 4, 5, 6, 7]);
        D.audio.speak(`cx:0:${w}`, p.pos, 0.8);
      }
      if (p.sit) {
        const q = D.car.seats
          .filter((q) => q.free && (q.z - n.pos.z) * s > 3 && Math.abs(q.z - n.pos.z) < 9)
          .sort((a, b) => Math.abs(a.z - p.pos.z) - Math.abs(b.z - p.pos.z))[0];
        if (!q) return;
        p.seat.free = true;
        p.seat = q;
        q.free = false;
        p.sit = false;
        p.look = null;
        const f = D.seatFront(q);
        p.walk([{ x: p.pos.x * 0.45, z: p.pos.z }, { x: 0.22 * q.side, z: f.z }, f], 1.35, 'm_walk_fast_01', () => D.sitDown(p));
      } else if (D.people.length < 16) {
        // in a packed car there is nowhere to go, and crowd.js leans people away instead
        const z = clamp(p.pos.z + s * R(4, 2.4), -L, L);
        if (Math.abs(z - p.pos.z) > 0.6)
          p.walk([{ x: p.pos.x * 0.8, z }], 1.4, 'm_walk_fast_01', () => {
            D.crowd?.settle(p);
            p.play('m_idle_nervous_02');
          });
      }
    } else if (!p.sit && p.cur !== 'm_idle_nervous_02' && d < 5) p.play('m_idle_nervous_02');
  }

  // ==== routines
  *life(p) {
    const M = p.manic;
    p.play(p.sit ? 'm_sit_chair_idle_nervous_01' : 'm_idle_nervous_03');
    yield* this.wait(M.stops ? R(3, 1) : R(4.5, 1.2));
    for (;;) {
      if (!M.deck.length) {
        M.deck = mix(M.S.rants.map((r, n) => ({ ...r, n })));
        if (M.last === M.deck[0].n) M.deck.push(M.deck.shift());
        // nobody opens by falling asleep twice in a row, and some do open asleep
        if (!M.last && Math.random() < 0.6) M.deck.sort((a, b) => (a.act === 'sleep') - (b.act === 'sleep'));
      }
      const r = M.deck.shift();
      M.last = r.n;
      yield* this[r.act](p, r);
      M.kit.show(null);
      M.grip = 0;
      yield* this.lull(p);
    }
  }
  start(p, r) {
    Object.assign(p.manic, { script: { lines: r.lines, n: r.n, i: 0 }, gap: 0.2, fresh: false });
  }
  *wait(t) {
    while (t > 0) t -= yield;
  }
  // body language for the line being spoken
  mood(p, set = p.sit ? SEAT : BODY) {
    const M = p.manic;
    if (!M.fresh || !M.line) return false;
    M.fresh = false;
    const m = M.line.mode;
    p.play(pick(set[m] || BODY[m]), { fade: 0.35, speed: { m: 0.95, t: 1.1, y: 1.4, l: 1.15, s: 0.8 }[m] });
    M.arms = m === 'y' ? pick(p.sit ? ['fist', 'point', 'head'] : ['sky', 'point', 'fist', 'head', '']) : m === 's' ? 'face' : '';
    M.armK = 0;
    return true;
  }
  // hands: thrown up, jabbing, shaking a fist, clutching the head, covering the face
  hands(p, dt, aim) {
    const M = p.manic,
      a = M.arms,
      t = this.dir.t;
    M.armK = clamp((M.armK || 0) + (a && M.line ? dt * 3.5 : -dt * 3));
    if (!M.armK) return;
    const k = ease(M.armK),
      y = p.sit ? -0.42 : 0,
      shake = Math.sin(t * 17 + p.id) * 0.05 * M.heat;
    const put = (s, f, r, h, w) => {
      this.local(p, s, f, r, h + y);
      p.arm[s] = k * w;
    };
    if (a === 'sky') {
      put('L', 0.22, 0.34, 1.98 + shake, 0.9);
      put('R', 0.22, 0.34, 1.98 - shake, 0.9);
    } else if (a === 'fist') put('R', 0.36 + shake, 0.24, 1.72 + shake * 1.6, 0.95);
    else if (a === 'point') {
      const j = Math.max(0, Math.sin(t * 9 + p.id)) * 0.16;
      if (aim) {
        p.armT.R.copy(aim)
          .sub(a1.set(p.pos.x, 1.45 + y, p.pos.z))
          .setLength(0.5 + j)
          .add(a1);
        p.arm.R = k * 0.92;
      } else put('R', 0.5 + j, 0.12, 1.5, 0.92);
    } else if (a === 'head' || a === 'face') {
      const h = p.headPos(a2),
        up = a === 'head' ? 0.08 : -0.02,
        out = a === 'head' ? 0.13 : 0.07,
        fw = a === 'head' ? 0.03 : 0.15;
      for (const [s, g] of [
        ['L', 1],
        ['R', -1],
      ]) {
        p.armT[s].set(
          h.x + Math.cos(p.yaw) * out * g + Math.sin(p.yaw) * fw,
          h.y + up,
          h.z - Math.sin(p.yaw) * out * g + Math.cos(p.yaw) * fw,
        );
        p.arm[s] = k * 0.95;
      }
      p.lean = a === 'face' ? 0.3 * k : 0.12 * Math.sin(t * 6) * k;
    }
  }
  local(p, s, f, r, y) {
    const sg = s === 'L' ? 1 : -1;
    return p.armT[s].set(
      p.pos.x + Math.sin(p.yaw) * f + Math.cos(p.yaw) * r * sg,
      p.pos.y + y,
      p.pos.z + Math.cos(p.yaw) * f - Math.sin(p.yaw) * r * sg,
    );
  }
  // keep performing the rant on the spot. each(dt) can move them about
  *perform(p, each) {
    const M = p.manic;
    while (M.script || M.line) {
      const dt = yield;
      p.lean *= Math.exp(-5 * dt);
      this.mood(p);
      this.hands(p, dt, M.aim);
      each?.(dt);
    }
    M.arms = '';
    M.aim = null;
    p.lean = 0;
  }
  *rise(p) {
    if (!p.sit) return;
    const f = p.seat ? this.dir.seatFront(p.seat) : p.pos,
      x0 = p.pos.x,
      z0 = p.pos.z;
    p.sit = false;
    p.slide = null;
    p.play('m_idle_nervous_03', { fade: 0.45 });
    for (let t = 0; t < 1;) {
      t = Math.min(1, t + (yield) * 2.2);
      p.pos.x = x0 + (f.x - x0) * ease(t);
      p.pos.z = z0 + (f.z - z0) * ease(t);
      p.lean = 0.35 * Math.sin(t * Math.PI);
    }
    p.lean = 0;
  }
  *rest(p) {
    if (p.sit) return;
    if (!p.seat) {
      p.play('m_idle_nervous_03');
      return;
    }
    const f = this.dir.seatFront(p.seat);
    yield* this.go(p, f.x, f.z, 0.95, 'm_walk_neutral');
    this.dir.sitDown(p);
    yield* this.wait(0.8);
  }
  // between rants: sit and pick at things, or stand and sway
  *lull(p) {
    const M = p.manic;
    if (Math.random() < 0.55) yield* this.rest(p);
    let t = R(8, 3.5);
    p.play(
      p.sit
        ? pick(['m_sit_chair_idle_nervous_01', 'm_sit_chair_idle_scratch_head', 'm_sit_chair_idle_cough'])
        : pick(['m_idle_drunk_02', 'm_idle_nervous_03', 'm_idle_cough_01', 'm_idle_scratch_head_01']),
    );
    while (t > 0) {
      const dt = yield;
      t -= dt;
      p.lean = p.sit ? 0.1 + Math.sin(this.dir.t * 2.6) * 0.1 : 0; // rocking
      M.kit.show(null);
    }
    p.lean = 0;
  }
  // walk somewhere, round poles and people. Ends early if the player will not move
  *go(p, x, z, sp = 1, clip = 'm_walk_neutral', each) {
    const D = this.dir,
      M = p.manic,
      { H, L } = D.car;
    x = clamp(x, -H + 0.5, H - 0.5);
    z = clamp(z, -L / 2 + 0.6, L / 2 - 0.6);
    let slow = 0,
      jam = 0;
    for (let t = 0; t < 16;) {
      const dt = yield;
      t += dt;
      const far = Math.abs(z - p.pos.z),
        tx = far > 0.9 ? clamp(p.pos.x, -0.3, 0.3) : x;
      let dx = tx - p.pos.x,
        dz = z - p.pos.z,
        d = Math.hypot(dx, dz);
      if (far < 0.9 && d < 0.1) return true;
      if (far > 0.9 && Math.abs(dx) > 0.35) dz *= 0.3; // out of the seats before going along the car
      d = Math.hypot(dx, dz) || 1;
      dx /= d;
      dz /= d;
      const dodge = (qx, qz, r, k) => {
        const ex = p.pos.x - qx,
          ez = p.pos.z - qz,
          e = Math.hypot(ex, ez);
        if (e < r && e > 0.01) {
          dx += (ex / e) * k * (1 - e / r) * 2;
          dz += (ez / e) * k * (1 - e / r);
          if (Math.abs(ex) < 0.06) dx += (qx > 0 ? -1 : 1) * k * 0.5;
        }
        return e;
      };
      for (const o of D.car.poles) dodge(o.x, o.z, 0.5, 1.1);
      for (const q of D.people) if (q !== p && !q.sit && !q.leaving) dodge(q.pos.x, q.pos.z, 0.7, 0.9);
      const P = M.P.p,
        e = M.P.seat ? 9 : dodge(P.x, P.z, 0.95, 1);
      const ahead = (P.x - p.pos.x) * Math.sin(p.yaw) + (P.z - p.pos.z) * Math.cos(p.yaw) > 0;
      if (e < 1.0 && ahead) {
        M.blocked = true;
        jam += dt;
        if (jam > 0.5 && this.dir.t - (M.snap || -99) > 9 && !(M.line?.mode === 'y')) {
          M.snap = this.dir.t;
          const s = M.script;
          this.hush(p);
          M.script = s;
          this.bark(p, 'th');
          M.script = s;
        }
        if (jam > 1.4) return false;
      }
      const n = Math.hypot(dx, dz) || 1,
        v = sp * (e < 0.75 && ahead ? 0.15 : 1),
        bx = p.pos.x,
        bz = p.pos.z;
      p.pos.x += (dx / n) * v * dt;
      p.pos.z += (dz / n) * v * dt;
      D.clampP(p);
      const got = Math.hypot(p.pos.x - bx, p.pos.z - bz) / dt;
      slow = got < sp * 0.12 ? slow + dt : 0;
      if (slow > 1.2) return false;
      p.yaw = turn(p.yaw, Math.atan2(dx, dz), 1 - Math.exp(-9 * dt));
      p.play(clip, { speed: v / gait(clip) });
      each?.(dt);
    }
    return false;
  }
  aisle(p, near = 2.5) {
    // a clear patch of floor with room to perform
    const D = this.dir,
      L = D.car.L / 2 - 1;
    let best = null,
      s = -1;
    for (let i = 0; i < 9; i++) {
      const z = clamp(p.pos.z + R(near, -near), -L, L),
        x = R(0.35, -0.35);
      let c = Math.abs(z - this.dir.car.doorZ.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a))) < 1 ? 1 : 0.6;
      for (const q of [...D.people.filter((q) => q !== p && !q.sit).map((q) => q.pos), ...D.car.poles, p.manic.P.p])
        c = Math.min(c, Math.hypot(q.x - x, q.z - z));
      if (c > s) {
        s = c;
        best = { x, z };
      }
    }
    return best;
  }
  *toAisle(p, near, clip = 'm_walk_fast_01', sp = 1.25) {
    yield* this.rise(p);
    const a = this.aisle(p, near);
    yield* this.go(p, a.x, a.z, sp, clip);
    p.play('m_idle_nervous_03');
  }
  // somebody to address: anyone, the player included, or nobody at all
  crowd(p) {
    const o = this.dir.people.filter((q) => q !== p && !q.leaving && q.pos.distanceTo(p.pos) < 7).map((q) => q.pos);
    if (Math.random() < 0.25) o.push(p.manic.P.p);
    const q = o.length ? pick(o) : { x: R(1, -1), z: p.pos.z + R(4, -4) };
    return V(q.x, 1.35, q.z);
  }
  *preach(p, r) {
    const M = p.manic;
    yield* this.toAisle(p, 3.5);
    this.start(p, r);
    let to = this.crowd(p),
      t = 1.5;
    yield* this.perform(p, (dt) => {
      t -= dt * (0.6 + M.heat);
      if (t < 0) {
        t = R(2.6, 1.2);
        to = this.crowd(p);
      }
      M.aim = to;
      p.look = to;
      p.face(to.x, to.z, 1 - Math.exp(-(3 + M.heat * 5) * dt));
      if (M.heat > 0.7) this.step(p, dt, 0.35);
    });
  }
  // a little restless footwork that stays on clear floor
  step(p, dt, v) {
    const f = Math.sin(this.dir.t * 1.7 + p.id) * v * dt;
    p.pos.x += Math.sin(p.yaw) * f;
    p.pos.z += Math.cos(p.yaw) * f;
    this.dir.clampP(p);
  }
  *ceiling(p, r) {
    const M = p.manic,
      up = V();
    if (Math.random() < 0.7 || !p.sit) yield* this.toAisle(p, 2);
    this.start(p, r);
    let spin = R(0.8, -0.8);
    yield* this.perform(p, (dt) => {
      const m = M.line?.mode;
      if (m === 'y' || m === 't') {
        up.set(p.pos.x + Math.sin(p.yaw) * 0.5, 3.6, p.pos.z + Math.cos(p.yaw) * 0.5);
        p.look = M.aim = up;
        if (M.arms !== 'head' && m === 'y') M.arms = Math.sin(this.dir.t * 0.9 + p.id) > -0.2 ? 'sky' : 'fist';
        p.lean = -0.2 * M.heat;
        if (!p.sit) p.yaw += spin * dt * M.heat;
      }
    });
  }
  *pace(p, r) {
    const M = p.manic,
      L = this.dir.car.L / 2 - 0.9;
    yield* this.rise(p);
    this.start(p, r);
    let s = p.pos.z > 0 ? -1 : 1,
      legs = 0;
    while (legs < 7 && (M.script || M.line || legs < 2)) {
      const wild = M.line?.mode === 'y' || M.heat > 0.6;
      yield* this.go(
        p,
        R(0.3, -0.3),
        s * R(L, L * 0.45),
        wild ? 1.75 : 1.05,
        wild ? 'm_walk_fast_01' : pick(['m_walk_drunk', 'm_walk_fast_01', 'm_walk_funny_01']),
        (dt) => {
          M.fresh = false;
          if (M.line?.mode === 'y') {
            if (!M.arms) M.arms = pick(['fist', 'head', 'sky']);
          } else M.arms = '';
          this.hands(p, dt);
          p.lean = 0.12;
        },
      );
      legs++;
      s = -s;
      // turn on the heel
      const y0 = p.yaw,
        side = pick([-1, 1]);
      for (let t = 0; t < 1;) {
        t = Math.min(1, t + (yield) * 3.2);
        p.yaw = y0 + side * Math.PI * ease(t);
        p.lean = -0.1 * Math.sin(t * Math.PI);
        p.play('m_idle_angry_02', { speed: 1.5, fade: 0.15 });
      }
    }
    M.arms = '';
    yield* this.perform(p);
  }
  *beg(p, r) {
    const M = p.manic;
    yield* this.rise(p);
    M.kit.show('cup');
    M.grip = 0.62;
    const hold = (dt) => {
      const j = Math.sin(this.dir.t * 11) * 0.02;
      this.local(p, 'R', 0.42, 0.16, 1.16 + j);
      p.arm.R = 0.95;
      M.fresh = false;
    };
    const who = mix(this.dir.people.filter((q) => q !== p && !q.manic && !q.leaving && !q.boarding).map((q) => q.pos))
      .slice(0, 2)
      .sort((a, b) => Math.abs(a.z - p.pos.z) - Math.abs(b.z - p.pos.z));
    if (Math.random() < 0.45) who.splice(1, 0, M.P.p);
    this.start(p, r);
    const ask = r.lines.filter((l) => l[0] === 't').length;
    for (const q of who) {
      const s = Math.sign(q.x) || 1;
      yield* this.go(
        p,
        Math.abs(q.x) > 0.5 ? q.x - s * 0.72 : q.x,
        q.z + (Math.abs(q.x) > 0.5 ? 0 : p.pos.z > q.z ? 0.9 : -0.9),
        1,
        'm_walk_slow_01',
        hold,
      );
      p.play('m_idle_drunk_02');
      const at = V(q.x, 1.3, q.z);
      for (let t = 0; t < 2.4 && M.script && M.script.i <= ask;) {
        const dt = yield;
        t += dt;
        p.look = at;
        p.face(at.x, at.z, 1 - Math.exp(-6 * dt));
        p.lean = 0.14;
        hold(dt);
      }
      if (!M.script || M.script.i > ask) break;
    }
    p.lean = 0;
    M.fresh = true;
    const to = this.crowd(p);
    yield* this.perform(p, (dt) => {
      p.look = M.aim = to;
      p.face(to.x, to.z, 1 - Math.exp(-6 * dt));
      this.local(p, 'L', 0.34, 0.2, 1.2);
    });
  }
  *window(p, r) {
    // an argument with the person in the door glass
    const D = this.dir,
      M = p.manic,
      H = D.car.H;
    yield* this.rise(p);
    const z = D.car.doorZ.reduce((a, b) => (Math.abs(b - p.pos.z) < Math.abs(a - p.pos.z) ? b : a)),
      s = p.seat ? p.seat.side : Math.sign(p.pos.x) || 1,
      zz = z + pick([-0.32, 0.32]);
    yield* this.go(p, s * (H - 0.62), zz, 1.1, 'm_walk_fast_01');
    const at = V(s * (H + 0.35), 1.56, p.pos.z);
    this.start(p, r);
    let duck = 0,
      t = 0;
    yield* this.perform(p, (dt) => {
      p.look = at;
      M.aim = at;
      if (M.arms === 'sky' || M.arms === 'head') M.arms = 'point';
      p.face(at.x, at.z, 1 - Math.exp(-8 * dt));
      // ducking from side to side to catch it out
      t -= dt;
      if (t < 0) {
        t = R(1.3, 0.35);
        duck = M.line?.mode === 't' || !M.line ? pick([-1, 0, 1]) * 0.24 : 0;
      }
      M.duck = (M.duck || 0) + (duck - (M.duck || 0)) * (1 - Math.exp(-11 * dt));
      p.leanS = M.duck;
      p.lean = 0.1 + 0.14 * M.heat;
      p.pos.z += (zz + M.duck * 0.7 - p.pos.z) * (1 - Math.exp(-6 * dt));
      if (M.arms === 'point' && M.heat > 0.9 && Math.random() < dt * 1.2) D.audio.thud(0.35, at);
    });
    p.leanS = 0;
  }
  *conduct(p, r) {
    const M = p.manic;
    yield* this.toAisle(p, 2.5, 'm_walk_neutral', 1);
    M.kit.show('baton');
    M.grip = 0.6;
    let beat = 0,
      k = 0;
    const to = p.yaw,
      o = V();
    const wave = (dt) => {
      const h = 0.35 + M.heat * 0.65;
      k = Math.min(1, k + dt * 2);
      beat += dt * (0.75 + M.heat * 0.85);
      const b = beat % 4,
        i = b | 0,
        u = ease(b - i);
      // down, in, out, up: the four-beat pattern, both hands
      const X = [0, -0.12, 0.3, 0.06, 0],
        Y = [0.34, -0.2, -0.08, -0.04, 0.34],
        x = X[i] + (X[i + 1] - X[i]) * u,
        y = Y[i] + (Y[i + 1] - Y[i]) * u + Math.sin(u * Math.PI) * 0.07;
      this.local(p, 'R', 0.42, 0.2 + x * h, 1.38 + y * h);
      this.local(p, 'L', 0.4, 0.22 + x * h * 0.9, 1.36 + y * h * (i % 2 ? 0.9 : 0.6));
      p.arm.R = p.arm.L = k;
      p.lean = 0.05 + 0.1 * Math.sin(beat * Math.PI * 0.5) * h;
      p.yaw = to + Math.sin(beat * 0.45) * 0.7 * h;
      p.look = o.set(p.pos.x + Math.sin(p.yaw) * 2, 1.2 + Math.sin(beat * 0.8) * 0.7, p.pos.z + Math.cos(p.yaw) * 2);
      p.play(M.heat > 0.7 ? 'm_idle_angry_02' : 'm_idle_neutral_04', { speed: 1 + M.heat * 0.5, fade: 0.5 });
      M.fresh = false;
    };
    for (let t = 0; t < 4;) {
      const dt = yield;
      t += dt;
      wave(dt);
    }
    this.start(p, r);
    while (M.script || M.line) wave(yield);
    M.heat = 1;
    for (let t = 0; t < 3;) {
      const dt = yield;
      t += dt;
      wave(dt);
      M.heat = Math.max(0.3, 1 - t * 0.2);
    }
    // cut off, hold, bow
    for (let t = 0; t < 2.4;) {
      const dt = yield;
      t += dt;
      const b = clamp((t - 0.9) * 1.6) * clamp((2.4 - t) * 3);
      this.local(p, 'R', 0.3, 0.4, 1.75 - b * 0.7);
      this.local(p, 'L', 0.3, 0.4, 1.75 - b * 0.7);
      p.arm.R = p.arm.L = clamp((2.4 - t) * 3);
      p.lean = b * 0.85;
      p.play('m_idle_neutral_04');
    }
    p.lean = 0;
  }
  *laugh(p, r) {
    const M = p.manic;
    if (Math.random() < 0.6) yield* this.toAisle(p, 1.8);
    this.start(p, r);
    let down = 0;
    yield* this.perform(p, (dt) => {
      if (M.line?.mode === 's' && !p.sit) {
        // the laugh goes out of them and so do their legs
        down += dt;
        p.play('m_crouch_gestic', { fade: 0.9, speed: 0.55 });
        M.arms = 'face';
      } else if (M.line?.mode === 'l') p.lean = 0.12 + 0.16 * Math.sin(this.dir.t * 8);
    });
    if (down) {
      M.arms = 'face';
      for (let t = 0; t < 3.5;) {
        const dt = yield;
        t += dt;
        p.arm.L = p.arm.R = 0;
        p.lean = 0.2 + Math.sin(this.dir.t * 9) * 0.03;
      }
      p.lean = 0;
      p.play('m_idle_nervous_03', { fade: 0.9 });
      yield* this.wait(0.9);
    }
  }
  *argue(p, r) {
    // with somebody who is not there, or on a phone that has been dead for years
    const M = p.manic,
      phone = M.L.hold === 'phone';
    yield* this.toAisle(p, 2.5);
    const a = R(6.28),
      it = V(p.pos.x + Math.sin(a) * 1.1, 1.62, p.pos.z + Math.cos(a) * 1.1);
    if (phone) {
      M.kit.show('phone');
      M.grip = 0.55;
    }
    this.start(p, r);
    let wait = 0;
    yield* this.perform(p, (dt) => {
      if (!M.line) wait += dt;
      // they answer, and it is never good news
      if (!M.line && wait < dt * 1.5 && M.script) {
        M.gap = R(1.9, 0.9);
        p.play('m_gestic_listen_angry_01', { fade: 0.35 });
      }
      if (M.line) wait = 0;
      if (phone) {
        if (M.heat > 0.6) p.yaw += dt * 0.9 * Math.sin(this.dir.t * 0.7);
        const h = p.headPos(a2);
        p.armT.L.set(h.x + Math.cos(p.yaw) * 0.12, h.y - 0.01, h.z - Math.sin(p.yaw) * 0.12);
        p.arm.L = 0.96;
        if (M.arms === 'head' || M.arms === 'sky') M.arms = 'fist';
      } else {
        p.look = M.aim = it;
        p.face(it.x, it.z, 1 - Math.exp(-7 * dt));
        p.lean = M.heat > 0.7 ? 0.16 : 0;
        // the invisible one keeps moving
        it.x = clamp(it.x + Math.sin(this.dir.t * 0.6) * dt * 0.3, -1, 1);
      }
    });
  }
  *pole(p, r) {
    const D = this.dir,
      M = p.manic,
      o = D.car.poles.reduce(
        (a, b) => (Math.hypot(b.x - p.pos.x, b.z - p.pos.z) < Math.hypot(a.x - p.pos.x, a.z - p.pos.z) ? b : a),
        D.car.poles[0],
      );
    if (!o) return yield* this.preach(p, r);
    yield* this.rise(p);
    const sx = Math.abs(o.x) > 0.3 ? o.x - Math.sign(o.x) * 0.55 : o.x + pick([-0.5, 0.5]);
    yield* this.go(p, sx, o.z + R(0.2, -0.2), 1.1, 'm_walk_fast_01');
    const at = V(o.x, 1.62, o.z);
    this.start(p, r);
    let hit = 0,
      n = 0;
    yield* this.perform(p, (dt) => {
      p.look = at;
      p.face(o.x, o.z, 1 - Math.exp(-8 * dt));
      if (M.line?.mode === 'y') {
        hit += dt * 1.5;
        const x = hit % 1,
          near = Math.hypot(o.x - p.pos.x, o.z - p.pos.z) < 1.1;
        p.armT.R.set(o.x, 1.42, o.z).lerp(
          a1.set(p.pos.x + Math.cos(p.yaw) * -0.35, 1.75, p.pos.z + Math.sin(p.yaw) * 0.35),
          Math.sin(x * Math.PI),
        );
        p.arm.R = 0.95;
        M.arms = '';
        M.grip = 0.9;
        if (Math.floor(hit) > n) {
          n++;
          if (near) D.audio.clang(0.8, o);
        }
        p.lean = 0.1 + 0.1 * Math.sin(x * Math.PI);
      } else {
        // a hand on its shoulder, so to speak
        M.grip = 0.5;
        p.armT.R.set(o.x, 1.4 + Math.sin(D.t * 3) * 0.03, o.z);
        p.arm.R = 0.85;
        p.lean = 0.12;
      }
    });
  }
  *dance(p, r) {
    const M = p.manic,
      moves = ['m_dancing_silly', 'm_dancing_aggressive', 'm_dancing_cool'];
    yield* this.toAisle(p, 3);
    p.play(moves[0], { speed: 1.2 });
    yield* this.wait(2.5);
    this.start(p, r);
    const go = (dt) => {
      if (M.fresh) {
        M.fresh = false;
        p.play(M.line?.mode === 'l' ? 'm_gestic_laugh_extreme' : pick(moves), { speed: 1.25, fade: 0.4 });
      }
      p.yaw += Math.sin(this.dir.t * 0.8 + p.id) * dt * 1.6;
      this.step(p, dt, 0.5);
    };
    while (M.script || M.line) go(yield);
    p.play(pick(moves), { speed: 1.3 });
    for (let t = 0; t < 5;) {
      const dt = yield;
      t += dt;
      go(dt);
    }
    p.play('m_cheer_03', { fade: 0.25, at: 0 });
    yield* this.wait(1.8);
  }
  *punch(p, r) {
    // boxing the air, usually down the length of the car
    const M = p.manic,
      D = this.dir;
    yield* this.toAisle(p, 3);
    const to = p.pos.z > 0 ? 0 : Math.PI, // away from the nearer end, where there is floor
      go = to + R(0.5, -0.5);
    this.start(p, r);
    let b = 0,
      n = 0;
    const box = (dt) => {
      const on = M.line?.mode === 'y' || !M.line;
      M.fresh = false;
      M.grip = 0.95;
      p.yaw = turn(p.yaw, go + Math.sin(D.t * 1.3) * 0.35, 1 - Math.exp(-6 * dt));
      p.play('m_idle_angry_02', { speed: 1.7 });
      b += dt * (on ? 2.6 : 0.4);
      const i = Math.floor(b),
        x = Math.sin((b - i) * Math.PI) ** 1.5,
        s = i % 2 ? 'L' : 'R',
        t = s === 'L' ? 'R' : 'L',
        hook = i % 5 === 4;
      this.local(p, s, 0.3 + 0.42 * x, hook ? 0.4 - 0.4 * x : 0.14, 1.42 + 0.14 * x);
      this.local(p, t, 0.3, 0.15, 1.44);
      p.arm.L = p.arm.R = 0.95;
      p.leanS = (s === 'L' ? -1 : 1) * 0.45 * x;
      p.lean = 0.1 + 0.08 * x;
      if (i > n) {
        n = i;
        if (on) D.audio.whoosh(0.3);
      }
      this.step(p, dt, 0.7);
    };
    for (let t = 0; t < 2.5;) {
      const dt = yield;
      t += dt;
      box(dt);
    }
    while (M.script || M.line) box(yield);
    p.leanS = p.lean = 0;
    p.play('m_cheer_03', { fade: 0.3, at: 0 });
    M.grip = 0;
    yield* this.wait(1.6);
  }
  *cart(p, r) {
    // hunched over it, daring anyone to look
    const M = p.manic,
      c = M.kit.cart;
    if (!c) return yield* this.preach(p, r);
    yield* this.rise(p);
    this.start(p, r);
    const at = V(c.position.x, 0.9, c.position.z);
    let to = at;
    yield* this.perform(p, (dt) => {
      const m = M.line?.mode;
      if (m === 'y') to = Math.random() < dt * 0.8 || to === at ? this.crowd(p) : to;
      else to = at;
      p.look = to;
      p.face(to.x, to.z, 1 - Math.exp(-8 * dt));
      M.aim = to;
      if (m !== 'y') {
        p.armT.L.set(at.x, 0.98, at.z + 0.1);
        p.armT.R.set(at.x, 0.98, at.z - 0.1);
        const near = Math.hypot(at.x - p.pos.x, at.z - p.pos.z) < 1 ? 0.8 : 0;
        p.arm.L = p.arm.R = near;
        p.lean = 0.3;
      }
    });
  }
  *sleep(p, r) {
    const D = this.dir,
      M = p.manic,
      own = (s) => s.free || s === p.seat || M.hold.includes(s);
    yield* this.rest(p);
    // four seats in a row make a bed
    const bed = M.kit.cart ? null : this.bed(p.seat, own);
    M.asleep = true;
    M.kit.tuck?.(!!bed);
    if (bed) {
      for (const s of bed)
        if (s.free) {
          s.free = false;
          M.hold.push(s);
        }
      const s = p.seat,
        x0 = p.pos.x,
        z0 = p.pos.z,
        y0 = p.yaw,
        beyond = D.car.seats.find((q) => q.side === p.seat.side && bed[0].z - q.z > 0 && bed[0].z - q.z < 0.6),
        dir = beyond && !beyond.free ? -1 : 1, // head away from the neighbour
        mid = (bed[0].z + bed[3].z) / 2,
        x1 = s.x - Math.sin(s.yaw) * 0.02,
        z1 = mid + dir * 0.5;
      const lie = (k) => {
        p.pos.set(x0 + (x1 - x0) * k, 0.38 * k, z0 + (z1 - z0) * k);
        p.yaw = turn(y0, dir > 0 ? 0 : Math.PI, k);
        p.fall = p.fallTo = k;
        p.sit = k < 0.5;
      };
      p.play('m_idle_breathe_01', { fade: 0.8, speed: 0.5 });
      for (let t = 0; t < 1;) {
        t = Math.min(1, t + (yield) * 0.9);
        lie(ease(t));
      }
      for (let t = R(15, 8); t > 0;) {
        t -= yield;
        p.twitch = 0;
        lie(1);
        // an arm over the eyes, the one by the wall so the blanket stays put
        const h = p.headPos(a2),
          w = s.side * dir < 0 ? 'R' : 'L';
        p.armT[w].set(h.x + Math.sin(s.yaw) * 0.02, h.y + 0.12, h.z + 0.02);
        p.arm[w] = 0.9;
      }
      // awake, all at once, in the middle of a sentence
      this.start(p, r);
      M.gap = 0;
      p.play('m_sit_chair_idle_nervous_01', { fade: 0.35, speed: 1.6 });
      for (let t = 0; t < 1;) {
        t = Math.min(1, t + (yield) * 1.9);
        lie(1 - ease(t));
      }
      p.fall = p.fallTo = 0;
      p.pos.set(s.x, 0, s.z);
      p.yaw = s.yaw;
      p.sit = true;
      for (const q of M.hold) if (q !== M.spot) q.free = true;
      M.hold = M.hold.filter((q) => q === M.spot);
    } else {
      p.play(p.sit ? 'm_sit_chair_idle_neutral_01' : 'm_idle_drunk_02', { speed: 0.4 });
      for (let t = R(14, 8), n = 0; t > 0;) {
        const dt = yield;
        t -= dt;
        p.twitch = 0;
        // nodding off, and catching it, and nodding off
        n += dt * 0.22;
        const u = n % 1;
        p.lean = p.sit ? 0.42 * (u < 0.92 ? ease(clamp(u * 1.6)) : ease((1 - u) / 0.08)) : 0.12;
      }
      p.lean = 0;
      this.start(p, r);
      M.gap = 0;
    }
    M.asleep = false;
    M.kit.tuck?.(false);
    let up = false;
    while (M.script || M.line) {
      const dt = yield;
      p.lean *= Math.exp(-6 * dt);
      this.mood(p);
      this.hands(p, dt, M.aim);
      const w = Math.sin(D.t * 2.3) * 1.6;
      p.look = a3.set(p.pos.x + Math.sin(p.yaw + w * 0.5) * 2, 1.4, p.pos.z + Math.cos(p.yaw + w * 0.5) * 2);
      if (!up && M.script?.i === 2 && M.line?.mode === 'y') {
        up = true;
        yield* this.rise(p);
      }
    }
    p.lean = 0;
  }
}
const a1 = V(),
  a2 = V(),
  a3 = V(),
  q1 = new THREE.Quaternion();
// loudness of a clip 50 times a second, 0 to 1, for moving the jaw
const heard = new WeakMap();
export function loudness(b) {
  let e = heard.get(b);
  if (e) return e;
  const d = b.getChannelData(0),
    n = (b.sampleRate / 50) | 0;
  e = new Float32Array(Math.ceil(d.length / n));
  let top = 1e-6;
  for (let i = 0; i < e.length; i++) {
    let s = 0;
    for (let j = i * n; j < Math.min(d.length, (i + 1) * n); j += 2) s += d[j] * d[j];
    e[i] = Math.sqrt((s * 2) / n);
    top = Math.max(top, e[i]);
  }
  for (let i = 0; i < e.length; i++) e[i] = Math.min(1, (e[i] / top) * 1.3);
  heard.set(b, e);
  return e;
}
