import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
// Things ordinary riders hold and carry. All the solid ones live in one BatchedMesh (one draw call for the whole car,
// plus one for its shadow), and everything with a picture on it, phone screens and printed pages alike, in one InstancedMesh.
// Both are refilled from scratch every frame by solo.js, so nothing can outlive its owner.
//
// In every shape: metres, y up. Things you look at face +z and are centred on 0. Bags stand on y = 0 with their front at +z.
// White parts take the colour of the individual item; anything else is darkened by it, so keep trimmings near black.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  E = new THREE.Euler();
function tint(g, col, shade = 0.12) {
  const p = g.attributes.position,
    n = g.attributes.normal,
    c = new THREE.Color(col),
    a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = 1 - shade * (0.5 + 0.5 * Math.sin(p.getX(i) * 29 + p.getY(i) * 19) * Math.sin(p.getZ(i) * 23 + p.getY(i) * 11)) - (n.getY(i) < -0.5 ? 0.25 : 0);
    a.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  return g.index ? g.toNonIndexed() : g;
}
const put = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
    g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(E.set(rx, ry, rz)), V(1, 1, 1))),
  box = (w, h, d, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => put(tint(new THREE.BoxGeometry(w, h, d), col), x, y, z, rx, ry, rz),
  cyl = (r0, r1, h, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, n = 12, open = false) =>
    put(tint(new THREE.CylinderGeometry(r0, r1, h, n, 1, open), col), x, y, z, rx, ry, rz),
  wire = (pts, r, col, n = 14, s = 5) => tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), n, r, s), col);
// a box with soft edges, pinched toward the top: most bags are this
function puff(w, h, d, col, { round = 0.6, top = 1, sag = 0, n = 4 } = {}) {
  const g = new THREE.BoxGeometry(2, 2, 2, n, n + 1, n),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const k = round * 0.5;
    [x, y, z] = [
      x * Math.sqrt(1 - k * (y * y + z * z) * 0.5 + (k * k * y * y * z * z) / 3),
      y * Math.sqrt(1 - k * (x * x + z * z) * 0.35 + (k * k * x * x * z * z) / 3),
      z * Math.sqrt(1 - k * (x * x + y * y) * 0.5 + (k * k * x * x * y * y) / 3),
    ];
    const t = (y + 1) / 2,
      q = 1 + (top - 1) * t + sag * Math.sin(t * Math.PI) * (1 - t);
    p.setXYZ(i, (x * w * q) / 2, t * h, (z * d * q) / 2);
  }
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return tint(g, col);
}
function slab(w, h, d, r, col) {
  // a rounded rectangle with thickness, for phones
  const s = new THREE.Shape(),
    x = w / 2,
    y = h / 2;
  s.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r).lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  return tint(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 3 }).translate(0, 0, -d / 2), col, 0);
}
const DK = '#1b1c1f',
  MET = '#9a9c9e';
