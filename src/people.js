import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { bytes, json } from './assets.js';

export const CAST = [
  ['male_adult_02', 0],
  ['male_adult_03', 2],
  ['male_adult_04', 1],
  ['male_adult_06', 1],
  ['male_adult_07', 0],
  ['male_adult_09', 1],
  ['male_adult_12', 0],
  ['male_adult_18', 1],
  ['male_adult_20', 0],
  ['business_male_01', 2],
  ['delivery_male_01', 0],
  ['female_adult_01', 3],
  ['female_adult_05', 4],
  ['female_adult_07', 3],
  ['female_adult_08', 4],
  ['female_adult_12', 3],
  ['female_adult_15', 4],
];
// Riders with a lot to say. They are kept out of CAST so nobody ordinary is ever dressed as one; src/manic.js runs them.
export const RIDERS = ['prophet', 'maestro', 'dispatcher', 'king', 'manager', 'birdlady'];
// Sellers, people asking for change and musicians, run by src/visitors.js. Not in CAST either.
export const VISITORS = ['rosa', 'luz', 'nelly', 'dani', 'walt', 'june', 'ray', 'beto'];
export const models = {},
  clips = {},
  meta = {};
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  Q = () => new THREE.Quaternion();
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
  ease = (t) => t * t * (3 - 2 * t);
export const turn = (a, b, k) => {
  let d = ((b - a + Math.PI) % (2 * Math.PI)) - Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d * k;
};

export async function loadPeople(progress) {
  const packs = await Promise.all(['anims', 'riders', 'parties', 'visitors'].map(async (n) => [await json(n + '.json'), await bytes(n + '.bin')]));
  const key = (b) => b.replace(/ /g, '_');
  for (const [c, aj, ab] of packs.flatMap(([j, b]) => j.clips.map((c) => [c, j, b]))) {
    const times = Float32Array.from({ length: c.N + 1 }, (_, i) => i / c.fps),
      n = c.bones.length;
    const p = new Float32Array(ab, c.p, c.N * 3),
      q = new Int16Array(ab, c.q, c.N * n * 4),
      tr = [];
    c.bones.forEach((b, j) => {
      const v = new Float32Array((c.N + 1) * 4);
      for (let i = 0; i <= c.N; i++) {
        const o = ((i % c.N) * n + j) * 4;
        for (let k = 0; k < 4; k++) v[i * 4 + k] = q[o + k] / 32767;
      }
      tr.push(new THREE.QuaternionKeyframeTrack(key(aj.bones[b]) + '.quaternion', times, v));
    });
    const pv = new Float32Array((c.N + 1) * 3);
    for (let i = 0; i <= c.N; i++) pv.set(p.subarray((i % c.N) * 3, (i % c.N) * 3 + 3), i * 3);
    tr.push(new THREE.VectorKeyframeTrack('Bip01.position', times, pv));
    clips[c.n] = new THREE.AnimationClip(c.n, c.N / c.fps, tr);
    meta[c.n] = c;
  }
  const L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let done = 0;
  const all = [...CAST, ...RIDERS.map((n) => ['rider_' + n]), ...VISITORS.map((n) => ['visitor_' + n])];
  await Promise.all(
    all.map(async ([n]) => {
      const g = await L.parseAsync(await bytes(`people/${n}.glb`), '');
      models[n] = g.scene;
      progress?.(++done / all.length);
    }),
  );
}

const B = { spine: 'Bip01_Spine1', chest: 'Bip01_Spine2', neck: 'Bip01_Neck', head: 'Bip01_Head', pelvis: 'Bip01_Pelvis' };
for (const s of 'LR')
  Object.assign(B, {
    [s + 'arm']: `Bip01_${s}_UpperArm`,
    [s + 'fore']: `Bip01_${s}_Forearm`,
    [s + 'hand']: `Bip01_${s}_Hand`,
    [s + 'thigh']: `Bip01_${s}_Thigh`,
    [s + 'calf']: `Bip01_${s}_Calf`,
    [s + 'foot']: `Bip01_${s}_Foot`,
  });

const q1 = Q(),
  q2 = Q(),
  q3 = Q();
export function worldTurn(bone, delta, w = 1) {
  // rotate a bone by a world-space rotation
  bone.parent.getWorldQuaternion(q1);
  q2.copy(q1).invert().multiply(delta).multiply(q1);
  if (w < 1) q2.slerp(q3.identity(), 1 - w);
  bone.quaternion.premultiply(q2);
  bone.updateWorldMatrix(false, true);
}
const a = V(),
  b = V(),
  c = V(),
  e = V(),
  dir = V(),
  pole = V(),
  dq = Q(),
  u = V(),
  w2 = V();
