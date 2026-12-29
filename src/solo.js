// What ordinary riders do on their own, and what they carry. Phones for most; books, coffee, sleep and the rest for the others.
//
// For code that wants somebody for something else (a conversation, selling, busking):
//   clearSolo(p)          stop whatever they are doing. They keep their bag. Same as p.solo = null, any time; the phone, book
//                         or headphones vanish on the next frame and both arms and the head are free again.
//   p.solo = null         set straight after Director.spawn(), it also stops one being chosen for them in the first place.
//   p.carry = null        likewise for bags. clearCarry(p) does it later on.
//   assignSolo(p, kind)   give them something: a key of KINDS ('scroll', 'text', 'book', 'doze', 'stare'...), or nothing for a
//                         random one that suits the hour. giveCarry(p, crowd, name) does the same for a bag.
// (p.act is NOT this. It is the running animation clip, and setting it to null breaks Person.play.)
//
// How it works: Person.update poses the body from a clip, then soloPose() bows the head and reaches both arms to where the
// thing should be, turns the hands so that they grip it, and works out where the thing ended up from the hand that has it. So it
// is always in the hand. Solo.tick() then draws everything in one go (solo-props.js). p.solo.k runs 0 to 2: arms free, hand at
// the pocket, thing in use. Bags are placed by Solo.tick() too: on the back, shoulder or lap, on the floor, or in the hand.
//
// The shares come from counts of real riders: Anne Kadet's of about 500 on 20 New York cars (55% on a screen, 15% staring,
// 8% talking, 7% asleep, a few books, two newspapers), pushed up a little because she counted talkers too, and by hour. Seated
// phone users are more often two-handed, standing ones use the hand that is not holding on, 93% hold it upright
// (Liang & Hwang 2016), and the neck bends 46 to 52 degrees (field study, 2022).
import * as THREE from 'three';
import { clamp, ease, limb, worldTurn } from './people.js';
import { Stock, STRIP } from './solo-props.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  Q = () => new THREE.Quaternion(),
  R = (a, b = 0) => b + Math.random() * (a - b),
  pick = (a) => a[(Math.random() * a.length) | 0],
  choose = (o) => {
    let t = 0;
    for (const k in o) t += o[k];
    t *= Math.random();
    for (const k in o) if ((t -= o[k]) <= 0) return k;
    return Object.keys(o)[0];
  };

// ---- grips, for the right hand; the left is the mirror image. In the thing's own frame (x right, y up, z toward the eyes):
// c = where the middle of the palm touches, f = which way the fingers point, n = which way the palm faces
const grip = (c, f, n, curl = 0.55, thumb = 0.4) => {
  const side = (m) => {
    const F = V(f[0] * m, f[1], f[2]).normalize(),
      N = V(n[0] * m, n[1], n[2]);
    N.addScaledVector(F, -N.dot(F)).normalize();
    const q = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(F, N, V().crossVectors(F, N)));
    return { q, qi: q.clone().invert(), w: V(c[0] * m, c[1], c[2]).addScaledVector(F, -0.085).addScaledVector(N, -0.022), curl, thumb };
  };
  return { R: side(1), L: side(-1) };
};
const GRIP = {
  phone1: grip([0.006, -0.036, -0.019], [-0.62, 0.78, -0.02], [0.05, 0, 1], 0.3, 0.5),
  phone2: grip([0.034, -0.05, -0.02], [-0.42, 0.9, -0.05], [-0.2, 0, 1], 0.32, 0.55),
  wide: grip([0.07, -0.012, -0.02], [-0.5, 0.86, -0.1], [-0.25, 0, 1], 0.32, 0.55),
  wide1: grip([0.0, -0.032, -0.02], [-0.35, 0.93, 0], [0, 0, 1], 0.3, 0.5),
  book2: grip([0.09, -0.075, -0.031], [-0.45, 0.88, 0.02], [-0.1, 0, 1], 0.06, 0.5),
  book1: grip([0.0, -0.085, -0.036], [-0.2, 0.97, 0], [0, 0, 1], 0.08, 0.5),
  paper: grip([0.08, -0.07, -0.018], [-0.7, 0.72, 0], [0, 0, 1], 0.06, 0.5),
  cup: grip([0.042, -0.006, 0], [-0.25, 0.08, -1], [-1, 0, -0.1], 0.75, 0.5),
  small: grip([0.034, -0.02, -0.01], [-0.5, 0.6, -0.5], [-0.8, 0, 0.6], 0.7, 0.5),
  pen: grip([0.02, 0.02, 0.03], [-0.6, -0.2, -0.75], [-0.6, -0.7, 0.2], 0.85, 0.6),
  knit: grip([0.07, 0.03, 0.005], [-0.85, 0.1, -0.5], [-0.3, -0.75, -0.4], 0.8, 0.5),
};
// one / two = the grip for one or two hands. at = [forward, up from the hips, toward the hand that has it] sitting, then standing
const PH = { shape: 'phone', one: 'phone1', eyes: 1, sit: [0.31, 0.25, 0.03], up: [0.3, 0.3, 0.05], lit: 1.15 };
export const KINDS = {
  text: { ...PH, two: 'phone2', strip: 'chat' },
  scroll: { ...PH, two: 'phone1', twoP: 0.35, strip: 'feed' },
  game: { ...PH, two: 'phone2', strip: 'game' },
  race: { ...PH, two: 'wide', one: 'wide1', wide: 1, strip: 'wide' },
  video: { ...PH, two: 'phone1', twoP: 0.2, strip: 'video', sit: [0.31, 0.3, 0.03] },
  show: { ...PH, two: 'wide', one: 'wide1', twoP: 0.5, wide: 1, strip: 'wide', sit: [0.31, 0.3, 0.03] },
  call: { ...PH, strip: 'call', sit: [0.36, 0.5, 0.06], up: [0.36, 0.46, 0.07] },
  kindle: { shape: 'kindle', one: 'phone1', eyes: 1, sit: [0.32, 0.28, 0.02], up: [0.31, 0.34, 0.05], strip: 'ink', lit: 0.7 },
  book: { shape: 'book', one: 'book1', two: 'book2', eyes: 1, sit: [0.35, 0.3, 0.02], up: [0.34, 0.37, 0.03], strip: 'page', lit: 0.66 },
  paper: { shape: 'paper', one: 'paper', two: 'paper', twoP: 0.7, eyes: 1, sit: [0.36, 0.4, 0], up: [0.35, 0.44, 0.03], tilt: 0.95, strip: 'news', lit: 0.66 },
  crossword: { shape: 'paper', one: 'paper', other: 'pen', tool: 'pencil', eyes: 1, sit: [0.33, 0.24, 0], strip: 'news', lit: 0.66 },
  coffee: { shape: 'cup', one: 'cup', sit: [0.3, 0.2, 0.09], up: [0.26, 0.24, 0.13], mouth: [9, 26], stay: 1 },
  eat: { shape: 'wrap', one: 'cup', eyes: 0.5, sit: [0.27, 0.34, 0.05], up: [0.25, 0.36, 0.08], mouth: [4, 11] },
  makeup: { shape: 'compact', one: 'small', other: 'small', tool: 'brush', eyes: 1, sit: [0.27, 0.6, 0.05] },
  knit: { shape: 'needles', one: 'knit', two: 'knit', eyes: 1, sit: [0.29, 0.27, 0] },
  music: {},
  doze: {},
  stare: {},
};
const PHONE = (k) => KINDS[k]?.shape === 'phone';

