import * as THREE from 'three';
import { worldTurn, clamp } from './people.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// Every strike in one place: how the hand or foot travels, what it does to the camera, and what it does to whoever it lands on.
// Paths are camera-space keys [time, x, y, z] for the right side and mirrored for the left; null means "back at guard".
// cam keys are [time, roll, yaw, pitch, forward, height, shoulder turn].
export const MOVES = {
  jab: {
    dur: 0.3, st: 5, dmg: 9, reach: 1.45, cone: 0.8, knock: 0.8, n: 1, hit: [0.26, 0.6], woosh: [0.4, 1.35],
    path: [[0, null], [0.12, 0.19, -0.24, -0.38], [0.34, 0.03, 0.07, -0.8], [0.46, 0.03, 0.05, -0.78], [1, null]],
    cam: [[0, 0, 0, 0, 0, 0, 0], [0.34, -0.015, 0.02, 0, 0.13, 0, 0.3], [1, 0, 0, 0, 0, 0, 0]],
    elbow: [0.6, -0.9, 0.1],
  },
  cross: {
    dur: 0.37, st: 7, dmg: 12, reach: 1.5, cone: 0.8, knock: 1.2, n: 1, hit: [0.32, 0.62], woosh: [0.6, 1],
    path: [[0, null], [0.18, 0.25, -0.2, -0.3], [0.42, 0.0, 0.08, -0.86], [0.53, 0.0, 0.06, -0.83], [1, null]],
    cam: [[0, 0, 0, 0, 0, 0, 0], [0.18, 0.02, -0.035, 0, -0.02, 0, -0.2], [0.42, -0.055, 0.075, -0.01, 0.2, -0.02, 0.6], [1, 0, 0, 0, 0, 0, 0]],
    elbow: [0.8, -0.7, 0.1],
  },
  hook: {
    dur: 0.42, st: 8, dmg: 13, reach: 1.4, cone: 0.72, knock: 0.9, n: 1, hit: [0.4, 0.66], woosh: [0.75, 0.8], plant: 0.35, side: 1,
    path: [[0, null], [0.2, 0.42, -0.2, -0.24], [0.36, 0.42, -0.02, -0.34], [0.48, 0.1, 0.02, -0.45], [0.62, -0.17, -0.02, -0.36], [1, null]],
    cam: [[0, 0, 0, 0, 0, 0, 0], [0.2, 0.03, -0.07, 0, 0, -0.02, -0.35], [0.5, -0.07, 0.13, 0, 0.3, -0.03, 0.65], [1, 0, 0, 0, 0, 0, 0]],
    elbow: [1, 0.35, 0],
  },
  upper: {
    dur: 0.5, st: 10, dmg: 16, reach: 1.4, cone: 0.76, knock: 0.7, n: 1, hit: [0.42, 0.68], woosh: [0.8, 0.7], plant: 0.1, twist: 2.2,
    path: [[0, null], [0.24, 0.2, -0.42, -0.4], [0.38, 0.13, -0.32, -0.56], [0.5, 0.04, -0.06, -0.62], [0.62, 0.02, 0.1, -0.52], [1, null]],
    cam: [[0, 0, 0, 0, 0, 0, 0], [0.24, 0.04, -0.05, -0.05, 0.02, -0.11, -0.25], [0.52, -0.05, 0.06, 0.07, 0.15, 0.03, 0.45], [1, 0, 0, 0, 0, 0, 0]],
    elbow: [0.35, -1, 0.1],
  },
  push: {
    dur: 0.62, st: 20, dmg: 20, reach: 1.75, cone: 0.78, knock: 3.6, n: 2, hit: [0.3, 0.6], woosh: [0.8, 0.9], leg: 1, plant: 0.6,
    path: [[0, 0.12, -1.35, -0.1], [0.2, 0.12, -0.72, -0.5], [0.4, 0.05, -0.36, -1.02], [0.52, 0.05, -0.38, -1], [0.75, 0.12, -0.8, -0.5], [1, 0.12, -1.35, -0.1]],
    cam: [[0, 0, 0, 0, 0, 0, 0], [0.4, 0, 0, -0.1, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]],
    knee: [0, 1, -0.4], hip: [0, 0.05, 0],
  },
  body: {
    dur: 0.62, st: 17, dmg: 18, reach: 1.6, cone: 0.7, knock: 1.6, n: 1, hit: [0.4, 0.62], woosh: [0.9, 0.75], leg: 1, plant: 0.4, side: 1,
    path: [[0, 0.12, -1.35, -0.1], [0.2, 0.5, -0.75, -0.35], [0.34, 0.6, -0.26, -0.72], [0.46, 0.08, -0.1, -0.98], [0.58, -0.26, -0.16, -0.86], [0.78, 0.1, -0.8, -0.45], [1, 0.12, -1.35, -0.1]],
    cam: [[0, 0, 0, 0, 0, 0, 0], [0.22, 0.03, -0.07, 0, 0, 0, -0.2], [0.48, 0.12, 0.11, 0.03, -0.02, -0.03, 0.4], [1, 0, 0, 0, 0, 0, 0]],
    knee: [0.8, 0.7, -0.3], hip: [0, 0.18, 0.12],
  },
  head: {
    dur: 0.84, st: 26, dmg: 22, reach: 1.6, cone: 0.74, knock: 1.8, n: 1, hit: [0.4, 0.62], woosh: [1.1, 0.6], leg: 1, plant: 0.3, side: 1,
    path: [[0, 0.12, -1.35, -0.1], [0.2, 0.5, -0.7, -0.35], [0.35, 0.66, -0.1, -0.68], [0.46, 0.1, 0.0, -0.98], [0.57, -0.32, -0.04, -0.84], [0.78, 0.0, -0.8, -0.45], [1, 0.12, -1.35, -0.1]],
    cam: [[0, 0, 0, 0, 0, 0, 0], [0.22, 0.04, -0.1, 0, 0, -0.03, -0.25], [0.48, 0.2, 0.14, 0.05, -0.05, -0.05, 0.5], [1, 0, 0, 0, 0, 0, 0]],
    knee: [0.8, 0.8, -0.2], hip: [0, 0.4, 0.2],
  },
};
// what a plain click throws next, going by the last punch
const NEXT = { jab: 'cross', cross: 'hook', hook: 'upper', upper: 'jab' };
const PAUSE = 0.7; // seconds after a punch before the chain starts over

