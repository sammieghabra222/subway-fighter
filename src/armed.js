import * as THREE from 'three';
import { clamp, ease } from './people.js';
import { FOE, makeWeapon, putInHand, wrap, openKnife, kick, tickWeapon, muzzle } from './weapons.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  R = (a, b) => b + Math.random() * (a - b),
  UP = V(0, 1, 0);

// Attackers who turn out to have a knife or a gun: who, when they pull it, how they fight with it, and what becomes of it.
// The person's own arms and wrists do the work: this sets where the hand should be (armT) before the body is posed, and
// hold() puts the weapon in the hand afterwards.
//   p.weapon = { kind, style, phase: 'wait' | 'draw' | 'out' | 'away', drawn, obj, rounds, aim }
const REACH = 0.42, // seconds for the hand to get to the pocket
  PULL = 0.5; // and to come out with it
// where things are kept, and how they are held: [left, up, forward] of the person's feet, then the way the weapon points
const POCKET = { knife: [-0.2, 0.9, 0.05], gun: [-0.05, 1.0, 0.17] };
const HOLD = {
  knife: { at: [-0.17, 1.08, 0.36], to: [0.14, 0.2, 1] },
  gun: { at: [-0.19, 1.13, 0.4], to: [0.1, -0.2, 1] },
};
// a cut or a thrust: cocked, through the middle, finished. to is where the blade points, up is away from its edge
const CUTS = {
  slash: { wind: 0.56, rec: 0.5, dmg: 'slash', at: [[-0.5, 1.45, 0.04], [-0.1, 1.27, 0.66], [0.3, 1.1, 0.42]], to: [[-0.5, 0.95, 0.1], [-0.05, 0.05, 1], [0.95, -0.1, 0.5]], up: [[0, 0.3, -1], [-0.9, 0.5, 0], [-0.5, 0.6, 0.6]], turn: [-0.3, 0.1, 0.42] },
  back: { wind: 0.52, rec: 0.5, dmg: 'slash', at: [[0.2, 1.36, 0.24], [-0.12, 1.28, 0.64], [-0.52, 1.16, 0.34]], to: [[0.95, 0.4, -0.05], [0.1, 0.05, 1], [-0.95, -0.05, 0.55]], up: [[0.2, 1, 0.2], [0.9, 0.5, 0], [0.6, 0.7, 0.5]], turn: [0.42, 0.2, -0.3] },
  stab: { wind: 0.68, rec: 0.62, dmg: 'stab', far: 0.15, at: [[-0.3, 1.04, -0.12], [-0.2, 1.1, 0.35], [-0.04, 1.2, 0.74]], to: [[0.05, 0.12, 1], [0.05, 0.1, 1], [0, 0.04, 1]], up: [[0, 1, 0], [0, 1, 0], [0, 1, 0]], turn: [-0.42, 0, 0.5] },
};
const SWING = 0.15; // seconds from cocked to finished

let spark, tracerM, brassM;
const shared = () => {
  spark ||= new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.9, 0.8), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, fog: false });
  tracerM ||= new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.15, 0.6), blending: THREE.AdditiveBlending, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, fog: false });
  brassM ||= new THREE.MeshStandardMaterial({ color: '#c79a3e', metalness: 0.8, roughness: 0.3, envMapIntensity: 1.2 });
};

