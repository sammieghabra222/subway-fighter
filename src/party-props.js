// What visitors carry: a backpack worn on the front, a cap, a souvenir shirt, a camera round the neck, a paper map, a phone.
// Worn things hang off a bone; held things float at the hands. All share one material for plain colours.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  pick = (a) => a[(Math.random() * a.length) | 0];
const CAPS = ['male_adult_02', 'male_adult_03', 'male_adult_07', 'male_adult_09', 'male_adult_12', 'male_adult_16', 'business_male_04'],
  TEES = ['female_adult_08', 'male_adult_09', 'male_adult_16'];

export function gear(g) {
  g.all.forEach((m, i) => {
    const n = m.cast[0],
      r = Math.random();
    m.gear = {
      pack: r < 0.42 ? pick(['#2f4a63', '#7a2f35', '#3d4a35', '#33343a', '#b07a2c']) : null,
      cam: r > 0.72,
      cap: CAPS.includes(n) && Math.random() < 0.5 ? pick(['#1e2c4a', '#7d2530', '#e6e2d6', '#26282c']) : null,
      print: TEES.includes(n) && Math.random() < 0.8,
      map: i === 0 && Math.random() < 0.55,
      phone: i > 0 && Math.random() < 0.7,
    };
    if (m.gear.print) m.gear.pack = null; // no point hiding it
  });
}

// ---- geometry, in the space the bodies were modelled in, turned so that x = their left, y = up, z = forward
let plain, tee, badge, paper, glass;
const col = (g, c) => {
    const k = new THREE.Color(c),
      n = g.attributes.position.count,
      a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) k.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g.index ? g.toNonIndexed() : g;
  },
  join = (l) => {
    for (const g of l) g.deleteAttribute('uv1');
    return mergeGeometries(l);
  },
  tube = (pts, r, c, seg = 14) => {
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), seg, r, 5);
    return col(g, c);
  };
const cached = {},
  once = (k, f) => (cached[k] ||= f());
const pack = (c) =>
  once('pack' + c, () => {
    const dark = new THREE.Color(c).multiplyScalar(0.55),
      l = [
        col(new RoundedBoxGeometry(0.28, 0.38, 0.13, 2, 0.045).translate(0, -0.06, 0.075), c),
        col(new RoundedBoxGeometry(0.22, 0.17, 0.05, 2, 0.02).translate(0, -0.13, 0.15), new THREE.Color(c).multiplyScalar(0.86)),
        col(new THREE.BoxGeometry(0.19, 0.006, 0.006).translate(0, -0.05, 0.176), '#b9b9b4'),
        tube([[-0.04, 0.12, 0.09], [-0.03, 0.155, 0.09], [0.03, 0.155, 0.09], [0.04, 0.12, 0.09]], 0.007, dark, 8),
      ];
    for (const s of [-1, 1]) l.push(col(strap([[s * 0.09, 0.06, 0.03], [s * 0.115, 0.15, 0.0], [s * 0.13, 0.205, -0.07], [s * 0.135, 0.19, -0.14], [s * 0.13, 0.08, -0.2]], 0.05), dark));
    return join(l);
  });
function strap(pts, w) {
  // a flat band over the shoulder
  const c = new THREE.CatmullRomCurve3(pts.map((p) => V(...p))),
    P = [],
    I = [],
    n = 12;
  for (let i = 0; i <= n; i++) {
    const p = c.getPoint(i / n);
    P.push(p.x - w / 2, p.y, p.z, p.x + w / 2, p.y, p.z);
    if (i < n) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((P.length / 3) * 2), 2));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}
const camera = () =>
  once('cam', () =>
    join([
      col(new RoundedBoxGeometry(0.125, 0.082, 0.05, 1, 0.012).translate(0, -0.12, 0.035), '#1d1e20'),
      col(new THREE.BoxGeometry(0.045, 0.022, 0.035).translate(0, -0.07, 0.033), '#28292c'),
      col(new THREE.CylinderGeometry(0.031, 0.034, 0.055, 14).rotateX(Math.PI / 2).translate(0, -0.125, 0.085), '#141517'),
      col(new THREE.CylinderGeometry(0.025, 0.025, 0.004, 14).rotateX(Math.PI / 2).translate(0, -0.125, 0.113), '#3c4c66'),
      tube([[-0.06, -0.09, 0.03], [-0.075, 0.05, 0.02], [-0.075, 0.16, -0.05], [0, 0.2, -0.15], [0.075, 0.16, -0.05], [0.075, 0.05, 0.02], [0.06, -0.09, 0.03]], 0.0055, '#26272a', 26),
    ]),
  );
