import * as THREE from 'three';
import { clamp, ease, worldTurn } from './people.js';
import { MOVES, begin, track } from './moves.js';
import { MINE, makeWeapon, openKnife, kick, tickWeapon, wrap } from './weapons.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  Q = () => new THREE.Quaternion(),
  R = (a, b) => b + Math.random() * (a - b),
  smooth = (r, dt) => 1 - Math.exp(-r * dt);

// What the player carries: chosen on the menu, taken out with X, and only ever used on somebody who is attacking.
export const CARRY = { none: 'Nothing', knife: 'Knife', gun: 'Gun' };
// A weapon can hurt people in these states and nobody else: riders, sellers, and those only shouting at the world are safe
const HARM = ['erratic', 'fixated', 'approach', 'fight'];
export const fairGame = (p) => !p.gone && HARM.includes(p.state);
const DRAW = 0.42, // seconds to take it out
  RELOAD = 1.5,
  SEAT = 0.92, // the point in a reload at which the new magazine is in
  BEAT = 0.24, // least time between shots
  BACK = 3; // rounds handed back at each stop

// Same table as the punches, so strikes, step-ins, camera work and reactions all come from moves.js.
// The knife's own path is below, because the blade has to turn as well as travel.
const still = [[0, null], [1, null]];
MOVES.slash = {
  dur: 0.44, st: 12, dmg: MINE.knife.slash, reach: MINE.knife.reach, cone: 0.7, knock: 0.7, n: 1, hit: [0.36, 0.62], woosh: [0.35, 1.5], side: 1, weapon: 'knife', path: still,
  cam: [[0, 0, 0, 0, 0, 0, 0], [0.24, 0.02, -0.05, 0, -0.01, 0, -0.18], [0.52, -0.045, 0.08, -0.01, 0.2, -0.02, 0.4], [1, 0, 0, 0, 0, 0, 0]],
};
MOVES.stab = {
  dur: 0.54, st: 17, dmg: MINE.knife.stab, reach: MINE.knife.reach, cone: 0.8, knock: 1.1, n: 1, hit: [0.36, 0.58], woosh: [0.4, 1.2], weapon: 'knife', path: still,
  cam: [[0, 0, 0, 0, 0, 0, 0], [0.22, 0.02, -0.04, 0, -0.04, -0.01, -0.2], [0.44, -0.04, 0.06, -0.01, 0.24, -0.03, 0.45], [1, 0, 0, 0, 0, 0, 0]],
};
MOVES.shot = { weapon: 'gun' }; // never thrown, only looked up by whoever is hit

// How each thing is held, in camera space: where the palm is, where the weapon points, which way its top faces, and
// how far the blade leans from straight across the fist toward the line of the arm (0 to 1 radian or so)
const HOLD = {
  knife: {
    rest: [0.17, -0.19, -0.42, -0.22, 0.62, -0.75, 0.1, 0.77, 0.64, 0.5],
    low: [0.21, -0.3, -0.36, -0.35, -0.25, -0.9, 0.1, 0.95, -0.3, 0.6],
    block: [0.1, -0.12, -0.34, -0.62, 0.75, -0.25, 0.35, 0.55, 0.76, 0.35],
    off: [-0.13, -0.19, -0.35],
  },
  gun: {
    rest: [0.022, -0.155, -0.43, 0, 0.012, -1, 0, 1, 0, 0],
    low: [0.05, -0.27, -0.33, -0.1, -0.62, -0.78, 0, 0.78, -0.62, 0],
    block: [0.09, -0.17, -0.3, -0.35, 0.86, -0.36, 0.1, 0.4, 0.9, 0],
    off: [-0.1, -0.12, -0.31],
  },
};
// [time, palm x y z, point x y z, top x y z, lean]; null = wherever it is being held
const CUT = {
  // forehand, right to left, palm up; the edge leads
  R: [[0, null], [0.22, 0.36, -0.03, -0.36, 0.55, 0.8, 0.1, 0.6, -0.35, 0.7, 0.35], [0.42, 0.14, -0.06, -0.62, 0.1, 0.18, -0.95, 0.95, 0.3, 0.12, 0.7], [0.56, -0.13, -0.13, -0.56, -0.7, 0.02, -0.7, 0.7, 0.35, -0.62, 0.7], [0.68, -0.21, -0.19, -0.42, -0.9, 0.05, -0.35, 0.35, 0.5, -0.75, 0.5], [1, null]],
  // backhand, palm down
L: [[0, null], [0.22, -0.13, -0.14, -0.37, -0.8, 0.55, -0.1, -0.35, 0.1, 0.9, 0.35], [0.42, 0.06, -0.15, -0.58, -0.3, 0.55, -0.8, -0.93, 0.2, 0.25, 0.5], [0.56, 0.27, -0.17, -0.55, 0.3, 0.62, -0.72, -0.9, 0.35, -0.1, 0.5], [0.68, 0.33, -0.2, -0.43, 0.35, 0.65, -0.6, -0.5, 0.75, -0.1, 0.45], [1, null]],
stab: [[0, null], [0.22, 0.24, -0.22, -0.25, -0.12, 0.22, -0.95, -0.35, 0.9, 0.2, 0.8], [0.42, 0.06, -0.15, -0.74, -0.06, 0.28, -0.95, -0.4, 0.88, 0.26, 0.85], [0.54, 0.06, -0.16, -0.72, -0.06, 0.26, -0.95, -0.4, 0.88, 0.26, 0.85], [1, null]],
};
const HIP = [0.27, -0.66, -0.16, 0, -0.7, -0.7, 0, 0.7, -0.7, 0.3]; // out of sight, where it is carried
const PALM = V(0.072, 0.027, 0); // the middle of a closed fist, from the wrist. Fingers run along +X, the palm faces +Y