// ---- who does what
export function phoneShare(h, we) {
  // of the riders on their own
  if (h < 5) return 0.52;
  if (h < 6.5) return 0.6;
  return h > 14.2 && h < 16.5 && !we ? 0.76 : h > 22.5 ? 0.66 : 0.72;
}
function chooseKind(h, we, stand) {
  const late = h > 22.5 || h < 5,
    dawn = h >= 4.5 && h < 7,
    am = h >= 6 && h < 10.5;
  if (Math.random() < phoneShare(h, we)) return choose({ scroll: 46, text: 23, game: 9, race: 4, video: 9, show: stand ? 2 : 5, call: late ? 3 : 1.6 });
  return choose({
    stare: 26,
    music: 20,
    doze: stand ? 0 : late ? 42 : dawn ? 34 : am || (h > 17 && h < 20) ? 12 : 7,
    book: 17,
    kindle: 6,
    paper: am ? 4 : 2.5,
    crossword: stand ? 0 : 2.5,
    coffee: am ? 13 : dawn ? 9 : late ? 2 : 6,
    eat: late ? 5 : 3.5,
    makeup: stand || late ? 0 : am ? 4 : 1.5,
    knit: stand ? 0 : 1.6,
  });
}
let env = { h: 13, we: false }; // the last crowd's clock, for assignSolo
export function assignSolo(p, kind) {
  const K = KINDS[(kind ||= chooseKind(env.h, env.we, !p.sit && !p.seat))];
  if (!K) throw new Error('No such activity: ' + kind);
  if (kind === 'makeup' && !p.name.includes('female') && Math.random() < 0.9) kind = 'scroll';
  const phone = PHONE(kind),
    k = KINDS[kind];
  p.solo = {
    kind,
    k: k.shape && (!p.boarding || p.wasTexting) && (Math.abs(p.pos.x) < 1.5 || p.wasTexting) ? 2 : 0,
    s: Math.random() < (phone ? 0.62 : 0.3) ? 'L' : 'R', // riders hold phones in the left hand more often than not
    two: !!k.two && Math.random() < (k.twoP ?? 0.85),
    w2: 0,
    ear: kind === 'music' || (phone && Math.random() < 0.42) || (kind === 'doze' && Math.random() < 0.3) ? (Math.random() < 0.36 ? 'headphones' : 'buds') : null,
    earCol: new THREE.Color(pick(['#26272b', '#26272b', '#e9e7e2', '#8f9aa8', '#b78f83', '#33445c'])),
    col: new THREE.Color(phone ? pick(['#22242a', '#22242a', '#5b6470', '#d9d6d0', '#c96f7c', '#3f6b58', '#7a69a8', '#c9a24a']) : pick(['#a8432f', '#2f5d86', '#d8b04a', '#3e6b4f', '#e4ddce', '#6c3f63', '#2b2b30'])),
    strip: k.strip ? pick(STRIP[k.strip]) : 0,
    v: kind === 'crossword' ? 0.672 : Math.random() < 0.5 || !k.eyes ? 0 : 1 / 3,
    walker: phone && Math.random() < 0.3, // walks on and off still looking at it
    shape: kind === 'coffee' && env.h > 10.5 && Math.random() < 0.5 ? 'iced' : k.shape,
    gaze: 1,
    slump: R(0.24, 0.06),
    t: R(20),
    beat: R(2),
    flick: 0,
    th: 0,
    glT: R(24, 5),
    gl: 0,
    glY: 0,
    m: new THREE.Matrix4(),
    tool: k.tool ? new THREE.Matrix4() : null,
    film: 0,
  };
  if (kind === 'scroll' || kind === 'text' || kind === 'book' || kind === 'kindle') p.solo.v = Math.random();
  // the texting and headphone clips move the arms and head by themselves, which would fight with ours
  if (p.idle === 'm_cell_phone_textmessage' || p.idle === 'm_headphones_idle') p.idle = 'm_idle_neutral_01';
  if (p.cur === 'm_sit_chair_idle_look_around' && kind !== 'stare') p.play('m_sit_chair_breathe_01');
  else if (/cell_phone|headphones/.test(p.cur) && !p.path.length) p.play(p.idle || 'm_idle_neutral_01', { fade: 0.01 });
  return p.solo;
}
export function clearSolo(p) {
  p.solo = null;
  if (p.glow) p.glow.w = 0;
}
export function clearCarry(p) {
  p.carry = null;
}