// Longest and most specific first. "." matches a blow to the head, "_" to the body, nothing matches either.
const COMBOS = [
  ['cross hook head', 'Cross, hook, head kick', 24],
  ['jab cross head', 'One, two, head kick', 20],
  ['jab cross body', 'One, two, body kick', 17],
  ['jab cross upper', 'One, two, uppercut', 15],
  ['hook hook upper', 'Hook, hook, uppercut', 17],
  ['hook_ hook.', 'Body hook, head hook', 13],
  ['body head', 'Kick low, kick high', 15],
  ['jab cross hook', 'One, two, hook', 5],
].map(([s, name, bonus]) => ({ name, bonus, keys: s.split(' ').map((k) => [k.replace(/[._]$/, ''), k.match(/[._]$/)?.[0]]) }));

// smooth curve through timed keys, at rest at both ends
export function track(keys, t, guard) {
  const at = (i, k) => (keys[i][1] === null ? guard[k] : keys[i][k + 1]),
    n = keys.length;
  let i = 0;
  while (i < n - 2 && t > keys[i + 1][0]) i++;
  const w = keys[i + 1][0] - keys[i][0],
    u = clamp((t - keys[i][0]) / w),
    u2 = u * u,
    u3 = u2 * u,
    dim = guard ? 3 : keys[0].length - 1,
    slope = (j, k) => (j === 0 || j === n - 1 ? 0 : (at(j + 1, k) - at(j - 1, k)) / (keys[j + 1][0] - keys[j - 1][0]));
  return Array.from(
    { length: dim },
    (_, k) =>
      (2 * u3 - 3 * u2 + 1) * at(i, k) +
      (u3 - 2 * u2 + u) * w * slope(i, k) +
      (3 * u2 - 2 * u3) * at(i + 1, k) +
      (u3 - u2) * w * slope(i + 1, k),
  );
}

