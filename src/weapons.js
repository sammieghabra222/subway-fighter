import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  clamp = (x) => Math.min(1, Math.max(0, x));

// Knives and guns: the numbers, the models, and how one sits in a hand. Used by attackers (src/armed.js) and by the
// player (src/loadout.js). Player health is 100 and a bare-handed blow from an attacker does 5 to 12.
export const FOE = {
  knife: { from: 2, slash: 15, stab: 22, reach: 1.45 }, // from = first stop ridden at which one can turn up
  gun: { from: 4, shot: 34, rounds: 6 },
};
export const MINE = {
  knife: { slash: 26, stab: 38, reach: 1.55 },
  gun: { shot: 62, rounds: 6, spare: 12 },
};
// how far each thing is noticed, and how badly it frightens people: 0 calm, 1 terrified
export const FRIGHT = { knife: [9, 0.75], gun: [16, 0.9], shot: [40, 1] };

// ---- the models. Everything is built once and shared; a weapon is two or three draw calls. Sizes are the real ones, in metres.
// x is across the weapon (+ is its left side), y is up, z runs along the blade or barrel.
const paint = (g, c) => {
    const n = g.attributes.position.count,
      k = new THREE.Color(c),
      q = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) k.toArray(q, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(q, 3));
    for (const x of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(x)) g.deleteAttribute(x);
    return g.index ? g.toNonIndexed() : g;
  },
  box = (w, h, d, x, y, z, c, rx = 0) => paint(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), c),
  soft = (w, h, d, r, x, y, z, c) => paint(new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z), c),
  stud = (r, w, x, y, z, c, n = 14) => paint(new THREE.CylinderGeometry(r, r, w, n).rotateZ(Math.PI / 2).translate(x, y, z), c), // a pin across the weapon
  tube = (r, d, y, z, c, r2 = r) => paint(new THREE.CylinderGeometry(r2, r, d, 18).rotateX(Math.PI / 2).translate(0, y, z), c),
  // a side view, [z, y] points, given a thickness and rounded edges
  slab = (pts, w, bev, c, holes = [], curve = 6) => {
    const mk = (T, l) => {
        const o = new T();
        l.forEach((p, i) => (i ? (p.length > 2 ? o.quadraticCurveTo(...p) : o.lineTo(...p)) : o.moveTo(...p)));
        o.closePath();
        return o;
      },
      sh = mk(THREE.Shape, pts);
    sh.holes = holes.map((h) => mk(THREE.Path, h));
    const g = new THREE.ExtrudeGeometry(sh, { depth: w - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 2, curveSegments: curve });
    return paint(g.translate(0, 0, bev - w / 2).rotateY(-Math.PI / 2), c);
  },
  // a blade with a flat, a ground bevel and an edge: rows of [z, spine, where the grind starts, edge]
  blade = (rows, t, c, bright) => {
    const P = [],
      C = [],
      a0 = new THREE.Color(c),
      b0 = new THREE.Color(bright),
      quad = (p, q, r, s, k) => {
        for (const v of [p, q, r, p, r, s]) {
          P.push(...v);
          k.toArray(C, C.length);
        }
      };
    for (let i = 0; i < rows.length - 1; i++) {
      const [z, sp, gr, ed] = rows[i],
        [Z, SP, GR, ED] = rows[i + 1],
        n = i === rows.length - 2 ? 0 : t; // to a point
      quad([t, sp, z], [t, gr, z], [n, GR, Z], [n, SP, Z], a0);
      quad([t, gr, z], [0, ed, z], [0, ED, Z], [n, GR, Z], b0);
      quad([-t, gr, z], [-t, sp, z], [-n, SP, Z], [-n, GR, Z], a0);
      quad([0, ed, z], [-t, gr, z], [-n, GR, Z], [0, ED, Z], b0);
      quad([-t, sp, z], [t, sp, z], [n, SP, Z], [-n, SP, Z], a0);
    }
    const [z, sp, gr, ed] = rows[0];
    quad([-t, sp, z], [-t, gr, z], [t, gr, z], [t, sp, z], a0);
    quad([-t, gr, z], [0, ed, z], [0, ed, z], [t, gr, z], a0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.computeVertexNormals();
    return g;
  };
const PIVOT = 0.052; // where the folding blade turns
const SHAPES = {
  // a lock knife: 11.5 cm of black handle, 9 cm of blade
  folding: () => {
    const h = [
      slab([[-0.062, 0.006], [-0.061, 0.0125, -0.05, 0.013], [0, 0.0115], [0.048, 0.0125], [0.062, 0.012, 0.063, 0.002], [0.063, -0.006, 0.055, -0.011], [0.047, -0.0145], [0.036, -0.0085, 0.02, -0.0115], [0.004, -0.0145, -0.012, -0.0115], [-0.03, -0.009, -0.045, -0.0125], [-0.062, -0.0155, -0.062, -0.004]], 0.0135, 0.0022, '#17181a'),
      box(0.0142, 0.0016, 0.085, 0, 0.0122, 0.0, '#5d6165'), // the steel liner showing along the back
    ];
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) h.push(box(0.0012, 0.013, 0.0016, s * 0.0068, 0.0005, -0.042 + i * 0.0078, '#0b0b0c', 0.5)); // cut grip
    for (const s of [-1, 1]) {
      h.push(stud(0.0052, 0.0012, s * 0.0072, 0.0012, PIVOT, '#8d9297'), stud(0.0022, 0.0016, s * 0.0073, 0.0012, PIVOT, '#222326', 6));
      for (const z of [-0.052, 0.034]) h.push(stud(0.0022, 0.0012, s * 0.007, 0.004, z, '#75797d'));
    }
    h.push(soft(0.0014, 0.0072, 0.047, 0.0006, 0.0098, 0.002, -0.034, '#6d7175'), box(0.004, 0.007, 0.006, 0.0082, 0.002, -0.056, '#6d7175')); // pocket clip
    const b = [
      blade([[0.002, 0.0085, -0.001, -0.004], [0.012, 0.0105, -0.001, -0.0095], [0.03, 0.0112, 0.0002, -0.0118], [0.05, 0.0108, 0.0008, -0.0116], [0.066, 0.0092, 0.0016, -0.0098], [0.08, 0.0062, 0.0012, -0.0058], [0.089, 0.0028, 0.0004, -0.0018], [0.093, 0.0002, 0, -0.0002]], 0.0015, '#a3a8ac', '#e6eaec'),
      stud(0.0026, 0.011, 0, 0.0062, 0.014, '#54585c'),
    ];
    return { matte: mergeGeometries(h), metal: mergeGeometries(b), tip: V(0, 0, PIVOT + 0.093), pivot: true };
  },
  // out of somebody's kitchen: a riveted handle and 16 cm of blade
  kitchen: () => {
    const h = [slab([[-0.068, 0.004], [-0.068, 0.0125, -0.056, 0.0125], [0.02, 0.011], [0.05, 0.0125], [0.056, 0.0125], [0.056, -0.009], [0.046, -0.0125], [0.02, -0.0095, -0.01, -0.011], [-0.04, -0.012, -0.05, -0.016], [-0.066, -0.019, -0.068, -0.008]], 0.0185, 0.0045, '#1b1a19')];
    for (const z of [-0.045, -0.004, 0.037]) for (const s of [-1, 1]) h.push(stud(0.0034, 0.001, s * 0.0091, 0.0008, z, '#a7a9aa'));
    const b = [
      blade([[0.066, 0.0125, 0.004, -0.0285], [0.09, 0.0128, 0.002, -0.0288], [0.13, 0.0122, 0.001, -0.0268], [0.165, 0.0098, 0.0004, -0.021], [0.195, 0.0052, -0.0008, -0.0122], [0.214, -0.0002, -0.0022, -0.0058], [0.222, -0.0036, -0.0036, -0.0038]], 0.0011, '#b0b5b8', '#eceff0'),
      soft(0.0125, 0.0235, 0.013, 0.003, 0, 0.0005, 0.061, '#a4a8ab'), // bolster
      box(0.0036, 0.0012, 0.12, 0, 0.0127, -0.004, '#a4a8ab'), // the tang along the top of the handle
    ];
    return { matte: mergeGeometries(h), metal: mergeGeometries(b), tip: V(0, -0.0036, 0.222) };
  },
  // a compact 9 mm: polymer frame, steel slide, 18 cm long
  pistol: () => {
    const black = '#161719',
      mt = [
        slab(
          [[-0.044, 0.024], [-0.052, 0.022, -0.053, 0.017], [-0.041, 0.01, -0.036, -0.004], [-0.043, -0.036, -0.05, -0.07], [-0.05, -0.075], [-0.006, -0.079], [-0.002, -0.074], [0.003, -0.045, 0.0085, -0.02], [0.02, -0.0225, 0.043, -0.021], [0.058, -0.02, 0.058, -0.008], [0.056, 0.006], [0.062, 0.0095], [0.118, 0.0105], [0.12, 0.024]],
          0.0275, 0.0045, black,
          [[[0.0125, 0.0055], [0.0115, -0.006, 0.0155, -0.0155], [0.026, -0.0175, 0.043, -0.016], [0.0525, -0.015, 0.052, -0.006], [0.05, 0.0055]]],
        ),
        slab([[-0.0545, -0.0745], [-0.054, -0.081], [-0.004, -0.0855], [0.0005, -0.079], [-0.001, -0.0755]], 0.0285, 0.0025, '#101112'), // foot of the magazine
        slab([[0.022, 0.008], [0.0215, -0.001, 0.0265, -0.0105], [0.0295, -0.0095], [0.0265, 0, 0.029, 0.008]], 0.0065, 0.0012, '#0e0e0f'), // trigger
        box(0.0215, 0.0032, 0.045, 0, 0.0115, 0.092, '#0d0d0e'), // rail
        tube(0.0066, 0.105, 0.0415, 0.073, '#5a5d61'), // barrel, seen when the slide goes back
        tube(0.0045, 0.002, 0.0415, 0.1252, '#040404'),
      ];
    for (let i = 0; i < 9; i++)
      for (const s of [-1, 1]) for (let j = 0; j < 3; j++) mt.push(box(0.0011, 0.0042, 0.0072, s * 0.01385, -0.012 - i * 0.0063, -0.0165 - i * 0.0014 + (j - 1) * 0.0105, '#202124', 0.2)); // moulded grip panels
    for (const s of [-1, 1]) mt.push(box(0.001, 0.0045, 0.013, s * 0.0141, 0.0165, 0.034, '#0c0c0d'));
    mt.push(soft(0.0028, 0.0042, 0.024, 0.0011, 0.0146, 0.0195, 0.004, '#26272a'), stud(0.0036, 0.0014, 0.0142, 0.0025, 0.009, '#0c0c0d')); // slide stop and magazine catch, on the left
    // the slide: a bar with its top corners taken off
    const sh = new THREE.Shape(),
      W = 0.0127,
      y0 = 0.0245,
      y1 = 0.0532;
    [[-W, y0], [W, y0], [W, y1 - 0.0055], [W - 0.0052, y1], [-W + 0.0052, y1], [-W, y1 - 0.0055]].forEach((p, i) => (i ? sh.lineTo(...p) : sh.moveTo(...p)));
    const steel = '#44474c',
      sl = [paint(new THREE.ExtrudeGeometry(sh, { depth: 0.168, bevelEnabled: true, bevelThickness: 0.0014, bevelSize: 0.0012, bevelOffset: -0.0012, bevelSegments: 2 }).translate(0, 0, -0.0455), steel)];
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) sl.push(box(0.0006, 0.019, 0.0016, s * 0.01285, 0.0355, -0.0375 + i * 0.0036, '#08080a', 0.2)); // serrations
    sl.push(
      box(0.0148, 0.0102, 0.033, -0.0059, 0.0484, 0.0235, '#0b0c0d'), // ejection port, on the right
      box(0.0118, 0.0086, 0.028, -0.0068, 0.0492, 0.0245, '#8d9195'), // and the barrel under it
      soft(0.0165, 0.0062, 0.007, 0.0012, 0, 0.0562, -0.034, '#0d0d0f'),
      box(0.0036, 0.004, 0.0074, 0, 0.058, -0.034, steel), // rear sight, notched
      box(0.0034, 0.0056, 0.006, 0, 0.0558, 0.112, '#0d0d0f'),
      stud(0.0004, 0.0004, 0, 0.0562, 0.1088, '#f2f2ec'),
      tube(0.0083, 0.0008, 0.0415, 0.1239, '#17181a'),
      tube(0.0066, 0.0026, 0.0415, 0.1243, '#8b8f93'),
      tube(0.0046, 0.0008, 0.0415, 0.1256, '#020202'),
      tube(0.0033, 0.0022, 0.0295, 0.1239, '#7b7f83'),
    );
    for (const x of [-0.0052, 0, 0.0052]) sl.push(paint(new THREE.CircleGeometry(x ? 0.0011 : 0.0012, 10).rotateY(Math.PI).translate(x, 0.0566, x ? -0.0376 : 0.1088), '#eeeee6'));
    return { matte: mergeGeometries(mt), slide: mergeGeometries(sl), tip: V(0, 0.0415, 0.128) };
  },
};
const built = {};
let MAT;
const mats = () =>
  (MAT ||= {
    matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.08, envMapIntensity: 0.7 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.62, envMapIntensity: 1.5 }),
    slide: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.55, envMapIntensity: 1 }),
    flash: new THREE.MeshBasicMaterial({ map: flare(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }),
  });