const a1 = V(),
  a2 = V(),
  a3 = V(),
  q1 = Q(),
  q2 = Q(),
  q3 = Q(),
  mx = new THREE.Matrix4();
const ORIGIN = V();
// the weapon's rotation (+Z along d, +Y toward u)
const aim = (d, u, out) => out.setFromRotationMatrix(mx.lookAt(d, ORIGIN, u));
// the hand's rotation inside the weapon's frame
function grip(kind, lean, out) {
  // gun: the fingers run along the barrel with the forefinger on top. knife: the blade leaves on the thumb's side
  if (kind === 'gun') mx.makeBasis(a1.set(0, 0, 1), a2.set(1, 0, 0), a3.set(0, 1, 0));
  else {
    const c = Math.cos(lean),
      s = Math.sin(lean);
    mx.makeBasis(a1.set(0, -c, s), a2.set(1, 0, 0), a3.set(0, s, c));
  }
  return out.setFromRotationMatrix(mx);
}
// left hand round the front of the right one, fingers forward and across, in the gun's frame
const CUP = { at: V(0.028, -0.035, 0.034), q: Q() };
a1.set(-0.42, -0.42, 0.8).normalize(); // fingers
a3.crossVectors(a1, a2.set(-0.85, 0, -0.44)).normalize();
CUP.q.setFromRotationMatrix(mx.makeBasis(a1, a2.crossVectors(a3, a1), a3));