export class Armed {
  constructor(dir) {
    this.dir = dir;
    this.loose = []; // on the floor, or on the way there
    this.fx = [];
    this.rate = 1; // 0 keeps everybody bare-handed
    shared();
  }
  // -- who has one
  odds(s) {
    // [any weapon, that it is a gun] after s stops
    if (s < FOE.knife.from) return [0, 0];
    return [Math.min(0.6, 0.25 + (s - FOE.knife.from) * 0.045), s < FOE.gun.from ? 0 : Math.min(0.36, 0.16 + (s - FOE.gun.from) * 0.03)];
  }
  // they are about to turn on the player: settle once whether they are carrying
  settle(p, s) {
    const was = p.state;
    if (p.weapon || p.settledArms || !(s === 'fixated' || (s === 'fight' && ['erratic', 'fixated', 'approach'].includes(was)))) return;
    p.settledArms = true;
    const [any, gun] = this.odds(this.dir.stage);
    if (Math.random() >= any * this.rate) return;
    this.arm(p, Math.random() < gun ? 'gun' : 'knife');
  }
  arm(p, kind, style) {
    const l = this.dir.people.filter((q) => q !== p && q.weapon && q.weapon.phase !== 'away');
    if (l.length >= 2) return null;
    if (kind === 'gun' && l.some((q) => q.weapon.kind === 'gun')) kind = 'knife';
    p.settledArms = true;
    return (p.weapon = {
      kind,
      style: style || (kind === 'gun' ? 'pistol' : Math.random() < 0.6 ? 'folding' : 'kitchen'),
      phase: 'wait',
      drawn: false,
      obj: null,
      t: 0,
      rounds: kind === 'gun' ? FOE.gun.rounds - ((Math.random() * 3) | 0) : 0,
      to: V(0, 0, 1),
      now: V(0, 0, 1),
      up: V(0, 1, 0),
      upNow: V(0, 1, 0),
      turn: 14,
      slack: 0,
      kick: 0,
      mark: V(), // where a gun is pointing
      aim: null,
      shoveT: 1.2,
      held: 0,
      close: 0,
    });
  }
  // how near they come before they start
  near(p) {
    const w = p.weapon;
    return w?.kind === 'gun' && !w.close ? 4.3 : 1.35;
  }
  put(p, s, [x, y, z], w = 1, k) {
    const c = Math.cos(p.yaw),
      n = Math.sin(p.yaw),
      t = p.armT[s],
      h = (p.fem ? 0.94 : 1) * p.root.scale.y;
    at.set(p.pos.x + c * x + n * z, y * h, p.pos.z - n * x + c * z);
    k === undefined ? t.copy(at) : t.lerp(at, k);
    p.arm[s] = w;
    return t;
  }
  aimAlong(p, o, [x, y, z]) {
    const c = Math.cos(p.yaw),
      n = Math.sin(p.yaw);
    return o.set(c * x + n * z, y, -n * x + c * z).normalize();
  }
  stance(p, H = HOLD[p.weapon.kind], w = 1) {
    // blade or muzzle toward you, the empty hand out in front to fend you off
    const b = Math.sin(p.phase + this.dir.t * 4.3) * 0.014,
      c = Math.sin(p.phase + this.dir.t * 2.1) * 0.02;
    this.put(p, 'R', [H.at[0] + c, H.at[1] + b, H.at[2]], w);
    this.aimAlong(p, p.weapon.to, H.to);
    p.weapon.up.copy(UP);
    if (p.weapon.kind === 'knife') {
      this.put(p, 'L', [0.19, 1.24 - b, 0.31], w * 0.95);
      p.lean = 0.13;
      p.leanS = 0.2;
    }
  }
  // -- every frame, for anyone carrying, after Director has decided what they are doing and before they are posed
  step(p, dt) {
    const w = p.weapon,
      out = p.stun > 0 || p.hitBy?.t < 0.12;
    w.slack = clamp(w.slack + (p.stun > 0 ? dt * 6 : -dt * 4));
    if (w.phase === 'wait') {
      const go = p.state === 'fixated' ? p.t > 0.3 : p.state === 'fight' ? p.t > 0.35 : p.state === 'approach';
      if (go && !out && !p.atk) {
        w.phase = 'draw';
        w.t = 0;
      }
      return;
    }
    if (w.phase === 'draw') {
      if (out && !w.obj) w.t = 0; // knocked off it before it was out
      else if (!out) w.t += dt;
      const k = w.t < REACH ? ease(clamp(w.t / (REACH * 0.8))) : 1;
      p.leanS = 0;
      p.lean = 0.1 + 0.1 * k;
      this.put(p, 'R', POCKET[w.kind], k * 0.98);
      this.aimAlong(p, w.to, w.kind === 'gun' ? [0.25, -1, 0.12] : [0.1, -0.5, 1]);
      if (w.t > REACH && !w.obj) {
        w.obj = makeWeapon(w.kind, w.style);
        w.now.copy(w.to);
        openKnife(w.obj, 0);
        this.dir.scene.add(w.obj);
        this.dir.audio.draw(p.pos, w.kind);
      }
      if (w.t > REACH) {
        const u = ease(clamp((w.t - REACH) / PULL));
        this.put(p, 'R', HOLD[w.kind].at, 0.98, u);
        this.aimAlong(p, at2, HOLD[w.kind].to);
        w.to.lerp(at2, u).normalize();
        openKnife(w.obj, ease(clamp((w.t - REACH - 0.14) / 0.16)));
        if (u > 0.35 && !w.drawn) {
          w.drawn = true;
          this.dir.hooks.msg?.(w.kind === 'gun' ? 'They have a gun' : 'They have a knife');
          this.dir.fear.alarm(w.kind, p.pos, p);
        }
        if (u === 1) {
          w.phase = 'out';
          p.cd = Math.max(p.cd || 0, 0.35);
        }
      }
      return;
    }
    if (w.phase === 'out' && (p.state === 'fixated' || p.state === 'approach')) this.stance(p);
  }
  // Director hands the fight over when p.weapon is out. Returns false to let them use their hands
  fight(p, dt, d, P, eye, slot) {
    const w = p.weapon;
    if (p.stun > 0 || w.phase === 'wait') {
      w.aim = null;
      return false;
    }
    if (p.atk && !CUTS[p.atk.kind]) return false; // pushing you off with the gun in the other hand
    p.look = eye;
    p.face(P.p.x, P.p.z, 1 - Math.exp(-9 * dt));
    if (w.phase !== 'out') {
      p.play('m_idle_angry_02', { speed: 1.2 });
      return true;
    }
    p.cd -= dt * (p.winded > 0 ? 0.65 : 1);
    this.stance(p);
    w.kind === 'gun' ? this.gun(p, w, dt, d, P, eye) : this.knife(p, w, dt, d, P, slot);
    return true;
  }
  back(p, sp, dt) {
    // give ground, still facing you. False when there is nowhere to go
    const { L } = this.dir.car,
      x = p.pos.x,
      z = p.pos.z;
    if (Math.abs(z) > L / 2 - 0.75 && Math.sign(z) === -Math.sign(Math.cos(p.yaw))) return false;
    p.pos.x -= Math.sin(p.yaw) * sp * dt + x * dt * 0.6; // drifting to the middle, away from the seats
    p.pos.z -= Math.cos(p.yaw) * sp * dt;
    this.dir.clampP(p);
    if (Math.hypot(p.pos.x - x, p.pos.z - z) < sp * dt * 0.3) return false;
    p.play('m_walk_fast_01', { speed: -sp / 1.49 });
    return true;
  }
  // -- knives
  knife(p, w, dt, d, P, slot) {
    const D = this.dir,
      A = p.atk,
      rank = slot.indexOf(p);
    if (A) {
      const K = CUTS[A.kind];
      A.t += dt;
      const { wind } = A,
        swing = clamp((A.t - wind) / SWING);
      w.turn = 34;
      if (A.t < wind) {
        const u = ease(A.t / wind);
        this.put(p, 'R', K.at[0], 1, u);
        w.to.lerp(this.aimAlong(p, at2, K.to[0]), u).normalize();
        w.up.lerp(this.aimAlong(p, at2, K.up[0]), u).normalize();
        p.leanS = 0.2 + (K.turn[0] - 0.2) * u;
        p.lean = 0.13 - 0.1 * u;
      } else {
        const u = A.t < wind + SWING ? swing : 1,
          b = ease(clamp((A.t - wind - SWING) / A.rec)),
          mix = (l, o) => o.set(...[0, 1, 2].map((i) => (1 - u) ** 2 * l[0][i] + 2 * u * (1 - u) * l[1][i] + u * u * l[2][i])),
          q = mix(K.at, at2);
        this.put(p, 'R', [q.x, q.y, q.z], 1, 1 - b);
        w.to.lerp(this.aimAlong(p, at3, mix(K.to, at2).toArray()), 1 - b).normalize();
        w.up.lerp(this.aimAlong(p, at3, mix(K.up, at2).toArray()), 1 - b).normalize();
        p.leanS = 0.2 + (K.turn[0] + (K.turn[2] - K.turn[0]) * u - 0.2) * (1 - b);
        p.lean = 0.13 + 0.16 * u * (1 - b);
        if (swing < 1 && d > 0.95) {
          // a step in behind it
          p.pos.x += Math.sin(p.yaw) * dt * 1.5;
          p.pos.z += Math.cos(p.yaw) * dt * 1.5;
          D.clampP(p);
        }
      }
      if (!A.done && A.t > wind + SWING * 0.6) {
        A.done = true;
        D.audio.slash(p.pos, A.kind === 'stab' ? 0.6 : 1);
        if (d < FOE.knife.reach + (K.far || 0) && !swinging(P)) this.cut(p, w, A, P);
      }
      if (A.t > wind + SWING + A.rec) {
        p.atk = null;
        p.cd = R(1.35, 0.6) / (1 + D.stage * 0.1);
      }
      return;
    }
    w.turn = 14;
    const want = rank < 2 ? 1.1 : 2.1;
    if (d > want + 0.16) p.moveTo(P.p, 1.3 + D.stage * 0.1, dt, D);
    else if (d < want - 0.3) this.back(p, 0.9, dt) || p.play('m_idle_angry_02', { speed: 1.4 });
    else p.play('m_idle_angry_02', { speed: 1.4 });
    if (p.cd < 0 && d < 1.5 && rank < 2) {
      const kind = ['slash', 'back', 'stab'][(Math.random() * 3) | 0],
        K = CUTS[kind];
      p.atk = { kind, t: 0, wind: K.wind * Math.max(0.74, 1 - D.stage * 0.03) * (p.winded > 0 ? 1.3 : 1), rec: K.rec };
      if (Math.random() < 0.3) D.bark(p, 'at', 1.1);
    }
  }
  cut(p, w, A, P) {
    // the later stages hit harder with their fists, but a blade is a blade
    const D = this.dir,
      dmg = FOE.knife[CUTS[A.kind].dmg] * Math.min(1.36, 1 + (p.power - 1) * 0.28),
      o = P.hurt(Math.min(30, dmg), p.pos, { through: 0.4, kind: 'knife', side: A.kind === 'back' ? -1 : 1 });
    if (o === 'parry') {
      p.stun = 1.3;
      p.recoil = 0.5;
      p.atk = null;
      p.leanS = 0;
      D.audio.thud(0.9, p.pos);
      const lost = Math.random() < 0.45;
      if (lost) this.drop(p, V(Math.sin(p.yaw + 1.8), 0.9, Math.cos(p.yaw + 1.8)).multiplyScalar(2));
      D.hooks.msg?.(lost ? 'Parried, and the knife went flying' : 'Parried');
    } else {
      D.audio.stab(p.pos, o === 'hit' ? 1 : 0.5);
      if (o === 'hit') P.combo = null;
    }
  }
  // -- guns
  gun(p, w, dt, d, P, eye) {
    const D = this.dir;
    w.shoveT -= dt;
    w.close = Math.max(0, w.close - dt);
    const from = at.set(p.pos.x, 1.42, p.pos.z),
      block = this.inTheWay(p, from, P.p);
    p.lean = 0.04;
    if (w.aim) this.takeAim(p, w, dt, d, P, eye, block);
    else {
      w.turn = 10;
      w.held = 0;
      if (p.cd < 0 && d < 6.5) {
        if (block) {
          p.cd = 0.25;
          w.close = 1.2; // no shot from here, so come round or come nearer
        } else if (w.rounds > 0) {
          w.aim = { t: 0, T: 1.1 * Math.max(0.84, 1 - D.stage * 0.016) };
          muzzle(w.obj, w.mark).addScaledVector(w.now, 2.5);
          if (Math.random() < 0.45) D.bark(p, 'th', 1.2);
        } else {
          // the click tells you as much as it tells them
          D.audio.click(p.pos);
          D.hooks.msg?.('The gun is empty');
          this.drop(p, V(Math.sin(p.yaw + 2.4) * 0.7, 0.4, Math.cos(p.yaw + 2.4) * 0.7));
          p.cd = 0.6;
          return;
        }
      }
    }
    // keep you at arm's length and then some
    const far = w.close ? 1.7 : 4.8,
      busy = w.aim && w.aim.t > 0.3;
    if (d < 1.3 && w.shoveT < 0 && !(w.aim?.t > 0.7)) {
      w.shoveT = R(3.4, 2.2);
      w.aim = null;
      p.atk = { kind: 'shove', t: 0, side: 'L', wind: 0.46, rec: 0.45, dmg: 5, reach: 1.3 };
      return;
    }
    if (d > far && !busy) p.moveTo(P.p, 1.35 + D.stage * 0.05, dt, D);
    else if (d < (busy ? 1.9 : 2.7) && this.back(p, busy ? 0.55 : 1.15, dt));
    else p.play('m_idle_angry_02', { speed: 0.8 });
  }
  takeAim(p, w, dt, d, P, eye, block) {
    const A = w.aim,
      D = this.dir,
      rem = A.T - A.t;
    A.t += dt;
    if (block && A.t > A.T * 0.72) {
      // somebody is standing there: they keep it up and wait, then give up and move
      A.t = A.T * 0.72;
      w.held += dt;
      if (w.held > 1.3) {
        w.aim = null;
        w.close = 1.6;
        p.cd = 0.3;
        return;
      }
    }
    // the muzzle follows you, a beat behind, and settles just before the shot: that is the moment to move
    const k = (rem > 0.34 ? 8.5 : 1.6 + (Math.max(0, rem) / 0.34) * 6.5) * (P.dodge > 0 ? 0.25 : 1);
    w.mark.lerp(at2.set(P.p.x, eye.y - 0.36, P.p.z), 1 - Math.exp(-k * dt));
    const up = ease(clamp(A.t / 0.36)),
      c = Math.cos(p.yaw),
      n = Math.sin(p.yaw),
      h = (p.fem ? 0.94 : 1) * p.root.scale.y;
    // arm out straight from the shoulder, toward whatever the gun is pointing at
    at3.set(p.pos.x - c * 0.17, 1.4 * h, p.pos.z + n * 0.17);
    at2.copy(w.mark).sub(at3).normalize();
    const arm = 0.56 * h - w.kick * 0.09;
    p.armT.R.lerp(at3.addScaledVector(at2, arm).setY(at3.y + 0.02 + w.kick * 0.07), up);
    p.leanS = 0.24 * up;
    w.to.copy(w.mark).sub(muzzle(w.obj, at2)).normalize();
    w.to.lerp(at3.copy(w.mark).sub(w.obj.position).normalize(), 0.5).normalize();
    w.turn = 9 + 22 * up;
    if (A.t >= A.T) this.fire(p, w, P);
  }
  inTheWay(p, a, b) {
    // a rider between them, or the wall of the driver's cab
    const dx = b.x - a.x,
      dz = b.z - a.z,
      l = Math.hypot(dx, dz) || 1;
    for (const q of this.dir.people) {
      if (q === p || q.gone || q.fallTo) continue;
      const t = ((q.pos.x - a.x) * dx + (q.pos.z - a.z) * dz) / l;
      if (t > 0.15 && t < l - 0.1 && Math.abs((q.pos.x - a.x) * dz - (q.pos.z - a.z) * dx) / l < 0.32) return q;
    }
    for (const c of this.dir.car.blocks) if (isCab(c) && slab(a, dx, dz, c) < 1) return c;
    return null;
  }
  fire(p, w, P) {
    const D = this.dir,
      { H, L } = D.car,
      o = muzzle(w.obj, V()),
      dir = w.mark.clone().sub(o),
      l = Math.hypot(dir.x, dir.z) || 1,
      side = Math.abs(P.v.x * dir.z - P.v.z * dir.x) / l, // how fast you are crossing their line
      gauss = () => Math.random() + Math.random() + Math.random() - 1.5;
    dir.normalize();
    const off = gauss() * (0.03 + 0.05 * Math.min(1, side / 2.5));
    dir.applyAxisAngle(UP, off);
    w.rounds--;
    w.aim = null;
    w.kick = 1;
    p.cd = R(1.6, 0.95);
    kick(w.obj);
    D.audio.shot(o);
    D.fear.alarm('shot', p.pos, p);
    this.eject(p, w, o);
    // did the line go through you? A full hit, a graze, or air
    const hx = P.p.x - o.x,
      hz = P.p.z - o.z,
      e = Math.abs(hx * dir.z - hz * dir.x) / (Math.hypot(dir.x, dir.z) || 1),
      ahead = hx * dir.x + hz * dir.z > -0.3,
      pole = D.car.poles.find((c) => {
        const x = c.x - o.x,
          z = c.z - o.z,
          t = x * dir.x + z * dir.z;
        return t > 0.1 && t < Math.hypot(hx, hz) - 0.25 && Math.abs(x * dir.z - z * dir.x) < 0.026;
      });
    if (pole) {
      const end = o.clone().addScaledVector(dir, Math.hypot(pole.x - o.x, pole.z - o.z));
      this.tracer(o, end);
      this.impact(end, dir.clone().negate());
      return;
    }
    if (ahead && e < 0.27 && !swinging(P)) {
      const graze = e > 0.18,
        dmg = Math.min(40, FOE.gun.shot * Math.min(1.18, 1 + (p.power - 1) * 0.12)) * (graze ? 0.5 : 1);
      P.hurt(dmg, p.pos, { kind: 'shot' });
      P.combo = null;
      this.tracer(o, o.clone().addScaledVector(dir, Math.max(0.2, Math.hypot(hx, hz) - 0.3)));
      if (graze) D.hooks.msg?.('It grazed you');
      return;
    }
    // it goes past you into the car. Nobody else is ever hit: with people behind you, it goes over their heads
    const wall = (v) =>
      Math.min(((v.x > 0 ? H - 0.03 : -H + 0.03) - o.x) / (v.x || 1e-6), ((v.z > 0 ? L / 2 - 0.05 : -L / 2 + 0.05) - o.z) / (v.z || 1e-6), v.y > 0 ? (2.12 - o.y) / v.y : (0.01 - o.y) / (v.y || -1e-6));
    let far = o.clone().addScaledVector(dir, wall(dir));
    const q = this.inTheWay(p, o, far);
    if (q?.pos) {
      const t = Math.max(0.6, Math.hypot(q.pos.x - o.x, q.pos.z - o.z));
      dir.y = Math.max(dir.y, (1.98 - o.y) / t);
      far = o.clone().addScaledVector(dir, wall(dir));
    }
    this.tracer(o, far);
    this.impact(far, dir.clone().negate());
  }
  // -- what a shot looks like. Also of use to the player's own gun
  tracer(a, b) {
    const m = new THREE.Mesh((this.rod ||= new THREE.BoxGeometry(0.005, 0.005, 1).translate(0, 0, 0.5)), tracerM);
    m.position.copy(a);
    m.lookAt(b);
    m.scale.z = a.distanceTo(b);
    this.dir.scene.add(m);
    this.fx.push({ o: m, t: 0, life: 0.06 });
  }
  impact(at, n) {
    this.dir.audio.clang(0.5, at);
    this.bit ||= new THREE.BoxGeometry(0.005, 0.005, 1);
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(this.bit, spark),
        v = n.clone().multiplyScalar(R(2.6, 0.8)).add(V(R(1.6, -1.6), R(1.9, -0.9), R(1.6, -1.6)));
      m.position.copy(at).addScaledVector(n, 0.02);
      m.scale.set(1, 1, 0.05);
      this.dir.scene.add(m);
      this.fx.push({ o: m, t: 0, life: R(0.3, 0.12), v });
    }
  }
  eject(p, w, o) {
    const m = new THREE.Mesh((this.case ||= new THREE.CylinderGeometry(0.0048, 0.0048, 0.019, 8).rotateX(Math.PI / 2)), brassM),
      c = Math.cos(p.yaw),
      n = Math.sin(p.yaw);
    m.position.copy(w.obj.position).addScaledVector(UP, 0.05);
    this.dir.scene.add(m);
    this.toss(m, p, V(-c * R(1.7, 1.1), R(1.9, 1.3), n * R(1.7, 1.1)), 'case');
    const l = this.loose.filter((x) => x.kind === 'case');
    if (l.length > 10) this.clear(l[0]);
  }
  // -- letting go of it
  struck(p, o) {
    // a blow or a bullet landed on somebody armed: the aim is spoiled, and a hard one may shake it loose
    const w = p.weapon;
    if (!w) return;
    w.aim = null;
    if (w.kind === 'gun') p.cd = Math.max(p.cd || 0, 0.75);
    if (!w.obj || w.phase === 'away') return;
    const c = o.fin ? 0.65 : o.dmg > 28 ? 0.5 : o.dmg > 15 ? 0.24 : 0.04;
    if (p.hp > 0 && Math.random() < c) {
      const a = p.yaw + R(2.6, 1.4) * (Math.random() < 0.5 ? 1 : -1);
      this.drop(p, V(Math.sin(a) * 1.5, 1.1, Math.cos(a) * 1.5));
      this.dir.hooks.msg?.(w.kind === 'gun' ? 'They dropped the gun' : 'They dropped the knife');
    }
  }
  drop(p, v = V(R(0.5, -0.5), 0.3, R(0.5, -0.5))) {
    const w = p.weapon;
    if (!w) return;
    p.weapon = null;
    if (p.atk && CUTS[p.atk.kind]) p.atk = null;
    if (!w.obj) return;
    if (w.obj.userData.flash) {
      w.obj.userData.flash.visible = false;
      w.obj.userData.slide.position.z = 0;
    }
    openKnife(w.obj, 1);
    this.toss(w.obj, p, v, w.kind);
  }
  toss(o, owner, v, kind) {
    this.loose.push({ o, owner, v, kind, spin: V(R(9, -9), R(5, -5), R(9, -9)), hits: 0, lie: { gun: 0.0145, knife: 0.0085, case: 0.005 }[kind], q: null });
  }
  away(p) {
    // thought better of it
    const w = p.weapon;
    p.settledArms = false;
    if (!w) return;
    if (p.atk && CUTS[p.atk.kind]) p.atk = null; // bare hands know nothing of these
    if (!w.obj) p.weapon = null;
    else {
      w.phase = 'away';
      w.t = 0;
      w.aim = null;
    }
  }
  gone(p) {
    // they have left the car, and it goes with them
    if (p.weapon?.obj) this.dir.scene.remove(p.weapon.obj);
    p.weapon = null;
    for (const l of this.loose.filter((l) => l.owner === p)) this.clear(l);
  }
  clear(l) {
    this.dir.scene.remove(l.o);
    this.loose.splice(this.loose.indexOf(l), 1);
  }
  // -- after everyone has been posed
  hold(p, dt) {
    const w = p.weapon;
    if (!w?.obj) return;
    if (w.phase === 'away') {
      w.t += dt;
      const u = ease(clamp(w.t / 0.55));
      this.put(p, 'R', HOLD[w.kind].at, 1);
      this.put(p, 'R', POCKET[w.kind], 1, u);
      this.aimAlong(p, w.to, w.kind === 'gun' ? [0.25, -1, 0.12] : [0.1, -0.5, 1]);
      openKnife(w.obj, 1 - clamp((w.t - 0.1) / 0.2));
      if (w.t > 0.6) {
        this.dir.scene.remove(w.obj);
        p.weapon = null;
        p.arm.R = p.arm.L = 0;
        return;
      }
    }
    w.kick *= Math.exp(-8 * dt);
    const turn = 1 - Math.exp(-w.turn * dt);
    w.now.lerp(w.to, turn).normalize();
    w.upNow.lerp(w.up, turn).normalize();
    at.copy(w.now);
    if (w.slack > 0) {
      // reeling: it goes wherever the hand goes
      putInHand(w.obj, p.bn, 'R', null);
      at.lerp(at2.set(0, 0, 1).applyQuaternion(w.obj.quaternion), w.slack).normalize();
    }
    if (w.kick > 0.01) at.applyAxisAngle(at2.crossVectors(at, UP).normalize(), w.kick * 0.32);
    putInHand(w.obj, p.bn, 'R', at, w.upNow);
    wrap(p.bn, 'L', 'open');
    p.bn.Bip01_L_Hand.updateWorldMatrix(false, true);
    tickWeapon(w.obj, dt);
  }
  tick(dt) {
    for (const f of [...this.fx]) {
      f.t += dt;
      if (f.v) {
        f.v.y -= 9 * dt;
        f.o.position.addScaledVector(f.v, dt);
        f.o.lookAt(at.copy(f.o.position).add(f.v));
        f.o.scale.z = 0.07 * (1 - f.t / f.life) + 0.004;
      }
      if (f.t > f.life) {
        this.dir.scene.remove(f.o);
        this.fx.splice(this.fx.indexOf(f), 1);
      }
    }
    const { H, L } = this.dir.car;
    for (const l of this.loose) {
      if (l.still) continue;
      const o = l.o;
      l.v.y -= 9.8 * dt;
      o.position.addScaledVector(l.v, dt);
      const X = H - 0.56;
      if (Math.abs(o.position.x) > X) l.v.x = -Math.sign(o.position.x) * Math.max(0.5, Math.abs(l.v.x) * 0.4); // off the front of the seats
      o.position.z = clamp(o.position.z, -L / 2 + 0.2, L / 2 - 0.2);
      if (o.position.y < l.lie) {
        o.position.y = l.lie;
        if (!l.hits++) this.dir.audio.clatter(o.position, 1, l.kind === 'case');
        l.v.set(l.v.x * 0.55, l.v.y < -1 && l.hits < 3 ? -l.v.y * 0.28 : 0, l.v.z * 0.55);
        if (!l.q) {
          // comes to rest on its side
          const a = R(3.14, -3.14);
          l.q = new THREE.Quaternion().setFromAxisAngle(UP, a);
          if (l.kind !== 'case') l.q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2));
        }
      }
      if (l.q) {
        o.quaternion.slerp(l.q, 1 - Math.exp(-(l.hits > 1 ? 26 : 9) * dt));
        if (l.hits > 2 && l.v.lengthSq() < 0.002 && o.quaternion.angleTo(l.q) < 0.02) {
          o.quaternion.copy(l.q);
          o.position.y = l.lie;
          l.still = true;
        }
      } else {
        const s = l.spin.length();
        o.quaternion.premultiply(sq.setFromAxisAngle(at.copy(l.spin).divideScalar(s), s * dt));
      }
    }
  }
}
const at = V(),
  at2 = V(),
  at3 = V(),
  sq = new THREE.Quaternion();
const swinging = (P) => P.act && (P.act.type === 'pole' || P.act.type === 'bar');
const isCab = ([x0, x1]) => Math.abs(x1 - x0 - 0.9) < 0.005; // the only thing in the car that is solid to the ceiling
function slab(a, dx, dz, [x0, x1, z0, z1]) {
  // how far along a segment it enters a box, or Infinity
  let t0 = 0,
    t1 = 1;
  for (const [o, d, lo, hi] of [
    [a.x, dx, x0, x1],
    [a.z, dz, z0, z1],
  ]) {
    if (Math.abs(d) < 1e-6) {
      if (o < lo || o > hi) return Infinity;
      continue;
    }
    const p = (lo - o) / d,
      q = (hi - o) / d;
    t0 = Math.max(t0, Math.min(p, q));
    t1 = Math.min(t1, Math.max(p, q));
  }
  return t0 <= t1 ? t0 : Infinity;
}