export function limb(A, Bn, C, target, hint, w = 1) {
  // two-bone reach
  if (w <= 0.001) return;
  a.setFromMatrixPosition(A.matrixWorld);
  b.setFromMatrixPosition(Bn.matrixWorld);
  c.setFromMatrixPosition(C.matrixWorld);
  const l1 = a.distanceTo(b),
    l2 = b.distanceTo(c);
  dir.copy(target).sub(a);
  const d = clamp(dir.length(), 0.12, (l1 + l2) * 0.995);
  dir.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
    h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  pole.copy(hint).addScaledVector(dir, -hint.dot(dir)).normalize();
  e.copy(a).addScaledVector(dir, x).addScaledVector(pole, h);
  dq.setFromUnitVectors(u.copy(b).sub(a).normalize(), w2.copy(e).sub(a).normalize());
  worldTurn(A, dq, w);
  b.setFromMatrixPosition(Bn.matrixWorld);
  c.setFromMatrixPosition(C.matrixWorld);
  e.copy(a).addScaledVector(dir, d);
  dq.setFromUnitVectors(u.copy(c).sub(b).normalize(), w2.copy(e).sub(b).normalize());
  worldTurn(Bn, dq, w);
}
export function curl(bones, k) {
  for (const s of 'LR')
    for (let f = 0; f < 5; f++)
      for (const j of ['', '1', '2']) {
        const x = bones[`Bip01_${s}_Finger${f}${j}`];
        if (x) {
          x.userData.q ||= x.quaternion.clone();
          x.quaternion.copy(x.userData.q).multiply(q1.setFromAxisAngle(u.set(0, 0, 1), k * (f ? (j === '' ? 1.35 : 1.5) : 0.45)));
        }
      }
}

export function makeModel(name) {
  const src = models[name],
    o = clone(src),
    bones = {}; // a copy with its own bones; geometry, textures and materials stay shared
  let sk = null;
  o.traverse((x) => {
    if (x.isSkinnedMesh) x.bind((sk ||= x.skeleton), x.bindMatrix); // one skeleton for all the parts
  });
  o.traverse((x) => {
    if (x.isBone || /^Bip01/.test(x.name)) bones[x.name] = x;
    if (/_(Hand$|Finger)/.test(x.name)) x.userData.rest = x.quaternion.clone(); // open hand, for putInHand in weapons.js
    if (x.isMesh) {
      x.castShadow = true;
      x.receiveShadow = true;
      x.frustumCulled = false;
      x.material.envMapIntensity = 0.55;
    }
  });
  return { o, bones };
}

export const gait = (n) => meta[n]?.speed || 1; // metres a second at normal playback