export class Loadout {
  constructor(P, dir, scene, kind) {
    Object.assign(this, { P, dir, scene, kind, audio: P.audio });
    const M = MINE[kind];
    this.drawn = false; // meant to be in hand
    this.k = 0; // 0 at the hip, 1 up
    this.rounds = M.rounds || 0;
    this.spare = M.spare || 0;
    this.obj = makeWeapon(kind);
    this.obj.visible = false;
    this.obj.traverse((o) => (o.castShadow = false)); // your sleeves cast none either
    scene.add(this.obj);
    this.low = 0; // 1 = pointed at the floor
    this.tight = 0;
    this.beat = 0;
    this.quiet = 0; // seconds in hand with nobody to use it on
    this.heat = 0; // how much the last few shots have spoiled the aim
    this.jump = 0; // recoil, 1 just after a shot
    this.n = 0;
    this.pose = [...HIP];
    this.q = Q();
    this.lagX = this.lagY = 0;
    this.line = null;
    if (kind === 'gun') this.fx = new Effects(scene, this.obj);
  }
  get out() {
    return this.drawn && this.k > 0.55 && !this.busy;
  }
  // hands needed elsewhere. It comes back by itself afterwards
  get busy() {
    const P = this.P,
      t = P.act?.type,
      v = this.dir.visitors;
    return !!(P.seat || t === 'pole' || t === 'bar' || this.reading || v.reach || v.eat);
  }
  get empty() {
    return this.kind === 'gun' && !this.rounds && !this.spare;
  }
  // ---- taking it out and putting it away
  toggle() {
    if (this.drawn) this.putAway();
    else if (this.P.seat) this.dir.hooks.msg?.('Stand up first');
    else this.take();
  }
  take() {
    const P = this.P;
    if (this.drawn || P.seat || P.hp <= 0) return;
    this.drawn = true;
    this.n = 0;
    P.held = null;
    this.audio.draw(P.p, this.kind);
    this.dir.fear?.alarm(this.kind, P.p, null);
  }
  putAway() {
    this.drawn = false;
    this.next = this.load = null;
  }
  // ---- a click. False leaves it to the fists
  use(keys = this.P.keys || {}) {
    const P = this.P;
    if (P.seat || P.hp <= 0) return false;
    if (!this.drawn) {
      if (this.empty || !this.threat()) return false;
      this.take();
    }
    if (this.busy) return false;
    this.next = { t: 1, keys: { ...keys } }; // carried out as soon as the hands are free
    return true;
  }
  threat() {
    // somebody close who is on to you
    const r = this.kind === 'gun' ? 5 : 2.6;
    return this.dir.people.some((p) => fairGame(p) && p.state !== 'erratic' && p.pos.distanceTo(this.P.p) < r);
  }
  act(keys) {
    // true once the click has been dealt with
    const P = this.P;
    if (this.k < 1 || P.act) return false;
    if (this.kind === 'knife') {
      if (this.rest > 0) return false;
      if (this.wrongPerson()) return this.refuse();
      const stab = keys.KeyS || keys.KeyW,
        m = stab ? 'stab' : 'slash';
      if (P.st < MOVES[m].st) return true;
      if (!(this.chain > 0)) this.n = 0;
      begin(P, m, stab || this.n % 2 === 0 ? 'R' : 'L');
      if (stab) this.n = 0;
      else if (++this.n === 3) this.rest = MOVES.slash.dur + 0.4; // three is all anyone manages before resetting
      this.chain = MOVES[m].dur + 0.5;
      this.audio.slash(P.p, stab ? 0.6 : 1);
      this.live = P.act;
      return true;
    }
    if (this.beat > 0) return false;
    if (this.load) return true;
    if (!this.rounds) {
      this.audio.click(P.p);
      if (!this.spare) {
        this.dir.hooks.msg?.('Out of rounds');
        this.putAway();
      }
      return true;
    }
    const l = this.scan(0.05);
    if (l && !fairGame(l.p)) return this.refuse();
    if (this.low > 0.25) return false; // still coming up
    return this.fire();
  }
  refuse(t = 'Not at them') {
    this.no = 0.45;
    this.dir.hooks.msg?.(t);
    return true;
  }
  // the knife stays down if the only person in front of it has done nothing
  wrongPerson() {
    const P = this.P,
      f = P.forward(a1);
    let bad = false,
      other = false;
    for (const p of this.dir.people) {
      const dx = p.pos.x - P.p.x,
        dz = p.pos.z - P.p.z,
        d = Math.hypot(dx, dz),
        c = (dx * f.x + dz * f.z) / (d || 1);
      if (p.gone || d > 2.6) continue;
      if (fairGame(p)) bad ||= c > 0.6;
      else other ||= c > 0.8 && d < 1.45;
    }
    return other && !bad;
  }
  // ---- the gun
  reload() {
    if (this.kind !== 'gun' || !this.out || this.load || this.rounds === MINE.gun.rounds) return;
    if (!this.spare) return void this.dir.hooks.msg?.('No more rounds');
    this.load = { t: 0, was: this.rounds };
    this.next = null;
    this.audio.reload(this.P.p);
  }
  resupply() {
    // some come back at each stop: enough to matter, never enough to live on
    if (this.kind === 'gun') this.spare = Math.min(MINE.gun.spare, this.spare + BACK);
  }
  // first person along a line from the eye. pad widens everyone who must not be hit
  scan(pad = 0, from = this.P.camera.position, d = this.look(a3)) {
    let best = null;
    for (const p of this.dir.people) {
      if (p.gone) continue;
      const dx = p.pos.x - from.x,
        dz = p.pos.z - from.z,
        s = Math.max(0, dx * d.x + dz * d.z);
      if (Math.hypot(dx - d.x * s, dz - d.z * s) > 2.2) continue;
      const h = body(p, from, d, fairGame(p) ? 0 : pad);
      if (h && (!best || h.t < best.t)) best = { p, ...h };
    }
    return best;
  }
  look(o) {
    return o.set(0, 0, -1).transformDirection(this.P.camera.matrixWorld);
  }
  fire() {
    const P = this.P,
      D = this.dir,
      C = P.camera,
      from = C.position,
      straight = this.look(V()),
      move = Math.hypot(P.v.x, P.v.z),
      s = 0.004 + Math.min(1, move / 2.5) * 0.02 + (P.y > 0 ? 0.03 : 0) + this.heat * 0.018,
      an = R(Math.PI * 2, 0),
      r = Math.sqrt(Math.random()) * s,
      d = straight.clone().add(a1.set(Math.cos(an) * r, Math.sin(an) * r, 0).applyQuaternion(C.quaternion)).normalize();
    let hit = this.scan(0, from, d);
    if (hit && !fairGame(hit.p)) hit = this.scan(0, from, d.copy(straight)); // a wild one never finds a bystander
    if (hit && !fairGame(hit.p)) return this.refuse();
    ray.set(from, d);
    ray.near = 0.2;
    ray.far = 40;
    // a pole a few centimetres wide is no cover: shoot past it rather than waste the round
    const wall = ray.intersectObject(this.P.car.group, true).find((w) => !hit || !P.car.poles.some((o) => Math.hypot(o.x - w.point.x, o.z - w.point.z) < 0.05)),
      { H, L } = P.car;
    if ((!wall || Math.abs(wall.point.x) > H + 0.25 || Math.abs(wall.point.z) > L / 2 + 0.25) && !hit && this.doorsOpen)
      return this.refuse('Not onto the platform');
    this.rounds--;
    this.beat = BEAT;
    this.jump = 1;
    this.heat = Math.min(2, this.heat + 0.8);
    P.kick.y += 0.045;
    P.kick.x += R(0.014, -0.014);
    P.pitch = clamp(P.pitch + 0.008, -1.35, 1.35);
    P.shake = Math.max(P.shake, 0.12);
    this.audio.shot(P.p);
    D.fear?.alarm('shot', P.p, null);
    this.fx.shot();
    kick(this.obj);
    if (hit && (!wall || hit.t < wall.distance + 0.05)) {
      const o = {
        weapon: 'gun', move: 'shot', zone: hit.zone === 'head' ? 'head' : 'body', knock: 1.7, n: 1,
        dmg: MINE.gun.shot * { head: 1.7, body: 1, limb: 0.65 }[hit.zone],
      };
      this.last = { p: hit.p, zone: hit.zone, dmg: o.dmg };
      D.damage(hit.p, o, P);
      if (hit.p.state === 'fight') hit.p.stun = Math.max(hit.p.stun || 0, 0.55);
    } else if (wall) this.fx.impact(wall, P.car, d);
    return true;
  }
  // ---- every frame, before the player moves
  tick(dt) {
    const P = this.P;
    this.beat -= dt;
    this.rest = Math.max(0, (this.rest || 0) - dt);
    this.chain = Math.max(0, (this.chain || 0) - dt);
    this.no = Math.max(0, (this.no || 0) - dt);
    this.heat *= Math.exp(-2.6 * dt);
    this.fx?.tick(dt);
    tickWeapon(this.obj, dt);
    if (this.kind === 'knife') openKnife(this.obj, ease(clamp(this.k * 2.4 - 1.4))); // it opens on the way up
    if (P.hp <= 0) return this.fall(dt);
    if (P.seat && this.drawn) this.putAway();
    // nobody left to point it at: back in the pocket, or nobody will ever get on this car again
    if (!this.drawn || this.load || this.next || this.dir.people.some((p) => fairGame(p) && p.pos.distanceTo(P.p) < 9)) this.quiet = 0;
    else if ((this.quiet += dt) > 7) this.putAway();
    if (this.live && (this.live !== P.act || this.live.hit.size)) {
      if (this.live.hit.size) this.audio.stab([...this.live.hit][0].pos, this.live.move === 'stab' ? 1 : 0.6);
      this.live = null;
    }
    if (this.busy) this.next = this.load = null;
    if (this.load) {
      const l = this.load;
      l.t += dt;
      if (l.t > 0.3 && !l.fell) {
        l.fell = true;
        this.fx.magazine();
      }
      if (l.t > SEAT && !l.done) {
        l.done = true;
        const n = Math.min(MINE.gun.rounds - this.rounds, this.spare);
        this.rounds += n;
        this.spare -= n;
      }
      if (l.t > RELOAD) this.load = null;
    }
    if (this.next && (this.act(this.next.keys) || (this.next && (this.next.t -= dt) < 0))) this.next = null;
  }
  // you are down: it leaves your hand
  fall(dt) {
    const o = this.obj;
    this.next = this.load = null;
    if (!o.visible || (this.down ||= { v: V(R(0.6, -0.6), 0.4, R(0.6, -0.6)), w: R(5, 3) }).done) return;
    const d = this.down;
    this.drawn = false;
    d.v.y -= 9.5 * dt;
    o.position.addScaledVector(d.v, dt);
    o.rotateX(d.w * dt);
    if (o.position.y > 0.03) return;
    o.position.y = 0.03;
    a1.set(0, 0, 1).applyQuaternion(o.quaternion).setY(0).normalize();
    aim(a1, a2.set(-a1.z, 0.05, a1.x), o.quaternion);
    d.done = true;
    this.audio.clatter(o.position);
  }
  // ---- the pose. hold() moves the hand targets before the arms are solved, place() turns the hands and sets it in them
  hold(h, C, dt, B) {
    const P = this.P,
      A = P.act,
      S = HOLD[this.kind],
      up = this.drawn && !this.busy;
    if (this.down) return;
    this.k = clamp(this.k + clamp((up ? 1 : 0) - this.k, -dt / (this.busy ? 0.12 : DRAW), dt / DRAW));
    this.obj.visible = false;
    this.held = false;
    if (!this.k || P.gripAt || (P.seat && P.sitK > 0.35)) {
      this.pose = [...HIP];
      if (P.gripAt) this.k = 0;
      this.fx?.hide();
      return;
    }
    // what is in front decides how far out it can be held
    const kn = this.kind === 'knife',
      l = this.k > 0.5 ? this.scan(0.05) : null,
      room = Math.min(this.toWall(C), l ? l.t : 9),
      wary = this.no > 0 || (!kn && l && l.t < 14 && !fairGame(l.p));
    this.line = l;
    this.tight += (clamp((kn ? 0.75 - room : 0.95 - room) / 0.45) - this.tight) * smooth(10, dt);
    const lowTo = A?.move && MOVES[A.move].weapon ? 0 : wary ? 1 : this.toWall(C) < 0.62 ? 0.85 : 0;
    this.low += (lowTo - this.low) * smooth(lowTo > this.low ? 9 : 16, dt);
    const g = P.block && !(this.next || this.beat > 0),
      want = mix(S.rest, S.low, ease(clamp(this.low)));
    if (g) want.splice(0, 10, ...S.block);
    // walking bob, and the arms swinging out to balance a kick, come from the bare-handed pose
    const bx = h.R.x - (P.block ? 0.085 : 0.2),
      by = h.R.y - (P.block ? -0.13 : -0.29);
    // it trails a little behind a quick turn
    const dy = Math.atan2(Math.sin(P.yaw - (this.yaw ?? P.yaw)), Math.cos(P.yaw - (this.yaw ?? P.yaw))) / dt,
      dp = (P.pitch - (this.pitch ?? P.pitch)) / dt;
    this.yaw = P.yaw;
    this.pitch = P.pitch;
    this.lagX += (clamp(dy * 0.012, -0.035, 0.035) - this.lagX) * smooth(9, dt);
    this.lagY += (clamp(-dp * 0.01, -0.025, 0.025) - this.lagY) * smooth(9, dt);
    want[0] += bx + this.lagX;
    want[1] += by + this.lagY - clamp(P.vy * (P.y > 0 ? 1 : 0) * 0.008, -0.03, 0.03);
    want[2] += this.tight * (kn ? 0.07 : 0.1) * (1 - this.low);
    want[3] -= this.lagX * 2.5;
    const cut = A?.move && (A.move === 'stab' ? CUT.stab : A.move === 'slash' ? CUT[A.side] : null);
    if (this.k < 1) {
      const w = ease(clamp(this.k * 2 - 1));
      this.pose = mix(HIP, want, w);
    } else if (cut) {
      this.pose = track(cut.map((q) => (q[1] === null ? [q[0], ...want] : q)), clamp(A.t / A.dur));
      this.pose[2] += this.tight * 0.1;
    } else {
      const s = smooth(24, dt);
      this.pose = this.pose.map((x, i) => x + (want[i] - x) * s);
    }
    const p = [...this.pose];
    if (this.load) this.reloading(p);
    this.jump *= Math.exp(-13 * dt);
    if (!kn) {
      // the barrel flips up and the whole thing comes back at you
      p[2] += 0.05 * this.jump;
      p[1] += 0.012 * this.jump;
      p[4] += 0.24 * this.jump;
      p[8] += 0.24 * this.jump;
    }
    const d = a1.set(p[3], p[4], p[5]).normalize(),
      u = a2.set(p[6], p[7], p[8]).normalize();
    if (Math.abs(d.dot(u)) > 0.98) u.set(0, 1, 0.1);
    aim(d, u, this.q);
    grip(this.kind, p[9], q1);
    this.hand = (this.hand || Q()).copy(this.q).multiply(q1); // the hand, still in camera space
    const show = this.k > 0.5,
      w = show ? 1 : ease(this.k * 2);
    a3.copy(PALM).applyQuaternion(this.hand);
    a1.set(p[0], p[1], p[2]).sub(a3);
    if (!show) a1.set(HIP[0], HIP[1], HIP[2]);
    h.R.lerp(a1, w);
    const base = P.block ? [-0.085, -0.12] : [-0.19, -0.27];
    if (kn || g || this.k < 1) {
      a2.set(...S.off);
      if (!P.block) h.L.lerp(a2.set(S.off[0] + h.L.x - base[0], S.off[1] + h.L.y - base[1], S.off[2] + (h.L.z + 0.43)), w * (kn ? 1 : 0.5));
      this.cup = 0;
    } else {
      this.cup = 1;
      this.cupAt(h, p);
    }
    this.held = true;
    this.obj.visible = show;
    B.grip += (1 - B.grip) * 0.5;
  }
  cupAt(h, p) {
    // the supporting hand, except while it is off fetching a magazine
    const away = this.load ? this.load.off : 0;
    this.left = (this.left || Q()).copy(this.q).multiply(CUP.q);
    a1.copy(CUP.at).applyQuaternion(this.q).add(a2.set(p[0], p[1], p[2]));
    a1.sub(a3.set(PALM.x, PALM.y, 0).applyQuaternion(this.left));
    if (away) a1.lerp(a2.set(-0.2, -0.62, -0.2), away);
    h.L.copy(a1);
  }
  reloading(p) {
    // muzzle up and tipped over so the well faces the free hand; old one drops, new one goes in, back up
    const t = this.load.t,
      w = ease(clamp(t / 0.25)) * (1 - ease(clamp((t - 1.1) / 0.36))),
      bump = Math.exp(-(((t - SEAT) / 0.05) ** 2));
    this.load.off = ease(clamp((t - 0.12) / 0.24)) * (1 - ease(clamp((t - 0.55) / 0.33)));
    const to = [0.09, -0.13, -0.35, -0.3, 0.42, -0.85, 0.55, 0.75, 0.3, 0];
    for (let i = 0; i < 9; i++) p[i] += (to[i] - p[i]) * w;
    p[1] += 0.016 * bump;
  }
  toWall(C) {
    const { H, L } = this.P.car,
      d = this.look(a1);
    return Math.min(
      Math.abs(d.x) > 1e-3 ? (H - C.position.x * Math.sign(d.x)) / Math.abs(d.x) : 99,
      Math.abs(d.z) > 1e-3 ? (L / 2 - C.position.z * Math.sign(d.z)) / Math.abs(d.z) : 99,
    );
  }
  place(B, C) {
    if (this.down || !this.held) return;
    if (!this.obj.visible) return this.fx?.hide();
    const b = B.b;
    C.getWorldQuaternion(q3);
    turnHand(b, 'R', q1.copy(q3).multiply(this.hand));
    wrap(b, 'R', this.kind);
    b.Bip01_R_Hand.updateWorldMatrix(false, true);
    const o = this.obj;
    o.quaternion.copy(q3).multiply(this.q);
    o.position.copy(PALM).applyMatrix4(b.Bip01_R_Hand.matrixWorld);
    if (this.kind === 'gun') {
      if (this.cup) {
        const f = 1 - (this.load?.off || 0);
        if (f > 0.5) {
          turnHand(b, 'L', q1.copy(q3).multiply(this.left));
          fingers(b, 'L', { 0: 0.2, 1: 0.8, 2: 0.82, 3: 0.84, 4: 0.86 });
        }
      }
    }
    o.updateMatrixWorld(true);
    this.fx?.carry(this, b);
  }
  // ---- words for the HUD
  get label() {
    return this.kind === 'gun' ? ['Gun', `${this.rounds} / ${this.spare}`] : ['Knife', this.drawn ? 'In hand' : 'Put away'];
  }
  hint(near) {
    if (this.P.seat || this.P.hp <= 0) return '';
    if (!this.drawn) return near && !this.empty ? `X: take out your ${this.kind}` : '';
    if (this.kind === 'gun' && !this.load && this.spare && (this.rounds === 0 || (!near && this.rounds < 3))) return 'R: reload';
    return '';
  }
  dispose() {
    this.scene.remove(this.obj);
    // its geometry and materials are shared by every other one like it
    this.fx?.dispose();
    this.dir = this.P = null;
  }
}
const mix = (a, b, w) => a.map((x, i) => x + (b[i] - x) * w);
const ray = new THREE.Raycaster();
function scrap(g) {
  g.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [o.material].flat()) m?.dispose();
    if (o.isInstancedMesh) o.dispose();
  });
}
function turnHand(b, s, q) {
  // set the hand's rotation in the world, letting the forearm take half the roll as a real one does
  const F = b[`Bip01_${s}_Forearm`],
    H = b[`Bip01_${s}_Hand`],
    ax = V().setFromMatrixPosition(H.matrixWorld).sub(V().setFromMatrixPosition(F.matrixWorld)).normalize();
  H.getWorldQuaternion(q2).invert().premultiply(q);
  let t = 2 * Math.atan2(q2.x * ax.x + q2.y * ax.y + q2.z * ax.z, q2.w);
  t = Math.atan2(Math.sin(t), Math.cos(t));
  worldTurn(F, q2.setFromAxisAngle(ax, t * 0.55));
  H.parent.getWorldQuaternion(q2);
  H.quaternion.copy(q2.invert().multiply(q));
  H.updateWorldMatrix(false, true);
}
function fingers(b, s, k) {
  // like curl() in people.js, one finger at a time
  for (let f = 0; f < 5; f++)
    for (const j of ['', '1', '2']) {
      const x = b[`Bip01_${s}_Finger${f}${j}`];
      if (x?.userData.q) x.quaternion.copy(x.userData.q).multiply(q2.setFromAxisAngle(a1.set(0, 0, 1), k[f] * (f ? (j === '' ? 1.35 : 1.5) : 0.45)));
    }
  b[`Bip01_${s}_Hand`].updateWorldMatrix(false, true);
}
// ---- people as capsules on their own bones, so sitting, crouching and lying down all count
const PARTS = [
  ['pelvis', 'neck', 0.175, 'body'],
  ['Lthigh', 'Lcalf', 0.095, 'limb'],
  ['Rthigh', 'Rcalf', 0.095, 'limb'],
  ['Lcalf', 'Lfoot', 0.07, 'limb'],
  ['Rcalf', 'Rfoot', 0.07, 'limb'],
  ['Larm', 'Lfore', 0.065, 'body'],
  ['Rarm', 'Rfore', 0.065, 'body'],
  ['Lfore', 'Lhand', 0.05, 'limb'],
  ['Rfore', 'Rhand', 0.05, 'limb'],
];
const A0 = V(),
  B0 = V(),
  D0 = V();