// a baseball cap for a head of unit size: x and z reach 1 at the band
const cap = (c) =>
  once('cap' + c, () => {
    const dome = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      brim = new THREE.CircleGeometry(1, 16, 0, Math.PI),
      p = brim.attributes.position;
    // the brim: half an oval in front, bent down at the sides
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i);
      p.setXYZ(i, x * 0.86, 0.07 - 0.16 * x * x - 0.1 * y, 0.62 + y * 1.0);
    }
    brim.computeVertexNormals();
    const under = brim.clone();
    under.translate(0, -0.03, 0);
    const d = new THREE.Color(c).multiplyScalar(0.7);
    return join([col(dome, c), col(brim, d), col(under, d), col(new THREE.SphereGeometry(0.07, 6, 4).translate(0, 1, 0), d)]);
  });

function mats() {
  plain ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide, envMapIntensity: 0.5 });
}
const canvas = (w, h, f) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  f(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};
function pigeon(g, x, y, s) {
  // the city bird, in sunglasses
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.fillStyle = '#59626f';
  g.beginPath();
  g.ellipse(0, 0, 34, 21, 0.25, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(24, 2);
  g.lineTo(60, 22);
  g.lineTo(52, 30);
  g.lineTo(16, 16);
  g.fill();
  g.fillStyle = '#3f7f6e';
  g.beginPath();
  g.ellipse(-25, -16, 12, 18, -0.3, 0, 7);
  g.fill();
  g.fillStyle = '#59626f';
  g.beginPath();
  g.arc(-29, -33, 13, 0, 7);
  g.fill();
  g.fillStyle = '#e0a03c';
  g.beginPath();
  g.moveTo(-40, -34);
  g.lineTo(-55, -29);
  g.lineTo(-40, -26);
  g.fill();
  g.fillStyle = '#111';
  g.fillRect(-42, -40, 25, 9);
  g.strokeStyle = '#d8622f';
  g.lineWidth = 4;
  for (const k of [-6, 7]) {
    g.beginPath();
    g.moveTo(k, 18);
    g.lineTo(k, 36);
    g.lineTo(k - 9, 38);
    g.moveTo(k, 36);
    g.lineTo(k + 6, 40);
    g.stroke();
  }
  g.restore();
}
function shirtMat() {
  return (tee ||= new THREE.MeshStandardMaterial({
    transparent: true,
    roughness: 0.85,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    depthWrite: false,
    map: canvas(256, 256, (g) => {
      // a pale panel, so that it reads on a dark shirt too
      g.fillStyle = '#ece4d0';
      g.beginPath();
      g.roundRect(4, 4, 248, 248, 26);
      g.fill();
      g.textAlign = 'center';
      g.fillStyle = '#1b2230';
      g.font = '900 50px Helvetica, Arial, sans-serif';
      g.fillText('NEW', 82, 62);
      g.fillText('YORK', 170, 226);
      pigeon(g, 138, 128, 1.45);
      g.font = '700 17px Helvetica, Arial, sans-serif';
      g.fillText('MOVE', 200, 42);
      g.fillText('OVER', 200, 61);
    }),
  }));
}
function badgeMat() {
  return (badge ||= new THREE.MeshStandardMaterial({
    transparent: true,
    roughness: 0.8,
    map: canvas(128, 64, (g) => {
      g.textAlign = 'center';
      g.font = '900 50px Georgia, serif';
      g.lineWidth = 8;
      g.strokeStyle = '#1c1c1e';
      g.strokeText('NYC', 64, 49);
      g.fillStyle = '#f2ead8';
      g.fillText('NYC', 64, 49);
    }),
  }));
}
function paperMat() {
  return (paper ||= new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide,
    roughness: 0.75,
    map: canvas(512, 384, (g) => {
      // a street and train map of nowhere exact: an island, two rivers, a park and some lines
      g.fillStyle = '#b9d6e2';
      g.fillRect(0, 0, 512, 384);
      g.fillStyle = '#f1ebdb';
      g.beginPath();
      g.moveTo(150, 0);
      g.lineTo(262, 0);
      g.lineTo(276, 150);
      g.lineTo(240, 300);
      g.lineTo(205, 350);
      g.lineTo(168, 290);
      g.lineTo(140, 120);
      g.fill();
      g.beginPath();
      g.moveTo(330, 0);
      g.lineTo(512, 0);
      g.lineTo(512, 384);
      g.lineTo(250, 384);
      g.lineTo(300, 300);
      g.lineTo(310, 120);
      g.fill();
      g.fillRect(0, 0, 92, 384);
      g.fillStyle = '#a9cf98';
      g.fillRect(186, 44, 38, 84);
      g.strokeStyle = '#d5cbb4';
      g.lineWidth = 1;
      for (let i = 0; i < 40; i++) {
        g.beginPath();
        g.moveTo(148 + i * 0.6, i * 8);
        g.lineTo(268 - i * 0.5, i * 8);
        g.stroke();
      }
      g.lineWidth = 6;
      g.lineJoin = 'round';
      [
        ['#d13b32', [170, 0, 176, 140, 190, 260, 206, 344]],
        ['#2f7d43', [250, 0, 246, 150, 222, 290, 300, 330, 420, 384]],
        ['#2b55a0', [180, 0, 182, 130, 200, 250, 330, 280, 512, 330]],
        ['#e0752a', [212, 140, 222, 230, 330, 190, 512, 150]],
        ['#e2b92f', [196, 384, 210, 300, 232, 170, 340, 90, 512, 40]],
        ['#8a4e9e', [176, 160, 250, 152, 380, 120, 512, 96]],
      ].forEach(([c, p]) => {
        g.strokeStyle = c;
        g.beginPath();
        g.moveTo(p[0], p[1]);
        for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
        g.stroke();
        g.fillStyle = '#fff';
        for (let i = 2; i < p.length; i += 2) g.fillRect(p[i] - 3, p[i + 1] - 3, 6, 6);
      });
      g.fillStyle = '#23324a';
      g.fillRect(0, 0, 92, 60);
      g.fillStyle = '#fff';
      g.font = '700 17px Helvetica, Arial, sans-serif';
      g.fillText('Visitor', 12, 26);
      g.fillText('map', 12, 46);
      // creases
      g.fillStyle = '#00000018';
      for (const x of [127, 255, 383]) g.fillRect(x, 0, 3, 384);
      g.fillRect(0, 191, 512, 3);
    }),
  }));
}
const sheet = () =>
  once('sheet', () => {
    const g = new THREE.PlaneGeometry(0.44, 0.31, 4, 1),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, (i % 5) % 2 ? 0.022 : 0);
    g.computeVertexNormals();
    return g;
  });
