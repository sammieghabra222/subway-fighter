import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
// What the sellers, people asking for change, musicians and dancers carry (src/visitors.js). Every brand on the sweets is
// made up. One texture and one material serve everything, and each object is a single mesh, built once and shared.
const N = 8; // the texture is an 8 by 8 grid of cells
const WRAP = [
  // name, line below, paper, ink, accent
  ['NOCHE', 'chocolate', '#2b1a3f', '#f3d9a0', '#7b4fb0'],
  ['Cocorín', 'coco y chocolate', '#b5272d', '#fff3df', '#f6b93b'],
  ['VERDILÁ', 'chicle de menta', '#1f8a5b', '#ffffff', '#bff0cf'],
  ['Tutú', 'chicle', '#e8558f', '#fff7d6', '#ffd24a'],
  ['OLITA', 'wafers de vainilla', '#f0b92d', '#7a2417', '#fff2c2'],
  ['Don Maní', 'cacahuate', '#e0722a', '#fffbe8', '#5b2a12'],
];
const PLAIN = ['#b48a56', '#8f6a3e', '#f2f0ea', '#2c5f8f', '#1d1e21', '#8a4f24', '#c98a43', '#c9d9d2', '#6b1f1f', '#d9c79a', '#3f4a3a', '#c7a869', '#5a2b17', '#e7e3d6', '#9aa0a4', '#223a63'];
export const COL = { card: 0, cardIn: 1, paper: 2, blue: 3, black: 4, wood: 5, churro: 6, bill: 7, maroon: 8, straw: 9, olive: 10, spruce: 11, neck: 12, ivory: 13, steel: 14, navy: 15 };
let mat, geo;
const cell = (i) => [i % N, Math.floor(i / N)];
function shop() {
  if (mat) return;
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d'),
    S = 1024 / N;
  WRAP.forEach(([name, sub, bg, ink, acc], i) => {
    const [x, y] = cell(i);
    g.save();
    g.translate(x * S, y * S);
    g.beginPath();
    g.rect(0, 0, S, S);
    g.clip();
    g.fillStyle = bg;
    g.fillRect(0, 0, S, S);
    g.fillStyle = acc;
    if (i % 3 === 0) {
      g.beginPath();
      g.arc(S * 0.8, S * 0.24, S * 0.15, 0, 7);
      g.fill();
      if (!i) {
        g.fillStyle = bg;
        g.beginPath();
        g.arc(S * 0.74, S * 0.21, S * 0.13, 0, 7);
        g.fill();
      }
    } else if (i % 3 === 1) for (let k = -2; k < 9; k++) g.fillRect(k * 18, S * 0.72, 9, S * 0.28);
    else {
      g.beginPath();
      g.moveTo(0, S * 0.75);
      g.quadraticCurveTo(S * 0.3, S * 0.6, S * 0.55, S * 0.78);
      g.quadraticCurveTo(S * 0.8, S * 0.95, S, S * 0.72);
      g.lineTo(S, S);
      g.lineTo(0, S);
      g.fill();
    }
    g.fillStyle = ink;
    g.textAlign = 'center';
    let f = 40;
    do g.font = `italic 900 ${f--}px Georgia, serif`;
    while (g.measureText(name).width > S - 14);
    g.fillText(name, S / 2, S * 0.5);
    g.font = '600 13px Helvetica, Arial, sans-serif';
    g.fillText(sub, S / 2, S * 0.64);
    g.restore();
  });
  PLAIN.forEach((p, k) => {
    const [x, y] = cell(16 + k);
    g.fillStyle = p;
    g.fillRect(x * S, y * S, S, S);
    if (k < 2)
      for (let i = 0; i < 260; i++) {
        g.fillStyle = `rgba(${i % 2 ? '70,45,20' : '230,200,150'},${0.03 + Math.random() * 0.08})`;
        g.fillRect(x * S + Math.random() * (S - 40), y * S + Math.random() * (S - 2), 40, 1 + Math.random() * 2);
      }
    if (p === '#c7a869') for (let i = 0; i < 30; i++) ((g.fillStyle = 'rgba(120,75,25,.07)'), g.fillRect(x * S + i * 4.3, y * S, 1.4, S));
  });
  // a banknote that is plainly a prop: a green rectangle with a big 1
  const [bx, by] = cell(8);
  g.fillStyle = '#b4cda4';
  g.fillRect(bx * S, by * S, S, S);
  g.strokeStyle = '#5b7a5c';
  g.lineWidth = 6;
  g.strokeRect(bx * S + 7, by * S + 7, S - 14, S - 14);
  g.fillStyle = '#5b7a5c';
  g.beginPath();
  g.ellipse(bx * S + S / 2, by * S + S / 2, 24, 34, 0, 0, 7);
  g.fill();
  g.font = '700 26px Georgia, serif';
  for (const [u, v] of [[22, 36], [S - 22, 36], [22, S - 16], [S - 22, S - 16]]) g.fillText('1', bx * S + u, by * S + v);
  // straw weave and accordion bellows
  const [wx, wy] = cell(9);
  g.fillStyle = '#dcc792';
  g.fillRect(wx * S, wy * S, S, S);
  for (let i = 0; i < 32; i++)
    for (let j = 0; j < 32; j++) {
      g.fillStyle = (i + j) % 2 ? 'rgba(140,105,50,.28)' : 'rgba(255,245,210,.3)';
      g.fillRect(wx * S + i * 4, wy * S + j * 4, 4, 3);
    }
  const [ax, ay] = cell(10);
  for (let i = 0; i < 12; i++) {
    g.fillStyle = i % 2 ? '#7a1620' : '#2c0a0e';
    g.fillRect(ax * S + (i * S) / 12, ay * S, S / 12 + 1, S);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.72, side: THREE.DoubleSide, envMapIntensity: 0.5 });
  geo = {};
}
// squash a geometry's uv into one cell. Faces keep their own mapping, so a box shows the whole wrapper on every side
const M4 = new THREE.Matrix4(),
  E = new THREE.Euler(),
  QQ = new THREE.Quaternion(),
  ONE = new THREE.Vector3(1, 1, 1);
