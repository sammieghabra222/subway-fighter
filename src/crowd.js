// The crowd: how many people ride with you, where they stand and sit, how they hold on, get out of the way,
// get on and off, and who is waiting on the platform. The numbers come from ridership.js.
// Director still owns people one at a time (and everything about trouble); this decides the flow around it.
import * as THREE from 'three';
import { CAST, Person, clamp } from './people.js';
import { flow, squeeze, entries } from './ridership.js';
import { dress, outfit, setLevel, bake, uTime } from './lod.js';
import { PLAT } from './world.js';
import { Solo, onShift, platformPhones, outfitted, soloPose, soloPre, workwear } from './solo.js';
import { Parties } from './parties.js';
import { fearPre, fearPose } from './fear.js';

// extra passengers, office clothes mostly, so a rush-hour car has more faces in it
CAST.push(
  ['business_female_02', 3],
  ['business_male_04', 2],
  ['female_adult_09', 4],
  ['female_adult_14', 3],
  ['male_adult_15', 0],
  ['male_adult_16', 2],
  ['medical_female_01', 4],
  ['construction_male_04', 1],
);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  R = (a, b = 0) => b + Math.random() * (a - b),
  pick = (a) => a[(Math.random() * a.length) | 0],
  some = (x) => Math.floor(x) + (Math.random() < x % 1 ? 1 : 0); // 2.3 is 2, or sometimes 3
const HOT = ['erratic', 'fixated', 'approach', 'fight'];

export class Crowd {
  static max = 63; // most people in the car; lowered on slow machines. Platform crowds are separate and much cheaper
  constructor(dir, car, ride, route, clock, stops, force = {}) {
    Object.assign(this, { dir, car, ride, route, clock, stops, force });
    dir.crowd = this;
    this.cap = Math.min(Crowd.max, car.seats.length + 22);
    this.mood = Math.exp((Math.random() + Math.random() - 1) * 0.35); // some trains are just fuller
    this.jobs = [];
    this.lonely = 0;
    this.extra = 0;
    this.cars = car.doorZ;
    this.makeSpots();
    this.solo = new Solo(this);
    this.parties = new Parties(this);
  }
  // -- numbers
  plan(i) {
    // people wanted in the car on leaving stop i, and the share of those aboard who get off there
    const { force, clock, route, ride } = this;
    if (force.crowd !== undefined) return { want: force.crowd, off: 0.25, on: force.crowd * 0.25 };
    const f = flow(route, ride.pat, clock.h, clock.weekend, this.stops),
      x = squeeze(f.load[i] * this.mood, this.cap),
      before = f.load[i - 1] || 0;
    let want = x < 7 ? poisson(x) : some(x * R(1.1, 0.9));
    if (i < ride.pat.s.length - 1) {
      // an empty car stays empty for a stop or two, not for the whole ride
      if (want === 0 && ++this.lonely > 1) want = 1;
      if (want) this.lonely = 0;
    } else want = 0;
    return { want: Math.min(want, this.cap), off: before ? Math.min(1, f.alight[i] / before) : 1, on: (want * f.board[i]) / (f.load[i] || 1) };
  }
  mad() {
    // riders who rant at the world: most trains have one, and late at night often two
    this.dir.manicRate = this.force.manic ?? 0.6 + 0.4 * this.clock.late;
  }
  fill(P) {
    this.pp = P;
    this.mad();
    let n = this.plan(this.ride.i).want;
    if (!n && this.dir.manic.due(true)) this.dir.spawn(true, { manic: true }); // alone at 2 am, except for one
    n -= this.parties.fill(n);
    for (let k = 0; k < n; k++) this.dir.spawn(true);
  }