function flare() {
  // hot in the middle, ragged at the edge
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'),
    r = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  r.addColorStop(0, 'rgba(255,250,225,1)');
  r.addColorStop(0.22, 'rgba(255,214,120,.95)');
  r.addColorStop(0.5, 'rgba(255,130,40,.4)');
  r.addColorStop(1, 'rgba(120,30,0,0)');
  g.fillStyle = r;
  g.beginPath();
  for (let i = 0; i < 28; i++) {
    const an = (i / 28) * Math.PI * 2,
      l = i % 2 ? 22 + ((i * 7) % 11) : 44 + ((i * 13) % 19);
    g.lineTo(64 + Math.cos(an) * l, 64 + Math.sin(an) * l);
  }
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const flashShape = () => {
  // one star facing you and two long tongues crossing along the barrel
  const l = [new THREE.PlaneGeometry(0.2, 0.2).translate(0, 0, 0.03)];
  for (const r of [0.6, 0.6 + Math.PI / 2]) l.push(new THREE.PlaneGeometry(0.3, 0.13).rotateY(Math.PI / 2).rotateZ(r).translate(0, 0, 0.1));
  return mergeGeometries(l);
};

// Origin in the palm, blade or barrel along +Z, up is +Y, metres. userData.tip is the point of the blade or the muzzle.
// A knife is a folding one unless you ask for 'kitchen'. userData.blade turns on its pivot (see openKnife); userData.slide
// moves back along -Z (see kick). Geometry and materials are shared: removing the group from its parent is all the tidying up.
export function makeWeapon(kind, style = kind === 'gun' ? 'pistol' : 'folding') {
  const S = (built[style] ||= SHAPES[style]()),
    M = mats(),
    g = new THREE.Group(),
    add = (geo, mat) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      return m;
    };
  add(S.matte, M.matte);
  const U = g.userData;
  if (S.slide) {
    U.slide = add(S.slide, M.slide);
    U.flash = add((built.flash ||= flashShape()), M.flash);
    U.flash.position.copy(S.tip);
    U.flash.castShadow = U.flash.receiveShadow = false;
    U.flash.visible = false;
    U.kick = 9; // seconds since the last shot
  } else {
    U.blade = add(S.metal, M.metal);
    if (S.pivot) U.blade.position.z = PIVOT;
    U.folds = !!S.pivot;
  }
  U.tip = S.tip.clone();
  U.kind = kind;
  U.style = style;
  return g;
}
// 0 folded into the handle, 1 locked open
export function openKnife(w, k) {
  if (w.userData.folds) w.userData.blade.rotation.x = (1 - k) * 3.05;
}
// a shot: the slide runs back and the muzzle flares. Call tickWeapon every frame to carry it through
export function kick(w) {
  const U = w.userData;
  U.kick = 0;
  U.flash.visible = true;
  U.flash.rotation.z = Math.random() * 6.3;
  U.flash.scale.setScalar(0.8 + Math.random() * 0.5);
}
export function tickWeapon(w, dt) {
  const U = w.userData;
  if (!U.slide || U.kick > 1) return;
  const t = U.kick;
  U.slide.position.z = -0.036 * (t < 0.02 ? 0.4 + t * 30 : clamp(1 - (t - 0.045) / 0.05));
  if (t > 0.045) U.flash.visible = false;
  if ((U.kick += dt) > 0.2) {
    U.kick = 9;
    U.slide.position.z = 0;
    U.flash.visible = false;
  }
}
export const muzzle = (w, o = V()) => o.copy(w.userData.tip).applyMatrix4(w.matrixWorld);