function wheel(r, w, x, y, z) {
  return cyl(r, r, w, DK, x, y, z, 0, 0, Math.PI / 2, 14);
}
const pack = (extra = []) => [
  puff(0.3, 0.44, 0.17, '#fff', { round: 0.55, top: 0.86 }),
  puff(0.24, 0.2, 0.07, '#e4e4e4', { round: 0.5 }).translate(0, 0.05, 0.085),
  box(0.2, 0.006, 0.006, DK, 0, 0.235, 0.118),
  box(0.23, 0.008, 0.012, DK, 0, 0.33, 0.085, 0.1),
  wire([[-0.035, 0.42, -0.04], [-0.03, 0.47, -0.05], [0.03, 0.47, -0.05], [0.035, 0.42, -0.04]], 0.007, DK, 8, 4),
  ...extra,
];
// two straps that go over the shoulders of whoever wears it; they are in front of the wearer, on the -z side
const straps = (d) => [-1, 1].map((s) => {
  const g = wire(
    [
      [s * 0.075, 0.4, -0.06],
      [s * 0.105, 0.5, -0.14],
      [s * 0.118, 0.49, -0.24],
      [s * 0.122, 0.38, -d],
      [s * 0.135, 0.24, -d - 0.005],
      [s * 0.175, 0.13, -0.2],
      [s * 0.14, 0.06, -0.05],
    ],
    0.017,
    '#3a3b3f',
    18,
    6,
  );
  return g;
});
const hat = () => {
  const dome = new THREE.SphereGeometry(0.125, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.95, 0.95, 1.15);
  return [tint(dome, '#e9c42a', 0.05), put(tint(new THREE.CylinderGeometry(0.13, 0.142, 0.012, 16).scale(0.95, 1, 1.22), '#e9c42a', 0.05), 0, 0, 0.012), box(0.03, 0.02, 0.25, '#d8b220', 0, 0.112, 0)];
};
const SHAPES = {
  phone: () => [slab(0.075, 0.156, 0.0085, 0.011, '#fff'), box(0.026, 0.028, 0.003, '#17181a', 0.018, 0.056, -0.0055)],
  kindle: () => [slab(0.122, 0.168, 0.009, 0.008, '#2a2b2e')],
  book: () => [
    // open: covers, and two blocks of pages that slope to the spine
    ...[-1, 1].flatMap((s) => [box(0.112, 0.178, 0.0022, '#fff', s * 0.055, 0, -0.012, 0, -s * 0.16), box(0.106, 0.17, 0.011, '#d9d2c0', s * 0.054, 0, -0.005, 0, -s * 0.16)]),
    box(0.02, 0.178, 0.003, '#fff', 0, 0, -0.0215),
  ],
  paper: () => [box(0.19, 0.29, 0.004, '#c9c5b9'), box(0.186, 0.286, 0.003, '#b9b5aa', 0.004, -0.004, -0.004, 0, 0.03)],
  cup: () => [
    cyl(0.041, 0.031, 0.112, '#e9e5da', 0, 0, 0, 0, 0, 0, 16),
    cyl(0.0405, 0.0355, 0.052, '#8a5f3a', 0, 0.002, 0, 0, 0, 0, 16),
    cyl(0.043, 0.0435, 0.011, DK, 0, 0.06, 0, 0, 0, 0, 16),
    cyl(0.036, 0.04, 0.008, DK, 0, 0.069, 0, 0, 0, 0, 16),
  ],
  iced: () => [
    cyl(0.043, 0.032, 0.085, '#6b4428', 0, -0.014, 0, 0, 0, 0, 16),
    cyl(0.0445, 0.0425, 0.03, '#d5d3cf', 0, 0.042, 0, 0, 0, 0, 16),
    cyl(0.046, 0.046, 0.007, '#dcdcda', 0, 0.06, 0, 0, 0, 0, 16),
    cyl(0.0035, 0.0035, 0.09, '#3f9a5a', 0.008, 0.095, 0, 0, 0, -0.14, 6),
  ],
  wrap: () => [
    // half a roll in foil
    cyl(0.031, 0.027, 0.09, '#c4c6c9', 0, -0.03, 0, 0, 0, 0, 9),
    cyl(0.036, 0.031, 0.03, '#d4d6d8', 0, 0.02, 0, 0, 0, 0, 7, true),
    tint(new THREE.SphereGeometry(0.03, 10, 6).scale(1, 0.95, 1).translate(0, 0.034, 0), '#b98344', 0.3),
    box(0.034, 0.02, 0.05, '#7c3b26', 0, 0.052, 0),
  ],
  compact: () => [
    cyl(0.034, 0.034, 0.008, '#2a2326', 0, -0.02, 0.028, 0, 0, 0, 16),
    cyl(0.034, 0.034, 0.006, '#2a2326', 0, 0.017, -0.006, Math.PI / 2 - 0.15, 0, 0, 16),
    cyl(0.03, 0.03, 0.002, '#b9c6cc', 0, 0.017, -0.002, Math.PI / 2 - 0.15, 0, 0, 16),
    cyl(0.028, 0.028, 0.002, '#d9a890', 0, -0.0155, 0.028, 0, 0, 0, 14),
  ],
  brush: () => [cyl(0.004, 0.003, 0.1, DK, 0, 0, 0, 0, 0, 0, 6), cyl(0.011, 0.005, 0.03, '#a7705c', 0, 0.062, 0, 0, 0, 0, 8)],
  pencil: () => [cyl(0.0036, 0.0036, 0.13, '#d9a02c', 0, 0, 0, 0, 0, 0, 6), cyl(0.0036, 0.0006, 0.015, '#caa77a', 0, -0.072, 0, 0, 0, 0, 6)],
  needles: () => [
    cyl(0.003, 0.003, 0.3, '#b98a52', -0.035, 0.035, 0.012, 0.25, 0, 0.95, 5),
    cyl(0.003, 0.003, 0.3, '#b98a52', 0.035, 0.035, -0.002, 0.2, 0, -0.95, 5),
    // the piece so far, hanging from the needles
    puff(0.2, 0.17, 0.014, '#fff', { round: 0.3, n: 6 }).translate(0, -0.15, 0.004),
    ...[0, 1, 2, 3, 4].map((i) => box(0.19, 0.006, 0.02, '#cfcfcf', 0, -0.025 - i * 0.027, 0.004)),
    tint(new THREE.SphereGeometry(0.045, 12, 8), '#fff', 0.45).translate(0.12, -0.13, -0.05),
  ],
  headphones: () => {
    const c = [];
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI;
      c.push([Math.cos(a) * 0.097, Math.sin(a) * 0.137, 0]);
    }
    return [
      wire(c, 0.0095, '#e8e8e8', 20, 6),
      ...[-1, 1].flatMap((s) => [cyl(0.038, 0.034, 0.028, '#fff', s * 0.098, -0.004, 0, 0, 0, (-s * Math.PI) / 2, 14), cyl(0.036, 0.036, 0.018, DK, s * 0.08, -0.004, 0, 0, 0, Math.PI / 2, 14)]),
    ];
  },
  buds: () => [-1, 1].flatMap((s) => [
    tint(new THREE.SphereGeometry(0.0085, 8, 6), '#fff', 0).translate(s * 0.086, 0, 0),
    cyl(0.0034, 0.003, 0.024, '#fff', s * 0.089, -0.014, 0.006, -0.2, 0, 0, 6),
  ]),
  pack: () => pack(),
  packworn: () => pack(straps(0.33)),
  hat: () => hat(),
  tote: () => [
    puff(0.36, 0.37, 0.09, '#fff', { round: 0.35, top: 0.98, sag: 0.35 }),
    ...[-1, 1].map((s) => wire([[-0.09, 0.35, s * 0.025], [-0.085, 0.44, s * 0.02], [0, 0.6, s * 0.006], [0.085, 0.44, s * 0.02], [0.09, 0.35, s * 0.025]], 0.0075, '#dcdcdc', 14, 4)),
  ],
  grocery: () => [
    puff(0.24, 0.27, 0.17, '#fff', { round: 0.75, top: 0.72, sag: 0.35 }),
    ...[-1, 1].map((s) => wire([[-0.05, 0.25, s * 0.03], [-0.04, 0.33, s * 0.02], [0, 0.39, 0], [0.04, 0.33, s * 0.02], [0.05, 0.25, s * 0.03]], 0.007, '#fff', 10, 4)),
    puff(0.1, 0.1, 0.08, '#a9c08a', { round: 0.9 }).translate(0.03, 0.2, 0),
  ],
  shopping: () => [
    box(0.32, 0.34, 0.12, '#fff', 0, 0.17, 0),
    box(0.325, 0.012, 0.125, '#d0d0d0', 0, 0.335, 0),
    box(0.3, 0.004, 0.105, '#3a3a3a', 0, 0.3425, 0),
    ...[-1, 1].map((s) => wire([[-0.065, 0.33, s * 0.05], [-0.055, 0.41, s * 0.025], [0, 0.45, 0], [0.055, 0.41, s * 0.025], [0.065, 0.33, s * 0.05]], 0.0035, '#8a8a8a', 12, 4)),
  ],
  gym: () => [
    put(tint(new THREE.CapsuleGeometry(0.13, 0.27, 5, 14), '#fff', 0.2), 0, 0.125, 0, 0, 0, Math.PI / 2),
    ...[-1, 1].flatMap((s) => [put(tint(new THREE.TorusGeometry(0.131, 0.012, 5, 18), DK), s * 0.1, 0.125, 0, 0, Math.PI / 2)]),
    wire([[-0.1, 0.24, 0], [-0.06, 0.34, 0], [0.06, 0.34, 0], [0.1, 0.24, 0]], 0.009, DK, 10, 5),
    box(0.4, 0.006, 0.012, DK, 0, 0.256, 0),
  ],
  gymworn: () => [...SHAPES.gym(), wire([[-0.13, 0.22, 0], [-0.07, 0.55, 0.02], [0, 0.665, 0.07], [0.07, 0.55, 0.02], [0.13, 0.22, 0]], 0.014, DK, 16, 5)],
  suitcase: () => [
    puff(0.37, 0.53, 0.225, '#fff', { round: 0.14, n: 6 }).translate(0, 0.055, 0),
    ...[-0.12, -0.06, 0, 0.06, 0.12].map((x) => box(0.012, 0.42, 0.01, '#d8d8d8', x, 0.32, 0.11)),
    box(0.375, 0.01, 0.012, DK, 0, 0.32, 0, 0, 0, Math.PI / 2),
    ...[-1, 1].flatMap((s) => [
      cyl(0.006, 0.006, 0.42, MET, s * 0.085, 0.79, -0.085, 0, 0, 0, 6),
      wheel(0.025, 0.02, s * 0.14, 0.025, 0.075),
      wheel(0.025, 0.02, s * 0.14, 0.025, -0.075),
    ]),
    box(0.2, 0.024, 0.028, DK, 0, 1.0, -0.085),
  ],
  stroller: () => [
    // travels toward +z, the handle is at -z
    ...[-1, 1].flatMap((s) => [
      wire([[s * 0.2, 1.02, -0.42], [s * 0.2, 0.86, -0.32], [s * 0.19, 0.5, -0.02], [s * 0.18, 0.1, 0.34]], 0.011, '#55575b', 12, 6),
      wire([[s * 0.19, 0.56, -0.08], [s * 0.21, 0.3, -0.2], [s * 0.22, 0.1, -0.3]], 0.01, '#55575b', 8, 6),
      wheel(0.09, 0.035, s * 0.235, 0.09, -0.3),
      wheel(0.075, 0.035, s * 0.2, 0.075, 0.35),
    ]),
    cyl(0.013, 0.013, 0.42, DK, 0, 1.02, -0.42, 0, 0, Math.PI / 2, 8),
    puff(0.34, 0.07, 0.3, '#fff', { round: 0.4 }).translate(0, 0.42, 0.03),
    put(puff(0.34, 0.46, 0.07, '#fff', { round: 0.4 }), 0, 0.46, -0.11, -0.35),
    put(tint(new THREE.SphereGeometry(0.21, 14, 6, 0, Math.PI, 0, Math.PI / 1.7).scale(1, 1, 1.05), '#fff'), 0, 0.72, -0.16, -1.25, 0, 0),
    puff(0.28, 0.1, 0.32, '#dadada', { round: 0.7 }).translate(0, 0.47, 0.06),
    puff(0.34, 0.15, 0.24, '#8f9094', { round: 0.4 }).translate(0, 0.16, -0.08),
  ],
  child: () => [
    // someone small asleep under a blanket
    tint(new THREE.SphereGeometry(0.075, 12, 9).translate(0, 0.68, -0.1), '#a9744f', 0.05),
    tint(new THREE.SphereGeometry(0.08, 12, 7, 0, Math.PI * 2, 0, 1.5).translate(0, 0.69, -0.108), '#f3ead6', 0.05),
    puff(0.27, 0.105, 0.33, '#d9c48e', { round: 0.7 }).translate(0, 0.475, 0.06),
  ],
  scooter: () => [
    box(0.13, 0.035, 0.52, '#2a2b2e', 0, 0.11, 0.02),
    box(0.11, 0.004, 0.46, DK, 0, 0.13, 0.02),
    wheel(0.1, 0.045, 0, 0.1, 0.42),
    wheel(0.1, 0.045, 0, 0.1, -0.4),
    box(0.06, 0.1, 0.12, '#fff', 0, 0.17, 0.36, 0.3),
    cyl(0.021, 0.021, 0.86, '#fff', 0, 0.3, 0.0, Math.PI / 2 - 0.06, 0, 0, 10),
    cyl(0.014, 0.014, 0.42, DK, 0, 0.27, -0.42, 0, 0, Math.PI / 2, 8),
    box(0.1, 0.012, 0.16, DK, 0, 0.205, -0.4),
  ],
  bike: () => {
    const w = (x, z, y) => [
      put(tint(new THREE.TorusGeometry(0.185, 0.016, 6, 24), DK), x, y, z, 0, Math.PI / 2),
      put(tint(new THREE.TorusGeometry(0.17, 0.005, 4, 24), MET), x, y, z, 0, Math.PI / 2),
      ...[0, 1, 2, 3].map((i) => cyl(0.0015, 0.0015, 0.34, MET, x, y, z, (i * Math.PI) / 4, 0, 0, 3)),
      cyl(0.018, 0.018, 0.05, MET, x, y, z, 0, 0, Math.PI / 2, 8),
    ];
    return [
      ...w(-0.07, -0.09, 0.2),
      ...w(0.08, 0.06, 0.21),
      wire([[0, 0.24, -0.27], [0.0, 0.3, -0.05], [0, 0.3, 0.2]], 0.018, '#fff', 8, 7),
      cyl(0.014, 0.014, 0.5, '#fff', -0.01, 0.34, 0.2, 0.1, 0, 0, 8),
      cyl(0.013, 0.013, 0.42, MET, -0.02, 0.36, -0.12, -0.15, 0, 0, 8),
      puff(0.13, 0.055, 0.25, DK, { round: 0.6 }).translate(-0.02, 0.56, -0.16),
      cyl(0.011, 0.011, 0.46, DK, 0.12, 0.36, 0.2, 0.15, 0, 0, 8),
      cyl(0.045, 0.045, 0.01, MET, 0.02, 0.16, -0.02, 0, 0, Math.PI / 2, 14),
    ];
  },
  umbrella: () => [
    // hangs from its handle: the crook is at 0, the tip at -0.86
    cyl(0.012, 0.027, 0.56, '#fff', 0, -0.43, 0, Math.PI, 0, 0, 8),
    cyl(0.0035, 0.0035, 0.86, MET, 0, -0.43, 0, 0, 0, 0, 5),
    wire([[0, -0.12, 0], [0, -0.03, 0], [0, 0.014, 0.022], [0, 0.012, 0.055], [0, -0.03, 0.068]], 0.0085, '#4a3322', 12, 6),
    cyl(0.022, 0.022, 0.012, DK, 0, -0.5, 0, 0, 0, 0, 8),
  ],
  guitar: () => {
    // a soft case, neck up
    const s = new THREE.Shape(),
      L = [[0, 0], [0.13, 0.01], [0.2, 0.09], [0.2, 0.2], [0.145, 0.31], [0.165, 0.42], [0.12, 0.5], [0.055, 0.56], [0.05, 0.95], [0.068, 1.0], [0.06, 1.1], [0, 1.115]];
    s.setFromPoints([...L, ...L.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => new THREE.Vector2(x, y)));
    return [
      tint(new THREE.ExtrudeGeometry(s, { depth: 0.09, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.018, bevelSegments: 2, curveSegments: 4 }).translate(0, 0.012, -0.045), '#fff', 0.2),
      puff(0.2, 0.24, 0.03, '#c9c9c9', { round: 0.5 }).translate(0, 0.08, 0.07),
      wire([[0.05, 0.6, 0.06], [0.05, 0.63, 0.1], [0.05, 0.7, 0.1], [0.05, 0.73, 0.06]], 0.009, DK, 8, 4),
    ];
  },
  delivery: () => [
    puff(0.42, 0.44, 0.38, '#fff', { round: 0.1, n: 4 }),
    box(0.424, 0.014, 0.384, DK, 0, 0.4, 0),
    box(0.424, 0.03, 0.384, '#d9dadb', 0, 0.2, 0),
    box(0.03, 0.44, 0.01, DK, 0.12, 0.21, -0.195),
    box(0.03, 0.44, 0.01, DK, -0.12, 0.21, -0.195),
  ],
};