  // -- places to stand, best first: by the doors, round the poles, in front of the seats holding the bar
  makeSpots() {
    const { car } = this,
      { H, L, doorZ, poles, bars, spec } = car,
      out = [];
    const add = (x, z, yaw, pri, hold, extra) => {
      if (Math.abs(x) > H - 0.24 || Math.abs(z) > L / 2 - 0.4) return;
      for (const [x0, x1, z0, z1] of car.blocks)
        if (Math.hypot(x - clamp(x, x0, x1), z - clamp(z, z0, z1)) < 0.17) return;
      for (const s of out) if (Math.hypot(s.x - x, s.z - z) < 0.44) return;
      for (const p of poles) if (p.center && Math.hypot(p.x - x, p.z - z) < 0.26) return;
      out.push({ x, z, yaw, pri, hold, free: true, ...extra });
    };
    for (const d of doorZ)
      for (const s of [-1, 1])
        for (const t of [-1, 1]) {
          // backs against the windscreen beside the door
          const z = d + t * (spec.doorW / 2 - 0.2);
          add(s * (H - 0.29), z, (-s * Math.PI) / 2 + t * s * R(0.7, 0.2), R(0.8), null, { door: d, side: s, t });
        }
    for (const o of poles)
      if (o.center)
        for (let k = 0; k < 4; k++) {
          const a = Math.PI / 4 + (k * Math.PI) / 2 + R(0.2, -0.2),
            r = 0.45,
            x = o.x + Math.sin(a) * r,
            z = o.z + Math.cos(a) * r;
          add(x, z, a + Math.PI + R(0.9, -0.9), 0.5 + (doorZ.includes(o.z) ? 0 : 0.6), {
            x: o.x,
            z: o.z,
            y: 1.22 + 0.13 * k,
            pole: true,
          });
        }
    for (const b of bars)
      for (let z = b.a + 0.12; z < b.b; z += 0.56) {
        const s = Math.sign(b.x);
        add(s * (Math.abs(b.x) - 0.38), z, (s * Math.PI) / 2 + R(0.3, -0.3), 0.3 + R(0.8), { x: b.x, y: b.y, z: z + R(0.1, -0.1) });
      }
    for (const d of doorZ) for (const x of [-0.5, 0.5, 0]) for (const t of [-0.5, 0, 0.5]) add(x * 1.1, d + t, R(6.3), 2.4, null);
    this.spots = out;
  }
  freeUp(p) {
    if (p.spot) p.spot.free = true;
    p.spot = null;
    p.hold = null;
  }
  // -- called by Director.spawn: who, then where
  cast() {
    if (this.next) return this.next.cast;
    const n = {};
    for (const p of this.dir.people) n[p.name] = (n[p.name] || 0) + 1;
    return CAST.filter((c) => c[0] !== 'male_adult_06' && Math.random() < onShift(c[0], this.clock.h, this.clock.weekend) && !(n[c[0]] && onShift(c[0], 12, false) < 1)).reduce(
      (b, c) => {
        const s = (n[c[0]] || 0) + Math.random() * 0.9;
        return s < b.s ? { s, c } : b;
      },
      { s: 99, c: CAST[0] },
    ).c;
  }
  assign(p) {
    if (this.parties.claim(p)) return;
    const { car, dir } = this,
      people = dir.people,
      n = people.length,
      from = this.next?.door,
      busy = n > 14;
    const twin = (x, z) => (people.some((q) => q !== p && q.name === p.name && Math.hypot((q.gx ?? q.pos.x) - x, (q.gz ?? q.pos.z) - z) < 2.6) ? 3 : 0),
      mate = (x, z) =>
        people.reduce((m, q) => (q === p ? m : Math.max(m, 1.6 - Math.hypot((q.gx ?? q.pos.x) - x, (q.gz ?? q.pos.z) - z))), 0) * (busy ? 0.1 : 0.9), // room to spread out? then do
      player = (x, z) => (this.pp && Math.hypot(this.pp.p.x - x, this.pp.p.z - z) < 0.8 ? 5 : 0),
      walk = (z) => (from === undefined ? (busy && car.L > 17 ? Math.abs(z) * 0.12 : 0) : Math.abs(z - from) * (busy ? 0.45 : 0.16));
    const best = (list, f) => {
      let b = null,
        bs = 1e9;
      for (const o of list) {
        if (!o.free) continue;
        const s = f(o) + twin(o.x, o.z) + mate(o.x, o.z) + walk(o.z) + R(0.9);
        if (s < bs) {
          bs = s;
          b = o;
        }
      }
      return b;
    };
    this.freeUp(p);
    p.seat = null;
    const sits = Math.random() < (n < 7 ? 0.8 : busy ? 0.84 : 0.72);
    if (sits) p.seat = best(car.seats, () => 0);
    if (p.seat) {
      p.seat.free = false;
      p.gx = p.seat.x;
      p.gz = p.seat.z;
      return;
    }
    const s = best(this.spots, (o) => o.pri * 0.8 + player(o.x, o.z)) || this.spots[0];
    s.free = false;
    p.spot = s;
    p.stand = { x: s.x, z: s.z, yaw: s.yaw };
    p.gx = s.x;
    p.gz = s.z;
    p.hold = s.hold && (busy || Math.random() < 0.8) ? { ...s.hold } : null;
    p.idle = p.hold
      ? pick(['m_idle_neutral_01', 'm_idle_neutral_04', 'm_idle_breathe_01'])
      : pick(['m_cell_phone_textmessage', 'm_cell_phone_textmessage', 'm_idle_neutral_01', 'm_headphones_idle']);
    if (p.hold) {
      // whichever hand is nearer
      const c = Math.cos(s.yaw),
        n = Math.sin(s.yaw);
      p.hold.s = (p.hold.x - s.x) * c - (p.hold.z - s.z) * n >= 0 ? 'L' : 'R';
    }
  }