function phoneMat() {
  return (glass ||= [
    new THREE.MeshStandardMaterial({ color: '#17181b', roughness: 0.35 }),
    new THREE.MeshBasicMaterial({
      map: canvas(64, 128, (g) => {
        g.fillStyle = '#e9ede6';
        g.fillRect(0, 0, 64, 128);
        g.fillStyle = '#a8d5a0';
        g.fillRect(30, 20, 20, 34);
        g.strokeStyle = '#3f78d8';
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(14, 112);
        g.lineTo(20, 70);
        g.lineTo(44, 62);
        g.lineTo(48, 16);
        g.stroke();
        g.fillStyle = '#d8402f';
        g.beginPath();
        g.arc(48, 16, 6, 0, 7);
        g.fill();
      }),
    }),
  ]);
}
const phoneGeo = () => once('phone', () => new THREE.BoxGeometry(0.074, 0.15, 0.009)); // face 4 is the screen

// ---- where the surface of each body is, worked out once per character
const fits = {};
function fit(p) {
  if (fits[p.name]) return fits[p.name];
  const parts = {};
  let sk;
  for (const m of p.lv[0]) {
    parts[m.material.name] = m;
    sk ||= m.skeleton;
  }
  const at = (n) => {
      const i = sk.bones.findIndex((b) => b.name === n);
      return V().setFromMatrixPosition(new THREE.Matrix4().copy(sk.boneInverses[i]).invert());
    },
    body = parts.body,
    toG = new THREE.Matrix4().copy(body.bindMatrix).invert(),
    hip = at('Bip01_Pelvis').applyMatrix4(toG),
    head = at('Bip01_Head').applyMatrix4(toG),
    chest = at('Bip01_Spine2').applyMatrix4(toG),
    toe = at('Bip01_L_Toe0').applyMatrix4(toG),
    foot = at('Bip01_L_Foot').applyMatrix4(toG),
    up = head.clone().sub(hip).normalize();
  // snap the axes: these bodies stand square to the grid
  const snap = (v) => {
      const a = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)],
        k = a.indexOf(Math.max(...a));
      return V().setComponent(k, Math.sign(v.getComponent(k)));
    },
    Y = snap(up),
    f = toe.sub(foot);
  f.addScaledVector(Y, -f.dot(Y));
  const Z = snap(f),
    X = V().crossVectors(Y, Z);
  const scan = (mesh, ok) => {
    const a = mesh.geometry.attributes.position,
      v = V(),
      q = V(),
      b = new THREE.Box3();
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i);
      q.set(v.dot(X), v.dot(Y), v.dot(Z));
      if (ok(q)) b.expandByPoint(q);
    }
    return b;
  };
  const cy = chest.dot(Y),
    cx = chest.dot(X),
    front = scan(body, (q) => Math.abs(q.x - cx) < 0.1 && q.y > cy - 0.12 && q.y < cy + 0.1),
    hb = scan(parts.head, () => true),
    band = scan(parts.head, (q) => q.y > hb.max.y - 0.12 && q.y < hb.max.y - 0.075),
    basis = new THREE.Matrix4().makeBasis(X, Y, Z);
  return (fits[p.name] = { basis, X, Y, Z, cx, cy, front, hb, band, body, bind: body.bindMatrix });
}
function hang(p, F, bone, geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, tilt = 0) {
  const m = new THREE.Mesh(geo, mat),
    b = p.bn[bone],
    sk = F.body.skeleton,
    inv = sk.boneInverses[sk.bones.findIndex((o) => o.name === bone)];
  m.matrixAutoUpdate = false;
  m.matrix
    .copy(inv)
    .multiply(F.bind)
    .multiply(F.basis)
    .multiply(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), tilt), V(sx, sy, sz)));
  m.receiveShadow = true;
  b.add(m);
  return m;
}
function shirt(p, F) {
  // a print that follows the cloth: the triangles of the chest again, a few millimetres out, with their own texture
  const src = F.body.geometry,
    a = src.attributes,
    cut = once('shirt' + p.name, () => {
      const map = new Map(),
        ix = src.index.array,
        v = V(),
        n = V(),
        I = [],
        keep = [],
        w = 0.125,
        y0 = F.cy - 0.17;
      const ok = (i) => {
        v.fromBufferAttribute(a.position, i);
        n.fromBufferAttribute(a.normal, i);
        return Math.abs(v.dot(F.X) - F.cx) < w * 1.25 && v.dot(F.Y) > y0 - 0.03 && v.dot(F.Y) < y0 + 2 * w + 0.03 && n.dot(F.Z) > 0.15;
      };
      for (let i = 0; i < ix.length; i += 3) {
        if (!ok(ix[i]) && !ok(ix[i + 1]) && !ok(ix[i + 2])) continue; // big triangles: one corner inside is enough
        if (n.fromBufferAttribute(a.normal, ix[i]).dot(F.Z) < 0 || n.fromBufferAttribute(a.normal, ix[i + 1]).dot(F.Z) < 0 || n.fromBufferAttribute(a.normal, ix[i + 2]).dot(F.Z) < 0) continue;
        for (let j = 0; j < 3; j++) {
          const k = ix[i + j];
          if (!map.has(k)) {
            map.set(k, keep.length);
            keep.push(k);
          }
          I.push(map.get(k));
        }
      }
      const g = new THREE.BufferGeometry(),
        P = [],
        N = [],
        U = [],
        S = [],
        W = [];
      for (const k of keep) {
        v.fromBufferAttribute(a.position, k);
        n.fromBufferAttribute(a.normal, k);
        U.push(0.5 + (v.dot(F.X) - F.cx) / (2 * w), (v.dot(F.Y) - y0) / (2 * w));
        N.push(n.x, n.y, n.z);
        v.addScaledVector(n, 0.004);
        P.push(v.x, v.y, v.z);
        for (let j = 0; j < 4; j++) {
          S.push(a.skinIndex.getComponent(k, j));
          W.push(a.skinWeight.getComponent(k, j));
        }
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(S, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(W, 4));
      g.setIndex(I);
      return g;
    }),
    b = p.lv[0].find((m) => m.material.name === 'body'),
    m = new THREE.SkinnedMesh(cut, shirtMat());
  m.bind(b.skeleton, b.bindMatrix);
  m.position.copy(b.position);
  m.quaternion.copy(b.quaternion);
  m.scale.copy(b.scale);
  m.frustumCulled = false;
  b.parent.add(m);
  return m;
}
function wear(m) {
  const { p, gear: G } = m,
    F = fit(p),
    out = [];
  mats();
  if (G.pack) out.push(hang(p, F, 'Bip01_Spine2', pack(G.pack), plain, F.cx, F.cy, F.front.max.z - 0.02));
  else if (G.cam) out.push(hang(p, F, 'Bip01_Spine2', camera(), plain, F.cx, F.cy + 0.01, F.front.max.z - 0.012));
  if (G.cap) {
    const b = F.band,
      x = (b.min.x + b.max.x) / 2,
      z = (b.min.z + b.max.z) / 2,
      w = (b.max.x - b.min.x) / 2 + 0.008,
      d = (b.max.z - b.min.z) / 2 + 0.01,
      y = F.hb.max.y - 0.088;
    out.push(hang(p, F, 'Bip01_Head', cap(G.cap), plain, x, y, z, w, 0.1, d, -0.1));
    out.push(hang(p, F, 'Bip01_Head', once('badge', () => new THREE.PlaneGeometry(0.085, 0.042)), badgeMat(), x, y + 0.05, z + d * 0.93, 1, 1, 1, -0.5));
  }
  if (G.print) out.push(shirt(p, F));
  return out;
}

const q = new THREE.Quaternion(),
  ax = V(0, 0, 1),
  e = new THREE.Euler(0, 0, 0, 'YXZ');
function grip(p, s) {
  for (let f = 0; f < 5; f++)
    for (const j of ['', '1', '2']) {
      const x = p.bn[`Bip01_${s}_Finger${f}${j}`];
      if (!x) continue;
      x.userData.q ||= x.quaternion.clone();
      x.quaternion.copy(x.userData.q).multiply(q.setFromAxisAngle(ax, f ? 0.75 : 0.35));
    }
  p.b[s + 'hand'].updateWorldMatrix(false, true);
}
// each frame: dress whoever has come aboard, move what they hold, and hide it all when it is too far away to matter
export function held(groups, scene, T) {
  for (const g of groups) {
    if (g.kind !== 'tourist') continue;
    for (const m of g.all) {
      const p = m.p;
      if (!p?.lv || p.gone) continue;
      m.kit ||= wear(m);
      const near = p.seen !== false && T.dist(p) < 9;
      for (const o of m.kit) {
        if (o !== m.item) o.visible = near;
        if (o.isSkinnedMesh && near) o.bindMatrixInverse.copy(o.matrixWorld).invert(); // crowd.js does this for the body
      }
      const on = near && m.arm > 0.35 && (m.act === 'phone' || m.act === 'photo');
      if (!on) {
        if (m.item) m.item.visible = false;
        continue;
      }
      const map = m.act === 'phone' && m.gear.map,
        k = map ? 'map' : 'phone';
      if (m.itemK !== k) {
        m.item?.removeFromParent();
        m.kit = m.kit.filter((o) => o !== m.item);
        m.itemK = k;
        const f = phoneMat();
        m.item = map ? new THREE.Mesh(sheet(), paperMat()) : new THREE.Mesh(phoneGeo(), [f[0], f[0], f[0], f[0], f[1], f[0]]);
        scene.add(m.item);
        m.kit.push(m.item);
      }
      const o = m.item,
        yaw = m.face;
      o.visible = true;
      // between the hands, or in the palm just above the wrist; the printed side toward their face
      if (map) o.position.setFromMatrixPosition(p.b.Lhand.matrixWorld).add(a.setFromMatrixPosition(p.b.Rhand.matrixWorld)).multiplyScalar(0.5);
      else o.position.setFromMatrixPosition(p.b[m.side + 'hand'].matrixWorld);
      const up = map ? 0.1 : 0.12,
        f = map ? 0.05 : 0.045;
      o.position.x += Math.sin(yaw) * f;
      o.position.z += Math.cos(yaw) * f;
      o.position.y += up;
      o.rotation.copy(e.set(m.act === 'photo' ? 0 : -0.75, yaw + Math.PI, 0));
      grip(p, m.side);
      if (map) grip(p, m.side === 'L' ? 'R' : 'L');
    }
  }
}
const a = V();