const BAGCOL = {
  pack: ['#23252b', '#23252b', '#2e3f5c', '#5c6068', '#6b2f33', '#3c4f3c', '#a88b5e', '#3f7f86'],
  tote: ['#d9cfb8', '#d9cfb8', '#e6e2d6', '#23252b', '#7a4a32', '#3b4f6b', '#8c3b3b'],
  grocery: ['#e9e9e6', '#e9e9e6', '#26272a', '#e0c33c', '#d05a4a'],
  shopping: ['#e8e4da', '#c79a5e', '#27282c', '#b9d6d2', '#c2423a', '#f0efe9'],
  gym: ['#24262b', '#2f4668', '#6d7076', '#7a2d32'],
  suitcase: ['#24262b', '#3a4a66', '#8d9196', '#7d2f3b', '#c7b48f', '#3f7f86', '#26272a'],
  stroller: ['#2b2d33', '#4a5a6e', '#7d7f84', '#7a3a3f'],
  scooter: ['#3a3c41', '#8b9096', '#b13a33'],
  bike: ['#b1342e', '#2f5d49', '#23252b', '#d98a2b'],
  umbrella: ['#1d1e22', '#1d1e22', '#28354f', '#7a2d32', '#5a6a5a'],
  guitar: ['#202226', '#202226', '#3a3029'],
  delivery: ['#1f9e8f', '#c8402f', '#26272a', '#e2762c'],
};
const LUGGAGE = { A: 0.15, E: 0.13, J: 0.12, Z: 0.12, 7: 0.05, N: 0.04, Q: 0.03 };
function chooseBag(p, crowd) {
  const { h, weekend: we } = crowd.clock,
    id = crowd.route.id,
    stop = crowd.stops[crowd.ride.pat.s[crowd.ride.i]]?.n || '',
    n = crowd.dir.people.length,
    fem = p.name.includes('female'),
    office = p.name.startsWith('business'),
    late = h > 22.5 || h < 5,
    rush = !we && ((h > 7 && h < 9.7) || (h > 16.5 && h < 19.3)),
    school = !we && h > 14.2 && h < 16.3,
    hub = /Penn|Port Authority|Howard Beach|Sutphin|Jamaica|JFK|Grand Central/.test(stop),
    many = crowd.dir.people.filter((q) => q.carry?.big).length;
  if (p.name === 'delivery_male_01') return Math.random() < 0.6 ? 'delivery' : 'pack';
  if (p.name === 'construction_male_04') return Math.random() < 0.7 ? 'pack' : null;
  const work = !we && ((h > 4.5 && h < 7) || (h > 14.5 && h < 17)) && !fem && !office;
  const bags = {
    none: 34,
    pack: office ? 10 : school ? 46 : rush ? 25 : 19,
    packhat: work ? 5 : 0.2,
    tote: fem ? (rush ? 26 : 20) : 7,
    grocery: h > 10 && h < 21.5 ? 8 : 1.5,
    shopping: h > 11.5 && h < 21 ? (we ? 10 : 6) : 0.5,
    gym: late ? 1 : 5,
    umbrella: 2.5,
    suitcase: many > 3 ? 0 : 100 * (LUGGAGE[id] || 0.012) * (hub ? 1.7 : 1) * (rush ? 0.6 : 1),
    stroller: many > 1 || n > 34 || late || rush ? 0 : 2.6,
    scooter: many > 2 || n > 44 ? 0 : 1.8,
    bike: many > 2 || n > 30 || rush ? 0 : 1,
    guitar: many > 2 ? 0 : h > 16 || h < 3 ? 1.7 : 0.7,
    delivery: many > 2 || fem || office ? 0 : h > 11 ? 1.8 : 0.4,
  };
  const b = choose(bags);
  return b === 'none' ? null : b;
}
const BIG = ['suitcase', 'stroller', 'scooter', 'bike', 'guitar', 'delivery'];
export function giveCarry(p, crowd, n = chooseBag(p, crowd)) {
  p.carry = n && {
    n,
    big: BIG.includes(n),
    col: new THREE.Color(pick(BAGCOL[n.startsWith('pack') ? 'pack' : n])),
    lap: Math.random() < (n === 'tote' ? 0.6 : 0.4),
    front: Math.random() < 0.6, // worn on the chest when the car is packed, as the posters ask
    s: Math.random() < 0.5 ? 'L' : 'R',
    at: null,
    b: 1,
    P: V(),
    Q: Q(),
    P0: V(),
    Q0: Q(),
    F: V(),
    Fy: 0,
    block: null,
  };
}
// called once for everybody, by Crowd.dress
export function outfitted(p, crowd) {
  env = { h: crowd.clock.h, we: crowd.clock.weekend };
  if (p.manic || p.visit) {
    p.solo = p.carry = null;
    return;
  }
  if (p.party && p.solo === undefined) p.solo = null; // busy talking: see parties.js
  if (p.solo === undefined) {
    const s = assignSolo(p, p.wasTexting ? pick(['scroll', 'text', 'video']) : undefined);
    if (p.wasTexting) {
      s.walker = true;
      s.s = 'R';
    }
  }
  if (p.party?.gear) p.carry = null; // tourists have their own things: see party-props.js
  if (p.carry === undefined) giveCarry(p, crowd);
}
// uniforms for people whose job shows. Scrubs come in white, so they are dyed
const C4 = (h, a) => {
  const c = new THREE.Color(h);
  return new THREE.Vector4(c.r, c.g, c.b, a);
};
export function workwear(name) {
  if (name !== 'medical_female_01') return null;
  const c = pick(['#4b6f74', '#3f5270', '#6b4a58', '#55706c', '#4a4c52']);
  return { top: C4(c, 1), leg: C4(c, 1) };
}
// how likely somebody in work clothes is to be the next one on
export function onShift(name, h, we) {
  if (name === 'medical_female_01') return (h > 5 && h < 8.5) || (h > 18 && h < 21) || h > 22.5 || h < 2 ? 0.5 : 0.16;
  if (name === 'construction_male_04') return we ? 0.05 : (h > 4.5 && h < 7.5) || (h > 14.5 && h < 17.5) ? 0.5 : h > 22 || h < 4.5 ? 0.15 : 0.06;
  return 1;
}

// ---- where a model's face and ears are, measured once from its mesh, in the head bone's own space
const FACES = {};
function faceOf(p) {
  if (FACES[p.name]) return FACES[p.name];
  const m = p.lv[0].find((x) => x.material.name === 'head') || p.lv[0][0],
    sk = m.skeleton,
    ix = (n) => sk.bones.findIndex((b) => b.name === n),
    at = (n) => V().setFromMatrixPosition(sk.boneInverses[ix(n)].clone().invert()),
    up = at('Bip01_Head').sub(at('Bip01_Pelvis')).normalize(),
    f = at('Bip01_L_Toe0').sub(at('Bip01_L_Foot'));
  f.addScaledVector(up, -f.dot(up)).normalize();
  const l = V().crossVectors(up, f),
    h = ix('Bip01_Head'),
    o = at('Bip01_Head'),
    a = m.geometry.attributes,
    v = V();
  let nose = V(),
    nf = -9,
    top = -9;
  const pts = [];
  for (let i = 0; i < a.position.count; i++) {
    let w = 0;
    for (let j = 0; j < 4; j++) if (a.skinIndex.getComponent(i, j) === h) w += a.skinWeight.getComponent(i, j);
    if (w < 0.6) continue;
    v.fromBufferAttribute(a.position, i).sub(o);
    const q = V(v.dot(l), v.dot(up), v.dot(f));
    pts.push(q);
    if (q.z > nf && Math.abs(q.x) < 0.02) {
      nf = q.z;
      nose = q;
    }
    top = Math.max(top, q.y);
  }
  const lv = pts.filter((q) => Math.abs(q.y - nose.y - 0.012) < 0.016),
    half = lv.reduce((s, q) => Math.max(s, Math.abs(q.x)), 0.07),
    ear = lv.filter((q) => Math.abs(q.x) > half - 0.014),
    ez = ear.reduce((s, q) => s + q.z, 0) / (ear.length || 1);
  const toLocal = (x, y, z) => V().addScaledVector(l, x).addScaledVector(up, y).addScaledVector(f, z).add(o).applyMatrix4(sk.boneInverses[h]),
    q = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(l, up, f)).premultiply(Q().setFromRotationMatrix(sk.boneInverses[h]));
  // headphones sit over the ears and clear the hair; earbuds sit in them
  const ty = (top - nose.y - 0.012 + 0.002) / 0.146,
    mk = (x, y, sx, sy, sz) => new THREE.Matrix4().compose(toLocal(0, nose.y + y, x), q, V(sx, sy, sz));
  return (FACES[p.name] = {
    eye: toLocal(0, nose.y + 0.036, nose.z - 0.03),
    mouth: toLocal(0, nose.y - 0.034, nose.z - 0.004),
    q,
    headphones: mk(ez, 0.012, (half + 0.004) / 0.085, clamp(ty, 0.85, 1.35), 1.05),
    buds: mk(ez + 0.012, 0.004, (half - 0.006) / 0.086, 1, 1),
  });
}