  // -- the platform
  station(k, st, side, open) {
    // people waiting there, built while the train is still coming in
    const { ride, dir, car } = this,
      H = car.H,
      e = H + 0.14,
      { pw, colx } = st.lay;
    this.wait = [];
    this.pl = this.plan(k);
    this.plat = { g: st.g, side, pw, k };
    const here = dir.people.filter((p) => !p.leaving).length,
      last = k === ride.pat.s.length - 1,
      est = last ? 0 : here ? Math.max(0, this.pl.want - here * (1 - this.pl.off)) : this.pl.on;
    // for our car: in two knots either side of each door. For the rest of the train: spread along the platform
    let n = Math.round(est);
    const busy = this.force.crowd !== undefined ? this.force.crowd / 4 : est,
      ent = entries(ride.pat.s[k], this.clock.h, this.clock.weekend), // a busy station has people milling about for other trains too
      rest = Math.min(72, some(busy * 2.2 + (62 * ent) / (ent + 5000)));
    const at = (x, z, near) => {
      for (const c of colx) if (Math.abs(x - c) < 0.4) x += x > c ? 0.4 : -0.4; // the columns stand on these lines
      if (x > pw - 0.3) return false;
      if (this.wait.some((w) => Math.hypot(w.x - x, w.z - z) < 0.46)) return false;
      this.wait.push({ x, z, near });
      return true;
    };
    n -= this.parties.queue(n, k, at);
    for (let i = 0; i < n; i++)
      for (let t = 0; t < 12; t++) {
        const d = pick(car.doorZ);
        if (at(R(0.75 + t * 0.12, 0.5), d + pick([-1, 1]) * R(1.5 + t * 0.05, 0.85), d)) break;
      }
    const { els, m, e: ed } = st.lay,
      over = els.filter((o, i) => o.c === 'P' && i !== m + side); // other platforms in view get some of them
    for (let i = 0; i < rest; i++) {
      if (over.length && Math.random() < 0.3) {
        const o = pick(over);
        this.wait.push({ x: side * R(o.x1 - 0.6, o.x0 + 0.6) - ed, z: R(30, -30), yaw: Math.sign(o.x) * -Math.PI / 2 + R(0.8, -0.8) });
        continue;
      }
      for (let t = 0; t < 6; t++) {
        const z = (car.L / 2 + 0.6 + 26 * Math.random() ** 1.5) * pick([-1, 1]);
        if (Math.random() < 0.34 ? at(R(pw - 1.1, 1.9), R(car.L / 2, -car.L / 2)) : at(R(pw - 1.1, 0.55), z)) break;
      }
    }
    // a handful of bodies in a handful of poses, drawn as instances
    const kinds = CAST.filter((c) => c[0] !== 'male_adult_06' && Math.random() < onShift(c[0], this.clock.h, this.clock.weekend))
        .sort(() => Math.random() - 0.5)
        .slice(0, 13),
      sets = new Map();
    this.wait.forEach((w, i) => {
      // whichever character is furthest from their nearest double
      let bs = -1;
      if (w.cast) w.kind = 0; // already somebody's friend
      else kinds.forEach((c, j) => {
        const s = (sets.get(c[0])?.l || []).reduce((m, o) => Math.min(m, Math.hypot(o.x - w.x, o.z - w.z)), 40) + R(1);
        if (s > bs) {
          bs = s;
          w.cast = c;
          w.kind = j;
        }
      });
      const key = w.cast[0],
        fem = key.includes('female');
      if (!sets.has(key))
        sets.set(key, { b: bake(key, (fem ? 'f_' : 'm_') + (w.kind % 2 ? 'cell_phone_textmessage' : 'idle_neutral_01'), 1.5 + (w.kind % 5)), l: [] });
      const l = sets.get(key).l;
      w.look = workwear(key) || outfit(l.length);
      l.push(w);
      if (w.yaw === undefined) w.yaw = w.to ? Math.atan2(side * (w.to[0] - w.x), w.to[1] - w.z) : (-side * Math.PI) / 2 + (w.near !== undefined ? R(0.7, -0.7) : R(1.9, -1.9));
      w.k = R(1.04, 0.95);
    });
    const M = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      up = V(0, 1, 0);
    for (const { b, l } of sets.values()) {
      if (!b) continue;
      const g = b.geo.clone(),
        m = new THREE.InstancedMesh(g, b.mat, l.length);
      g.setAttribute('aTop', new THREE.InstancedBufferAttribute(new Float32Array(l.flatMap((w) => w.look.top.toArray())), 4));
      g.setAttribute('aLeg', new THREE.InstancedBufferAttribute(new Float32Array(l.flatMap((w) => w.look.leg.toArray())), 4));
      l.forEach((w, i) => {
        w.m = m;
        w.i = i;
        m.setMatrixAt(i, M.compose(V(side * (e + w.x), -0.04, w.z), q.setFromAxisAngle(up, w.yaw), V(w.k, w.k, w.k)));
      });
      m.receiveShadow = true;
      st.g.add(m);
      if (l[0].kind % 2) for (const w of l) w.hand = b.hand;
    }
    this.phones = platformPhones(st.g, this.wait.filter((w) => w.hand));
    if (this.wait.length) {
      const b = new THREE.InstancedMesh(new THREE.CircleGeometry(0.3, 14).rotateX(-Math.PI / 2), blob, this.wait.length);
      this.wait.forEach((w, i) => b.setMatrixAt(i, M.makeTranslation(side * (e + w.x), -0.034, w.z)));
      b.renderOrder = 1;
      st.g.add(b);
      this.blobs = b;
    }
  }
  take(w) {
    // a waiting figure becomes a real person
    const z = new THREE.Matrix4().makeScale(0, 0, 0);
    w.m?.setMatrixAt(w.i, z);
    if (w.m) w.m.instanceMatrix.needsUpdate = true;
    if (w.hand)
      for (const o of this.phones) {
        o.setMatrixAt(w.pi, z);
        o.instanceMatrix.needsUpdate = true;
      }
    const i = this.wait.indexOf(w);
    this.blobs?.setMatrixAt(i, z);
    if (this.blobs) this.blobs.instanceMatrix.needsUpdate = true;
    w.gone = true;
  }
  // doors are opening: off first, then on
  arrive(side) {
    const { dir, ride, car } = this,
      last = ride.i === ride.pat.s.length - 1,
      calm = dir.people.filter((p) => p.state === 'calm' && !p.leaving && !p.boarding),
      pl = this.plat?.k === ride.i ? this.pl : (this.pl = this.plan(ride.i)),
      going = this.parties.off(calm, last ? calm.length : Math.min(calm.length, some(calm.length * pl.off))),
      off = going.length,
      stay = dir.people.filter((p) => !p.leaving).length - off,
      on = last ? 0 : Math.max(0, pl.want - stay);
    const out = {};
    going.forEach((p) => {
      const d = p.party?.g.door ?? car.doorZ.reduce((a, b) => (Math.abs(b - p.pos.z) < Math.abs(a - p.pos.z) ? b : a));
      p.exit = d;
      (out[d] ||= []).push(p);
    });
    let clear = 0;
    const doorT = {};
    for (const d of car.doorZ) {
      const l = (out[d] || []).sort((a, b) => Math.abs(a.pos.z - d) + Math.abs(a.pos.x) - Math.abs(b.pos.z - d) - Math.abs(b.pos.x));
      l.forEach((p, i) => this.jobs.push({ t: 0.5 + i * 0.42 + R(0.2), f: () => !p.gone && p.state === 'calm' && this.leave(p, side, d) }));
      doorT[d] = l.length ? 1.6 + l.length * 0.42 : 1.1;
      clear = Math.max(clear, doorT[d]);
    }
    const waiting = (this.wait || []).filter((w) => !w.gone && w.near !== undefined && !w.member),
      per = {};
    let end = clear;
    const queue = this.parties.boarding(this.wait || [], on);
    for (let i = 0; i < on; i++) {
      const w = queue.shift() || waiting.shift(),
        d = w ? w.near : pick(car.doorZ);
      per[d] = (per[d] || 0) + 1;
      const t = doorT[d] + per[d] * 0.6 + R(0.25);
      end = Math.max(end, t);
      this.jobs.push({ t, f: () => this.board(w, side, d) });
    }
    if (!last && dir.manic.due(false)) {
      const d = pick(car.doorZ);
      this.jobs.push({ t: doorT[d] + R(1.6, 0.3), f: () => this.board(null, side, d, true) });
    }
    this.extra = clamp(end + 2.6 - 8.5, 0, 9); // hold the doors for a crowd
    this.openSide = side;
  }
  board(w, side, d, manic = false) {
    const { dir, car } = this,
      H = car.H;
    if (this.shut || dir.over) return this.parties.miss(w);
    const no = manic ? 0 : dir.fear.balk(w, d);
    if (no === 1) return void this.jobs.push({ t: R(1.9, 0.8), f: () => this.board(w, side, d) }); // let's see how that goes
    if (no) return this.parties.miss(w);
    this.next = { cast: w ? w.cast : this.cast(), door: d };
    const p = dir.spawn(false, { manic, party: w?.member });
    this.next = null;
    if (!p) return;
    if (w) {
      p.look3 = w.look;
      p.wasTexting = w.kind % 2;
      p.size = w.k;
      p.pos.set(side * (H + 0.14 + w.x), -0.03, w.z);
      p.yaw = w.yaw;
      this.take(w);
    } else {
      p.pos.set(side * (H + R(2.6, 1.6)), -0.03, d + R(1, -1));
      p.yaw = (-side * Math.PI) / 2;
    }
    const e = p.seat ? dir.seatFront(p.seat) : p.stand,
      o = Math.sign(p.pos.z - d) * R(0.3, 0.1),
      lane = (Math.sign(e.x) || 1) * 0.3,
      pts = [
        { x: side * (H + 0.55), z: d + o },
        { x: side * (H - 0.3), z: d + o },
      ];
    if (Math.abs(e.z - d) > 0.7) {
      pts.push({ x: lane, z: d + Math.sign(e.z - d) * 0.35 });
      pts.push({ x: lane, z: e.z });
    }
    pts.push(e);
    p.boarding = true;
    p.walk(pts, R(1.45, 1.15), 'm_walk_neutral', () => {
      p.boarding = false;
      dir.sitDown(p);
    });
    p.sp0 = p.speed;
  }
  leave(p, side, d) {
    const { car, dir } = this,
      H = car.H,
      z = p.pos.z;
    d = dir.fear.door(p, d, side);
    if (d === null) return; // no way out that does not go past the trouble
    this.freeUp(p);
    if (p.seat) {
      p.seat.free = true;
      p.seat = null;
    }
    p.sit = false;
    p.leaving = true;
    p.look = null;
    p.slide = null;
    const lane = (Math.sign(p.pos.x) || 1) * 0.3,
      o = R(0.26, -0.26),
      far = (p.party?.g.far ?? pick([-1, 1])) * R(17, 9),
      pw = this.plat?.pw || 4.2,
      pts = Math.abs(z - d) > 0.7 ? [{ x: lane, z }, { x: lane, z: d + Math.sign(z - d) * 0.35 }] : [];
    pts.push({ x: side * (H - 0.35), z: d + o }, { x: side * (H + 0.6), z: d + o });
    pts.push({ x: side * (H + 0.14 + R(pw - 1.2, 2.3)), z: d + Math.sign(far) * R(2.4, 1.2) }, { x: side * (H + 0.14 + R(pw - 1.2, 2.3)), z: d + far });
    p.walk(pts, R(1.45, 1.1), 'm_walk_neutral', () => dir.remove(p));
    p.sp0 = p.speed;
  }