function body(p, o, d, pad) {
  let best = null;
  const put = (r, zone) => {
    const t = capsule(o, d, A0, B0, r + pad);
    if (t !== null && (!best || t < best.t)) best = { t, zone };
  };
  for (const [a, b, r, zone] of PARTS) {
    A0.setFromMatrixPosition(p.b[a].matrixWorld);
    B0.setFromMatrixPosition(p.b[b].matrixWorld);
    put(r, zone);
  }
  // the head bone is at the jaw; the skull is above it, wherever the neck is leaning
  A0.setFromMatrixPosition(p.b.neck.matrixWorld);
  B0.setFromMatrixPosition(p.b.head.matrixWorld);
  D0.copy(B0).sub(A0).normalize();
  A0.copy(B0).addScaledVector(D0, 0.05);
  B0.addScaledVector(D0, 0.12);
  const was = best;
  best = null;
  put(0.108, 'head');
  return best && (!was || best.t < was.t + 0.06) ? best : was;
}
function capsule(o, d, a, b, r) {
  // where a ray enters it, near enough: closest approach of ray and segment
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z,
    wx = a.x - o.x, wy = a.y - o.y, wz = a.z - o.z,
    uu = ux * ux + uy * uy + uz * uz,
    ud = ux * d.x + uy * d.y + uz * d.z,
    uw = ux * wx + uy * wy + uz * wz,
    dw = d.x * wx + d.y * wy + d.z * wz,
    k = uu - ud * ud,
    s = clamp(k > 1e-6 ? (ud * dw - uw) / k : 0),
    t = Math.max(0, dw + ud * s),
    x = wx + ux * s - d.x * t,
    y = wy + uy * s - d.y * t,
    z = wz + uz * s - d.z * t,
    m = x * x + y * y + z * z;
  return m < r * r ? Math.max(0, t - Math.sqrt(r * r - m)) : null;
}