// ---- posing
const left = V(),
  fwd = V(),
  hip = V(),
  eye = V(),
  P = V(),
  tq = Q(),
  aq = Q(),
  bq = Q(),
  v1 = V(),
  v2 = V(),
  v3 = V(),
  v4 = V(),
  X = V(),
  Y = V(),
  Z = V(),
  m4 = new THREE.Matrix4(),
  ONE = V(1, 1, 1),
  UP = V(0, 1, 0),
  AZ = V(0, 0, 1);
const AXES = { left, fwd };
let night = 0;

// undo last frame's bow where the clip has not moved that bone since, or it would add up
export function soloPre(p) {
  const s = p.solo;
  if (!s?.keep) return;
  for (const [b, i, o] of s.keep) if (b.quaternion.equals(o)) b.quaternion.copy(i);
}
function keep(p, s) {
  s.keep ||= [p.b.spine, p.b.neck, p.b.head].map((b) => [b, Q(), Q()]);
  for (const [b, i] of s.keep) i.copy(b.quaternion);
}
function nod(b, k) {
  b.parent.matrixWorld.decompose(dv, qp, ds);
  aq.setFromAxisAngle(left, k);
  b.quaternion.premultiply(qa.copy(qp).invert().multiply(aq).multiply(qp));
}
function look(Zv, up = UP) {
  // orientation with z along Zv and y as near up as it goes
  Z.copy(Zv).normalize();
  X.crossVectors(up, Z).normalize();
  Y.crossVectors(Z, X);
  return tq.setFromRotationMatrix(m4.makeBasis(X, Y, Z));
}
const NAMES = Object.fromEntries(['L', 'R'].map((s) => [s, [0, 1, 2, 3, 4].flatMap((f) => ['', '1', '2'].map((j) => [`Bip01_${s}_Finger${f}${j}`, f]))]));
function fingers(p, s, c, th, w) {
  if (p.level > 1) return; // too far off to see
  for (const [n, f] of NAMES[s]) {
    const x = p.bn[n];
    if (!x) continue;
    x.userData.q ||= x.quaternion.clone();
    x.quaternion.copy(x.userData.q).multiply(aq.setFromAxisAngle(AZ, w * (f ? c : th)));
  }
}
// Reach for T, and turn the hand to hq if given. The same sum as limb() in people.js, but the bones below are only
// brought up to date once at the end, which matters with sixty people doing it.
const A = V(),
  Bv = V(),
  C = V(),
  D = V(),
  El = V(),
  d1 = Q(),
  d2 = Q(),
  qp = Q(),
  qa = Q(),
  qb = Q(),
  dv = V(),
  ds = V();
export function frame(p) {
  // the body's own left and forward. reach() works from these
  left.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
  fwd.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
  return AXES;
}
export function reach(p, s, T, w, hq = null, c = -1, th = 0, elbow = null) {
  const up = p.b[s + 'arm'],
    fo = p.b[s + 'fore'],
    ha = p.b[s + 'hand'];
  up.matrixWorld.decompose(A, qa, ds);
  fo.matrixWorld.decompose(Bv, qb, ds);
  C.setFromMatrixPosition(ha.matrixWorld);
  const l1 = A.distanceTo(Bv),
    l2 = Bv.distanceTo(C);
  D.copy(T).sub(A);
  const d = clamp(D.length(), 0.12, (l1 + l2) * 0.995);
  D.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
    h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  // elbows down, out and a little back
  v4.copy(left).multiplyScalar(s === 'L' ? 0.55 : -0.55).addScaledVector(fwd, -0.25);
  v4.y -= 0.85;
  if (elbow) v4.copy(elbow);
  v4.addScaledVector(D, -v4.dot(D)).normalize();
  El.copy(A).addScaledVector(D, x).addScaledVector(v4, h);
  d1.setFromUnitVectors(dv.copy(Bv).sub(A).normalize(), ds.copy(El).sub(A).normalize());
  C.sub(Bv).applyQuaternion(d1).normalize();
  d2.setFromUnitVectors(C, D.multiplyScalar(d).add(A).sub(El).normalize());
  up.parent.matrixWorld.decompose(dv, qp, ds);
  qa.premultiply(d1);
  qb.premultiply(d1).premultiply(d2);
  up.quaternion.slerp(qp.invert().multiply(qa), w);
  fo.quaternion.slerp(qa.invert().multiply(qb), w);
  if (hq) ha.quaternion.slerp(qb.invert().multiply(hq), w);
  if (c >= 0) fingers(p, s, c, th, w);
  up.updateWorldMatrix(false, true);
}
// put hand s on a thing at pos/quat, holding it by grip g
function hold(p, s, pos, quat, g, w, curl = g.curl, thumb = g.thumb) {
  reach(p, s, v1.copy(g.w).applyQuaternion(quat).add(pos), w, bq.copy(quat).multiply(g.q), curl, thumb);
}
// where a thing gripped by hand s is now
function held(p, s, g, out, sc = 1) {
  const h = p.b[s + 'hand'];
  h.matrixWorld.decompose(v1, aq, v2);
  aq.multiply(g.qi);
  v1.sub(v2.copy(g.w).applyQuaternion(aq));
  return out.compose(v1, aq, v3.setScalar(sc));
}

