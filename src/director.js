import * as THREE from 'three';
import { Person, curl, CAST, clamp, ease } from './people.js';
import { land, react, reel, guardDrop, FOE_KIT, foePose, foeLanded } from './moves.js';
import { Manic } from './manic.js';
import { Visitors } from './visitors.js';
import { Fear } from './fear.js';
import { Armed } from './armed.js';
import { fairGame } from './loadout.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  R = (a, b) => b + Math.random() * (a - b),
  pick = (a) => a[(Math.random() * a.length) | 0];
const CNT = { mu: 10, th: 8, at: 5, hu: 3, ou: 3 };

// Runs the passengers: who sits where, who gets on and off, and who is about to become a problem.
export class Director {
  constructor(scene, car, audio, hooks) {
    Object.assign(this, { scene, car, audio, hooks });
    this.people = [];
    this.pool = CAST.filter((c) => c[0] !== 'male_adult_06').sort(() => Math.random() - 0.5);
    this.stage = 0;
    this.next = 9;
    this.wave = 0;
    this.ko = 0;
    this.tension = 0;
    this.t = 0;
    this.barkT = 0;
    this.manic = new Manic(this);
    this.visitors = new Visitors(this);
    this.fear = new Fear(this);
    this.armed = new Armed(this);
  }
  // How often riders who rant at the world turn up, 0 (never) to 1 (late at night: usually one, often two). Set it before
  // the first spawn. spawn(place, { manic: true }) forces one on, { manic: false } forces an ordinary passenger.
  get manicRate() {
    return this.manic.rate;
  }
  set manicRate(v) {
    this.manic.rate = v;
  }
  // -- getting on and off
  spawn(place, opt = {}) {
    if (opt.manic ?? this.manic.due(place)) {
      const m = this.manic.spawn(place);
      if (m) return m;
    }
    const c = this.crowd ? this.crowd.cast() : this.pool.shift();
    if (!c) return null;
    const p = new Person(c[0], c[1]);
    p.cast = c;
    p.dir = this;
    if (opt.party) this.crowd.parties.join(p, opt.party); // riding with friends: see parties.js
    this.scene.add(p.root);
    this.people.push(p);
    this.assign(p);
    if (place) this.settle(p);
    return p;
  }
  assign(p) {
    if (this.crowd) return this.crowd.assign(p);
    const free = this.car.seats.filter((s) => s.free);
    const wantSeat = free.length && Math.random() < 0.68;
    p.seat = wantSeat ? pick(free) : null;
    if (p.seat) p.seat.free = false;
    else {
      const dz = pick(this.car.doorZ),
        s = pick([-1, 1]);
      p.stand = {
        x: s * (this.car.H - 0.42) * pick([1, 0.55]),
        z: clamp(dz + R(0.55, -0.55), -this.car.L / 2 + 0.5, this.car.L / 2 - 0.5),
      };
      p.idle = pick(['m_cell_phone_textmessage', 'm_idle_neutral_01', 'm_idle_neutral_04', 'm_headphones_idle']);
    }
  }
  settle(p) {
    p.stopWalk();
    if (p.seat) {
      p.sit = true;
      p.pos.set(p.seat.x, 0, p.seat.z);
      p.yaw = p.seat.yaw;
      p.play(
        pick(
          p.fem
            ? ['f_sit_chair_breathe_01']
            : ['m_sit_chair_idle_neutral_01', 'm_sit_chair_breathe_01', 'm_sit_chair_idle_look_around'],
        ),
        { fade: 0.45, speed: R(1.1, 0.8) },
      );
    } else {
      p.sit = false;
      p.pos.set(p.stand.x, 0, p.stand.z);
      p.yaw = p.stand.yaw ?? Math.atan2(-p.stand.x, R(1, -1));
      p.play(p.idle);
    }
  }
  seatFront(s) {
    return { x: s.x + Math.sin(s.yaw) * 0.42, z: s.z + Math.cos(s.yaw) * 0.42 };
  }
  board(p, side) {
    const d = pick(this.car.doorZ),
      H = this.car.H;
    p.pos.set(side * (H + R(2.6, 1.2)), -0.03, d + R(1, -1));
    p.yaw = (-side * Math.PI) / 2;
    const e = p.seat ? this.seatFront(p.seat) : p.stand,
      pts = [
        { x: side * (H - 0.1), z: d },
        { x: side * 0.3, z: d },
      ];
    if (Math.abs(e.z - d) > 0.8) pts.push({ x: 0, z: e.z });
    pts.push(e);
    p.boarding = true;
    p.walk(pts, R(1.35, 1), 'm_walk_neutral', () => {
      p.boarding = false;
      this.sitDown(p);
    });
  }
  sitDown(p) {
    this.settle0 = 0;
    if (p.seat) {
      p.slide = { t: 0, x: p.pos.x, z: p.pos.z, y0: p.yaw };
      p.sit = true;
      p.play(p.fem ? 'f_sit_chair_breathe_01' : pick(['m_sit_chair_idle_neutral_01', 'm_sit_chair_breathe_01']), { fade: 0.7 });
    } else this.settle(p);
  }
  leave(p, side, clip = 'm_walk_neutral', sp = 1.25) {
    const d = this.car.doorZ.reduce((a, b) => (Math.abs(b - p.pos.z) < Math.abs(a - p.pos.z) ? b : a)),
      H = this.car.H;
    if (p.seat) {
      p.seat.free = true;
      p.seat = null;
    }
    p.sit = false;
    p.leaving = true;
    p.look = null;
    p.twitch = 0;
    p.walk(
      [
        { x: clamp(p.pos.x, -0.3, 0.3), z: p.pos.z },
        { x: 0, z: d },
        { x: side * (H + 0.5), z: d },
        { x: side * (H + 2.2), z: d + R(5, -5) },
      ],
      sp,
      clip,
      () => this.remove(p),
    );
  }
  remove(p) {
    if (p.gone) return;
    this.armed.gone(p);
    p.dispose(this.scene);
    this.people.splice(this.people.indexOf(p), 1);
    if (p.seat) p.seat.free = true;
    if (p.manic) this.manic.pool.push(p.cast);
    else if (!this.crowd) this.pool.push(p.cast);
  }
  station(side, n) {
    // doors just opened
    this.manic.station(side);
    for (const p of [...this.people]) {
      if (p.state === 'down') {
        p.fallTo = 0;
        p.state = 'beaten';
        setTimeout(() => {
          if (p.gone) return;
          this.bark(p, 'ou', 0.9);
          this.leave(p, side, 'm_walk_bruised', 0.8);
        }, 1300);
      } else if (!this.crowd && p.state === 'calm' && !p.boarding && !p.leaving && Math.random() < 0.28)
        setTimeout(() => !p.gone && p.state === 'calm' && this.leave(p, side), R(1600, 200));
    }
    for (let i = 0; i < n; i++)
      setTimeout(
        () => {
          if (!this.over) {
            const p = this.spawn(false);
            if (p) this.board(p, side);
          }
        },
        1500 + i * 520,
      );
  }
  // -- trouble
  get hot() {
    return this.people.filter((p) => ['muttering', 'erratic', 'fixated', 'approach', 'fight'].includes(p.state));
  }
  // an ordinary passenger, hit once too often, hits back
  provoke(p) {
    if (p.state !== 'calm' || p.leaving || p.boarding) return false;
    const s = this.stage;
    p.state = 'muttering';
    p.t = 0;
    p.power = 1 + s * 0.13;
    p.hp = p.max = Math.round(34 + s * 6);
    p.dur = 0.1;
    p.twitch = 0.6;
    p.anger = 0;
    p.style = pick(['boxer', 'wild', 'kicker', 'shover']);
    if (p.sit) p.play(p.fem ? 'f_sit_chair_idle_dust' : 'm_sit_chair_idle_nervous_01', { speed: 1.35 });
    else p.play('m_idle_nervous_02', { speed: 1.2 });
    return true;
  }
  bark(p, k, v = 1) {
    p.barkAt = this.t;
    if (p.manic) return this.manic.bark(p, k, v);
    this.audio.speak(`${k}:${p.voice}:${(Math.random() * CNT[k]) | 0}`, p.pos, v, R(1.06, 0.96));
  }
  update(dt, P, sway, inStation, cam) {
    this.t += dt;
    const hot = this.hot,
      eye = cam.position,
      max = Math.min(4, 1 + Math.floor(this.stage / 2));
    if (!inStation && !this.over) {
      this.next -= dt;
      if (this.next < 0 && hot.length < max) {
        // only ever one of the riders who shout at the world. Ordinary passengers do not start fights
        const p = this.manic.ready(P);
        if (p) this.manic.turn(p, P);
        else this.manic.fetch();
        this.next = p ? Math.max(4, R(19, 12) - this.stage * 1.6) : 4;
      }
    }
    let threat = 0;
    const loud = hot.filter((p) => p.state !== 'muttering').concat(this.manic.loud),
      slot = hot.filter((p) => p.state === 'fight').sort((a, b) => a.pos.distanceToSquared(P.p) - b.pos.distanceToSquared(P.p));
    for (const p of [...this.people]) {
      if (p.slide && !p.seat) p.slide = null; // got up again before they had finished sitting down
      if (p.slide) {
        const s = p.slide;
        s.t = Math.min(1, s.t + dt * 1.7);
        const k = ease(s.t);
        p.pos.x = s.x + (p.seat.x - s.x) * k;
        p.pos.z = s.z + (p.seat.z - s.z) * k;
        p.yaw = s.y0 + Math.atan2(Math.sin(p.seat.yaw - s.y0), Math.cos(p.seat.yaw - s.y0)) * k;
        if (s.t === 1) p.slide = null;
      }
      if (p.state === 'calm') this.calm(p, dt, loud, P, eye);
      else if (p.state === 'manic') this.manic.update(p, dt, P, eye, inStation);
      else if (p.state === 'visitor') this.visitors.update(p, dt, P, eye);
      else if (p.state !== 'down' && p.state !== 'beaten') {
        this.crazy(p, dt, P, eye, slot);
        threat += { muttering: 0.1, erratic: 0.3, fixated: 0.7, approach: 0.9, fight: 1 }[p.state] || 0;
      }
      if (p.gone) continue;
      p.update(dt, sway, eye);
      const fist = p.state === 'fight' || p.state === 'approach';
      if (fist || p.fist) {
        curl(p.bn, fist ? 0.95 : 0);
        p.fist = fist;
      }
      if (p.weapon) this.armed.hold(p, dt);
    }
    this.armed.tick(dt);
    this.fear.tick(dt, P);
    this.manic.tick(dt, P);
    this.crowd?.parties.tick(dt, P, eye);
    this.visitors.tick(dt, P, inStation);
    this.tension += (Math.min(1, threat) - this.tension) * dt * 2;
  }
  cool(p) {
    this.armed.away(p);
    p.state = 'calm';
    p.twitch = 0;
    p.slam = null;
    p.anger = 0;
    p.ignored = 0;
    p.rolled = false;
    p.lean = 0;
    p.idle = 'm_idle_neutral_04';
    const away = clamp(p.pos.z + pick([-1, 1]) * R(4, 2), -this.car.L / 2 + 0.7, this.car.L / 2 - 0.7);
    p.walk([{ x: R(0.3, -0.3), z: away }], 0.9, 'm_walk_neutral', () => p.play(p.idle));
    this.hooks.msg?.('They lost interest in you');
    if (p.manic) this.manic.back(p);
  }
  calm(p, dt, loud, P, eye) {
    // bystanders notice, look, then give the person room
    if (p.leaving || p.boarding) return;
    if (this.fear.calm(p, dt, P)) return;
    let n = null,
      d = 99;
    for (const q of loud) {
      const k = q.pos.distanceTo(p.pos);
      if (k < d) {
        d = k;
        n = q;
      }
    }
    if (this.crowd?.parties.calm(p, dt, n, d, P, eye)) return;
    if (n?.state === 'manic') return this.manic.witness(p, n, d, dt);
    if (n && d < 7) {
      p.look = n.headPos((p.lk ||= V()));
      p.nerve = (p.nerve || 0) + dt;
      if (!this.crowd && !p.sit && d < 2.3 && !p.path.length && p.nerve > 0.8) {
        const dir = Math.sign(p.pos.z - n.pos.z) || 1,
          z = clamp(p.pos.z + dir * 2.4, -this.car.L / 2 + 0.5, this.car.L / 2 - 0.5);
        if (Math.abs(z - p.pos.z) > 0.5) {
          p.walk([{ x: p.pos.x * 0.8, z }], 1.5, 'm_walk_fast_01', () => {
            p.play('m_idle_nervous_02');
          });
          if (Math.random() < 0.35 && this.t - this.barkT > 6) {
            this.barkT = this.t;
            this.audio.speak(`cr:0:${(Math.random() * 7) | 0}`, p.pos, 0.75);
          }
        }
      }
      p.lean = p.sit ? 0.12 : 0;
    } else {
      p.look = this.visitors.glance(p, dt);
      p.nerve = 0;
      p.lean *= 0.95;
      if (!p.sit && !p.path.length && !p.step && p.cur === 'm_idle_nervous_02') p.play(p.idle || 'm_idle_neutral_01');
    }
  }
  go(p, s) {
    if (p.state === 'manic') this.manic.drop(p, s);
    this.armed.settle(p, s);
    p.state = s;
    p.t = 0;
    this.hooks.state?.(p, s);
  }
  crazy(p, dt, P, eye, slot) {
    p.t += dt;
    const d = Math.hypot(P.p.x - p.pos.x, P.p.z - p.pos.z),
      L = this.car.L,
      f = P.forward(),
      stare = d < 9 && (f.x * (p.pos.x - P.p.x) + f.z * (p.pos.z - P.p.z)) / (d || 1) > 0.965;
    p.look = null;
    p.arm.L = p.arm.R = 0;
    p.leg = 0;
    if (p.stun > 0) p.stun -= dt;
    if (p.state === 'muttering') {
      // stage 1: talking to nobody, twitching, eyes darting
      if (p.t > 0.6 && this.t - (p.barkAt || -9) > R(5, 3.4)) this.bark(p, 'mu', 0.55);
      p.lean = 0.1 + Math.sin(p.t * 3) * 0.06;
      if (p.t > p.dur) {
        if (p.seat) {
          p.seat.free = true;
          p.seat = null;
        }
        p.sit = false;
        p.lean = 0;
        p.twitch = 1;
        p.legs = 0;
        p.dur = R(11, 7) * Math.max(0.4, 1 - this.stage * 0.07);
        this.go(p, 'erratic');
        p.nextAct = 0;
      }
    } else if (p.state === 'erratic') {
      // stage 2: up on their feet, pacing, shouting, hitting the poles
      p.nextAct -= dt;
      if (this.t - (p.barkAt || -9) > R(4.2, 2.6)) this.bark(p, 'mu', 1.05);
      const quiet = P.seat && !stare;
      if (stare) {
        p.anger += dt * 1.6;
        p.ignored = 0;
      }
      if (!quiet) p.anger += dt * 0.22;
      if (quiet) {
        // seated and not staring: they have less reason to pick you, and may let it go
        p.t -= dt * 0.55;
        p.ignored = (p.ignored || 0) + dt;
        if (p.ignored > 7 && !p.rolled) {
          p.rolled = true;
          if (Math.random() < Math.max(0.2, 0.7 - this.stage * 0.08)) return this.cool(p);
        }
      }
      if (p.nextAct < 0) {
        const r = Math.random();
        p.stopWalk();
        if (r < 0.5) {
          const z = clamp(
            p.pos.z + R(4.5, 1.8) * (Math.random() < 0.3 ? Math.sign(P.p.z - p.pos.z) : pick([-1, 1])),
            -L / 2 + 0.7,
            L / 2 - 0.7,
          );
          p.walk(
            [
              { x: R(0.28, -0.28), z: p.pos.z },
              { x: R(0.28, -0.28), z },
            ],
            R(1.35, 0.75),
            pick(['m_walk_drunk', 'm_walk_fast_01']),
            () => {
              p.nextAct = 0;
            },
          );
          p.nextAct = 5;
        } else if (r < 0.68) {
          const o = this.car.poles.reduce((a, b) =>
            Math.hypot(b.x - p.pos.x, b.z - p.pos.z) < Math.hypot(a.x - p.pos.x, a.z - p.pos.z) ? b : a,
          );
          p.slam = { o, t: 0, n: 0 };
          p.play('m_idle_angry_01');
          p.nextAct = 2;
        } else {
          p.play(
            pick([
              'm_dancing_aggressive',
              'm_gestic_talk_angry_02',
              'm_gestic_laugh_extreme',
              'm_drunk_gestic_01',
              'm_idle_shake_arms_01',
            ]),
            { speed: 1.15 },
          );
          p.nextAct = R(3.6, 2);
        }
      }
      if (p.slam) {
        const s = p.slam;
        s.t += dt;
        p.face(s.o.x, s.o.z, 1 - Math.exp(-8 * dt));
        const near = Math.hypot(s.o.x - p.pos.x, s.o.z - p.pos.z) < 1.2;
        if (near) {
          const x = (s.t * 1.9) % 1;
          p.arm.R = 0.95;
          p.armT.R.set(s.o.x, 1.35 + 0.35 * Math.sin(x * Math.PI), s.o.z).lerp(
            V(p.pos.x, 1.7, p.pos.z),
            0.25 + 0.3 * Math.sin(x * Math.PI),
          );
          if (Math.floor(s.t * 1.9) > s.n) {
            s.n++;
            this.audio.clang(0.75, s.o);
          }
        }
        if (s.t > 1.9) p.slam = null;
      }
      if (p.t > p.dur || p.anger > 3.4) {
        p.slam = null;
        p.stopWalk();
        this.go(p, 'fixated');
        p.play('m_idle_angry_02', { fade: 0.5, speed: 0.5 });
        p.twitch = 0;
        p.dur = R(2.6, 1.7);
        p.barked = false;
      }
    } else if (p.state === 'fixated') {
      // stage 3: goes quiet, locks onto you
      p.face(P.p.x, P.p.z, 1 - Math.exp(-3 * dt));
      p.look = eye;
      p.lean = 0.09;
      if (p.t > p.dur * 0.6 && !p.barked) {
        p.barked = true;
        this.bark(p, 'th', 1.2);
        p.play('m_gestic_talk_angry_01', { speed: 1.2 });
      }
      if (p.barked) {
        p.arm.R = clamp((p.t - p.dur * 0.6) * 4) * 0.9;
        p.armT.R.copy(eye).setY(1.45);
      }
      if (p.t > p.dur + 0.8) this.go(p, 'approach');
    } else if (p.state === 'approach') {
      p.look = eye;
      const sp = 1.25 + this.stage * 0.16 + (p.style === 'wild' ? 0.6 : 0);
      if (d > this.armed.near(p)) {
        p.moveTo(P.p, sp, dt, this);
      } else {
        this.go(p, 'fight');
        p.cd = R(0.5, 0.15);
      }
      p.lean = 0.12;
    } else if (p.state === 'fight' && !(p.weapon && this.armed.fight(p, dt, d, P, eye, slot))) this.fight(p, dt, d, P, eye, slot);
    if (p.weapon) this.armed.step(p, dt);
  }
  fight(p, dt, d, P, eye, slot) {
    p.look = eye;
    p.cd -= dt * (p.winded > 0 ? 0.65 : 1);
    p.face(P.p.x, P.p.z, 1 - Math.exp(-9 * dt));
    const rank = slot.indexOf(p),
      A = p.atk,
      r = V(Math.cos(p.yaw), 0, -Math.sin(p.yaw)),
      f = V(Math.sin(p.yaw), 0, Math.cos(p.yaw)),
      base = p.pos;
    if (p.stun > 0) {
      p.play('m_idle_shake_arms_01', { speed: 0.6 });
      p.lean = -0.12;
      p.atk = null;
      return;
    }
    const guard = (s, k) => {
      p.arm[s] = k;
      p.armT[s]
        .copy(base)
        .addScaledVector(f, 0.36)
        .addScaledVector(r, s === 'L' ? 0.15 : -0.15);
      p.armT[s].y = 1.38 - guardDrop(p) + Math.sin(p.phase + this.t * 5 + (s === 'L' ? 0 : 1.6)) * 0.025;
    };
    guard('L', 0.92);
    guard('R', 0.92);
    p.lean = 0.1;
    if (A) {
      // wind up where you can see it, then commit
      A.t += dt;
      const w = A.wind,
        h = 0.13,
        x = A.t < w ? -ease(A.t / w) : A.t < w + h ? -1 + 2 * ((A.t - w) / h) : 1 - ease(clamp((A.t - w - h) / A.rec)),
        tgt = V().copy(eye);
      tgt.y -= 0.06;
      const s = A.side;
      if (A.kind === 'kick') {
        p.leg = clamp(x < 0 ? -x * 0.75 : 0.5 + x);
        p.legT.copy(base).addScaledVector(f, x < 0 ? 0.3 : 0.3 + 0.68 * x);
        p.legT.y = x < 0 ? 0.1 + 0.42 * -x : 0.52 + 0.5 * x;
        p.lean = -0.22 * Math.abs(x);
      } else if (!foePose(A, p, x, base, f, r, tgt)) {
        const set = (q) => {
          const back = V()
            .copy(base)
            .addScaledVector(f, 0.02)
            .addScaledVector(r, (q === 'L' ? 1 : -1) * (A.kind === 'hook' ? 0.52 : 0.26));
          back.y = A.kind === 'hook' ? 1.6 : 1.3;
          if (x < 0) p.armT[q].lerp(back, -x);
          else p.armT[q].lerp(A.kind === 'shove' ? tgt.clone().setY(1.36) : tgt, x);
          p.arm[q] = 1;
        };
        A.kind === 'shove' ? (set('L'), set('R')) : set(s);
        p.lean = 0.08 + 0.24 * x;
        p.leanS = (s === 'L' ? -1 : 1) * 0.42 * x;
      }
      if (!A.done && A.t > w + h * 0.75) {
        A.done = true;
        this.audio.whoosh(0.6);
        if (d < A.reach && !(P.act && (P.act.type === 'pole' || P.act.type === 'bar'))) {
          const o = A.kind === 'kick' && P.y > 0.22 ? 'miss' : P.hurt(A.dmg * p.power, p.pos);
          if (o === 'parry') {
            p.stun = 1.3;
            p.recoil = 0.5;
            this.audio.thud(0.9, p.pos);
            this.hooks.msg?.('Parried');
          } else if (o === 'hit') {
            this.audio.thud(1);
            foeLanded(A, p, P);
          }
        }
      }
      if (A.t > w + h + A.rec) {
        p.atk = null;
        p.leanS = 0;
        p.cd = R(1.35, 0.5) / (1 + this.stage * 0.11);
      }
      return;
    }
    const want = rank < 2 ? 1.02 : 2.1;
    if (d > want + 0.16) p.moveTo(P.p, 1.35 + this.stage * 0.13, dt, this);
    else if (d < want - 0.3) {
      p.pos.addScaledVector(f, -dt * 0.9);
      this.clampP(p);
      p.play('m_idle_angry_02', { speed: 1.4 });
    } else p.play('m_idle_angry_02', { speed: 1.4 });
    if (p.cd < 0 && d < 1.5 && rank < 2) {
      const sl = Math.max(0.6, 1 - this.stage * 0.04),
        K = {
          jab: { wind: 0.4, rec: 0.32, dmg: 6, reach: 1.35 },
          hook: { wind: 0.62, rec: 0.5, dmg: 11, reach: 1.38 },
          shove: { wind: 0.46, rec: 0.45, dmg: 5, reach: 1.3 },
          kick: { wind: 0.56, rec: 0.5, dmg: 9, reach: 1.6 },
          ...FOE_KIT,
        };
      const kind = pick(
        {
          boxer: ['jab', 'jab', 'hook', 'upper'],
          wild: ['hook', 'hook', 'shove', 'upper'],
          kicker: ['kick', 'jab', 'round'],
          shover: ['shove', 'hook', 'jab'],
        }[p.style],
      );
      p.atk = { kind, t: 0, side: Math.random() < 0.5 ? 'L' : 'R', ...K[kind], wind: K[kind].wind * sl * (p.winded > 0 ? 1.3 : 1) };
      if (Math.random() < 0.3) this.bark(p, 'at', 1.1);
    }
  }
  clampP(p) {
    const { H, L, blocks } = this.car,
      r = 0.2;
    p.pos.x = clamp(p.pos.x, -H + 0.3, H - 0.3);
    p.pos.z = clamp(p.pos.z, -L / 2 + 0.35, L / 2 - 0.35);
    for (const [x0, x1, z0, z1] of blocks) {
      const cx = clamp(p.pos.x, x0, x1),
        cz = clamp(p.pos.z, z0, z1),
        dx = p.pos.x - cx,
        dz = p.pos.z - cz,
        d = Math.hypot(dx, dz);
      if (d < r) {
        if (d > 1e-4) {
          p.pos.x = cx + (dx / d) * r;
          p.pos.z = cz + (dz / d) * r;
        } else p.pos.x -= Math.sign(p.pos.x) * dt0;
      }
    }
  }
  // the player's blow landed somewhere: who was in front of it?
  strike(P, A, o) {
    const f = P.forward();
    let hits = this.people
        .filter((p) => !p.gone && !A.hit.has(p) && p.state !== 'down' && p.state !== 'beaten')
        .map((p) => {
          const dx = p.pos.x - P.p.x,
            dz = p.pos.z - P.p.z,
            d = Math.hypot(dx, dz);
          return { p, d, c: (dx * f.x + dz * f.z) / (d || 1), bad: p.state !== 'calm' && p.state !== 'manic' && p.state !== 'visitor' };
        })
        .filter(
          (h) => h.d < o.reach && h.c > (h.d < 0.6 ? o.cone - 0.4 : o.cone) && (h.bad || (h.c > 0.93 && h.d < 1.2 && o.n < 4)),
        )
        .sort((a, b) => b.bad - a.bad || a.d - b.d);
    if (o.weapon) hits = hits.filter((h) => fairGame(h.p)); // a blade only ever finds somebody who is attacking
    // in a packed car, a swing at somebody who is fighting you does not start a second fight with a bystander
    if (this.people.some((p) => (p.state === 'fight' || p.state === 'approach') && p.pos.distanceTo(P.p) < 2.4)) hits = hits.filter((h) => h.bad);
    for (const h of hits.slice(0, Math.max(0, o.n - A.hit.size))) {
      A.hit.add(h.p);
      this.damage(h.p, o, P);
    }
  }
  // an ordinary passenger caught by a blow: hurt, frightened, and out of there. They have no wish to fight you
  bumped(p, o, P) {
    p.knock = (p.knock || V()).set(p.pos.x - P.p.x, 0, p.pos.z - P.p.z).normalize().multiplyScalar(p.sit ? 0 : Math.min(1.6, o.knock || 1));
    p.recoil = 0.4;
    p.recoilS = R(0.4, -0.4);
    this.audio.thud(0.6, p.pos, o.zone);
    this.bark(p, 'hu', 0.9);
    this.fear.struck(p, P);
    this.hooks.msg?.('That passenger was minding their own business');
  }
  damage(p, o, P) {
    if (p.state === 'visitor') return this.visitors.struck(p, o, P);
    if (p.state === 'calm') {
      if (p.leaving || p.boarding) return;
      if (this.t - (p.hitAt ?? -99) > 12) p.hits = 0;
      p.hitAt = this.t;
      p.hits = (p.hits || 0) + 1;
      if (p.hits < 3) return this.bumped(p, o, P);
      this.provoke(p);
      if (p.seat) {
        p.seat.free = true;
        p.seat = null;
      }
      p.sit = false;
      p.slide = null;
      p.path = [];
      this.go(p, 'fight');
      p.cd = 0.8;
      this.hooks.msg?.('You kept hitting them. Now they are defending themselves');
    } else if (p.state !== 'fight') {
      if (p.seat) {
        p.seat.free = true;
        p.seat = null;
      }
      p.sit = false;
      p.slam = null;
      p.stopWalk();
      this.go(p, 'fight');
      p.cd = 0.5;
    }
    if (o.move) o = land(this, P, p, o);
    p.hp -= o.dmg;
    p.twitch = 0;
    const d = V(p.pos.x - P.p.x, 0, p.pos.z - P.p.z).normalize();
    p.knock = (p.knock || V()).copy(d).multiplyScalar(o.knock);
    p.recoil = Math.min(0.7, 0.22 + o.dmg * 0.015);
    p.recoilS = R(0.5, -0.5);
    if (o.move) react(p, o, d, P);
    this.armed.struck(p, o);
    if (o.dmg > 16 || Math.random() < 0.35) {
      p.atk = null;
      p.leanS = 0;
      p.cd = Math.max(p.cd || 0, 0.45);
    }
    this.audio.thud(0.7 + o.dmg / 40, p.pos, o.zone);
    if (Math.random() < 0.6) this.bark(p, 'hu', 0.9);
    this.hooks.hit?.(o.dmg, o.fin);
    if (p.hp <= 0) {
      this.armed.drop(p);
      p.state = 'down';
      p.atk = null;
      p.leanS = 0;
      p.arm.L = p.arm.R = p.leg = 0;
      p.look = null;
      p.stopWalk();
      p.fallTo = 1;
      p.yaw = Math.atan2(-d.x, -d.z);
      if (Math.abs(d.x) > 0.6) p.yaw = d.z > 0 ? Math.PI : 0;
      p.play('m_idle_breathe_01', { speed: 0.6 });
      setTimeout(() => !p.gone && this.audio.drop(p.pos), 480);
      this.ko++;
      this.hooks.ko?.(p);
    }
  }
}
const dt0 = 0.02;
Person.prototype.moveTo = function (t, sp, dt, D) {
  const dx = t.x - this.pos.x,
    dz = t.z - this.pos.z,
    d = Math.hypot(dx, dz) || 1;
  let sx = dx / d,
    sz = dz / d;
  for (const q of D.people)
    if (q !== this && (q.state === 'fight' || q.state === 'approach')) {
      const ex = this.pos.x - q.pos.x,
        ez = this.pos.z - q.pos.z,
        e = Math.hypot(ex, ez);
      if (e < 0.75 && e > 0.01) {
        sx += (ex / e) * 0.8;
        sz += (ez / e) * 0.8;
      }
    }
  this.pos.x += sx * sp * dt;
  this.pos.z += sz * sp * dt;
  D.clampP(this);
  this.face(t.x, t.z, 1 - Math.exp(-8 * dt));
  this.play(sp > 2 ? 'm_run_neutral' : 'm_walk_fast_01', { speed: sp / (sp > 2 ? 3 : 1.49) });
};
const base = Person.prototype.update;
Person.prototype.update = function (dt, sway, eye) {
  if (this.knock && this.knock.lengthSq() > 0.001) {
    this.pos.addScaledVector(this.knock, dt);
    this.knock.multiplyScalar(Math.exp(-6 * dt));
    this.dir?.clampP(this);
  }
  base.call(this, dt, sway, eye);
  reel(this, dt);
};