  // -- every frame
  tick(dt, g) {
    const { ride: r, dir } = this,
      P = g.player;
    this.pp = P;
    this.dt = dt;
    uTime.value += dt;
    this.mad();
    const dwell = r.phase === 'dwell';
    this.dwell = dwell;
    this.shut = !dwell || g.doorT < 0;
    if (!dwell) this.extra = 0;
    for (const j of [...this.jobs])
      if ((j.t -= dt) <= 0) {
        this.jobs.splice(this.jobs.indexOf(j), 1);
        j.f();
      }
    for (const p of [...dir.people]) {
      if (!p.lv) this.dress(p);
      if (p.spot && p.state !== 'calm') this.freeUp(p);
      // anyone out on the platform stays behind with it
      if (r.v > 0 && Math.abs(p.pos.x) > this.car.H + 0.05) {
        const dz = r.v * dt;
        p.pos.z -= dz;
        for (const q of p.path) q.z -= dz;
        p.boarding = false;
        p.leaving = true;
        if (Math.abs(p.pos.z) > 26) dir.remove(p);
      }
    }
    this.press(dt, P);
  }
  dress(p) {
    const twins = this.dir.people.filter((q) => q !== p && q.name === p.name && q.lv).length;
    dress(p, p.look3 || workwear(p.name) || outfit(twins));
    p.root.scale.setScalar(p.size || R(1.035, 0.955));
    p.settled = false;
    outfitted(p, this);
    const o = p.root,
      base = THREE.Object3D.prototype.updateMatrixWorld;
    // Person.update leaves calm people's bones finished, so the renderer need not walk 80 of them again
    o.updateMatrixWorld = function (f) {
      if (p.settled) {
        for (const m of p.lv[Math.max(0, p.level)]) m.bindMatrixInverse.copy(m.matrixWorld).invert();
      } else base.call(this, f);
    };
    const gone = p.dispose;
    p.dispose = (s) => {
      this.freeUp(p);
      p.own.forEach((m) => m.dispose());
      gone.call(p, s);
    };
  }
  // people as soft bodies: they keep to their place, give way to you and to anyone walking through,
  // and crush back from trouble as far as there is room
  press(dt, P) {
    const { dir, car } = this,
      hot = dir.people.filter((p) => HOT.includes(p.state)),
      fight = hot.some((p) => p.state === 'fight' || p.state === 'approach'),
      inside = dir.people.filter((p) => !p.gone && Math.abs(p.pos.x) < car.H && !p.fallTo),
      up = inside.filter((p) => !p.sit && p.state === 'calm'),
      still = up.filter((p) => !p.path.length),
      ranters = inside.filter((p) => !p.sit && p.state === 'manic'),
      floored = dir.people.filter((p) => p.fallTo && Math.abs(p.pos.x) < car.H),
      openS = this.dwell && !this.shut ? this.openSide : 0;
    for (const p of up) {
      if (!p.path.length) continue;
      // walkers queue behind whoever is in front of them
      const t = p.path[0],
        dx = t.x - p.pos.x,
        dz = t.z - p.pos.z,
        d = Math.hypot(dx, dz) || 1;
      let k = 1;
      for (const q of up) {
        if (q === p || !q.path.length || q.leaving !== p.leaving) continue;
        const ex = q.pos.x - p.pos.x,
          ez = q.pos.z - p.pos.z,
          e = Math.hypot(ex, ez);
        if (e < 0.62 && e > 0.01 && (ex * dx + ez * dz) / (e * d) > 0.45) k = Math.min(k, e < 0.45 ? 0.12 : 0.45);
      }
      if (p.sp0) p.speed += (p.sp0 * k - p.speed) * Math.min(1, dt * 8);
    }
    for (const p of still) {
      if (!p.stand || (!p.spot && !p.boarding)) this.settle(p);
      let tx = p.stand.x,
        tz = p.stand.z;
      const s = p.spot;
      if (openS && s?.door !== undefined && s.side === openS) {
        // standing in the doorway while people come through: tuck in
        tz = s.door + s.t * (car.spec.doorW / 2 - 0.05);
        tx = s.side * (car.H - 0.27);
      }
      const v = (p.vel ||= { x: 0, z: 0 }),
        x0 = p.pos.x,
        z0 = p.pos.z,
        dx = tx - x0,
        dz = tz - z0,
        d = Math.hypot(dx, dz),
        go = (p.fear?.mode === 'flee' ? Math.min(d * 5, p.fear.pace) : Math.min(d * 2.2, 0.85)) * dt;
      if (d > 0.004) {
        p.pos.x += (dx / d) * go;
        p.pos.z += (dz / d) * go;
      }
      const away = (x, z, r, sp) => {
        const ex = p.pos.x - x,
          ez = p.pos.z - z,
          e = Math.hypot(ex, ez);
        if (e >= r) return;
        const m = Math.min(r - e, sp * dt);
        if (e < 0.02) p.pos.z += m;
        else {
          p.pos.x += (ex / e) * m;
          p.pos.z += (ez / e) * m;
        }
      };
      if (!P.seat) {
        away(P.p.x, P.p.z, fight ? 1.35 : 0.56, fight ? 1.5 : 2.6);
        // someone in your path steps to the side, not backwards down the car
        const sp = Math.hypot(P.v.x, P.v.z),
          ex = p.pos.x - P.p.x,
          ez = p.pos.z - P.p.z,
          al = (ex * P.v.x + ez * P.v.z) / (sp || 1),
          la = (ez * P.v.x - ex * P.v.z) / (sp || 1);
        if (sp > 0.5 && al > -0.1 && al < 1.1 && Math.abs(la) < 0.52) {
          const m = (Math.sign(la) || 1) * Math.min(0.52 - Math.abs(la), 1.9 * dt);
          p.pos.x -= (P.v.z / sp) * m;
          p.pos.z += (P.v.x / sp) * m;
        }
      }
      for (const q of hot) away(q.pos.x, q.pos.z, q.state === 'erratic' ? 1.25 : 1.75, 1.7);
      for (const q of ranters) away(q.pos.x, q.pos.z, 0.72, 1.7);
      dir.visitors.makeWay(p, away, dt);
      for (const q of up) if (q.path.length) away(q.pos.x, q.pos.z, 0.46, 1.6);
      for (const q of floored) for (const k of [0, 0.7, 1.4]) away(q.pos.x - Math.sin(q.yaw) * k, q.pos.z - Math.cos(q.yaw) * k, 0.5, 1.2);
      p.x0 = x0;
      p.z0 = z0;
      p.v0 = v;
    }
    // nobody inside anybody else
    for (let it = 0; it < 3; it++)
      for (let i = 0; i < still.length; i++) {
        const a = still[i];
        for (let j = i + 1; j < still.length; j++) {
          const b = still[j],
            dx = a.pos.x - b.pos.x,
            dz = a.pos.z - b.pos.z,
            d = Math.hypot(dx, dz);
          if (d < 0.4) {
            const m = Math.min(0.5 * (0.4 - d), 1.4 * dt),
              ux = d > 0.01 ? dx / d : 0,
              uz = d > 0.01 ? dz / d : 1;
            a.pos.x += ux * m;
            a.pos.z += uz * m;
            b.pos.x -= ux * m;
            b.pos.z -= uz * m;
          }
        }
        for (const o of car.poles)
          if (o.center) {
            const dx = a.pos.x - o.x,
              dz = a.pos.z - o.z,
              d = Math.hypot(dx, dz);
            if (d < 0.21) a.pos.x += (dx >= 0 ? 1 : -1) * (0.21 - d);
          }
        dir.clampP(a);
      }
    for (const p of still) {
      // small shifts are a shuffle of the feet, bigger ones are steps
      const v = p.v0,
        k = Math.min(1, dt * 9),
        vx = (p.pos.x - p.x0) / dt,
        vz = (p.pos.z - p.z0) / dt;
      v.x += (vx - v.x) * k;
      v.z += (vz - v.z) * k;
      const s = Math.hypot(v.x, v.z);
      if (dir.fear.step(p, v, s, dt)) continue;
      if (s > 0.42 && !p.step) p.step = true;
      else if (s < 0.14 && p.step) {
        p.step = false;
        p.play(p.nerve > 0.5 ? 'm_idle_nervous_02' : p.idle || 'm_idle_neutral_01', { fade: 0.35 });
      }
      if (p.step) p.play('m_walk_neutral', { speed: clamp(s / 1.4, 0.35, 1.3), fade: 0.2 });
      else if (p.nerve > 1 && p.cur === p.idle && !p.hold) p.play('m_idle_nervous_02');
      if (hot.length && p.look) p.face(p.look.x, p.look.z, 1 - Math.exp(-1.6 * dt));
      else if (!p.step && p.stand.yaw !== undefined) p.face(p.pos.x + Math.sin(p.stand.yaw), p.pos.z + Math.cos(p.stand.yaw), 1 - Math.exp(-2 * dt));
    }
    // walking into people slows you down, but you can always shove through. Standing still, nobody moves you: they go around
    let touch = false;
    const core = 0.36 - Math.min(0.2, (this.stuck || 0) * 0.3);
    if (P.walking && !P.seat && !P.act)
      for (const q of still) {
        const dx = P.p.x - q.pos.x,
          dz = P.p.z - q.pos.z,
          d = Math.hypot(dx, dz);
        if (d < 0.42 && d > 0.01) {
          const m = Math.max(core - d, Math.min(0.42 - d, 0.9 * dt));
          if (d < core) touch = true;
          P.p.x += (dx / d) * m;
          P.p.z += (dz / d) * m;
        }
      }
    this.stuck = clamp((this.stuck || 0) + (touch ? dt : -dt * 2), 0, 1); // held up too long: squeeze past
  }
  settle(p) {
    // someone left standing without a place (calmed down after a scene, or got up): take the nearest
    let b = null,
      bd = 1e9;
    for (const s of this.spots) {
      const d = Math.hypot(s.x - p.pos.x, s.z - p.pos.z) + (s.free ? 0 : 99);
      if (d < bd) {
        bd = d;
        b = s;
      }
    }
    if (p.spot) p.spot.free = true;
    p.spot = b;
    b.free = false;
    p.stand = { x: b.x, z: b.z, yaw: b.yaw };
    p.gx = b.x;
    p.gz = b.z;
    p.idle ||= 'm_idle_neutral_01';
  }