// ---- the pictures: 16 strips, each 128 wide and 1024 tall that repeats, so a feed can scroll for ever
const N = 16;
export const STRIP = { chat: [0, 1, 2], feed: [3, 4, 5], game: [6, 7], wide: [8, 9], video: [10], call: [11], page: [12], news: [13], camera: [14], ink: [15] };
function atlas() {
  const c = document.createElement('canvas');
  c.width = N * 128;
  c.height = 1024;
  const x = c.getContext('2d'),
    r = (a, b = 0) => b + Math.random() * (a - b),
    pick = (a) => a[(Math.random() * a.length) | 0],
    rect = (X, Y, w, h, col, q = 0) => {
      x.fillStyle = col;
      x.beginPath();
      x.roundRect(X, Y, w, h, q);
      x.fill();
    },
    lines = (X, Y, w, n, gap, h, col) => {
      for (let i = 0; i < n; i++) rect(X, Y + i * gap, i === n - 1 ? w * r(0.8, 0.3) : w * r(1, 0.86), h, col, h / 2);
    },
    face = (X, Y, q) => {
      rect(X - q, Y + q * 0.75, q * 2, q * 1.4, pick(['#7a3b3b', '#38507a', '#3d6b52', '#80704a']), q * 0.6);
      x.fillStyle = pick(['#8a5a3c', '#c99570', '#e0b393', '#5f3d2a']);
      x.beginPath();
      x.arc(X, Y, q * 0.72, 0, 7);
      x.fill();
      x.fillStyle = pick(['#1a1411', '#4a2f1d', '#2a2a30']);
      x.beginPath();
      x.arc(X, Y - q * 0.18, q * 0.76, Math.PI, 0);
      x.fill();
    },
    scene = (X, Y, w, h) => {
      const g = x.createLinearGradient(0, Y, 0, Y + h),
        [a, b] = pick([['#79b4e6', '#f1d9a8'], ['#e78a55', '#5a2f6a'], ['#2b5d4a', '#a9d07a'], ['#24365e', '#d06a7a'], ['#f0c24a', '#d2542f'], ['#8fd0d6', '#f3f0e2']]);
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      x.save();
      x.beginPath();
      x.rect(X, Y, w, h);
      x.clip();
      x.fillStyle = g;
      x.fillRect(X, Y, w, h);
      if (Math.random() < 0.6) face(X + w * r(0.65, 0.35), Y + h * 0.5, Math.min(w, h) * r(0.36, 0.22));
      else for (let i = 0; i < 4; i++) rect(X + r(w), Y + h * r(0.9, 0.4), r(w * 0.4, 8), h, `rgba(20,20,30,${r(0.6, 0.2)})`, 3);
      x.restore();
    };
  const col = (i, bg, f) => {
    x.save();
    x.beginPath();
    x.rect(i * 128, 0, 128, 1024);
    x.clip();
    x.fillStyle = bg;
    x.fillRect(i * 128, 0, 128, 1024);
    x.translate(i * 128, 0);
    f();
    x.restore();
  };
  [['#f4f5f7', '#dfe2e7', '#2f7cf0'], ['#0e1a14', '#22342b', '#1f7a5a'], ['#111216', '#2b2d34', '#6a55e0']].forEach(([bg, them, me], i) =>
    col(i, bg, () => {
      for (let y = 8; y < 1000; ) {
        const mine = Math.random() < 0.5,
          n = 1 + ((Math.random() * 3) | 0),
          w = n > 1 ? r(92, 70) : r(80, 30),
          h = 10 + n * 9;
        if (Math.random() < 0.08) {
          scene(mine ? 48 : 8, y, 72, 54);
          y += 62;
          continue;
        }
        rect(mine ? 120 - w : 8, y, w, h, mine ? me : them, 8);
        lines((mine ? 120 - w : 8) + 7, y + 7, w - 14, n, 9, 3.4, mine ? '#fff' : i ? '#c9ccd2' : '#50545c');
        y += h + (Math.random() < 0.4 ? 14 : 5);
      }
    }),
  );
  ['#fafafa', '#0f1013', '#ffffff'].forEach((bg, i) =>
    col(3 + i, bg, () => {
      const ink = i === 1 ? '#c5c8ce' : '#4b4e55';
      for (let k = 0, y = 4; k < (i === 2 ? 8 : 5); k++) {
        face(14, y + 9, 7);
        lines(28, y + 4, 60, 2, 8, 3.4, ink);
        if (i === 2) {
          lines(28, y + 24, 92, 3, 8, 3.4, ink);
          if (k % 2) scene(28, y + 50, 92, 56);
          y += 128;
        } else {
          scene(0, y + 24, 128, 132);
          rect(8, y + 163, 9, 9, '#e0455a', 4);
          rect(23, y + 163, 9, 9, ink, 4);
          lines(8, y + 180, 104, 2, 8, 3.4, ink);
          y += 204.8;
        }
      }
    }),
  );
  const third = 1024 / 3;
  // games: matching coloured tiles, and falling blocks; three moments of each
  for (const g of [0, 1])
    col(6 + g, g ? '#12132b' : '#4a2a7a', () => {
      const P = ['#f2545b', '#f7b32b', '#3bb273', '#3aa0f2', '#c65af0', '#ff8f3f'];
      for (let k = 0; k < 3; k++) {
        const y = k * third;
        rect(6, y + 10, 116, 26, g ? '#262a55' : '#7a4ab8', 7);
        lines(14, y + 20, 50, 1, 9, 6, '#fff');
        for (let a = 0; a < 6; a++)
          for (let b = 0; b < 11; b++) {
            if (g && b < 4 + ((a * 7 + k) % 4) && !(k === b && (a === 2 || a === 3))) continue;
            rect(6 + a * 19.5, y + 46 + b * 19.5, 17.5, 17.5, P[(a * 5 + b * 3 + ((a * b) % 4) + (b === k + 3 ? k : 0)) % 6], g ? 2 : 8);
          }
      }
    });
  // held sideways: these are painted on their side
  for (const g of [0, 1])
    col(8 + g, '#000', () => {
      for (let k = 0; k < 3; k++) {
        x.save();
        x.translate(128, k * third + 20);
        x.rotate(Math.PI / 2);
        if (g) scene(0, 0, 290, 128);
        else {
          const s = x.createLinearGradient(0, 0, 0, 128);
          s.addColorStop(0, '#5fb0ea');
          s.addColorStop(0.55, '#cfe6ef');
          s.addColorStop(0.56, '#5a8a4a');
          s.addColorStop(1, '#3a5a34');
          x.fillStyle = s;
          x.fillRect(0, 0, 290, 128);
          x.fillStyle = '#4a4c52';
          x.beginPath();
          x.moveTo(135 + k * 6, 71);
          x.lineTo(155 + k * 6, 71);
          x.lineTo(240, 128);
          x.lineTo(50, 128);
          x.fill();
          rect(122 + k * 8, 92, 44, 24, '#d8342c', 7);
          rect(128 + k * 8, 84, 32, 14, '#8a1f1a', 5);
          rect(8, 6, 60, 12, 'rgba(0,0,0,.5)', 5);
        }
        x.restore();
      }
    });
  col(10, '#000', () => {
    for (let k = 0; k < 3; k++) {
      scene(0, k * third, 128, third);
      lines(8, k * third + 232, 80, 2, 10, 4.5, '#fff');
      for (let i = 0; i < 4; i++) rect(110, k * third + 140 + i * 24, 12, 12, '#fff', 6);
    }
  });
  col(11, '#22252b', () => {
    for (let k = 0; k < 3; k++) {
      const y = k * third;
      rect(0, y, 128, third, '#a08a72');
      x.save();
      x.translate(k * 2, 0);
      x.fillStyle = '#3a4a6a';
      x.fillRect(8, y + 190, 112, 160);
      x.fillStyle = '#b57f5c';
      x.beginPath();
      x.ellipse(64, y + 126, 40, 52, 0, 0, 7);
      x.fill();
      x.fillStyle = '#241a16';
      x.beginPath();
      x.ellipse(64, y + 96, 45, 40, 0, Math.PI, 0);
      x.fill();
      for (const s of [-1, 1]) rect(64 + s * 16 - 5, y + 118, 10, 5, '#1d1512', 3);
      rect(52, y + 150, 24, 4 + k * 3, '#7a3a34', 4);
      x.restore();
      rect(90, y + 14, 30, 44, '#5c6b78', 4);
      rect(52, y + 244, 24, 24, '#e03a3a', 12);
    }
  });
  const text = (bg, ink, w, h, gap) => () => {
    for (let y = 10; y < 1016; y += gap) if (Math.random() > 0.05) rect(12, y, Math.random() < 0.1 ? w * r(0.8, 0.3) : w, h, ink);
  };
  col(12, '#e6dfcd', text('', '#8b8577', 104, 2.4, 8));
  col(13, '#d5d1c5', () => {
    // a folded newspaper: a headline, a picture, columns; and lower down a crossword
    for (const y0 of [0, 341]) {
      rect(8, y0 + 8, 112, 11, '#2b2a28');
      rect(8, y0 + 23, 78, 9, '#2b2a28');
      x.fillStyle = '#8f8c84';
      x.fillRect(8, y0 + 40, 70, 48);
      for (const X of [8, 47, 86]) for (let y = y0 + (X > 70 ? 40 : 94); y < y0 + 200; y += 6) rect(X, y, 34, 2, '#7c7a72');
    }
    x.fillStyle = '#f2efe6';
    x.fillRect(8, 690, 112, 112);
    for (let a = 0; a < 11; a++)
      for (let b = 0; b < 11; b++) {
        const dark = (a * 7 + b * 3 + a * b) % 6 === 0;
        rect(8.6 + a * 10.2, 690.6 + b * 10.2, 9.2, 9.2, dark ? '#1f1e1c' : '#fff');
        if (!dark && b < 4) rect(11.6 + a * 10.2, 692.6 + b * 10.2, 3, 5, '#5a5f78');
      }
    for (const X of [8, 47, 86]) for (let y = 812; y < 900; y += 6) rect(X, y, 34, 2, '#7c7a72');
  });
  col(14, '#0b0c0e', () => {
    // the camera, pointed down a subway car
    for (let k = 0; k < 3; k++) {
      const y = k * third;
      rect(0, y + 26, 128, 200, '#77736a');
      rect(0, y + 160, 128, 66, '#2b2b2e');
      rect(0, y + 60, 36, 60, '#1c2226');
      rect(92, y + 60, 36, 60, '#1c2226');
      rect(20, y + 32, 88, 7, '#fff');
      face(54 + k * 4, y + 118, 17);
      face(80 - k * 3, y + 124, 16);
      rect(52, y + 238, 24, 24, '#e6322e', 12);
      rect(46, y + 8, 36, 10, '#c42a28', 5);
    }
  });
  col(15, '#b9b7ae', text('', '#5c5a54', 104, 2.6, 9));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.flipY = false;
  return t;
}