function put(g, i, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const u = g.attributes.uv,
    [cx, cy] = cell(i);
  for (let k = 0; k < u.count; k++) u.setXY(k, (cx + 0.02 + 0.96 * u.getX(k)) / N, 1 - (cy + 1 - 0.02 - 0.96 * u.getY(k)) / N);
  g.applyMatrix4(M4.compose(new THREE.Vector3(x, y, z), QQ.setFromEuler(E.set(rx, ry, rz)), ONE));
  return g.index ? g.toNonIndexed() : g;
}
const P = (k) => 16 + COL[k],
  box = (w, h, d, i, ...a) => put(new THREE.BoxGeometry(w, h, d), i, ...a),
  cyl = (r0, r1, h, n, i, ...a) => put(new THREE.CylinderGeometry(r0, r1, h, n), i, ...a),
  tube = (pts, r, i, n = 10, k = 5) =>
    put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, k), i);
// a sweet: tall ones have the wrapper turned on its side, as chocolate bars do
const sweet = (k, ...a) => {
  const g = new THREE.BoxGeometry(...SIZE[k]),
    u = g.attributes.uv;
  if (SIZE[k][1] > SIZE[k][0] * 1.7) for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i), 1 - u.getX(i));
  return put(g, k, ...a);
};
const jig = (a) => (Math.random() - 0.5) * a;
// size of one sweet standing in the box: chocolate bars, then gum, wafers, peanuts
const SIZE = [
  [0.045, 0.135, 0.012],
  [0.05, 0.13, 0.014],
  [0.026, 0.08, 0.014],
  [0.026, 0.08, 0.014],
  [0.06, 0.1, 0.022],
  [0.055, 0.1, 0.018],
];
const MAKE = {
  // an open carton of sweets, the front row standing up so the wrappers show, held at the waist or hung from the neck
  tray: () => carton(true),
  carton: () => carton(false),
  churrobox: () => {
    const a = shell(0.38, 0.12, 0.26);
    for (let i = 0; i < 26; i++) a.push(cyl(0.012, 0.012, 0.25, 6, P('churro'), jig(0.3), 0.13, jig(0.17), jig(0.35), 0, jig(0.35)));
    a.push(box(0.35, 0.09, 0.004, P('paper'), 0, 0.1, 0.112, 0.2), box(0.35, 0.09, 0.004, P('paper'), 0, 0.1, -0.112, -0.2)); // greaseproof paper
    return a;
  },
  cooler: () => [
    box(0.36, 0.24, 0.24, P('blue'), 0, 0.12, 0),
    box(0.375, 0.04, 0.255, P('paper'), 0, 0.255, 0),
    tube([[-0.16, 0.26, 0], [-0.13, 0.4, 0], [0.13, 0.4, 0], [0.16, 0.26, 0]], 0.009, P('paper')),
  ],
  sweet0: () => [sweet(0)],
  sweet1: () => [sweet(1)],
  sweet2: () => [sweet(2)],
  sweet3: () => [sweet(3)],
  sweet4: () => [sweet(4)],
  sweet5: () => [sweet(5)],
  churro: () => [cyl(0.0125, 0.0125, 0.2, 7, P('churro')), box(0.05, 0.1, 0.032, P('paper'), 0, -0.06, 0)],
  bottle: () => [cyl(0.031, 0.031, 0.13, 12, P('bill')), cyl(0.013, 0.031, 0.035, 12, P('bill'), 0, 0.082, 0), cyl(0.014, 0.014, 0.018, 10, P('blue'), 0, 0.107, 0), cyl(0.0318, 0.0318, 0.045, 12, P('blue'), 0, 0.005, 0)],
  bill: () => [put(new THREE.PlaneGeometry(0.15, 0.064, 6, 1).translate(0, 0, 0), 8)].map((g) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, 0.012 * Math.cos(p.getX(i) * 26));
    g.computeVertexNormals();
    return g;
  }),
  // a takeaway coffee cup, rinsed out, with a couple of notes in it
  cup: () => [
    put(new THREE.CylinderGeometry(0.042, 0.03, 0.11, 16, 1, true), P('paper')),
    put(new THREE.CylinderGeometry(0.0425, 0.0365, 0.05, 16, 1, true), P('blue'), 0, 0.004, 0),
    cyl(0.031, 0.031, 0.004, 12, P('ivory'), 0, -0.05, 0),
    box(0.05, 0.07, 0.003, 8, 0.004, 0.035, 0.006, 0.2, 0.5, 0.25),
  ],
  strawhat: () => hat('straw'),
  cap: () => [
    put(new THREE.SphereGeometry(0.108, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.95, 1.14), P('black')),
    put(new THREE.CylinderGeometry(0.1, 0.1, 0.008, 14, 1, false, -Math.PI / 2, Math.PI).scale(0.85, 1, 1.1), P('maroon'), 0, 0.006, 0.075, 0.12),
  ],
  braid: () => {
    const a = [];
    for (let i = 0; i < 11; i++) {
      const r = 0.027 - i * 0.0011;
      for (const s of [-1, 1])
        a.push(put(new THREE.SphereGeometry(r, 7, 5).scale(0.85, 1.25, 0.8), P('black'), s * r * 0.45, -i * 0.034, -0.012 * Math.sin(i * 0.3), 0, 0, s * 0.5));
    }
    a.push(cyl(0.012, 0.012, 0.018, 7, P('maroon'), 0, -0.37, 0), cyl(0.01, 0.002, 0.05, 6, P('black'), 0, -0.4, 0));
    return a;
  },
  backpack: () => {
    const g = new THREE.BoxGeometry(0.27, 0.36, 0.13, 6, 8, 4),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / 0.135,
        y = p.getY(i) / 0.18,
        z = p.getZ(i) / 0.065,
        k = 1 - 0.1 * (x * x + y * y) * (Math.abs(z) > 0.9) - 0.13 * (y > 0) * y * y * Math.abs(z > 0 ? 0 : z);
      p.setXYZ(i, p.getX(i) * (1 - 0.1 * y * y), p.getY(i), p.getZ(i) * k * (1 - 0.25 * x * x));
    }
    g.computeVertexNormals();
    return [
      put(g, P('navy')),
      box(0.19, 0.14, 0.04, P('black'), 0, -0.07, -0.068),
      ...[-1, 1].map((s) => tube([[s * 0.09, 0.17, 0.06], [s * 0.115, 0.22, 0.16], [s * 0.13, 0.08, 0.255], [s * 0.15, -0.1, 0.17], [s * 0.12, -0.16, 0.06]], 0.013, P('black'), 14)),
    ];
  },
  // a nylon-string guitar, lying in the body's x axis with the neck toward the player's left hand
  guitar: () => {
    const s = new THREE.Shape();
    s.moveTo(-0.24, 0);
    s.bezierCurveTo(-0.24, 0.14, -0.13, 0.2, -0.02, 0.15);
    s.bezierCurveTo(0.04, 0.12, 0.06, 0.115, 0.1, 0.13);
    s.bezierCurveTo(0.19, 0.155, 0.24, 0.09, 0.24, 0);
    s.bezierCurveTo(0.24, -0.09, 0.19, -0.155, 0.1, -0.13);
    s.bezierCurveTo(0.06, -0.115, 0.04, -0.12, -0.02, -0.15);
    s.bezierCurveTo(-0.13, -0.2, -0.24, -0.14, -0.24, 0);
    const flat = (i, z) => {
        const g = new THREE.ShapeGeometry(s, 10),
          u = g.attributes.uv,
          p = g.attributes.position;
        for (let k = 0; k < u.count; k++) u.setXY(k, p.getX(k) * 1.9 + 0.5, p.getY(k) * 2 + 0.5);
        return put(g, i, 0, 0, z);
      },
      side = new THREE.ExtrudeGeometry(s, { depth: 0.088, bevelEnabled: false, curveSegments: 10 });
    side.attributes.uv.array.fill(0.5);
    return [
      put(side, P('wood')),
      flat(P('spruce'), 0.0895),
      put(new THREE.CircleGeometry(0.043, 20), P('black'), 0.06, 0, 0.0905),
      box(0.012, 0.09, 0.012, P('neck'), -0.11, 0, 0.094),
      box(0.42, 0.054, 0.02, P('neck'), 0.42, 0, 0.09),
      box(0.12, 0.07, 0.016, P('wood'), 0.68, 0, 0.082, 0, 0.18),
      ...[-2, -1, 0, 1, 2].map((k) => box(0.74, 0.0014, 0.0014, P('ivory'), 0.26, k * 0.008, 0.102)),
      ...[-1, 1].flatMap((k) => [0, 1, 2].map((j) => cyl(0.006, 0.006, 0.026, 6, P('ivory'), 0.645 + j * 0.032, k * 0.045, 0.08))),
    ];
  },
  boxL: () => [box(0.13, 0.31, 0.17, P('maroon')), box(0.012, 0.3, 0.16, P('ivory'), 0.07, 0, 0), ...Array.from({ length: 12 }, (_, i) => cyl(0.0075, 0.0075, 0.012, 6, P('ivory'), 0.02 - (i % 2) * 0.028, -0.12 + Math.floor(i / 2) * 0.048, 0.09, Math.PI / 2))],
  boxR: () => [
    box(0.13, 0.31, 0.17, P('maroon')),
    box(0.012, 0.3, 0.16, P('ivory'), -0.07, 0, 0),
    ...Array.from({ length: 22 }, (_, i) => cyl(0.0085, 0.0085, 0.012, 6, P('ivory'), -0.025 + (i % 2) * 0.03, -0.13 + Math.floor(i / 2) * 0.026, 0.09, Math.PI / 2)),
    box(0.1, 0.05, 0.004, P('steel'), 0, 0, -0.087),
  ],
  bellows: () => [box(1, 0.29, 0.15, 10)],
  speaker: () => [
    box(0.2, 0.34, 0.18, P('black'), 0, 0.17, 0),
    put(new THREE.CircleGeometry(0.075, 20), P('steel'), 0, 0.12, 0.091),
    put(new THREE.CircleGeometry(0.06, 20), P('black'), 0, 0.12, 0.092),
    put(new THREE.CircleGeometry(0.035, 16), P('steel'), 0, 0.26, 0.091),
    tube([[-0.07, 0.34, 0], [-0.06, 0.39, 0], [0.06, 0.39, 0], [0.07, 0.34, 0]], 0.008, P('steel')),
  ],
};
function hat(i) {
  // a palm-leaf hat: wide brim, turned up at the sides, creased crown
  const b = new THREE.CylinderGeometry(0.19, 0.19, 0.006, 28, 3),
    c = new THREE.CylinderGeometry(0.082, 0.1, 0.115, 20, 3),
    up = (g, f) => {
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) f(p, k, p.getX(k), p.getY(k), p.getZ(k));
      g.computeVertexNormals();
    };
  up(b, (p, k, x, y) => p.setY(k, y + 1.7 * x * x - 0.3 * p.getZ(k) ** 2));
  up(c, (p, k, x, y, z) => p.setXYZ(k, x, y - (y > 0.05 ? 0.03 * Math.max(0, 1 - Math.abs(x) / 0.03) : 0), z * 1.16));
  return [put(b, 9), put(c, 9, 0, 0.055, 0), put(new THREE.CylinderGeometry(0.1005, 0.1025, 0.022, 20, 1, true).scale(1, 1, 1.16), P('neck'), 0, 0.016, 0)];
}
function shell(w, h, d) {
  const t = 0.005;
  return [
    box(w, t, d, P('cardIn'), 0, 0, 0),
    box(w, h, t, P('card'), 0, h / 2, d / 2),
    box(w, h, t, P('card'), 0, h / 2, -d / 2),
    box(t, h, d, P('card'), w / 2, h / 2, 0),
    box(t, h, d, P('card'), -w / 2, h / 2, 0),
  ];
}
function carton(strap) {
  const w = 0.42,
    d = 0.25,
    a = shell(w, 0.075, d);
  // columns by kind, each a little stack leaning back
  const cols = [0, 2, 1, 4, 3, 5, 0];
  let x = -w / 2 + 0.034;
  for (const k of cols) {
    const [sw, sh] = SIZE[k];
    if (x + sw / 2 > w / 2 - 0.008) break;
    x += sw / 2;
    for (let r = 0; r < 6; r++) {
      if (Math.random() < 0.12) continue; // some sold already
      const z = d / 2 - 0.03 - r * 0.037;
      a.push(sweet(k, x + jig(0.004), sh / 2 + 0.004 + r * 0.004, z, -0.3 + jig(0.08), jig(0.06), jig(0.05)));
    }
    x += sw / 2 + 0.007;
  }
  if (strap)
    for (const s of [-1, 1])
      a.push(tube([[(s * w) / 2, 0.05, -0.05], [s * 0.17, 0.26, -0.13], [s * 0.1, 0.435, -0.24], [s * 0.075, 0.47, -0.33]], 0.008, P('blue'), 12, 4));
  return a;
}
// a mesh of the named thing. Geometry is made once and shared by every copy
export function thing(n) {
  shop();
  geo[n] ||= mergeGeometries(MAKE[n]().map((g) => (g.index ? g.toNonIndexed() : g)));
  const m = new THREE.Mesh(geo[n], mat);
  m.castShadow = !['bill', 'cup', 'braid', 'cap'].includes(n);
  m.receiveShadow = true;
  m.name = n;
  return m;
}