// -- choosing a move
function facing(P) {
  // whoever a strike would reach, if anyone
  const f = P.forward();
  let best = null,
    bd = 1.9;
  for (const p of P.people || []) {
    if (p.gone || p.state === 'calm' || p.state === 'down' || p.state === 'beaten') continue;
    const dx = p.pos.x - P.p.x,
      dz = p.pos.z - P.p.z,
      d = Math.hypot(dx, dz);
    if (d < bd && (dx * f.x + dz * f.z) / (d || 1) > 0.7) {
      bd = d;
      best = p;
    }
  }
  return best && { p: best, d: bd };
}
export function aimsHigh(P, p, d = 1.1) {
  // where the view ray crosses them: above the collarbone counts as the head
  // (measured before they fold over, so the second body shot of a pair stays a body shot)
  if (p && !p.hitBy) p.neckY = p.headPos().y - 0.16;
  const neck = p?.neckY ?? 1.4;
  return P.camera.position.y + Math.tan(P.pitch) * Math.max(0.6, d) > neck;
}
export function begin(P, name, side) {
  const m = MOVES[name],
    t = facing(P);
  P.st -= m.st;
  if (t && !m.leg && P.y === 0) {
    // a short step in keeps the next punch of a chain in range
    const s = clamp(t.d - 1.02, 0, 0.26) * 9,
      f = P.forward();
    P.v.x += f.x * s;
    P.v.z += f.z * s;
  }
  P.start(m.leg ? 'kick' : 'punch', m.dur, { move: name, side, plant: m.plant });
  P.audio.whoosh(...m.woosh);
}
export function throwPunch(P, k = P.keys || {}) {
  if (P.act) return hold(P, 'punch');
  if (P.st < 6) return;
  const c = P.chain,
    live = c && c.t > 0,
    lr = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
  let name = live ? NEXT[c.name] : 'jab',
    side = name === 'jab' ? 'L' : name === 'cross' ? 'R' : live && c.side === 'L' ? 'R' : 'L';
  if (k.KeyS && !k.KeyW) {
    name = 'upper';
    side = live && c.side === 'R' ? 'L' : 'R';
  } else if (lr) {
    name = 'hook';
    side = lr < 0 ? 'L' : 'R';
  }
  begin(P, name, side);
  P.chain = { name, side, t: MOVES[name].dur + PAUSE };
}
export function throwKick(P, k = P.keys || {}) {
  if (P.act) return hold(P, 'kick');
  if (P.st < 18) return;
  const t = facing(P);
  const name = P.y > 0.1 || (k.KeyS && !k.KeyW) ? 'push' : aimsHigh(P, t?.p, t?.d) ? 'head' : 'body';
  begin(P, name, 'R');
  if (P.chain) P.chain.t = 0;
}
function hold(P, kind) {
  // a click during a strike waits for it to finish, remembering which way you were moving
  if (P.act.move) P.held = { kind, t: 0.6, keys: { ...P.keys } };
}
export function tickMoves(P, dt) {
  if (P.chain) P.chain.t -= dt;
  if (P.combo && (P.combo.t -= dt) <= 0) P.combo = null;
  if (P.held) {
    if (!P.act) {
      const { kind, keys } = P.held;
      P.held = null;
      kind === 'punch' ? throwPunch(P, keys) : throwKick(P, keys);
    } else if ((P.held.t -= dt) <= 0) P.held = null;
  }
}

// -- first-person pose for a strike at time t (0..1). Moves the hands h and feet ft, returns what the camera does.
export function pose(A, t, h, ft, body) {
  const m = MOVES[A.move],
    s = A.side,
    k = s === 'L' ? -1 : 1,
    o = s === 'L' ? 'R' : 'L',
    c = track(m.cam, t);
  if (m.leg) {
    const [x, y, z] = track(m.path, t, [0, 0, 0]);
    ft.R.set(x, y, z);
    // arms counterbalance
    const w = Math.sin(clamp(t * 1.15) * Math.PI);
    h.R.x += 0.1 * w;
    h.R.y -= 0.12 * w;
    h.L.y += 0.05 * w;
  } else {
    const g = h[s],
      [x, y, z] = track(m.path, t, [g.x * k, g.y, g.z]);
    g.set(x * k, y, z);
    h[o].z += 0.05 * Math.sin(t * Math.PI);
  }
  const w = m.leg ? clamp(Math.min(t * 7, (1 - t) * 5)) : clamp(Math.min(t * 6, (1 - t) * 3));
  body.form = { m, s, k, w, turn: c[5] * k };
  return { roll: c[0] * k, dyaw: c[1] * k, dp: c[2], fwd: c[3], dy: c[4], legW: m.leg ? w : 0 };
}
export function blow(A, P) {
  const m = MOVES[A.move];
  return { dmg: m.dmg * (P.y > 0.1 ? 1.4 : 1), reach: m.reach, cone: m.cone, knock: m.knock, n: m.n, move: A.move, side: A.side, act: A, weapon: m.weapon };
}