// ---- how it sits in a hand. In a hand bone's own space x runs along the fingers, y comes out of the palm and the index
// finger is at +z on the right hand, -z on the left. tilt is the angle between the knuckles and the weapon: a pistol points
// where the fingers would, a knife lies across them.
const GRIP = {
  gun: { tilt: 1.52, at: [0.07, 0.022, 0.004], fingers: [[0.3, 0.35, 0.25], [0.35, 0.85, 0.55], [1.0, 1.3, 0.65], [1.0, 1.3, 0.65], [1.0, 1.25, 0.65]] },
  knife: { tilt: 0.82, at: [0.083, 0.026, 0.002], fingers: [[0.35, 0.45, 0.35], [1.05, 1.45, 0.75], [1.1, 1.5, 0.8], [1.15, 1.5, 0.85], [1.2, 1.5, 0.85]] },
};
export function wrap(bones, s, kind, k = 1) {
  const F = GRIP[kind].fingers;
  for (let f = 0; f < 5; f++)
    ['', '1', '2'].forEach((j, i) => {
      const x = bones[`Bip01_${s}_Finger${f}${j}`];
      if (!x) return;
      x.quaternion.copy((x.userData.rest ||= x.quaternion.clone())).multiply(q.setFromAxisAngle(zAxis, F[f][i] * k));
    });
}
GRIP.open = { fingers: [[0.1, 0.15, 0.1], [0.12, 0.25, 0.15], [0.2, 0.32, 0.2], [0.28, 0.38, 0.25], [0.34, 0.42, 0.25]] }; // a free hand held out
const a = V(),
  b = V(),
  c = V(),
  e = V(),
  m = new THREE.Matrix4(),
  q = new THREE.Quaternion(),
  want = new THREE.Quaternion(),
  grip = new THREE.Quaternion(),
  par = new THREE.Quaternion(),
  UP = V(0, 1, 0),
  zAxis = V(0, 0, 1),
  xAxis = V(1, 0, 0),
  ZERO = V();
