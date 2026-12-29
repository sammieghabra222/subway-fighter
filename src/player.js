import * as THREE from 'three';
import { makeModel, limb, curl, clamp, ease, worldTurn } from './people.js';
import { MOVES, throwPunch, throwKick, tickMoves, pose, blow } from './moves.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const EYE = 1.64,
  R = 0.24;

// First-person body: real sleeves, hands and legs cut from one of the character models.
export class Body {
  constructor(camera, name) {
    const { o, bones } = makeModel(name);
    this.b = bones;
    this.rig = new THREE.Group();
    this.rig.add(o);
    this.o = o;
    const head = bones.Bip01_Head;
    o.updateWorldMatrix(true, true);
    this.headY = V().setFromMatrixPosition(head.matrixWorld).y;
    this.arms = [];
    this.legs = [];
    const add = [];
    o.traverse((m) => {
      if (!m.isSkinnedMesh) return;
      m.visible = false;
      const sk = m.skeleton.bones.map((x) =>
          /_(L|R)_(UpperArm|Forearm|Hand|Finger)/.test(x.name) ? 1 : /_(L|R)_(Thigh|Calf|Foot|Toe)/.test(x.name) ? 2 : 0,
        ),
        si = m.geometry.attributes.skinIndex,
        sw = m.geometry.attributes.skinWeight,
        ix = m.geometry.index;
      const cls = (i) => {
        let s = [0, 0, 0];
        for (let k = 0; k < 4; k++) s[sk[si.getComponent(i, k)]] += sw.getComponent(i, k);
        return s[1] > 0.5 ? 1 : s[2] > 0.5 ? 2 : 0;
      };
      const out = { 1: [], 2: [] };
      for (let i = 0; i < ix.count; i += 3) {
        const t = [0, 1, 2].map((k) => ix.getX(i + k)),
          c = t.map(cls);
        for (const w of [1, 2]) if (c.every((x) => x === w)) out[w].push(...t);
      }
      for (const w of [1, 2])
        if (out[w].length) {
          const g = m.geometry.clone();
          g.setIndex(out[w]);
          const n = new THREE.SkinnedMesh(g, m.material);
          n.bind(m.skeleton, m.bindMatrix);
          n.position.copy(m.position);
          n.quaternion.copy(m.quaternion);
          n.scale.copy(m.scale);
          n.frustumCulled = false;
          n.castShadow = false;
          n.receiveShadow = true;
          add.push([m.parent, n]);
          (w === 1 ? this.arms : this.legs).push(n);
        }
    });
    add.forEach(([p, n]) => p.add(n));
    this.rest = {};
    for (const [k, x] of Object.entries(bones)) this.rest[k] = x.quaternion.clone();
    this.T = { L: V(-0.2, -0.3, -0.42), R: V(0.2, -0.3, -0.42) };
    this.F = { L: V(-0.12, -1.2, -0.2), R: V(0.12, -1.2, -0.2) };
    this.legW = 0;
    this.q = new THREE.Quaternion();
    this.grip = 1;
    this.form = null;
    this.hip = bones.Bip01_R_Thigh.userData.hip ||= bones.Bip01_R_Thigh.position.clone(); // the model outlives this ride
  }
  // hands and feet are placed in camera space, so they always sit where the player expects
  update(cam, hands, feet, legW, seat) {
    for (const [k, x] of Object.entries(this.b))
      if (/Arm|Forearm|Hand|Thigh|Calf|Foot|Clavicle|Spine/.test(k)) x.quaternion.copy(this.rest[k]);
    const yaw = seat ? seat.yaw + Math.PI : cam.rotation.y;
    const F = this.form;
    this.rig.rotation.y = yaw + Math.PI + (F ? F.turn : 0);
    const back = 0.1 + legW * 0.1;
    this.rig.position.set(
      cam.position.x + Math.sin(yaw) * back,
      cam.position.y - this.headY - 0.06,
      cam.position.z + Math.cos(yaw) * back,
    );
    this.rig.updateWorldMatrix(true, true);
    this.legs.forEach((m) => (m.visible = legW > 0.02));
    this.setHip(F, yaw);
    curl(this.b, this.grip);
    const t = V(),
      h = V(),
      e = V();
    for (const s of 'LR') {
      const k = s === 'L' ? -1 : 1;
      t.copy(hands[s]).applyMatrix4(cam.matrixWorld);
      h.set(k * 0.75, -0.8, 0.1).transformDirection(cam.matrixWorld);
      if (F?.m.elbow && F.s === s) {
        const [x, y, z] = F.m.elbow;
        h.lerp(e.set(k * x, y, z).transformDirection(cam.matrixWorld), F.w).normalize();
      }
      limb(this.b[`Bip01_${s}_UpperArm`], this.b[`Bip01_${s}_Forearm`], this.b[`Bip01_${s}_Hand`], t, h, 1);
      if (F?.m.twist && F.s === s) {
        // palm turned toward you on the way up
        const A = this.b[`Bip01_${s}_Forearm`],
          B = this.b[`Bip01_${s}_Hand`],
          q = new THREE.Quaternion().setFromAxisAngle(
            e.setFromMatrixPosition(B.matrixWorld).sub(h.setFromMatrixPosition(A.matrixWorld)).normalize(),
            -k * F.m.twist * 0.5 * F.w,
          );
        worldTurn(A, q);
        worldTurn(B, q);
      }
    }
    if (legW > 0.02)
      for (const s of 'LR') {
        t.copy(feet[s]).applyMatrix4(cam.matrixWorld);
        seat
          ? h.set(Math.sin(seat.yaw) * 0.8, 1, Math.cos(seat.yaw) * 0.8)
          : h.set(...((s === 'R' && F?.m.knee) || [0, 1, -0.4])).transformDirection(cam.matrixWorld);
        limb(this.b[`Bip01_${s}_Thigh`], this.b[`Bip01_${s}_Calf`], this.b[`Bip01_${s}_Foot`], t, h, legW);
      }
  }
  setHip(F, yaw) {
    // a high kick lifts the hip; without this the leg is too short to reach head height
    const T = this.b.Bip01_R_Thigh;
    T.position.copy(this.hip);
    if (F?.m.hip) {
      const [x, y, z] = F.m.hip,
        o = V(x, y, -z).applyAxisAngle(V(0, 1, 0), yaw).multiplyScalar(F.w);
      T.getWorldPosition(this.F.R).add(o);
      T.position.copy(T.parent.worldToLocal(this.F.R));
    }
    T.updateWorldMatrix(false, true);
  }
}

