import { NodeIO } from '@gltf-transform/core';
import { execFileSync } from 'child_process';
import fs from 'fs';
// node anim.mjs [list of clips] [name of the pack to write]
const [, , list = '/tmp/w/anims.txt', pack = 'anims'] = process.argv;
const names = fs.readFileSync(list, 'utf8').trim().split('\n');
const io = new NodeIO();
const FPS = +(process.env.FPS || 20),
  idx = [],
  bufs = [];
let off = 0;
const bad = /Nub|Eye|Jaw|Lip|Tongue|Mouth|Masseter|Caninus|Cheek|brow|MNose|Footsteps/;
const slerp = (a, b, t) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  const r = a.map((v, i) => v * (1 - t) + b[i] * s * t);
  const l = Math.hypot(...r);
  return r.map((v) => v / l);
};
for (const f of names) {
  const n = f.split('/').pop().replace('.max.fbx', '');
  const t = `/tmp/w/an_${n}.glb`;
  try {
    execFileSync('/tmp/w/node_modules/fbx2gltf/bin/Linux/FBX2glTF', ['-b', '-i', f, '-o', t], { stdio: 'ignore' });
  } catch (e) {
    console.log('fail', n);
    continue;
  }
  const d = await io.read(t),
    a = d.getRoot().listAnimations()[0];
  const rot = {};
  let pos;
  let dur = 0;
  for (const c of a.listChannels()) {
    const nn = c.getTargetNode().getName();
    if (bad.test(nn)) continue;
    const s = c.getSampler();
    dur = Math.max(dur, s.getInput().getMax([])[0]);
    if (c.getTargetPath() == 'rotation') rot[nn] = s;
    if (c.getTargetPath() == 'translation' && nn == 'Bip01') pos = s;
  }
  const samp = (s, t, k) => {
    const I = s.getInput().getArray(),
      O = s.getOutput();
    let i = 0;
    while (i < I.length - 2 && I[i + 1] < t) i++;
    const u = Math.min(1, Math.max(0, (t - I[i]) / (I[i + 1] - I[i] || 1)));
    const A = O.getElement(i, []),
      B = O.getElement(Math.min(i + 1, O.getCount() - 1), []);
    return k ? slerp(A, B, u) : A.map((v, j) => v + (B[j] - v) * u);
  };
  const move = /walk|m_run/.test(n);
  const len = Math.min(dur, move ? dur : 11);
  const trimmed = len < dur - 0.8;
  const N = Math.max(2, Math.round(len * FPS));
  const st = {};
  for (const nd of d.getRoot().listNodes()) {
    const nn = nd.getName();
    if (/^Bip01/.test(nn) && !bad.test(nn)) st[nn] = nd.getRotation();
  }
  const bones = Object.keys(st);
  const X = 0.7;
  const g = (s, i, k) => {
    const t = i / FPS;
    let v = samp(s, t, k);
    if (trimmed && t < X) {
      const w = samp(s, Math.min(dur, t + len), k),
        u = t / X;
      v = k ? slerp(w, v, u) : w.map((q, j) => q + (v[j] - q) * u);
    }
    return v;
  };
  const q = new Int16Array(N * bones.length * 4),
    p = new Float32Array(N * 3);
  const p0 = samp(pos, 0),
    p1 = samp(pos, dur);
  const speed = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) / dur;
  for (let i = 0; i < N; i++) {
    bones.forEach((b, j) =>
      (rot[b] ? g(rot[b], i, 1) : st[b]).forEach((v, k) => (q[(i * bones.length + j) * 4 + k] = Math.round(v * 32767))),
    );
    const v = g(pos, i, 0),
      u = ((i / N) * len) / dur;
    p.set(
      move
        ? [0 + (v[0] - p0[0] - (p1[0] - p0[0]) * u), v[1], v[2] - p0[2] - (p1[2] - p0[2]) * u]
        : [v[0] - p0[0], v[1], v[2] - p0[2]],
      i * 3,
    );
  }
  const P = Buffer.from(p.buffer),
    Q = Buffer.from(q.buffer);
  const pad = Buffer.alloc((4 - (Q.length % 4)) % 4);
  idx.push({ n, fps: FPS, N, bones, p: off, q: off + P.length, speed: +speed.toFixed(3) });
  bufs.push(P, Q, pad);
  off += P.length + Q.length + pad.length;
  console.log(
    n,
    dur.toFixed(1),
    N,
    bones.length,
    speed.toFixed(2),
    'y',
    p0[1].toFixed(2),
    'd',
    (p1[0] - p0[0]).toFixed(2),
    (p1[2] - p0[2]).toFixed(2),
  );
}
const B = [...new Set(idx.flatMap((x) => x.bones))];
idx.forEach((x) => (x.bones = x.bones.map((b) => B.indexOf(b))));
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync(`out/${pack}.bin`, Buffer.concat(bufs));
fs.writeFileSync(`out/${pack}.json`, JSON.stringify({ bones: B, clips: idx }));
console.log(off >> 10, 'KB');