  // -- who gets drawn with how much care. The closest few in view are full models, everyone else is cheaper,
  // and people out of sight cost nothing to draw
  detail(g) {
    const cam = this.cam || (this.cam = this.pp.camera),
      e = cam.position;
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    frus.setFromProjectionMatrix(mx.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const l = [];
    for (const p of this.dir.people) {
      if (!p.lv) continue;
      sph.center.set(p.pos.x, 0.95, p.pos.z);
      sph.radius = 1.05;
      const d = Math.hypot(p.pos.x - e.x, p.pos.z - e.z);
      p.d = d;
      p.seen = d < 1.1 || frus.intersectsSphere(sph);
      p.bad = p.state !== 'calm';
      l.push(p);
    }
    l.sort((a, b) => b.bad - a.bad || a.d - b.d);
    let full = 0,
      shade = 0;
    for (const p of l) {
      if (!p.seen) {
        // still needs to cast its shadow if it is right behind you
        setLevel(p, p.d < 2.2 ? 2 : -1, p.d < 2.2);
        p.rate = p.bad ? 0 : 0.16;
        continue;
      }
      const lv = p.bad || (full < 7 && p.d < (p.level === 0 ? 3.1 : 2.7)) ? 0 : p.d < (p.level === 1 ? 7 : 6.4) ? 1 : 2;
      if (!lv) full++;
      setLevel(p, lv, ++shade < 20 && p.d < 8);
      p.rate = p.bad || p.d < 2.2 ? 0 : p.d < 4 ? 0.03 : p.d < 7.5 ? 0.05 : 0.085;
      if (p.path.length || p.slide || p.step) p.rate = Math.min(p.rate, 0.034);
    }
    this.solo.tick(this.dt, g);
  }
}
const frus = new THREE.Frustum(),
  mx = new THREE.Matrix4(),
  sph = new THREE.Sphere();
const blob = new THREE.MeshBasicMaterial({
  color: '#000',
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
  alphaMap: (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d'),
      r = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    r.addColorStop(0, '#fff');
    r.addColorStop(1, '#000');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })(),
});
function poisson(m) {
  let k = 0,
    p = Math.random();
  const l = Math.exp(-m);
  while (p > l && k < 30) {
    k++;
    p *= Math.random();
  }
  return k;
}