// ---- light, smoke, brass, sparks and the marks a round leaves. All made once and reused
class Effects {
  constructor(scene, gun) {
    Object.assign(this, { scene, gun });
    const g = (this.g = new THREE.Group());
    this.tex = glowTexture();
    this.smoke = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.tex, color: '#b9bcc0', transparent: true, depthWrite: false, opacity: 0 }));
    this.light = new THREE.PointLight('#ffb870', 0, 9, 1.6); // always in the scene, so the first shot does not rebuild every shader
    const brass = new THREE.MeshStandardMaterial({ color: '#c9a04a', roughness: 0.3, metalness: 0.9 }),
      cg = new THREE.CylinderGeometry(0.0048, 0.0048, 0.019, 8);
    this.brass = Array.from({ length: 6 }, () => Object.assign(new THREE.Mesh(cg, brass), { visible: false }));
    this.brass.forEach((m) => (m.userData.v = V()));
    const mg = new THREE.BoxGeometry(0.02, 0.09, 0.032),
      mm = new THREE.MeshStandardMaterial({ color: '#1b1c1e', roughness: 0.45, metalness: 0.7 });
    this.mag = new THREE.Mesh(mg, mm); // in the left hand
    this.old = Object.assign(new THREE.Mesh(mg, mm), { visible: false }); // on its way to the floor
    this.old.userData.v = V();
    this.bits = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(14 * 3), 3)),
      new THREE.PointsMaterial({ map: this.tex, color: '#ffcf8a', size: 0.035, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.bits.material.color.multiplyScalar(4);
    this.bits.frustumCulled = false;
    this.bv = Array.from({ length: 14 }, () => V());
    this.marks = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.011, 10),
      new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      18,
    );
    this.marks.frustumCulled = false;
    this.marks.count = this.mn = 0;
    g.add(this.smoke, this.light, this.mag, this.old, this.bits, this.marks, ...this.brass);
    scene.add(g);
    this.t = this.bt = this.st = 9;
    this.bn = 0;
    this.hide();
    this.bits.visible = this.smoke.visible = false;
  }
  hide() {
    this.mag.visible = false;
  }
  shot() {
    this.t = this.st = 0;
    this.eject = true;
  }
  carry(w, b) {
    // follows the gun once it is in the hand for this frame
    const g = this.gun,
      tip = a1.copy(g.userData.tip).applyMatrix4(g.matrixWorld);
    this.light.position.copy(tip).addScaledVector(a2.set(0, 0, 1).applyQuaternion(g.quaternion), 0.12);
    if (this.st === 0) {
      this.smoke.position.copy(tip);
      this.smoke.quaternion.copy(w.P.camera.quaternion);
    }
    if (this.eject) {
      this.eject = false;
      const c = this.brass[this.bn++ % 6];
      c.visible = true;
      c.position.copy(a2.set(-0.012, 0.055, 0.03).applyMatrix4(g.matrixWorld));
      c.userData.v.set(-R(2, 1.5), R(1.2, 0.8), -R(0.5, 0.1)).applyQuaternion(g.quaternion); // -X is your right
      c.userData.w = R(30, 15);
      c.userData.t = 0;
    }
    const l = w.load;
    this.mag.visible = !!l && l.t > 0.4 && l.t < SEAT;
    if (this.mag.visible) {
      // carried by the foot, then up into the grip
      const h = b.Bip01_L_Hand,
        k = ease(clamp((l.t - 0.72) / 0.16));
      this.mag.position.set(0.09, 0.03, -0.03).applyMatrix4(h.matrixWorld).lerp(a2.set(0, -0.055, -0.022).applyMatrix4(g.matrixWorld), k);
      this.mag.quaternion.copy(g.quaternion).multiply(q2.setFromAxisAngle(a2.set(1, 0, 0), 0.2));
    }
  }
  magazine() {
    const g = this.gun;
    this.old.visible = true;
    this.old.position.copy(a1.set(0, -0.07, -0.005).applyMatrix4(g.matrixWorld));
    this.old.quaternion.copy(g.quaternion);
    this.old.userData.v.set(0, -0.6, 0);
    this.old.userData.t = 0;
    this.old.userData.w = 4;
  }
  impact(hit, car, d) {
    const n = hit.face ? a1.copy(hit.face.normal).transformDirection(hit.object.matrixWorld) : a1.copy(d).negate();
    if (n.dot(d) > 0) n.negate();
    this.bt = 0;
    this.bits.visible = true;
    const P = this.bits.geometry.attributes.position;
    this.bv.forEach((v, i) => {
      P.setXYZ(i, ...a2.copy(hit.point).addScaledVector(n, 0.01).toArray());
      v.set(R(1, -1), R(1, -1), R(1, -1)).multiplyScalar(1.3).addScaledVector(n, R(2.6, 0.6));
    });
    P.needsUpdate = true;
    const { x, z } = hit.point;
    if (Math.abs(x) > car.H - 0.25 && car.doorZ.some((q) => Math.abs(q - z) < 0.75)) return; // doors slide out from under a mark
    q2.setFromUnitVectors(a2.set(0, 0, 1), n);
    this.marks.setMatrixAt(this.mn++ % 18, mx.compose(a2.copy(hit.point).addScaledVector(n, 0.002), q2, a3.setScalar(R(1.2, 0.8))));
    this.marks.count = Math.min(18, this.mn);
    this.marks.instanceMatrix.needsUpdate = true;
  }
  tick(dt) {
    this.t += dt;
    this.light.intensity = this.t < 0.03 ? 5 : this.t < 0.2 ? 5 * Math.exp(-(this.t - 0.03) * 34) : 0;
    this.st += dt;
    this.smoke.visible = this.st < 0.6;
    if (this.smoke.visible) {
      this.smoke.position.y += dt * 0.12;
      this.smoke.scale.setScalar(0.08 + this.st * 0.4);
      this.smoke.material.opacity = 0.16 * (1 - this.st / 0.6);
    }
    this.bt += dt;
    if (this.bits.visible) {
      const P = this.bits.geometry.attributes.position;
      this.bv.forEach((v, i) => {
        v.y -= 7 * dt;
        P.setXYZ(i, P.getX(i) + v.x * dt, P.getY(i) + v.y * dt, P.getZ(i) + v.z * dt);
      });
      P.needsUpdate = true;
      this.bits.material.opacity = clamp(1 - this.bt / 0.28);
      this.bits.visible = this.bt < 0.28;
    }
    for (const c of [...this.brass, this.old])
      if (c.visible) {
        const u = c.userData,
          low = c === this.old ? 0.016 : 0.006;
        if ((u.t += dt) > 12) c.visible = false;
        if (u.v.lengthSq() < 0.02 && c.position.y <= low) continue;
        u.v.y -= 9.5 * dt;
        c.position.addScaledVector(u.v, dt);
        c.rotateX(u.w * dt);
        if (c.position.y < low) {
          // bounces once or twice and lies flat
          c.position.y = low;
          u.v.set(u.v.x * 0.5, u.v.y < -1 ? -u.v.y * 0.3 : 0, u.v.z * 0.5);
          u.w *= 0.5;
          c.rotation.set(0, c.rotation.y, Math.PI / 2);
        }
      }
  }
  dispose() {
    this.scene.remove(this.g);
    scrap(this.g);
    this.tex.dispose();
  }
}
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'),
    r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, '#fff');
  r.addColorStop(0.25, '#ffffffb0');
  r.addColorStop(1, '#fff0');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