// Call after the body has been posed. bones are the model's own (Person.bn, Body.b); dir is the world direction to point,
// or null to leave the wrist as it is and let the weapon go where the hand goes. Turns the wrist and forearm to suit and
// closes the fingers round the handle. The weapon must be a child of the scene itself.
export function putInHand(w, bones, s, dir, up = UP) {
  const G = GRIP[w.userData.kind],
    h = bones[`Bip01_${s}_Hand`],
    fore = h.parent,
    k = s === 'L' ? -1 : 1,
    co = Math.cos(G.tilt),
    si = Math.sin(G.tilt);
  grip.setFromRotationMatrix(m.makeBasis(a.set(0, k, 0), b.set(-co, 0, si * k), c.set(si, 0, co * k)));
  if (dir) {
    want.setFromRotationMatrix(m.lookAt(dir, ZERO, up)).multiply(q.copy(grip).invert()); // +Z along dir
    // roll belongs to the whole forearm, not just the wrist
    h.userData.rest ||= h.quaternion.clone();
    fore.getWorldQuaternion(par);
    q.copy(par).invert().multiply(want).multiply(rest.copy(h.userData.rest).invert());
    let t = 2 * Math.atan2(q.x, q.w);
    t = Math.atan2(Math.sin(t), Math.cos(t));
    fore.quaternion.multiply(q.setFromAxisAngle(xAxis, t * 0.6));
    fore.updateWorldMatrix(false, false);
    h.quaternion.copy(fore.getWorldQuaternion(par).invert().multiply(want));
  }
  wrap(bones, s, w.userData.kind);
  h.updateWorldMatrix(false, true);
  h.getWorldQuaternion(q);
  w.position.copy(e.set(G.at[0], G.at[1], G.at[2] * k)).applyMatrix4(h.matrixWorld);
  w.quaternion.copy(q).multiply(grip);
  w.updateMatrixWorld(true);
}
const rest = new THREE.Quaternion();