// Person.update, with two additions: people further away move at a lower frame rate, and calm standees hold on
const base = Person.prototype.update,
  ax = V(0, 0, 1),
  q0 = new THREE.Quaternion();
Person.prototype.update = function (dt, sway, eye) {
  const calm = this.state === 'calm';
  this.acc = (this.acc || 0) + dt;
  if (this.rate && calm && this.acc < this.rate) return;
  dt = this.acc;
  this.acc = 0;
  const h = calm ? this.hold : null,
    held = this.holdW || 0;
  if (calm) {
    let w = 0;
    if (h && !this.path.length && !this.sit && !this.fallTo && !this.step) {
      const d = Math.hypot(h.x - this.pos.x, h.z - this.pos.z);
      if (d < 0.72) w = 1;
    }
    this.holdW = clamp(held + clamp(w - held, -dt * 3.5, dt * 2.2));
    if (h) {
      this.arm[h.s] = this.holdW;
      this.arm[h.s === 'L' ? 'R' : 'L'] = this.party?.arm || 0;
      const t = this.armT[h.s],
        dx = this.pos.x - h.x,
        dz = this.pos.z - h.z,
        d = Math.hypot(dx, dz) || 1;
      // the wrist sits just short of the pole, or just under the bar
      if (h.pole) t.set(h.x + (dx / d) * 0.085, h.y, h.z + (dz / d) * 0.085);
      else t.set(h.x + Math.sign(dx) * 0.03, h.y - 0.095, h.z);
    } else if (held || this.held) this.arm.L = this.arm.R = 0;
    this.held = !!h;
  } else this.holdW = 0;
  fearPre(this);
  soloPre(this);
  base.call(this, dt, sway, eye);
  soloPose(this, dt, this.holdW > 0 ? h : null);
  fearPose(this, dt);
  if (h && this.holdW > 0.4)
    for (let f = 0; f < 5; f++)
      for (const j of ['', '1', '2']) {
        const x = this.bn[`Bip01_${h.s}_Finger${f}${j}`];
        if (!x) continue;
        x.userData.q ||= x.quaternion.clone();
        x.quaternion.copy(x.userData.q).multiply(q0.setFromAxisAngle(ax, this.holdW * (f ? 1.15 : 0.5)));
        if (j === '') x.updateMatrix();
      }
  if (h && this.holdW > 0.4) this.b[h.s + 'hand'].updateWorldMatrix(false, true);
  this.settled = calm && !this.fist && !this.fallTo;
};