let uid = 0;
export class Person {
  constructor(name, voice) {
    this.name = name;
    this.voice = voice;
    this.id = uid++;
    this.fem = /(^|_)female/.test(name);
    this.root = new THREE.Group();
    this.inner = new THREE.Group();
    this.root.add(this.inner);
    const { o, bones } = makeModel(name);
    this.inner.add(o);
    this.bn = bones;
    this.b = Object.fromEntries(Object.entries(B).map(([k, v]) => [k, bones[v]]));
    this.model = o;
    this.bindY = o.userData.bindY ||= bones.Bip01.position.y;
    this.mixer = new THREE.AnimationMixer(o);
    this.yaw = 0;
    this.act = null;
    this.path = [];
    this.fall = 0;
    this.fallTo = 0;
    this.lean = 0;
    this.leanS = 0;
    this.lookW = 0;
    this.look = null;
    this.arm = { L: 0, R: 0 };
    this.armT = { L: V(), R: V() };
    this.leg = 0;
    this.legT = V();
    this.recoil = 0;
    this.recoilS = 0;
    this.phase = Math.random() * 9;
    this.state = 'calm';
    this.hp = 1;
  }
  get pos() {
    return this.root.position;
  }
  play(n, { fade = 0.3, speed = 1, at } = {}) {
    if (this.fem) {
      const f = n.replace(/^m_/, 'f_');
      if (clips[f]) n = f;
    }
    if (this.cur === n) {
      this.act.timeScale = speed;
      return;
    }
    const x = this.mixer.clipAction(clips[n]);
    x.reset();
    x.time = at ?? Math.random() * clips[n].duration;
    x.timeScale = speed;
    x.setEffectiveWeight(1);
    x.play();
    if (this.act) this.act.crossFadeTo(x, fade, false);
    this.act = x;
    this.cur = n;
    return this;
  }
  walk(points, speed, clip, done) {
    this.path = points.map((p) => ({ ...p }));
    this.speed = speed;
    this.clip = clip;
    this.done = done;
    this.play(clip, {
      speed: speed / (meta[this.fem && clips[clip.replace(/^m_/, 'f_')] ? clip.replace(/^m_/, 'f_') : clip].speed || 1),
    });
  }
  stopWalk() {
    this.path = [];
    this.done = null;
  }
  face(x, z, k) {
    this.yaw = turn(this.yaw, Math.atan2(x - this.pos.x, z - this.pos.z), k);
  }
  update(dt, sway, cam) {
    if (this.path.length) {
      const p = this.path[0],
        dx = p.x - this.pos.x,
        dz = p.z - this.pos.z,
        d = Math.hypot(dx, dz),
        st = this.speed * dt;
      if (d <= st + 0.02) {
        this.pos.x = p.x;
        this.pos.z = p.z;
        this.path.shift();
        if (!this.path.length) {
          const f = this.done;
          this.done = null;
          f?.();
        }
      } else {
        this.pos.x += (dx / d) * st;
        this.pos.z += (dz / d) * st;
        this.yaw = turn(this.yaw, Math.atan2(dx, dz), 1 - Math.exp(-9 * dt));
      }
    }
    this.fall += clamp(this.fallTo - this.fall, -dt * 0.9, dt * 2.3);
    const f = this.fallTo ? this.fall * this.fall : ease(this.fall);
    this.root.rotation.y = this.yaw;
    this.inner.rotation.x = -f * 1.5;
    this.inner.position.y = f * 0.13 + Math.sin(f * Math.PI) * 0.05;
    this.inner.position.z = f * 0.5;
    this.far = cam && cam.distanceTo(this.pos) > 24;
    this.mixer.update(dt);
    const B = this.b;
    this.model.updateWorldMatrix(true, true);
    this.recoil *= Math.exp(-7 * dt);
    this.recoilS *= Math.exp(-7 * dt);
    const right = u2.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)),
      fwd = v3.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const sw = this.sit ? 0.3 : 1,
      l = this.lean - this.recoil + sway.z * 0.35 * sw * Math.cos(this.yaw),
      ls = this.leanS + this.recoilS;
    if (Math.abs(l) > 0.002) worldTurn(B.spine, dq2.setFromAxisAngle(right, l));
    if (Math.abs(ls) > 0.002) worldTurn(B.chest, dq2.setFromAxisAngle(yAxis, ls));
    if (sway.x) worldTurn(B.spine, dq2.setFromAxisAngle(fwd, sway.x * 0.5 * sw));
    if (f > 0.02) {
      for (const s of 'LR') {
        const k = s === 'L' ? 1 : -1;
        worldTurn(B[s + 'thigh'], dq2.setFromAxisAngle(right, -f * (s === 'L' ? 0.5 : 0.15)));
        worldTurn(B[s + 'calf'], dq2.setFromAxisAngle(right, f * (s === 'L' ? 0.9 : 0.25)));
        worldTurn(B[s + 'arm'], dq2.setFromAxisAngle(fwd, k * f * 0.5));
      }
    }
    this.lookW += ((this.look && !this.fallTo ? 1 : 0) - this.lookW) * (1 - Math.exp(-5 * dt));
    if (this.look) this.lastLook = this.look;
    if (this.lookW > 0.02 && this.lastLook) {
      // turn the head toward whatever has their attention
      v4.setFromMatrixPosition(B.head.matrixWorld);
      v5.copy(this.lastLook).sub(v4);
      let y = Math.atan2(v5.x, v5.z) - this.yaw;
      y = Math.atan2(Math.sin(y), Math.cos(y));
      if (Math.abs(y) < 2.1) {
        y = clamp(y, -1.15, 1.15);
        const pt = clamp(-Math.atan2(v5.y, Math.hypot(v5.x, v5.z)), -0.5, 0.5);
        worldTurn(B.neck, dq2.setFromAxisAngle(yAxis, y * 0.4), this.lookW);
        worldTurn(B.head, dq2.setFromAxisAngle(yAxis, y * 0.5), this.lookW);
        right.set(Math.cos(this.yaw + y), 0, -Math.sin(this.yaw + y));
        worldTurn(B.head, dq2.setFromAxisAngle(right, pt * 0.8), this.lookW);
      }
    }
    if (this.twitch) {
      this.phase += dt;
      const n = Math.sin(this.phase * 23) * Math.max(0, Math.sin(this.phase * 1.7) - 0.55) * this.twitch;
      worldTurn(B.head, dq2.setFromAxisAngle(yAxis, n * 0.9));
      worldTurn(B.head, dq2.setFromAxisAngle(fwd, n * 0.5));
    }
    for (const s of 'LR')
      if (this.arm[s] > 0.01) {
        hint.copy(right).multiplyScalar(s === 'L' ? 0.7 : -0.7);
        hint.y -= 0.8;
        limb(B[s + 'arm'], B[s + 'fore'], B[s + 'hand'], this.armT[s], hint, this.arm[s]);
      }
    if (this.leg > 0.01) limb(B.Rthigh, B.Rcalf, B.Rfoot, this.legT, hint.copy(fwd).setY(0.6), this.leg);
  }
  headPos(o = V()) {
    return o.setFromMatrixPosition(this.b.head.matrixWorld);
  }
  dispose(scene) {
    scene.remove(this.root);
    this.mixer.stopAllAction();
    this.inner.remove(this.model);
    this.model.traverse((x) => x.isSkinnedMesh && x.skeleton.dispose());
    this.gone = true;
  }
}
const u2 = V(),
  v3 = V(),
  v4 = V(),
  v5 = V(),
  hint = V(),
  yAxis = V(0, 1, 0),
  dq2 = Q();