const MAXI = 420,
  MAXS = 150;
export class Stock {
  // the two meshes; made once and moved from ride to ride
  constructor() {
    const g = {};
    let n = 0;
    for (const [k, f] of Object.entries(SHAPES)) n += (g[k] = mergeGeometries(f())).attributes.position.count;
    this.tris = Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.attributes.position.count / 3]));
    const m = (this.solid = new THREE.BatchedMesh(MAXI, n, 0, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, envMapIntensity: 0.5 })));
    m.frustumCulled = m.perObjectFrustumCulled = m.sortObjects = false;
    m.castShadow = m.receiveShadow = true;
    this.id = {};
    for (const k in g) this.id[k] = m.addGeometry(g[k]);
    for (let i = 0; i < MAXI; i++) {
      m.addInstance(this.id.phone);
      m.setVisibleAt(i, false);
      m.setColorAt(i, WHITE);
    }
    const q = new THREE.PlaneGeometry(1, 1);
    this.cell = new THREE.InstancedBufferAttribute(new Float32Array(MAXS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    q.setAttribute('aCell', this.cell);
    const mat = new THREE.MeshBasicMaterial({ map: atlas() });
    mat.onBeforeCompile = (s) => {
      s.vertexShader = ('attribute vec4 aCell;varying float vLit;\n' + s.vertexShader).replace(
        '#include <uv_vertex>',
        `vLit=aCell.w;vMapUv=vec2((aCell.x+.012+uv.x*.976)/${N}.,aCell.y+(1.-uv.y)*aCell.z);`,
      );
      s.fragmentShader = ('varying float vLit;\n' + s.fragmentShader).replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=vLit;');
    };
    this.flat = new THREE.InstancedMesh(q, mat, MAXS);
    this.flat.frustumCulled = false;
    this.flat.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.begin();
    this.end();
  }
  // a phone and its screen for each of n people who never move
  loose(n) {
    const a = mergeGeometries(SHAPES.phone()),
      b = new THREE.PlaneGeometry(1, 1);
    b.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    this.dark ||= new THREE.MeshStandardMaterial({ color: '#2a2c31', roughness: 0.6 });
    return [new THREE.InstancedMesh(a, this.dark, n), new THREE.InstancedMesh(b, this.flat.material, n)];
  }
  begin() {
    this.n = this.s = 0;
  }
  add(kind, m, col) {
    if (this.n >= MAXI) return;
    const i = this.n++;
    this.solid.setGeometryIdAt(i, this.id[kind]);
    this.solid.setMatrixAt(i, m);
    this.solid.setColorAt(i, col || WHITE);
  }
  // a picture: strip, how far down it, how much of its height shows, brightness
  show(m, strip, v, h, lit) {
    if (this.s >= MAXS) return;
    this.flat.setMatrixAt(this.s, m);
    this.cell.setXYZW(this.s++, strip, v, h, lit);
  }
  end() {
    const { solid, flat } = this;
    for (let i = 0, l = Math.max(this.n, this.was || 0); i < l; i++) solid.setVisibleAt(i, i < this.n);
    solid._visibilityChanged = true; // shapes may have been swapped without any of them appearing or disappearing
    this.was = this.n;
    solid.visible = this.n > 0;
    flat.count = this.s;
    flat.visible = this.s > 0;
    flat.instanceMatrix.needsUpdate = this.cell.needsUpdate = true;
  }
}
const WHITE = new THREE.Color('#fff');
