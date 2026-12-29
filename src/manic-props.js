import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
// What the ranting riders bring with them: sacks, carrier bags, a dead suitcase, a cardboard sign, a shopping cart, a cup.
// Everything is a few hundred triangles with colours in the vertices, built once and shared.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const hash = (x, y, z) => {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
};
function tint(g, col, dirt = 0.35, y0 = 0, y1 = 0.5) {
  // grime: blotches, and darker toward the floor
  const p = g.attributes.position,
    c = new THREE.Color(col),
    a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      n = 0.5 + 0.25 * Math.sin(x * 23 + z * 17) + 0.25 * Math.sin(y * 31 + x * 11),
      k = 1 - dirt * n - dirt * 0.6 * Math.max(0, 1 - (y - y0) / (y1 - y0)) - 0.08 * hash(x, y, z);
    a.set([c.r * k, c.g * k * 0.985, c.b * k * 0.95], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  return g.index ? g.toNonIndexed() : g;
}
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) =>
  g.applyMatrix4(
    new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1)),
  );
// a stuffed bag: lumps, a flat bottom, a gathered neck
function sack(r, h, col, seed, dirt, fine = 6) {
  const ball = new THREE.IcosahedronGeometry(1, fine).deleteAttribute('uv').deleteAttribute('normal'),
    g = mergeVertices(ball),
    p = g.attributes.position,
    v = V();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const l =
      1 +
      0.13 * Math.sin(v.x * 4 + seed) * Math.sin(v.y * 5 + seed * 2) +
      0.09 * Math.sin(v.z * 7 + v.x * 5 + seed * 3) +
      0.045 * Math.sin(v.y * 15 + v.z * 13 + seed) +
      // creases: pulled tight toward the knot, crumpled everywhere else
      0.05 * Math.max(0, v.y + 0.25) * Math.abs(Math.sin(Math.atan2(v.x, v.z) * 7 + seed + v.y * 2)) -
      0.06 * Math.abs(Math.sin(v.x * 9 + v.y * 7 + seed)) * Math.abs(Math.sin(v.z * 8 - v.y * 6 + seed * 2)) +
      0.03 * hash(Math.round(v.x * 90), Math.round(v.y * 90) + seed, Math.round(v.z * 90));
    const neck = Math.max(0, (v.y - 0.62) / 0.38),
      f = l * (1 - 0.72 * neck ** 1.2);
    let y = v.y * (1 + neck * 0.35) * (h / 2) * (0.9 + 0.1 * l) + h / 2;
    y = Math.max(0.012 * hash(v.x, 1, v.z), y);
    p.setXYZ(i, v.x * r * f, y, v.z * r * f);
  }
  g.computeVertexNormals();
  return tint(g, col, dirt, 0, h);
}
let M, G;
function shop() {
  if (M) return;
  const S = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 0.5, ...o });
  M = {
    shiny: S({ roughness: 0.55, flatShading: true }),
    cloth: S({ roughness: 0.94 }),
    metal: S({ roughness: 0.5, metalness: 0.75 }),
  };
  const box = (w, h, d, col, x, y, z, dirt = 0.35, r = [0, 0, 0]) =>
    at(tint(new THREE.BoxGeometry(w, h, d, 3, 3, 2).translate(0, h / 2, 0), col, dirt, 0, h), x, y, z, ...r);
  const rod = (a, b, r, col) => {
    const d = V(...b).sub(V(...a)),
      g = new THREE.CylinderGeometry(r, r, d.length(), 5, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize()));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return tint(g, col, 0.3, 0, 0.6);
  };
  const cart = [],
    c = '#a4a6a6';
  // basket: wires on four sides and the bottom, wider at the handle end (+z is the way it is pushed, the handle is at -z)
  const lo = [0.19, 0.42, 0.33],
    hi = [0.25, 0.9, 0.42],
    e = (sx, sz, t) => [sx * (lo[0] + (hi[0] - lo[0]) * t), lo[1] + (hi[1] - lo[1]) * t, sz * (lo[2] + (hi[2] - lo[2]) * t)];
  for (const t of [0, 0.34, 0.68, 1]) {
    const q = [e(-1, -1, t), e(1, -1, t), e(1, 1, t), e(-1, 1, t)],
      r = t === 1 ? 0.007 : 0.0035;
    q.forEach((a, i) => cart.push(rod(a, q[(i + 1) % 4], r, c)));
  }
  const up = (sx, sz, ux, uz) => {
    const f = (t) => {
      const w = lo[0] + (hi[0] - lo[0]) * t,
        d = lo[2] + (hi[2] - lo[2]) * t;
      return [ux ?? sx * w, lo[1] + (hi[1] - lo[1]) * t, uz ?? sz * d].map((v, i) =>
        i === 0 && ux !== undefined ? ux * w : i === 2 && uz !== undefined ? uz * d : v,
      );
    };
    cart.push(rod(f(0), f(1), 0.003, c));
  };
  for (let i = -4; i <= 4; i++) {
    up(-1, 0, undefined, i / 4);
    up(1, 0, undefined, i / 4);
  }
  for (let i = -2; i <= 2; i++) {
    up(0, -1, i / 2.5, undefined);
    up(0, 1, i / 2.5, undefined);
  }
  for (const s of [-1, 1]) {
    cart.push(
      rod([s * 0.19, 0.42, 0.33], [s * 0.2, 0.09, 0.3], 0.009, c),
      rod([s * 0.19, 0.42, -0.33], [s * 0.21, 0.09, -0.36], 0.009, c),
      rod([s * 0.21, 0.09, -0.36], [s * 0.2, 0.09, 0.3], 0.009, c),
    );
    cart.push(rod([s * 0.25, 0.9, -0.42], [s * 0.25, 1.0, -0.5], 0.009, c));
    for (const z of [-0.36, 0.3])
      cart.push(
        at(tint(new THREE.CylinderGeometry(0.045, 0.045, 0.026, 10), '#1c1c1c', 0.2), s * 0.2, 0.046, z, 0, 0, Math.PI / 2),
      );
  }
  cart.push(rod([-0.25, 1.0, -0.5], [0.25, 1.0, -0.5], 0.014, '#8f2a22'));
  const soft = [
    at(sack(0.23, 0.5, '#24272b', 3, 0.3), 0.0, 0.43, 0.14),
    at(sack(0.2, 0.46, '#c9c5b8', 5, 0.4), 0.02, 0.45, -0.22),
    at(sack(0.17, 0.36, '#3c4f6b', 8, 0.4), -0.06, 0.82, 0.12, 0.3),
    at(sack(0.13, 0.32, '#cfcabb', 2, 0.35), 0.27, 0.5, -0.16, 0, 0, -0.1),
    at(sack(0.12, 0.3, '#a33b30', 4, 0.4), -0.28, 0.52, 0.02, 0, 0, 0.1),
  ];
  const plush = [
    box(0.36, 0.1, 0.5, '#7a6a52', 0.0, 0.92, -0.18, 0.5, [0.1, 0.3, 0.05]),
    box(0.34, 0.012, 0.42, '#9a7a4e', 0.0, 0.1, 0, 0.4),
    box(0.3, 0.16, 0.34, '#8a6b44', 0, 0.115, -0.04, 0.45),
  ];
  // roller suitcase held together with tape
  const suit = [
    box(0.36, 0.52, 0.2, '#4a2f33', 0, 0.04, 0, 0.45),
    box(0.37, 0.035, 0.21, '#a5a49a', 0, 0.2, 0, 0.5),
    box(0.05, 0.525, 0.212, '#a5a49a', 0.08, 0.04, 0, 0.5),
    box(0.3, 0.2, 0.05, '#3c262a', 0, 0.09, 0.115, 0.45),
  ];
  const suitM = [
    rod([-0.09, 0.56, -0.06], [-0.09, 0.86, -0.06], 0.008, c),
    rod([0.09, 0.56, -0.06], [0.09, 0.86, -0.06], 0.008, c),
    rod([-0.09, 0.86, -0.06], [0.09, 0.86, -0.06], 0.012, '#222222'),
  ];
  const cup = new THREE.CylinderGeometry(0.041, 0.029, 0.1, 14, 1, true),
    band = new THREE.CylinderGeometry(0.0405, 0.0335, 0.052, 14, 1, true);
  const m = (a) => mergeGeometries(a);
  G = {
    sack: [[m([sack(0.26, 0.56, '#17181a', 1, 0.25, 8), at(sack(0.19, 0.4, '#1b1d20', 6, 0.25), 0.05, 0, 0.36)]), 'shiny']],
    bag: [
      [
        m([
          sack(0.17, 0.42, '#cdc9bd', 2, 0.35),
          at(sack(0.13, 0.33, '#b9b7ae', 7, 0.4), -0.02, 0, 0.27),
          at(sack(0.11, 0.25, '#a63a2f', 9, 0.4), 0.14, 0, 0.13),
        ]),
        'shiny',
      ],
    ],
    case: [
      [m(suit), 'cloth'],
      [m(suitM), 'metal'],
    ],
    cart: [
      [m(cart), 'metal'],
      [m(soft), 'shiny'],
      [m(plush), 'cloth'],
    ],
    cup: [[m([tint(cup, '#d8d3c6', 0.25, -0.05, 0.05), tint(band.scale(1.02, 1, 1.02), '#2f5b86', 0.3, -0.05, 0.05)]), 'cloth']],
    baton: [[m([at(tint(new THREE.CylinderGeometry(0.0022, 0.0038, 0.34, 5), '#c9a877', 0.2), 0, 0.12, 0)]), 'cloth']],
    phone: [[m([tint(new THREE.BoxGeometry(0.018, 0.125, 0.05), '#26282c', 0.2)]), 'shiny']],
  };
}
function make(n) {
  shop();
  const o = new THREE.Group();
  for (const [g, mat] of G[n]) {
    const x = new THREE.Mesh(g, M[mat]);
    x.castShadow = x.receiveShadow = true;
    if (['cup', 'baton', 'phone'].includes(n)) M[mat].side = THREE.DoubleSide;
    o.add(x);
  }
  return o;
}
// marker on cardboard, different every time
const SIGNS = [
  ['THE HOLE', 'IS HUNGRY'],
  ['END IS NEAR', '(EXPRESS)'],
  ['ANYTHING', 'HELPS', '(NOT ADVICE)'],
];
function sign() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const x = c.getContext('2d');
  x.fillStyle = '#a5834f';
  x.fillRect(0, 0, 256, 192);
  for (let i = 0; i < 700; i++) {
    x.fillStyle = `rgba(${Math.random() < 0.5 ? '60,42,20' : '210,180,130'},${Math.random() * 0.12})`;
    x.fillRect(Math.random() * 256, Math.random() * 192, 2 + Math.random() * 40, 1 + Math.random() * 3);
  }
  const L = SIGNS[(Math.random() * SIGNS.length) | 0];
  x.fillStyle = '#17130f';
  x.textAlign = 'center';
  L.forEach((t, i) => {
    x.save();
    x.translate(128 + Math.random() * 10 - 5, (192 / (L.length + 0.6)) * (i + 0.95));
    x.rotate(Math.random() * 0.1 - 0.05);
    x.font = `900 ${Math.min(52, 400 / t.length)}px "Comic Sans MS", "Marker Felt", "Chalkboard SE", sans-serif`;
    x.fillText(t, 0, 10);
    x.fillText(t, 1.5, 11);
    x.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const o = new THREE.Group(),
    m = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.34, 0.006).translate(0, 0.17, 0),
      new THREE.MeshStandardMaterial({ map: t, roughness: 1 }),
    );
  m.castShadow = true;
  o.add(m);
  return o;
}