export class Player {
  constructor(camera, scene, car, audio) {
    Object.assign(this, { camera, car, audio });
    camera.rotation.order = 'YXZ';
    this.body = new Body(camera, 'male_adult_06');
    scene.add(this.body.rig);
    this.p = V(0, 0, 0);
    this.v = V();
    this.yaw = 0;
    this.pitch = 0;
    this.hp = 100;
    this.st = 100;
    this.y = 0;
    this.vy = 0;
    this.act = null;
    this.bob = 0;
    this.shake = 0;
    this.kick = V();
    this.tilt = 0;
    this.block = false;
    this.blockT = 0;
    this.onHit = () => {};
    this.dodge = 0;
    this.seat = null;
    this.sitK = 0;
    this.weapon = null; // a Loadout, if they got on carrying something
  }
  look(dx, dy) {
    this.yaw -= dx;
    this.pitch = clamp(this.pitch - dy, -1.35, 1.35);
  }
  forward(o = V()) {
    return o.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }
  start(type, dur, extra = {}) {
    this.act = { type, t: 0, dur, hit: new Set(), ...extra };
  }
  jump() {
    if (this.seat) return this.stand();
    if (this.act || this.y > 0 || this.st < 8) return;
    this.st -= 7;
    this.vy = 3.05;
    this.y = 0.001;
    this.audio.whoosh(0.25);
  }
  seatTarget() {
    // the closest open seat within reach, favouring the one being looked at
    if (this.seat || this.act || this.y > 0) return null;
    const f = this.forward();
    let best = null,
      bs = 1.15;
    for (const s of this.car.seats) {
      if (!s.free) continue;
      const dx = s.x - this.p.x,
        dz = s.z - this.p.z,
        d = Math.hypot(dx, dz),
        sc = d - (0.35 * (dx * f.x + dz * f.z)) / (d || 1);
      if (d < 1.25 && sc < bs) {
        bs = sc;
        best = s;
      }
    }
    return best;
  }
  sitDown() {
    const s = this.seatTarget();
    if (!s) return false;
    s.free = false;
    this.seat = s;
    this.from = { x: this.p.x, z: this.p.z };
    this.sitK = 0;
    this.turning = true;
    this.v.set(0, 0, 0);
    this.block = false;
    return true;
  }
  stand() {
    const s = this.seat;
    if (!s) return;
    s.free = true;
    this.seat = null;
    this.p.x = s.x + Math.sin(s.yaw) * 0.5;
    this.p.z = s.z + Math.cos(s.yaw) * 0.5;
    this.rise = { x: s.x, z: s.z, k: this.sitK };
  }
  punch() {
    if (this.weapon?.use()) return; // see loadout.js
    if (this.seat) this.stand();
    throwPunch(this);
  }
  kickOut() {
    if (this.seat) this.stand();
    throwKick(this);
  }
  grabTarget() {
    const f = this.forward(),
      P = this.p;
    let best = null,
      bd = 1.05;
    for (const o of this.car.poles) {
      const dx = o.x - P.x,
        dz = o.z - P.z,
        d = Math.hypot(dx, dz);
      if (d < bd && (dx * f.x + dz * f.z) / (d || 1) > 0.25) {
        bd = d;
        best = { kind: 'pole', o };
      }
    }
    if (best) return best;
    for (const o of this.car.bars)
      if (Math.abs(o.x - P.x) < 0.85 && P.z > o.a - 0.4 && P.z < o.b + 0.4 && Math.abs(f.z) > 0.5) return { kind: 'bar', o };
    return null;
  }
  grab() {
    if (this.seat) this.stand();
    if (this.act || this.st < 15) return;
    const g = this.grabTarget();
    if (!g) return;
    this.st -= 18;
    this.audio.clang(0.35);
    this.audio.whoosh(1);
    if (g.kind === 'pole') {
      const a0 = Math.atan2(this.p.x - g.o.x, this.p.z - g.o.z),
        s = Math.sin(this.yaw - a0) >= 0 ? 1 : -1;
      this.start('pole', 0.82, { o: g.o, a0, s, y0: this.yaw, r: Math.max(0.5, Math.hypot(this.p.x - g.o.x, this.p.z - g.o.z)) });
    } else this.start('bar', 0.86, { o: g.o, dir: Math.sign(this.forward().z), z0: this.p.z, x0: this.p.x });
  }
  dash(ix, iz) {
    if (this.seat) this.stand();
    if (this.act || this.st < 14 || this.dodge > 0) return;
    this.st -= 15;
    this.dodge = 0.3;
    const l = Math.hypot(ix, iz) || 1;
    if (!ix && !iz) iz = 1;
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    this.v.x += ((ix / l) * c + (iz / l) * s) * 5.6;
    this.v.z += ((iz / l) * c - (ix / l) * s) * 5.6;
  }
  // through is how much gets past a block; kind is 'knife' or 'shot' when it is worse than a fist, side the way a cut travels
  hurt(d, from, { through = 0.15, kind, side = 1 } = {}) {
    const f = this.forward(),
      t = V().copy(from).sub(this.p).setY(0).normalize();
    if (this.block && kind !== 'shot' && f.dot(t) > 0.3) {
      const parry = this.blockT < 0.22;
      this.audio.thud(0.4);
      this.shake = Math.max(this.shake, 0.2);
      this.st = Math.max(0, this.st - (parry ? 0 : d * 0.8));
      if (!parry) {
        this.hp -= d * through;
        if (kind) this.sore = { kind, k: 0.55 };
      }
      return parry ? 'parry' : 'block';
    }
    if (this.seat) this.stand();
    this.hp -= d;
    this.shake = Math.min(1, 0.35 + d / 28);
    this.kick.set((Math.random() - 0.5) * 0.3, 0.13 + d * 0.006, (Math.random() - 0.5) * 0.3);
    this.v.addScaledVector(t, -d * (kind === 'knife' ? 0.05 : 0.13));
    if (kind) {
      // a cut jerks you aside, a bullet folds you back
      this.sore = { kind, k: 1 };
      kind === 'knife' ? this.kick.set(-side * 0.24, -0.1, side * 0.24) : this.kick.set((Math.random() - 0.5) * 0.24, 0.4, (Math.random() < 0.5 ? -1 : 1) * 0.2);
    }
    this.onHit(d);
    return 'hit';
  }
  collide() {
    const { H, L, blocks } = this.car,
      p = this.p;
    p.x = clamp(p.x, -H + R + 0.06, H - R - 0.06);
    p.z = clamp(p.z, -L / 2 + R + 0.08, L / 2 - R - 0.08);
    for (const [x0, x1, z0, z1] of blocks) {
      const cx = clamp(p.x, x0, x1),
        cz = clamp(p.z, z0, z1),
        dx = p.x - cx,
        dz = p.z - cz,
        d = Math.hypot(dx, dz);
      if (d < R) {
        if (d > 1e-4) {
          p.x = cx + (dx / d) * R;
          p.z = cz + (dz / d) * R;
        } else p.x += Math.abs(x0) < Math.abs(x1) ? x0 - R - p.x : x1 + R - p.x;
      }
    }
    if (!this.act || this.act.type !== 'pole')
      for (const o of this.car.poles) {
        const dx = p.x - o.x,
          dz = p.z - o.z,
          d = Math.hypot(dx, dz),
          m = R * 0.7;
        if (d < m && d > 1e-4) {
          p.x = o.x + (dx / d) * m;
          p.z = o.z + (dz / d) * m;
        }
      }
  }
  update(dt, keys, sway, strike) {
    this.keys = keys;
    this.weapon?.tick(dt);
    tickMoves(this, dt);
    const A = this.act,
      c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    let ix = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0),
      iz = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
    this.walking = !!(ix || iz);
    const l = Math.hypot(ix, iz) || 1,
      sp = (this.block ? 1.1 : 2.5) * (A?.plant ?? 1);
    const swinging = A && (A.type === 'pole' || A.type === 'bar'),
      k = 1 - Math.exp(-(this.dodge > 0 ? 3 : 9) * dt);
    this.dodge -= dt;
    if (this.seat && this.sitK > 0.6 && (ix || iz)) this.stand();
    if (this.seat) {
      const q = this.seat;
      this.sitK = Math.min(1, this.sitK + dt * 2.2);
      const u = ease(this.sitK);
      this.p.x = this.from.x + (q.x - this.from.x) * u;
      this.p.z = this.from.z + (q.z - this.from.z) * u;
      const w = Math.atan2(Math.sin(q.yaw + Math.PI - this.yaw), Math.cos(q.yaw + Math.PI - this.yaw));
      if (this.turning) {
        this.yaw += w * (1 - Math.exp(-9 * dt));
        if (this.sitK === 1) this.turning = false;
      } else if (Math.abs(w) > 1.75) this.yaw += w - Math.sign(w) * 1.75;
    } else if (!swinging) {
      this.v.x += (((ix / l) * c + (iz / l) * s) * sp - this.v.x) * k;
      this.v.z += (((iz / l) * c - (ix / l) * s) * sp - this.v.z) * k; // the train never moves you: only your feet do
      this.p.addScaledVector(this.v, dt);
    }
    this.blockT = this.block ? this.blockT + dt : 0;
    this.st = Math.min(100, this.st + dt * (this.block ? 9 : 21));
    if (this.y > 0) {
      this.vy -= 9.5 * dt;
      this.y = Math.max(0, this.y + this.vy * dt);
      if (this.y === 0) this.shake = Math.max(this.shake, 0.1);
    }
    // hands and feet, in camera space
    const move = Math.min(1, Math.hypot(this.v.x, this.v.z) / 2.5);
    this.bob += dt * (3 + move * 6.5);
    const bx = Math.sin(this.bob) * 0.009 * (1 + move),
      by = Math.abs(Math.cos(this.bob)) * 0.012 * (1 + move);
    const g = this.block,
      h = {
        L: V(g ? -0.085 : -0.19 + bx, (g ? -0.12 : -0.27) + by, g ? -0.33 : -0.43),
        R: V(g ? 0.085 : 0.2 + bx, (g ? -0.13 : -0.29) + by, g ? -0.31 : -0.39),
      },
      ft = { L: V(-0.12, -1.35, -0.1), R: V(0.12, -1.35, -0.1) };
    let legW = 0,
      roll = 0,
      dp = 0,
      dy = 0,
      dyaw = 0,
      fwd = 0;
    this.body.form = null;
    if (A) {
      A.t += dt;
      const t = clamp(A.t / A.dur);
      if (A.move) {
        ({ legW, roll, dp, dy, dyaw, fwd } = pose(A, t, h, ft, this.body));
        const [a, b] = MOVES[A.move].hit;
        if (t > a && t < b) strike(A, blow(A, this));
      }
      if (A.type === 'pole') {
        const u = ease(t),
          an = A.a0 + A.s * u * Math.PI * 2,
          r = A.r + Math.sin(t * Math.PI) * 0.12;
        this.p.x = A.o.x + Math.sin(an) * r;
        this.p.z = A.o.z + Math.cos(an) * r;
        if (Math.abs(this.p.x) > this.car.H - 0.3) this.p.x = Math.sign(this.p.x) * (this.car.H - 0.3);
        dyaw = A.s * u * Math.PI * 2;
        roll = A.s * 0.2 * Math.sin(t * Math.PI);
        legW = Math.sin(t * Math.PI);
        ft.L.set(-0.05, -0.5, -0.95);
        ft.R.set(0.2, -0.42, -1.0);
        this.cy = 0;
        const pw = V(A.o.x, 1.6, A.o.z);
        this.gripAt = pw;
        if (t > 0.12 && t < 0.92) strike(A, { dmg: 26, reach: 1.6, cone: -0.2, knock: 4.2, n: 6 });
      }
      if (A.type === 'bar') {
        const u = t < 0.75 ? ease(t / 0.75) : 1;
        const tx = clamp(A.o.x, -0.42, 0.42);
        this.p.x = A.x0 + (tx - A.x0) * Math.min(1, t * 3);
        this.p.z = A.z0 + A.dir * u * 2.5;
        dy = -0.12 * Math.sin(Math.min(1, t * 2.2) * Math.PI) + 0.16 * Math.sin(clamp((t - 0.3) / 0.7) * Math.PI);
        dp = 0.22 * Math.sin(t * Math.PI);
        legW = Math.min(1, Math.sin(t * Math.PI) * 1.7);
        const x = Math.sin(clamp(t * 1.25) * Math.PI);
        ft.L.set(-0.12, -0.95 + 0.5 * x, -0.5 - 0.5 * x);
        ft.R.set(0.12, -0.95 + 0.55 * x, -0.5 - 0.52 * x);
        this.gripAt = V(A.o.x, A.o.y, this.p.z + A.dir * 0.12);
        if (t > 0.2 && t < 0.85) strike(A, { dmg: 34, reach: 1.75, cone: 0.55, knock: 5.2, n: 4 });
      }
      if (t >= 1) {
        if (A.type === 'bar') this.v.z = A.dir * 2.2;
        this.act = null;
        this.gripAt = null;
      }
    }
    if (!this.seat) this.collide();
    const seated = this.seat ? ease(this.sitK) : 0;
    this.low = (this.low || 0) + (seated - (this.low || 0)) * (1 - Math.exp(-(this.seat ? 30 : 8) * dt));
    if (this.rise) {
      this.rise.k -= dt * 3;
      if (this.rise.k <= 0) this.rise = null;
    }
    const rk = this.rise ? ease(clamp(this.rise.k)) : 0;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    if (this.sore && (this.sore.k -= dt * (this.sore.kind === 'shot' ? 0.75 : 1.3)) <= 0) this.sore = null;
    this.kick.multiplyScalar(Math.exp(-8 * dt));
    const n = () => (Math.random() - 0.5) * this.shake * 0.05;
    this.tilt += (-ix * 0.012 + roll - this.tilt) * (1 - Math.exp(-14 * dt));
    const C = this.camera;
    C.position.set(
      this.p.x + (this.rise ? (this.rise.x - this.p.x) * rk : 0) + sway.x * 0.5 + n() - Math.sin(this.yaw) * fwd,
      EYE - 0.45 * this.low + this.y + by * 0.8 + dy + n(),
      this.p.z + (this.rise ? (this.rise.z - this.p.z) * rk : 0) - Math.cos(this.yaw) * fwd,
    );
    C.rotation.set(
      this.pitch + dp + this.kick.y + sway.p + n(),
      this.yaw + dyaw + this.kick.x + n(),
      this.tilt + this.kick.z + sway.x * 0.7,
    );
    C.updateMatrixWorld(true);
    if (this.gripAt) {
      const inv = V().copy(this.gripAt).applyMatrix4(C.matrixWorldInverse);
      for (const o of ['L', 'R']) {
        const q = inv.clone();
        if (q.length() > 0.72) q.setLength(0.72);
        q.x += o === 'L' ? -0.05 : 0.05;
        if (A?.type === 'pole') {
          q.x = inv.x;
          q.y += o === 'L' ? 0.1 : -0.14;
        }
        h[o].copy(q);
      }
    }
    if (this.seat && this.sitK > 0.35) {
      // hands on your knees, feet on the floor
      const q = this.seat,
        fx = Math.sin(q.yaw),
        fz = Math.cos(q.yaw),
        put = (o, side, fwd, y) =>
          o.set(q.x + fx * fwd + fz * side, y, q.z + fz * fwd - fx * side).applyMatrix4(C.matrixWorldInverse);
      put(h.L, 0.13, 0.33, 0.66);
      put(h.R, -0.13, 0.33, 0.66);
      put(ft.L, 0.12, 0.42, 0.09);
      put(ft.R, -0.12, 0.42, 0.09);
      legW = 1;
    }
    this.body.grip += ((this.seat ? 0.25 : 1) - this.body.grip) * (1 - Math.exp(-10 * dt));
    this.reachOut?.(h, C, this.body);
    this.weapon?.hold(h, C, dt, this.body);
    this.H = this.H || h;
    for (const o of 'LR') this.H[o].lerp(h[o], 1 - Math.exp(-38 * dt));
    this.LW = legW;
    this.body.update(C, this.H, ft, legW, this.seat && this.sitK > 0.35 ? this.seat : null);
    this.weapon?.place(this.body, C);
  }
}