// -- landing: head or body, combos, and how they take it
export function land(D, P, p, o) {
  if (o.weapon === 'gun') return o; // the ray already knows where it went in
  const m = MOVES[o.move],
    d = Math.hypot(p.pos.x - P.p.x, p.pos.z - P.p.z),
    high = o.move === 'head' || (o.move !== 'body' && o.move !== 'push' && aimsHigh(P, p, d));
  o = { ...o, zone: high ? 'head' : 'body', leg: m.leg };
  if (!high && !m.leg && !m.weapon) o.dmg *= 0.9;
  if (o.act.counted) return o;
  o.act.counted = true;
  const c = P.combo && P.combo.on === p ? P.combo : (P.combo = { on: p, seq: [], n: 0 });
  c.seq.push([o.move, high ? '.' : '_']);
  c.n++;
  c.t = 1.25;
  const f = COMBOS.find(
    ({ keys }) =>
      keys.length <= c.seq.length &&
      keys.every(([k, z], i) => {
        const q = c.seq[c.seq.length - keys.length + i];
        return q[0] === k && (!z || z === q[1]);
      }),
  );
  // the same combination twice running is expected, so it pays once every few seconds on the same person
  p.comboAt ||= {};
  if (f && !(D.t - p.comboAt[f.name] < 6)) {
    p.comboAt[f.name] = D.t;
    o.dmg += f.bonus;
    o.knock *= 1.5;
    o.fin = f.name;
    c.seq = [];
  }
  D.hooks.combo?.(o.fin, c.n);
  return o;
}
export function react(p, o, d, P) {
  // d points from the player to them; sweep is the way a hook or roundhouse travels
  const k = o.side === 'L' ? 1 : -1,
    m = MOVES[o.move],
    sx = -d.z * k,
    sz = d.x * k,
    s = Math.sign(sx * Math.cos(p.yaw) - sz * Math.sin(p.yaw)) || 1;
  const kind = o.zone === 'body' ? 'fold' : m.side ? 'side' : o.move === 'upper' ? 'up' : 'back';
  p.hitBy = { kind, s, t: 0, k: clamp(0.62 + o.dmg / 45, 0.6, 1.25), leg: m.leg, dur: 0.42 + o.dmg * 0.012 };
  p.recoil *= kind === 'fold' ? 0 : 0.6;
  p.recoilS = m.side ? s * (o.zone === 'body' ? 0.25 : 0.4) : 0;
  if (m.side) p.knock.addScaledVector(V(sx, 0, sz), o.knock * (m.leg ? 0.9 : 0.5));
  P.shake = Math.max(P.shake, Math.min(0.16, o.dmg * 0.005));
  if (o.zone === 'body') p.winded = Math.min(4, Math.max(p.winded || 0, 1) + (m.leg ? 1.8 : 0.9));
  // a clean head shot rings their bell, but not again straight away
  const st = o.fin ? 0.7 : o.zone === 'head' ? { jab: 0, cross: 0.2, hook: 0.32, upper: 0.45, head: 0.9 }[o.move] || 0 : 0;
  if (st && (o.fin || !(p.steady > 0))) {
    p.stun = Math.max(p.stun || 0, st);
    p.steady = st + 1.8;
  }
}
const ax = V(),
  dq = new THREE.Quaternion(),
  UP = V(0, 1, 0);