// One rider's belongings. They stand by the seat beside theirs, and come along when the rider gets on or off.
export function props(p, scene, car) {
  const K = p.manic,
    kit = K.L.kit,
    s = K.spot,
    things = kit.map((n) => ({ n, o: n === 'sign' ? sign() : make(n), p: V(), y: 0 })),
    hand = {},
    wall = s ? s.side : Math.sign(p.stand?.x ?? p.seat?.x ?? 1),
    z = s ? s.z : (p.seat?.z ?? p.stand?.z ?? 0) + 0.45,
    out = s && p.seat ? Math.sign(s.z - p.seat.z) || 1 : 1;
  let parked = 0,
    block = null;
  for (const t of things) {
    scene.add(t.o);
    // on the empty seat, on the floor in front of it, or for the cart alongside
    if (t.n === 'cart') {
      t.p.set(wall * (car.H - 0.8), 0, z + out * 0.3);
      t.y = out > 0 ? 0 : Math.PI;
    } else if (t.n === 'sign') {
      t.p.set(wall * (car.H - 0.56), 0, z - out * 0.02);
      t.y = (-wall * Math.PI) / 2 + 0.12;
      t.tilt = -0.24;
    } else if (t.n === 'case') {
      t.p.set(wall * (car.H - 0.68), 0, z + out * 0.05);
      t.y = (-wall * Math.PI) / 2 + 0.25;
    } else if (s) {
      t.p.set(s.x, 0.43, s.z);
      t.y = Math.random() * 0.8;
      t.k = 0.8;
    } else t.p.set(wall * (car.H - 0.35), 0, z);
  }
  const free = () => {
    if (block) car.blocks.splice(car.blocks.indexOf(block), 1);
    block = null;
  };
  const cart = things.find((t) => t.n === 'cart');
  const api = {
    cart: cart?.o,
    park(now) {
      if (parked) return;
      parked = now ? 1 : 0.001;
      const b = cart || things.find((t) => t.n === 'case');
      if (b) {
        const [w, d] = b === cart ? [0.24, 0.42] : [0.12, 0.2];
        car.blocks.push((block = [b.p.x - w, b.p.x + w, b.p.z - d, b.p.z + d]));
      }
    },
    // out of the bed and onto the floor beside it
    tuck(on) {
      for (const t of things)
        if (t.k) {
          t.o.position.copy(t.p);
          if (on) t.o.position.set(wall * (car.H - 0.74), 0, p.seat.z);
          t.away = on;
        }
    },
    show(n) {
      for (const k in hand) hand[k].visible = k === n;
      if (n && !hand[n]) scene.add((hand[n] = make(n)));
    },
    tick(dt) {
      const travel = p.boarding || p.leaving;
      if (travel) {
        parked = 0;
        free();
      } else if (!parked && p.root.visible && p.state === 'manic') api.park();
      if (parked) parked = Math.min(1, parked + dt * 1.6);
      things.forEach((t, i) => {
        const f = V(Math.sin(p.yaw), 0, Math.cos(p.yaw)),
          to = V();
        let y = p.yaw;
        if (t === cart) {
          to.copy(p.pos).addScaledVector(f, 0.82).setY(p.pos.y);
          if (travel) {
            // both hands on the bar
            const r = V(f.z, 0, -f.x);
            for (const [k, g] of [
              ['L', 1],
              ['R', -1],
            ]) {
              p.armT[k]
                .copy(p.pos)
                .addScaledVector(f, 0.32)
                .addScaledVector(r, 0.17 * g);
              p.armT[k].y = p.pos.y + 1.02;
              p.arm[k] = 0.95;
            }
          }
        } else if (travel) {
          to.setFromMatrixPosition(p.bn[i % 2 ? 'Bip01_R_Hand' : 'Bip01_L_Hand'].matrixWorld);
          to.y = t.n === 'case' ? p.pos.y : Math.max(0, to.y - (t.n === 'sign' ? 0.36 : 0.5));
          if (t.n === 'case') to.addScaledVector(f, -0.25);
        }
        const k = parked * parked * (3 - 2 * parked);
        if (travel) {
          t.o.position.copy(to);
          t.o.rotation.set(0, y, 0);
          t.from = to.clone();
          t.y0 = y;
        } else if (parked && !t.away) {
          t.from ||= t.p.clone();
          t.o.position.lerpVectors(t.from, t.p, k);
          t.o.position.y += Math.sin(k * Math.PI) * 0.1 * (t !== cart);
          const a = t.y0 ?? t.y;
          t.o.rotation.set((t.tilt || 0) * k, a + Math.atan2(Math.sin(t.y - a), Math.cos(t.y - a)) * k, 0, 'YXZ');
        }
        t.o.scale.setScalar(t.k || 1);
      });
      for (const n in hand)
        if (hand[n].visible) {
          const o = hand[n],
            side = n === 'phone' ? 'L' : 'R',
            h = p.bn[`Bip01_${side}_Hand`],
            m = p.bn[`Bip01_${side}_Finger2`] || h;
          o.position.setFromMatrixPosition(h.matrixWorld).lerp(V().setFromMatrixPosition(m.matrixWorld), 0.95);
          if (n === 'cup') {
            o.position.y += 0.02;
            o.rotation.set(0.08, p.yaw, 0.06);
          } else if (n === 'phone') o.rotation.set(0.25, p.yaw, 0);
          else {
            // the baton carries on past the fingers
            const d = V().setFromMatrixPosition(m.matrixWorld).sub(V().setFromMatrixPosition(h.matrixWorld)).normalize();
            d.y += 0.7;
            o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
          }
        }
    },
    remove() {
      free();
      for (const t of things) scene.remove(t.o);
      for (const n in hand) scene.remove(hand[n]);
    },
  };
  return api;
}