export function soloPose(p, dt, h) {
  const s = p.solo,
    c = p.carry;
  if (!s && !c) return;
  const calm = p.state === 'calm',
    B = p.b;
  left.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
  fwd.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
  if (s) act(p, s, dt, h, calm, B);
  // a hand on the handle of whatever is being wheeled
  if (c && calm && (c.at === 'roll' || c.at === 'push') && c.b > 0.3)
    for (const q of c.at === 'push' ? ['L', 'R'] : [c.s]) {
      if (s && s.k > 0.1 && (q === s.s || s.w2 > 0.1)) continue;
      const m = q === 'L' ? 1 : -1;
      if (c.at === 'push') v3.copy(p.pos).addScaledVector(fwd, 0.36).addScaledVector(left, 0.16 * m).setY(p.pos.y + 1.05);
      else v3.copy(p.pos).addScaledVector(fwd, -0.1).addScaledVector(left, 0.27 * m).setY(p.pos.y + 0.8);
      reach(p, q, v3, 0.92, null, 0.9, 0.5);
    }
}
function act(p, s, dt, h, calm, B) {
  const K = KINDS[s.kind],
    walking = p.path.length > 0,
    calmed = 1 - (p.fear?.up || 0), // everything they were doing stops when they take fright: see fear.js
    wanted = p.asked || p.fear?.busy || p.dir?.visitors?.eyes.get(p)?.at, // giving directions, or paying somebody
    want = calm && !wanted && !p.fallTo && K.shape && (!!K.stay || (walking || p.slide || p.leaving || p.exit !== undefined ? s.walker : true)) ? 2 : 0;
  // the hand that is free. If that changes, put the thing away first and take it out again with the other
  const side = h ? (h.s === 'L' ? 'R' : 'L') : s.now || s.s;
  if (s.now !== side && s.k <= 0.05) s.now = side;
  s.now ||= side;
  const to = s.now === side ? want : 0;
  s.k += clamp(to - s.k, -dt * (calm ? 2.4 : 9), dt * 1.9);
  if (!calm) {
    s.film = 0;
    if (p.glow) p.glow.w = 0;
    if (s.k > 1 && s.m0) held(p, s.now, s.m0, s.m, p.size || 1);
    return;
  }
  s.t += dt;
  const face = faceOf(p),
    head = B.head,
    busy = s.k > 0.02,
    use = ease(clamp(s.k - 1)),
    w = ease(clamp(s.k * 1.6)),
    m = s.now === 'L' ? 1 : -1,
    film = (s.fw = clamp((s.fw || 0) + (s.film > 0 ? dt * 2.2 : -dt * 2.2)));
  hip.setFromMatrixPosition(B.pelvis.matrixWorld);
  eye.copy(face.eye).applyMatrix4(head.matrixWorld);

  // eyes: on the thing, unless something is going on
  s.glT -= dt;
  if (s.glT < 0) {
    s.gl = R(2.3, 0.7);
    s.glT = R(38, 11);
    s.glY = R(0.7, -0.7);
  }
  s.gl -= dt;
  const at = p.look || s.gl > 0 || film > 0.3 || walking > use ? 0 : 1;
  s.gaze += (at - s.gaze) * (1 - Math.exp(-5 * dt));
  if (!K.shape && s.kind !== 'doze') {
    if (s.kind === 'music') {
      // keeping time
      keep(p, s);
      worldTurn(B.head, aq.setFromAxisAngle(left, calmed * 0.05 + calmed * 0.045 * Math.sin(s.t * 5.6) * clamp(Math.sin(s.t * 0.23) * 3)));
      finish(p, s, h);
    }
    return;
  }
  keep(p, s);
  let bow = 0,
    tilt = 0;
  const lapUp = p.sit && p.carry?.at === 'lap' ? (p.carry.n === 'tote' ? 0.12 : 0.27) : 0,
    O = p.sit ? K.sit : K.up || K.sit,
    two = s.two && !h && !walking && film < 0.5 && !(p.carry && !p.sit && p.carry.at === 'hand');
  if (s.kind === 'doze') {
    // sinks over several seconds, then jerks up
    const T = 11 + 5 * Math.sin(s.slump * 90),
      x = (s.t % T) / T,
      a = x < 0.8 ? ease(x / 0.8) : x < 0.83 ? 1 - (x - 0.8) / 0.03 : 0;
    s.nod = (s.nod || 0) + (a * (p.look ? 0 : 1) - (s.nod || 0)) * (1 - Math.exp(-(a < 0.5 ? 16 : 4) * dt));
    bow = 0.22 + 0.68 * s.nod;
    tilt = (s.slump - 0.15) * 3.4 * s.nod;
  } else {
    // where it would be if they were looking at it
    const g = s.gaze * use * (K.eyes || 0),
      dy = eye.y - hip.y - O[1] - lapUp;
    bow = clamp(Math.atan2(dy, O[0]) * (0.6 + s.slump * 1.1), 0, 0.92) * g + 0.12 * use * (1 - film);
  }
  bow *= (1 - film) * calmed;
  tilt *= calmed;
  // all three turn about the same axis, so each can be worked out from where its parent was and the skeleton updated once
  if (p.sit) nod(B.spine, calmed * (s.slump + (s.kind === 'doze' ? 0.12 * s.nod : 0)) * (s.kind === 'doze' ? 1 : use));
  nod(B.neck, bow * 0.48);
  nod(B.head, bow * 0.52);
  (p.sit ? B.spine : B.neck).updateWorldMatrix(false, true);
  if (tilt) worldTurn(B.head, aq.setFromAxisAngle(fwd, tilt));
  if (s.gl > 0 && !p.look) worldTurn(B.head, aq.setFromAxisAngle(UP, s.glY * (1 - s.gaze)));
  if (!busy || !K.shape) return finish(p, s, h);

  // the thing itself
  hip.setFromMatrixPosition(B.pelvis.matrixWorld);
  eye.copy(face.eye).applyMatrix4(head.matrixWorld);
  P.copy(hip)
    .addScaledVector(fwd, O[0] + lapUp * 0.25)
    .addScaledVector(left, (s.two && !h ? 0 : O[2]) * m);
  P.y += O[1] + lapUp + (1 - s.gaze) * (K.eyes ? -0.025 : 0) + Math.sin(s.t * 1.1) * 0.003;
  let g = GRIP[two ? K.two : K.one][s.now];
  s.sip = Math.max(0, (s.sip || 0) - dt / 2.6);
  if (K.mouth) {
    // lifted to the mouth every so often
    if ((s.beat -= dt) < 0) {
      s.sip = 1;
      s.beat = R(K.mouth[1], K.mouth[0]);
    }
    const u = Math.sin(s.sip * Math.PI) ** 0.6 * (walking || p.look ? 0 : 1);
    v2.copy(face.mouth).applyMatrix4(head.matrixWorld).addScaledVector(fwd, 0.045);
    v2.y -= s.kind === 'eat' ? 0.05 : 0.055;
    P.lerp(v2, u);
    Z.copy(fwd).negate();
    look(Z);
    if (s.kind === 'coffee') tq.premultiply(aq.setFromAxisAngle(left, -0.45 * u));
  } else if (s.kind === 'knit') look(v2.copy(fwd).negate().addScaledVector(UP, 0.35));
  else {
    Z.copy(eye).sub(P).normalize();
    Z.addScaledVector(fwd, -(K.tilt || 0.42));
    look(Z);
  }
  if (film > 0 && s.tgt) {
    // filming: held up at eye level, pointed at whatever it is
    v2.copy(s.tgt).sub(eye).normalize();
    v3.copy(eye).addScaledVector(v2, 0.36);
    v3.y -= 0.03;
    P.lerp(v3, ease(film));
    bq.copy(tq);
    look(v2.negate());
    tq.copy(bq.slerp(tq, ease(film)));
  }
  if (use < 1) {
    // to and from the pocket
    v2.copy(hip).addScaledVector(left, 0.17 * m).addScaledVector(fwd, p.sit ? 0.14 : 0.05);
    v2.y += p.sit ? 0.1 : 0;
    P.lerp(v2, 1 - use).addScaledVector(fwd, 0.08 * Math.sin(use * Math.PI));
  }
  // thumbs and pages
  s.beat -= K.mouth ? 0 : dt;
  let th = 0,
    th2 = 0;
  const live = s.gaze > 0.5 && use > 0.9;
  if (s.kind === 'scroll' && live) {
    if (s.beat < 0) {
      s.flick = R(0.3, 0.08);
      s.th = 1;
      s.beat = Math.random() < 0.25 ? R(9, 4) : R(2.6, 0.7);
    }
    const d = s.flick * (1 - Math.exp(-7 * dt));
    s.flick -= d;
    s.v += d;
    s.th *= Math.exp(-6 * dt);
    th = 0.5 * Math.sin(s.th * Math.PI);
  } else if (s.kind === 'text' && live) {
    const typing = Math.sin(s.t * 0.7) > -0.35;
    if (s.beat < 0) {
      s.v += 0.035;
      s.beat = R(8, 3);
    }
    if (typing) {
      th = 0.28 * Math.max(0, Math.sin(s.t * 13));
      th2 = 0.28 * Math.max(0, Math.sin(s.t * 13 + 2.6));
    }
  } else if (K.strip && s.beat < 0) {
    if (s.kind === 'book' || s.kind === 'kindle') {
      s.v += R(0.6, 0.3);
      s.beat = R(45, 22);
    } else if (PHONE(s.kind)) {
      s.v = (((s.v * 3 + 1.01) | 0) % 3) / 3;
      s.beat = { game: R(1.6, 0.4), race: 0.22, call: 0.16, video: R(5, 1.5), show: R(5, 2) }[s.kind];
      if (s.kind === 'show' && s.strip === 8) s.strip = 9;
      s.th = 1;
    } else s.beat = 9;
  }
  if (s.kind === 'game' || s.kind === 'race') {
    s.th *= Math.exp(-9 * dt);
    th = 0.35 * s.th;
    th2 = 0.3 * Math.max(0, Math.sin(s.t * 6));
  }
  if (s.kind === 'knit') P.addScaledVector(UP, 0.006 * Math.sin(s.t * 7));
  aq.copy(tq);
  s.q ||= Q();
  s.q.copy(tq);
  hold(p, s.now, P, s.q, g, w, g.curl, g.thumb + th);
  s.m0 = g;
  held(p, s.now, g, s.m, p.size || 1);

  // the other hand: helps, works a tool, or neither
  const other = s.now === 'L' ? 'R' : 'L';
  s.w2 = clamp(s.w2 + (((two && s.k >= 2) || (K.other && !h && s.k >= 2)) && !p.look ? dt * 2.6 : -dt * 3.5));
  if (h) s.w2 = 0;
  if (s.w2 > 0.01) {
    s.m.decompose(P, s.q, v3);
    const u = ease(s.w2);
    if (K.other) {
      const f = GRIP[K.other][other];
      if (s.kind === 'crossword') {
        // pencil on the grid
        const wr = clamp(Math.sin(s.t * 0.8) * 4);
        v2.set(-0.02 * m + 0.012 * Math.sin(s.t * 1.3), 0.03 + 0.006 * Math.sin(s.t * 11) * wr, 0.03 + 0.03 * (1 - wr)).applyQuaternion(s.q).add(P);
        bq.copy(s.q).multiply(aq.setFromAxisAngle(X.set(1, 0, 0), 0.75));
      } else {
        // dabbing at a cheek
        const d = Math.sin(s.t * 0.55) > 0;
        v2.copy(face.mouth).applyMatrix4(head.matrixWorld).addScaledVector(left, (d ? -0.04 : -0.02) * m).addScaledVector(fwd, d ? 0.03 : 0.07);
        v2.y += (d ? 0.035 : -0.03) + 0.008 * Math.sin(s.t * 9);
        look(v1.copy(fwd).negate().addScaledVector(UP, 0.2));
        bq.copy(tq).multiply(aq.setFromAxisAngle(X.set(1, 0, 0), -0.9));
      }
      s.q.copy(bq);
      hold(p, other, v2, s.q, f, u);
      held(p, other, f, s.tool, 1);
    } else {
      const f = GRIP[K.two][other];
      hold(p, other, P, s.q, f, u, f.curl, f.thumb + th2);
    }
  }
  if (p.glow) {
    s.m.decompose(v1, aq, v3);
    p.glow.set(v1.x, v1.y, v1.z, PHONE(s.kind) ? use * (0.25 + 0.4 * night) : 0);
  }
  finish(p, s, h);
}
function finish(p, s, h) {
  for (const [b, , o] of s.keep) o.copy(b.quaternion);
  // the collarbones hang off the neck, so bowing has moved the hand that was on the pole. Put it back
  if (h && p.holdW > 0.01) {
    v3.copy(left).multiplyScalar(h.s === 'L' ? 0.7 : -0.7);
    v3.y -= 0.8;
    limb(p.b[h.s + 'arm'], p.b[h.s + 'fore'], p.b[h.s + 'hand'], p.armT[h.s], v3, p.holdW);
  }
}