export function reel(p, dt) {
  // runs after the person's own pose, bending them around the last blow
  if (p.steady > 0) p.steady -= dt;
  if (p.winded > 0) p.winded -= dt;
  const r = p.hitBy;
  if (!r) return;
  r.t += dt;
  if (r.t > r.dur) return (p.hitBy = null);
  const u = r.t / r.dur,
    w = (u < 0.16 ? u / 0.16 : (1 - (u - 0.16) / 0.84) ** 1.6) * r.k,
    B = p.b,
    c = Math.cos(p.yaw),
    s = Math.sin(p.yaw),
    pitch = (b, a) => worldTurn(b, dq.setFromAxisAngle(ax.set(c, 0, -s), a)), // positive bends forward
    yaw = (b, a) => worldTurn(b, dq.setFromAxisAngle(UP, a)),
    roll = (b, a) => worldTurn(b, dq.setFromAxisAngle(ax.set(s, 0, c), a)); // positive tips to their right
  if (r.kind === 'back') {
    pitch(B.spine, -0.12 * w);
    pitch(B.neck, -0.35 * w);
    pitch(B.head, -0.45 * w);
  } else if (r.kind === 'up') {
    pitch(B.spine, -0.2 * w);
    pitch(B.neck, -0.45 * w);
    pitch(B.head, -0.65 * w);
    p.inner.position.y += 0.05 * w;
  } else if (r.kind === 'side') {
    const g = r.leg ? 1.5 : 1;
    roll(B.spine, -r.s * 0.16 * g * w);
    yaw(B.neck, r.s * 0.35 * w);
    yaw(B.head, r.s * 0.6 * w);
    roll(B.head, -r.s * 0.3 * g * w);
  } else {
    pitch(B.spine, 0.42 * w);
    pitch(B.chest, 0.2 * w);
    pitch(B.head, 0.2 * w);
    p.inner.position.z -= 0.1 * w;
  }
}
// hands drop to cover the ribs after a body shot
export const guardDrop = (p) => (p.hitBy?.kind === 'fold' ? 0.34 * (1 - p.hitBy.t / p.hitBy.dur) : 0);

// -- the attackers' own uppercut and roundhouse, wound up where you can see them
export const FOE_KIT = {
  upper: { wind: 0.64, rec: 0.55, dmg: 12, reach: 1.28 },
  round: { wind: 0.62, rec: 0.55, dmg: 11, reach: 1.55 },
};
export function foePose(A, p, x, base, f, r, tgt) {
  if (A.kind === 'round') {
    // their right leg swings round from outside into your ribs
    const out = x < 0 ? -x : 1 - (x * 0.5 + 0.5);
    p.leg = clamp(x < 0 ? -x : 1);
    if (A.t > A.wind + 0.13) p.leg = clamp(x * 1.4);
    p.legT
      .copy(base)
      .addScaledVector(f, x < 0 ? 0.2 : 0.35 + 0.6 * x)
      .addScaledVector(r, -0.62 * out);
    p.legT.y = x < 0 ? 0.1 + 0.75 * -x : 0.85 + 0.28 * x;
    p.lean = -0.16 * Math.abs(x);
    p.leanS = 0.6 * x;
    return true;
  }
  if (A.kind === 'upper') {
    const q = A.side,
      back = V()
        .copy(base)
        .addScaledVector(f, 0.16)
        .addScaledVector(r, (q === 'L' ? 1 : -1) * 0.3);
    back.y = 0.86;
    if (x < 0) p.armT[q].lerp(back, -x);
    else {
      const chin = tgt.clone().addScaledVector(f, -0.08);
      p.armT[q].lerp(chin, x);
      p.armT[q].y = 1.05 + (tgt.y - 1.0) * x;
    }
    p.arm[q] = 1;
    p.lean = x < 0 ? 0.1 + 0.2 * -x : 0.12 + 0.05 * x;
    p.leanS = (q === 'L' ? -1 : 1) * 0.35 * x;
    return true;
  }
  return false;
}
export function foeLanded(A, p, P) {
  // the view goes where the blow sends it; + yaw is to the player's left
  const s = A.side === 'L' ? 1 : -1;
  P.combo = null;
  if (A.kind === 'hook') P.kick.set(s * 0.2, 0.03, s * 0.16);
  else if (A.kind === 'upper') P.kick.set(0, 0.32, s * 0.05);
  else if (A.kind === 'round') P.kick.set(-0.06, -0.2, -0.12);
}