// ---- once a frame: who is filming, where the bags are, and drawing it all
let stock = null;
const E = new THREE.Euler(),
  tp = V(),
  tr = Q(),
  bu = V(),
  bl = V(),
  bf = V(),
  mm = new THREE.Matrix4(),
  m2 = new THREE.Matrix4(),
  pq = Q(),
  FLIP = Q().setFromAxisAngle(UP, Math.PI),
  ROT = Q().setFromAxisAngle(AZ, Math.PI / 2);
const quad = (x, y, z, w, h, ry = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), Q().setFromEuler(new THREE.Euler(0, ry, rz)), V(w, h, 1));
const CLIP = new THREE.Matrix4().makeRotationX(Math.PI / 2 - 0.2).setPosition(0, 0.27, 0.1),
  SCREEN = quad(0, 0, 0.0047, 0.068, 0.147),
  WIDE = quad(0, 0, 0.0047, 0.147, 0.068),
  INK = quad(0, 0.006, 0.005, 0.1, 0.136),
  PAGES = [quad(-0.055, 0, 0.0013, 0.1, 0.162, 0.16), quad(0.055, 0, 0.0013, 0.1, 0.162, -0.16)],
  NEWS = quad(0, 0, 0.0024, 0.186, 0.286),
  LAY = new THREE.Matrix4().makeRotationZ(Math.PI / 2);

// the figures waiting on the platform are frozen with a hand up as if there were a phone in it. Now there is
export function platformPhones(g, list) {
  if (!list.length) return [];
  const out = stock.loose(list.length),
    [solid, lit] = out,
    G = GRIP.phone1.R;
  list.forEach((w, i) => {
    w.pi = i;
    w.hand.decompose(v1, aq, v2);
    aq.multiply(G.qi);
    v1.sub(v2.copy(G.w).applyQuaternion(aq));
    w.m.getMatrixAt(w.i, mm);
    solid.setMatrixAt(i, mm.multiply(m2.compose(v1, aq, ONE)));
    lit.setMatrixAt(i, mm.multiply(SCREEN));
    lit.geometry.attributes.aCell.setXYZW(i, pick(STRIP[pick(['chat', 'feed', 'feed', 'video'])]), Math.random() < 0.5 ? 0 : 1 / 3, 0.27, 1.15);
  });
  g.add(solid, lit);
  return out;
}
export class Solo {
  constructor(crowd) {
    this.crowd = crowd;
    stock ||= new Stock();
    this.stock = stock;
    stock.begin();
    stock.end();
    crowd.dir.scene.add(stock.solid, stock.flat);
    this.held = []; // floor space taken up by strollers and bikes
    this.dwell = true;
    this.filming = 0;
  }
  tick(dt, g) {
    const { crowd: c, stock: S } = this,
      { dir, car } = c,
      sun = c.clock.sun.el,
      hot = dir.people.filter((p) => p.state === 'fight' || p.state === 'approach');
    night = clamp(0.35 - sun * 3);
    if (c.dwell !== this.dwell) {
      // pulling in: a good half look up to see where they are
      this.dwell = c.dwell;
      if (c.dwell)
        for (const p of dir.people)
          if (p.solo && Math.random() < 0.55) {
            p.solo.glT = R(2.2, 0);
            p.solo.door = true;
          }
    }
    const open = c.openSide || g.stSide || 1;
    S.begin();
    let films = 0;
    for (const p of dir.people) {
      const s = p.solo;
      if (s) {
        if (s.door && s.gl > 0) {
          const y = Math.atan2(open, 0) - p.yaw;
          s.glY = clamp(Math.atan2(Math.sin(y), Math.cos(y)), -0.9, 0.9);
          s.door = false;
        }
        if (hot.length || s.film > 0) films += this.film(p, s, hot, films, dt);
        if (p.root.visible && (p.seen !== false || p.d < 2.2)) this.draw(p, s, g);
      }
      if (p.carry) this.bag(p, p.carry, dt, car);
    }
    for (const o of [...this.held])
      if (o.p.gone || o.p.carry?.block !== o) {
        car.blocks.splice(car.blocks.indexOf(o.b), 1);
        this.held.splice(this.held.indexOf(o), 1);
      }
    S.end();
  }
  // a few people put the phone up and record
  film(p, s, hot, n, dt) {
    if (!PHONE(s.kind) || p.state !== 'calm') return 0;
    let t = null,
      d = 9;
    for (const q of hot) {
      const e = q.pos.distanceTo(p.pos);
      if (e < d) {
        d = e;
        t = q;
      }
    }
    if (t && s.saw !== t) {
      s.saw = t;
      s.film = (p.fear?.films ?? Math.random() < 0.3) && n < 4 ? -R(2.6, 0.5) : 0; // it takes them a moment
      s.rec = s.film < 0;
    }
    if (!t || d < 1.7 || p.path.length) {
      if (s.film > 0) s.film = Math.max(0, s.film - dt);
      if (!t && s.film <= 0) s.saw = null;
      if (d < 1.7) s.rec = false;
    } else if (s.rec) {
      if (s.film < 0) s.film = Math.min(0.0001, s.film + dt);
      const y = Math.atan2(t.pos.x - p.pos.x, t.pos.z - p.pos.z) - p.yaw;
      if (s.film >= 0) s.film = Math.abs(Math.atan2(Math.sin(y), Math.cos(y))) < 1.25 && n < 4 ? 1.4 : Math.max(0, s.film - dt);
      (s.tgt ||= V()).set(t.pos.x, 1.35, t.pos.z);
    }
    return s.film > 0 ? 1 : 0;
  }
  draw(p, s, g) {
    const { stock: S } = this,
      K = KINDS[s.kind],
      near = p.d === undefined || p.d < 9;
    if (s.ear && near) {
      if (!p.lv) return;
      mm.multiplyMatrices(p.b.head.matrixWorld, faceOf(p)[s.ear]);
      if (s.ear === 'headphones' || p.d < 3.5) S.add(s.ear, mm, s.ear === 'buds' ? null : s.earCol);
    }
    if (!K.shape || s.k <= 1.04) return;
    const m = K.wide && s.fw < 0.5 ? mm.multiplyMatrices(s.m, LAY) : s.m;
    S.add(s.shape, m, K.shape === 'cup' || K.shape === 'wrap' || K.shape === 'compact' ? null : s.col);
    if (s.tool && s.w2 > 0.5 && near) S.add(K.tool, s.tool);
    if (!K.strip) return;
    const lit = K.lit * (K.shape === 'phone' ? 1 : g.lights ?? 1),
      flat = (q, u, v, h) => S.show(m2.multiplyMatrices(s.m, q), u, v, h, lit);
    if (K.shape === 'phone') {
      if (s.fw > 0.5) flat(SCREEN, STRIP.camera[0], s.t % 1 < 0.5 ? 0 : 1 / 3, 0.27);
      else if (K.wide) {
        // the pictures for these are painted on their side
        mm.multiplyMatrices(s.m, LAY);
        S.show(m2.multiplyMatrices(mm, SCREEN), s.strip, s.v + 0.02, 0.283, lit);
      } else flat(SCREEN, s.strip, s.v, 0.27);
    } else if (K.shape === 'kindle') flat(INK, s.strip, s.v, 0.17);
    else if (K.shape === 'book') PAGES.forEach((q, i) => flat(q, s.strip, s.v + i * 0.21, 0.2));
    else flat(NEWS, s.strip, s.v, s.kind === 'crossword' ? 0.21 : 0.196);
  }
  bag(p, c, dt, car) {
    const st = p.state,
      calm = st === 'calm' || st === 'beaten',
      sit = p.sit && !p.slide,
      fled = st === 'calm' && p.fear?.run && !p.leaving, // gone off down the car in a fright, with whatever was already in hand
      go = calm && (p.path.length > 0 || p.leaving || p.boarding || !!p.slide || fled),
      pack = c.n.startsWith('pack'),
      wall = !go && p.spot?.door !== undefined, // leaning back on the panel by the door
      far = c.at === 'floor' && Math.hypot(c.F.x - p.pos.x, c.F.z - p.pos.z) > 1.15;
    let at;
    if (p.fallTo) at = 'floor';
    else if (!calm && c.at) at = c.at === 'lap' ? 'floor' : c.at;
    else if (go && far && !p.leaving) at = 'floor';
    else if (fled && c.n !== 'stroller' && c.at) at = c.at === 'lap' ? (pack ? 'front' : 'side') : ['front', 'back', 'side', 'arm'].includes(c.at) ? c.at : 'floor';
    else if (pack) at = sit ? (c.lap ? 'lap' : 'floor') : wall ? (c.front ? 'front' : 'floor') : c.front && this.crowd.dir.people.length > 34 ? 'front' : 'back';
    else if (c.n === 'tote') at = sit ? (c.lap ? 'lap' : 'floor') : 'side';
    else if (c.n === 'gym') at = go ? 'side' : sit ? 'floor' : 'side';
    else if (c.n === 'umbrella') at = sit ? 'floor' : 'arm';
    else if (c.n === 'guitar') at = sit || wall ? 'floor' : 'back';
    else if (go) at = { suitcase: 'roll', stroller: 'push', delivery: 'back' }[c.n] || 'hand';
    else at = 'floor';
    if (p.solo && at !== 'floor') c.s = (p.solo.now || p.solo.s) === 'L' ? 'R' : 'L';
    if (at !== c.at || (at === 'floor' && !go && calm && far)) {
      if (at === 'floor') this.drop(p, c, car, sit);
      c.b = c.at ? 0 : 1;
      c.P0.copy(c.P);
      c.Q0.copy(c.Q);
      c.at = at;
    }
    if (c.block && at !== 'floor') c.block = null;
    this.place(p, c, at);
    if (c.b < 1) {
      c.b = Math.min(1, c.b + dt * 2.4);
      const k = ease(c.b);
      c.P.copy(tp.copy(c.P0).lerp(c.P, k));
      c.Q.copy(pq.copy(c.Q0).slerp(c.Q, k));
    }
    if ((p.seen === false && !(p.d < 2.5)) || !p.root.visible) return;
    const worn = at === 'back' || at === 'front' ? 'packworn' : 'pack';
    this.stock.add(pack ? worn : c.n === 'gym' && at === 'side' ? 'gymworn' : c.n, mm.compose(c.P, c.Q, ONE), c.col);
    if (c.n === 'stroller') this.stock.add('child', mm);
    if (c.n === 'packhat') this.stock.add('hat', mm.multiply(CLIP)); // a hard hat clipped to the front of it
  }
  drop(p, c, car, sit) {
    // somewhere on the floor within reach that is not inside a seat
    const m = c.s === 'L' ? 1 : -1,
      f = { pack: 0.4, packhat: 0.4, tote: 0.38, grocery: 0.36, shopping: 0.4, gym: 0.44, suitcase: 0.74, stroller: 0.98, scooter: 0.7, bike: 0.74, umbrella: 0.36, guitar: 0.5, delivery: 0.76 }[c.n],
      u = sit ? [f, c.n === 'umbrella' ? 0.03 : 0] : { suitcase: [0.12, 0.36], stroller: [0.72, 0], scooter: [0.42, 0], bike: [0.42, 0], delivery: [0.4, 0], gym: [0.32, 0.05] }[c.n] || [0.27, 0.12];
    if (p.fallTo) u[1] = 0.55;
    c.F.set(p.pos.x + Math.sin(p.yaw) * u[0] + Math.cos(p.yaw) * u[1] * m, 0, p.pos.z + Math.cos(p.yaw) * u[0] - Math.sin(p.yaw) * u[1] * m);
    const r = c.big ? 0.2 : 0.14;
    c.F.x = clamp(c.F.x, -car.H + r, car.H - r);
    c.F.z = clamp(c.F.z, -car.L / 2 + 0.3, car.L / 2 - 0.3);
    if (!sit)
      for (const [x0, x1, z0, z1] of car.blocks) {
        const dx = c.F.x - clamp(c.F.x, x0, x1),
          dz = c.F.z - clamp(c.F.z, z0, z1),
          d = Math.hypot(dx, dz);
        if (d < r) {
          if (d > 1e-3) {
            c.F.x += (dx / d) * (r - d);
            c.F.z += (dz / d) * (r - d);
          } else c.F.x -= Math.sign(c.F.x) * (r + 0.05);
        }
      }
    c.Fy = p.yaw + (c.n === 'scooter' || c.n === 'bike' ? Math.PI / 2 : c.n === 'stroller' ? (sit ? Math.PI : 0) : c.n === 'suitcase' ? Math.PI : (c.lap - 0.5) * 0.5);
    if ((c.n === 'stroller' || c.n === 'bike') && !p.fallTo) {
      const [w, l] = Math.abs(Math.sin(c.Fy)) > 0.7 ? [0.4, 0.24] : [0.24, 0.4];
      c.block = { p, b: [c.F.x - w, c.F.x + w, c.F.z - l, c.F.z + l] };
      car.blocks.push(c.block.b);
      this.held.push(c.block);
    }
  }
  place(p, c, at) {
    const y0 = p.pos.y;
    left.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    fwd.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    const m = c.s === 'L' ? 1 : -1;
    c.Q.setFromAxisAngle(UP, p.yaw);
    if (at === 'floor') {
      c.P.copy(c.F);
      c.Q.setFromAxisAngle(UP, c.Fy);
      if (c.n === 'umbrella') c.P.y = 0.862;
      return;
    }
    if (at === 'back' || at === 'front') {
      // follows the ribs: up from hips to neck, across from shoulder to shoulder
      bu.setFromMatrixPosition(p.b.neck.matrixWorld).sub(tp.setFromMatrixPosition(p.b.pelvis.matrixWorld)).normalize();
      bl.setFromMatrixPosition(p.b.Larm.matrixWorld).sub(tp.setFromMatrixPosition(p.b.Rarm.matrixWorld)).normalize();
      bf.crossVectors(bl, bu).normalize();
      bl.crossVectors(bu, bf);
      c.Q.setFromRotationMatrix(m2.makeBasis(bl, bu, bf));
      c.P.setFromMatrixPosition(p.b.chest.matrixWorld);
      const back = at === 'back';
      // shapes have their front at +z, and it is the back of the bag that touches the wearer
      if (back) c.Q.multiply(FLIP);
      const [u, f] = { guitar: [-0.52, 0.2], delivery: [-0.27, 0.33] }[c.n] || [-0.27, back ? 0.22 : 0.23];
      c.P.addScaledVector(bu, u).addScaledVector(bf, back ? -f : f);
      return;
    }
    if (at === 'lap') {
      c.P.setFromMatrixPosition(p.b.pelvis.matrixWorld).addScaledVector(fwd, c.n === 'tote' ? 0.2 : 0.23);
      c.P.y += c.n === 'tote' ? 0.03 : 0.07;
      if (c.n === 'tote') c.Q.multiply(pq.setFromEuler(E.set(0.55, 0, 0)));
      return;
    }
    if (at === 'side') {
      // hung from the shoulder, flat against the hip and a little behind the elbow
      c.P.setFromMatrixPosition(p.b[c.s + 'arm'].matrixWorld).addScaledVector(left, 0.075 * m).addScaledVector(fwd, -0.09);
      c.P.y -= c.n === 'gym' ? 0.62 : 0.56;
      c.Q.setFromAxisAngle(UP, p.yaw + Math.PI / 2);
      return;
    }
    if (at === 'arm') {
      // an umbrella hooked over the forearm
      c.P.setFromMatrixPosition(p.b[c.s + 'fore'].matrixWorld).lerp(tp.setFromMatrixPosition(p.b[c.s + 'hand'].matrixWorld), 0.55);
      c.P.y -= 0.012;
      return;
    }
    if (at === 'roll') {
      // tipped back on two wheels, handle in the hand
      c.P.copy(p.pos).addScaledVector(fwd, -0.62).addScaledVector(left, 0.27 * m).setY(y0 + 0.02);
      c.Q.setFromAxisAngle(UP, p.yaw + Math.PI).multiply(pq.setFromEuler(E.set(-0.52, 0, 0)));
      return;
    }
    if (at === 'push') {
      c.P.copy(p.pos).addScaledVector(fwd, 0.82).setY(y0);
      return;
    }
    // hanging from the hand
    c.P.setFromMatrixPosition(p.b[c.s + 'hand'].matrixWorld).addScaledVector(fwd, 0.02);
    c.P.y -= { grocery: 0.45, shopping: 0.51, gym: 0.43, scooter: 0.42, bike: 0.72, suitcase: 1.05 }[c.n] ?? 0.45;
    c.P.y = Math.max(y0, c.P.y);
    c.Q.setFromAxisAngle(UP, p.yaw + (c.n === 'grocery' ? 0 : c.n === 'scooter' || c.n === 'bike' ? 0 : Math.PI / 2));
  }
}
