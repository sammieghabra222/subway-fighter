import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvas, speckle, brushed, bullet, fit, ad, FONT } from './textures.js';
import { hang, PIER } from './prints.js';
import { buildNtt } from './ntt.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export class Kit {
  // collects geometry by material and merges it, so a whole car is a few draw calls
  constructor() {
    this.m = new Map();
  }
  add(geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(
      new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(...scl)),
    );
    if (!this.m.has(mat)) this.m.set(mat, []);
    this.m.get(mat).push(g);
    return this;
  }
  box(mat, x, y, z, w, h, d, rot) {
    return this.add(new THREE.BoxGeometry(w, h, d), mat, [x, y, z], rot);
  }
  // a box whose texture is scaled in metres
  tbox(mat, x, y, z, w, h, d, s = 1) {
    const g = new THREE.BoxGeometry(w, h, d),
      n = g.attributes.normal,
      u = g.attributes.uv,
      p = g.attributes.position;
    for (let i = 0; i < u.count; i++) {
      const X = p.getX(i) + x,
        Y = p.getY(i) + y,
        Z = p.getZ(i) + z;
      Math.abs(n.getX(i)) > 0.5
        ? u.setXY(i, Z / s, Y / s)
        : Math.abs(n.getY(i)) > 0.5
          ? u.setXY(i, X / s, Z / s)
          : u.setXY(i, X / s, Y / s);
    }
    return this.add(g, mat, [x, y, z]);
  }
  tube(mat, a, b, r = 0.016, seg = 10) {
    const d = V(...b).sub(V(...a)),
      l = d.length(),
      g = new THREE.CylinderGeometry(r, r, l, seg, 1);
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize());
    g.applyQuaternion(q);
    return this.add(g, mat, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
  }
  pipe(mat, pts, r = 0.016) {
    return this.add(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(
          pts.map((p) => V(...p)),
          false,
          'catmullrom',
          0.2,
        ),
        pts.length * 6,
        r,
        9,
      ),
      mat,
    );
  }
  build(shadow = true) {
    const o = new THREE.Group();
    for (const [mat, gs] of this.m) {
      const me = new THREE.Mesh(mergeGeometries(gs), mat);
      me.castShadow = shadow && !mat.transparent && !mat.userData.noShadow;
      me.receiveShadow = !mat.transparent;
      o.add(me);
    }
    return o;
  }
}

export function seatGeo(kind, w) {
  const bucket = kind === 'bucket';
  const prof = [
    [0.4, 0.33],
    [0.455, 0.37],
    [0.475, 0.415],
    [0.455, 0.445],
    [0.4, 0.45],
    [0.3, 0.435],
    [0.2, 0.425],
    [0.12, 0.43],
    [0.075, 0.465],
    [0.055, 0.54],
    [0.035, 0.66],
    [0.015, 0.78],
    [0.0, 0.845],
    [-0.03, 0.855],
  ];
  const N = 12,
    pos = [],
    uv = [],
    idx = [];
  for (let i = 0; i <= N; i++) {
    const u = (i / N) * 2 - 1,
      e = Math.pow(Math.abs(u), bucket ? 8 : 24),
      sc = 1 - u * u;
    prof.forEach(([d, y], j) => {
      const pan = j > 2 && j < 9,
        back = j >= 9;
      let Y = y,
        D = d;
      if (pan) Y -= (bucket ? 0.03 : 0.008) * sc;
      if (back) D -= (bucket ? 0.035 : 0.008) * sc * Math.sin(((j - 8) / 6) * Math.PI);
      if (pan || j === 2) Y -= e * 0.035;
      if (back) D -= e * 0.03;
      const nar = bucket && back ? 1 - 0.2 * Math.pow((j - 8) / 5, 3) : 1;
      if (bucket && j >= 12) Y -= Math.pow(Math.abs(u), 6) * 0.035;
      pos.push(((u * w) / 2) * 0.975 * nar, Y, D);
      uv.push(i / N, j / prof.length);
    });
  }
  const M = prof.length;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M - 1; j++) {
      const a = i * M + j,
        b = a + M;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildCar(spec, route, data) {
  if (spec.body === 'ntt') return buildNtt(spec, route, data);
  const { len: L, half: H, doors, doorW } = spec,
    isNew = spec.era === 'new';
  const group = new THREE.Group(),
    kit = new Kit(),
    S = (p) => new THREE.MeshStandardMaterial(p);
  const br = brushed([1, 1]);
  const M = {
    steel: S({ color: '#c4c7ca', metalness: 0.5, roughness: 0.62, roughnessMap: br, envMapIntensity: 1.5 }),
    pole: S({
      color: spec.yellow ? '#f2c313' : '#dfe2e6',
      metalness: spec.yellow ? 0.1 : 1,
      roughness: spec.yellow ? 0.38 : 0.17,
    }),
    bar: S({ color: '#dfe2e6', metalness: 1, roughness: 0.17 }),
    wall: spec.steelWall
      ? S({ color: spec.wall, metalness: 0.55, roughness: 0.55, roughnessMap: br, envMapIntensity: 1.4, side: THREE.DoubleSide })
      : S({ color: spec.wall, roughness: isNew ? 0.38 : 0.5, side: THREE.DoubleSide }),
    shell: S({ color: '#d8cfb8', roughness: 0.5 }),
    end: spec.wood
      ? S({
          map: canvas(512, 512, (g, w, h) => {
            g.fillStyle = '#8a5c33';
            g.fillRect(0, 0, w, h);
            for (let i = 0; i < 420; i++) {
              g.strokeStyle = i % 3 ? 'rgba(60,32,12,.22)' : 'rgba(205,150,95,.2)';
              g.lineWidth = 1 + Math.random() * 3;
              const x = Math.random() * w;
              g.beginPath();
              g.moveTo(x, 0);
              g.bezierCurveTo(x + 16, h * 0.3, x - 16, h * 0.6, x + 6, h);
              g.stroke();
            }
          }),
          roughness: 0.45,
        })
      : null,
    ceil: S({ color: isNew ? '#f4f5f5' : '#e6e0d0', roughness: 0.42, side: THREE.DoubleSide }),
    floor: S({ map: speckle(spec.floor, ['#17171a', '#3b3b42', '#55555e', '#0f0f12'], 9000), roughness: 0.36 }),
    rubber: S({ color: '#17181a', roughness: 0.85 }),
    dark: S({ color: '#2b2d30', roughness: 0.7, metalness: 0.3 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#8fa3a8',
      transparent: true,
      opacity: 0.1,
      roughness: 0.04,
      metalness: 0,
      envMapIntensity: 0.7,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    light: new THREE.MeshBasicMaterial({ color: isNew ? '#ffffff' : '#fff6e2' }),
    flick: new THREE.MeshBasicMaterial({ color: '#fff6e2' }),
    sill: S({ color: '#e8c21c', roughness: 0.7 }),
  };
  if (!M.end) M.end = spec.era === 'old' ? M.steel : M.wall;
  M.light.userData.noShadow = M.flick.userData.noShadow = true;
  M.light.color.multiplyScalar(2.2);
  M.flick.color.multiplyScalar(2.2);
  const seatM = spec.seats.map((c) => S({ color: c, roughness: 0.34, side: THREE.DoubleSide }));
  const prioM = spec.priority ? S({ color: spec.priority, roughness: 0.34, side: THREE.DoubleSide }) : seatM[0];
  const DH = 1.93,
    seats = [],
    poles = [],
    bars = [],
    blocks = [],
    doorZ = [];
  for (let i = 0; i < doors; i++) doorZ.push(((i + 0.5) / doors) * L - L / 2);

  // floor and ceiling
  kit.tbox(M.floor, 0, -0.05, 0, H * 2 + 0.1, 0.1, L, 1.6);
  const arc = [
    [H, 1.97],
    [H - 0.05, 2.06],
    [H - 0.16, 2.15],
    [H - 0.33, 2.2],
    [H - 0.6, 2.225],
    [0, 2.25],
  ];
  const prof = [
      ...arc,
      ...arc
        .slice(0, -1)
        .reverse()
        .map(([x, y]) => [-x, y]),
    ],
    rp = [],
    ri = [],
    ru = [];
  prof.forEach(([x, y], i) => {
    rp.push(x, y, -L / 2, x, y, L / 2);
    ru.push(i, 0, i, 1);
    if (i) {
      const a = i * 2 - 2;
      ri.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  cg.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2));
  cg.setIndex(ri);
  cg.computeVertexNormals();
  kit.add(cg, M.ceil);
  // light strips, and air vents down the middle
  const lx = H - 0.62,
    tubeL = isNew ? L - 0.5 : 1.24,
    n = isNew ? 1 : Math.floor((L - 0.6) / 1.42);
  for (const s of [-1, 1])
    for (let i = 0; i < n; i++) {
      const z = isNew ? 0 : (i - (n - 1) / 2) * 1.42;
      kit.box(M.steel, s * lx, 2.213, z, 0.2, 0.025, tubeL + 0.06);
      kit.box(s > 0 && i === 2 ? M.flick : M.light, s * lx, 2.197, z, 0.145, 0.014, tubeL);
    }
  for (let i = 0; i < Math.floor(L / 0.9); i++) {
    const z = -L / 2 + 0.7 + i * 0.9;
    for (let k = -3; k <= 3; k++) kit.box(M.dark, k * 0.045, 2.243, z, 0.014, 0.012, 0.55);
  }

  // side walls with windows
  const sg = { 0: seatGeo(spec.seat, 0.44) };
  const bays = [],
    wins = [];
  let zz = -L / 2;
  for (const d of [...doorZ, null]) {
    const e = d === null ? L / 2 : d - doorW / 2;
    bays.push([zz, e]);
    if (d !== null) zz = d + doorW / 2;
  }
  for (const s of [-1, 1]) {
    bays.forEach(([a, b], bi) => {
      const w = b - a,
        c = (a + b) / 2,
        x = s * (H + 0.03);
      kit.tbox(isNew ? M.wall : M.wall, x, 0.46, c, 0.06, 0.96, w);
      kit.box(M.wall, x, 1.86, c, 0.06, 0.26, w);
      kit.box(M.steel, s * (H - 0.002), 0.06, c, 0.012, 0.12, w);
      // between two doors the windows stop short of the doorways, to leave wall for the map and the posters
      const pier = bi > 0 && bi < bays.length - 1 ? PIER + 0.03 : 0,
        wa = a + pier,
        wr = w - pier * 2,
        nW = wr > 2 ? 2 : 1,
        ww = Math.min(1.45, (wr - (pier ? 0.06 : 0.22)) / nW - 0.1);
      for (let i = 0; i < nW; i++) {
        const wz = wa + (wr * (i + 0.5)) / nW;
        if (!(bi === 0 && s > 0)) wins.push([s, wz, ww]);
        kit.box(M.glass, x, 1.335, wz, 0.012, 0.8, ww);
        for (const t of [-1, 1]) {
          kit.box(M.rubber, s * (H + 0.002), 1.335, wz + (t * ww) / 2, 0.03, 0.82, 0.03);
          kit.box(M.rubber, s * (H + 0.002), 1.335 + t * 0.4, wz, 0.03, 0.03, ww);
        }
        if (!isNew) kit.box(M.steel, s * (H + 0.004), 1.58, wz, 0.022, 0.022, ww); // the drop-sash rail
      }
      let p = a;
      for (let i = 0; i < nW; i++) {
        const wz = wa + (wr * (i + 0.5)) / nW,
          l = wz - ww / 2;
        kit.box(M.wall, x, 1.335, (p + l) / 2, 0.06, 0.82, l - p);
        p = wz + ww / 2;
      }
      kit.box(M.wall, x, 1.335, (p + b) / 2, 0.06, 0.82, b - p);

      // seats
      const endBay = bi === 0 || bi === bays.length - 1,
        pad = 0.1,
        room = w - pad * 2;
      const put = (sx, sz, yaw, k, mat) => {
        kit.add(sg[0], mat || seatM[k % seatM.length], [sx, 0, sz], [0, yaw, 0]);
        const f = 0.23;
        seats.push({ x: sx + Math.sin(yaw) * f, z: sz + Math.cos(yaw) * f, yaw, side: s, free: true });
      };
      const wallYaw = (-s * Math.PI) / 2;
      const cab = endBay && bi === 0 && s > 0; // operator's cab side
      if (cab) {
        kit.box(M.steel, s * (H - 0.45), 1.1, a + Math.min(w, 1.0) / 2, 0.9, 2.2, Math.min(w, 1.0));
        blocks.push([s > 0 ? H - 0.9 : -H, s > 0 ? H : -H + 0.9, a, a + Math.min(w, 1.0)]);
      } else if (spec.layout === 'L' && w > 2.4) {
        // conversational seating: a pair of forward- or back-facing seats by the window, then a bench along the wall
        const flip = (bi + (s > 0 ? 1 : 0)) % 2,
          dir = flip ? 1 : -1,
          z0 = flip ? a + pad : b - pad;
        const py = dir > 0 ? 0 : Math.PI,
          back = z0;
        for (let k = 0; k < 2; k++) put(s * (H - 0.27 - k * 0.45), back + dir * 0.03, py, spec.wood ? 2 : (bi + 1) % 2 ? 0 : 2);
        kit.box(M.steel, s * (H - 0.48), 0.5, back - dir * 0.0, 0.94, 0.86, 0.03);
        blocks.push([
          s > 0 ? H - 0.96 : -H,
          s > 0 ? H : -H + 0.96,
          Math.min(back, back + dir * 0.5),
          Math.max(back, back + dir * 0.5),
        ]);
        const from = back + dir * 1.12,
          left = room - 1.12,
          m = Math.floor(left / 0.45);
        for (let k = 0; k < m; k++)
          put(s * (H - 0.075), from + dir * (0.225 + k * 0.45), wallYaw, spec.wood || s > 0 ? k % 2 : (k + 1) % 2);
        kit.box(M.shell, s * (H - 0.29), 0.345, (from + from + dir * m * 0.45) / 2, 0.5, 0.06, m * 0.45 + 0.04);
        kit.box(M.shell, s * (H - 0.48), 0.345, back + dir * 0.25, 0.92, 0.06, 0.46);
        if (spec.wood) kit.box(M.end, s * (H - 0.48), 0.5, back - dir * 0.025, 0.94, 0.84, 0.02);
        const e = from + dir * m * 0.45;
        blocks.push([s > 0 ? H - 0.5 : -H, s > 0 ? H : -H + 0.5, Math.min(from, e), Math.max(from, e)]);
        kit.box(M.dark, s * (H - 0.2), 0.2, (from + e) / 2, 0.34, 0.28, Math.abs(e - from));
        kit.pipe(M.pole, [
          [s * (H - 0.97), 0.02, back],
          [s * (H - 0.97), 1, back],
          [s * (H - 0.97), 1.98, back],
          [s * (H - 0.8), 2.21, back],
        ]);
        poles.push({ x: s * (H - 0.97), z: back });
      } else {
        const m = Math.floor(room / 0.45),
          st = c - (m * 0.45) / 2;
        for (let k = 0; k < m; k++)
          put(
            s * (H - 0.075),
            st + (k + 0.5) * 0.45,
            wallYaw,
            spec.era === 'old' ? (k < 2 || k >= m - 2 ? 2 : (bi + (s > 0 ? 1 : 0)) % 2) : 0,
            spec.priority && (k === 0 || k === m - 1) ? prioM : null,
          );
        blocks.push([s > 0 ? H - 0.5 : -H, s > 0 ? H : -H + 0.5, st, st + m * 0.45]);
        kit.box(M.dark, s * (H - 0.17), 0.2, c, 0.3, 0.3, m * 0.45);
        kit.box(isNew ? M.steel : M.shell, s * (H - 0.29), isNew ? 0.34 : 0.345, c, 0.5, isNew ? 0.03 : 0.06, m * 0.45 + 0.03);
      }
      // windscreens at the doorways
      for (const [e, t] of [
        [a, 1],
        [b, -1],
      ]) {
        if ((bi === 0 && e === a) || (bi === bays.length - 1 && e === b)) continue;
        const z = e + t * 0.035;
        const X = (x) => s * (H - x),
          P = (pts) =>
            kit.pipe(
              M.pole,
              pts.map(([x, y]) => [X(x), y, z]),
              0.015,
            );
        P([
          [0.5, 0.3],
          [0.5, 1.0],
          [0.5, 1.75],
          [0.42, 2.12],
          [0.32, 2.2],
        ]);
        kit.tube(M.pole, [X(0.5), 0, z], [X(0.5), 0.32, z], 0.015);
        if (spec.guard === 'bars') {
          P([
            [0.5, 1.0],
            [0.44, 1.22],
            [0.3, 1.28],
            [0.04, 1.28],
          ]);
          for (let i = 0; i < 5; i++) kit.tube(M.pole, [X(0.5), 0.42 + i * 0.13, z], [X(0.03), 0.54 + i * 0.15, z], 0.011);
        } else if (spec.guard === 'wood') {
          kit.box(M.end, X(0.25), 0.62, z, 0.47, 0.78, 0.03);
          P([
            [0.02, 1.03],
            [0.38, 1.03],
            [0.5, 0.94],
            [0.51, 0.6],
            [0.5, 0.3],
            [0.38, 0.21],
            [0.02, 0.21],
          ]);
        } else
          P([
            [0.02, 0.98],
            [0.3, 0.95],
            [0.45, 0.82],
            [0.52, 0.6],
            [0.5, 0.44],
          ]);
        poles.push({ x: s * (H - 0.5), z });
      }
      // overhead grab bar
      if (w > 1.2 && !cab) {
        const bx = s * (H - 0.56);
        kit.pipe(
          M.bar,
          [
            [bx, 2.2, a + 0.12],
            [bx, 1.98, a + 0.16],
            [bx, 1.93, a + 0.3],
            [bx, 1.93, c],
            [bx, 1.93, b - 0.3],
            [bx, 1.98, b - 0.16],
            [bx, 2.2, b - 0.12],
          ],
          0.017,
        );
        bars.push({ x: bx, y: 1.93, a: a + 0.2, b: b - 0.2 });
      }
      if (!isNew && spec.layout === 'bench')
        for (let z = a + 0.5; z < b - 0.4; z += 0.42) {
          const bx = s * (H - 0.56);
          kit.add(new THREE.TorusGeometry(0.055, 0.009, 6, 16), M.bar, [bx, 1.84, z], [0, Math.PI / 2, 0]);
        }
      // ad cards in the cove
      if (w > 1.4 && !(isNew && s < 0))
        for (let i = 0, m = Math.floor(w / 1.25); i < m; i++) {
          const mt = adMats[adI++ % adMats.length];
          const q = new THREE.PlaneGeometry(1.12, 0.27);
          q.rotateX(0.42);
          q.rotateY((-s * Math.PI) / 2);
          kit.add(q, mt, [s * (H - 0.075), 1.985, a + (w * (i + 0.5)) / m]);
        }
    });
    if (spec.decals)
      for (const d of doorZ)
        for (const t of [-1, 0, 1]) {
          const g = new THREE.ConeGeometry(0.09, 0.22, 3);
          g.scale(1, 1, 0.02);
          g.rotateX(-Math.PI / 2);
          g.rotateY((s * -Math.PI) / 2);
          kit.add(g, M.sill, [s * (H - 0.3), 0.004, d + t * 0.38]);
        }
    for (const d of doorZ) {
      // door headers and pockets
      kit.box(M.steel, s * (H + 0.02), 2.0, d, 0.1, 0.16, doorW + 0.1);
      kit.box(M.sill, s * (H - 0.03), 0.002, d, 0.07, 0.006, doorW);
      for (const t of [-1, 1]) kit.box(M.steel, s * (H + 0.01), 0.98, d + t * (doorW / 2 + 0.025), 0.08, 1.96, 0.05);
    }
  }
  // center poles
  const cz = [];
  doorZ.forEach((d, i) => {
    cz.push(d);
    if (i < doorZ.length - 1) cz.push((d + doorZ[i + 1]) / 2);
  });
  for (const z of cz) {
    if (spec.loop) {
      kit.tube(M.pole, [0, 0, z], [0, 0.75, z], 0.018);
      for (const t of [-1, 0, 1])
        kit.pipe(
          M.pole,
          [
            [0, 0.72, z],
            [t * 0.02, 0.82, z + t * 0.05],
            [0, 1.05, z + t * 0.11],
            [0, 1.5, z + t * 0.11],
            [0, 1.72, z + t * 0.05],
            [0, 1.8, z],
          ],
          0.014,
        );
      kit.tube(M.pole, [0, 1.78, z], [0, 2.25, z], 0.018);
    } else kit.tube(M.pole, [0, 0, z], [0, 2.25, z], 0.018);
    kit.add(new THREE.CylinderGeometry(0.045, 0.05, 0.02, 16), M.bar, [0, 0.01, z]);
    kit.add(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 16), M.bar, [0, 2.24, z]);
    poles.push({ x: 0, z, center: true });
  }
  // end walls
  const gates = [];
  for (const s of [-1, 1]) {
    const z = s * (L / 2 + 0.02),
      gap = spec.open ? 0.72 : 0.4,
      dh = spec.open ? 2.02 : 1.9;
    for (const t of [-1, 1]) {
      kit.box(M.end, t * (gap + (H - gap) / 2), 1.12, z, H - gap, 2.24, 0.05);
      kit.box(M.steel, t * gap, dh / 2, z, 0.05, dh, 0.09);
    }
    kit.box(M.end, 0, (dh + 2.25) / 2, z, gap * 2, 2.25 - dh, 0.05);
    if (spec.open) {
      for (const t of [-1, 1])
        for (let i = 0; i < 7; i++)
          kit.box(M.rubber, t * (gap + 0.03), 1.0, z + s * (0.05 + i * 0.07), 0.06 + (i % 2) * 0.04, 2.0, 0.05);
      kit.box(M.floor, 0, -0.04, z + s * 0.3, gap * 2, 0.09, 0.6);
      kit.box(M.ceil, 0, 2.04, z + s * 0.3, gap * 2, 0.04, 0.6);
    } else {
      // the door to the next car, ours and theirs, on its own so that it can slide (see ends below)
      for (const [far, dz] of [[0, z], [1, z + s * 0.71]]) {
        const k = new Kit(),
          t0 = far ? -s : s;
        k.box(M.steel, 0, 0.5, 0, 0.8, 1.0, 0.04);
        k.box(M.steel, 0, 1.78, 0, 0.8, 0.24, 0.04);
        for (const t of [-1, 1]) k.box(M.steel, t * 0.33, 1.33, 0, 0.14, 0.68, 0.04);
        k.box(M.glass, 0, 1.33, 0, 0.52, 0.68, 0.012);
        k.box(M.bar, 0.27, 1.02, -t0 * 0.04, 0.03, 0.14, 0.05);
        const o = k.build(false);
        o.position.z = dz;
        o.userData.end = s;
        gates.push(o);
        group.add(o);
      }
    }
  }
  const prints = hang(kit, M, spec, spec.label.split(' ')[0], route, data, bays, doorZ, wins);
  const stat = kit.build();
  group.add(stat);

  // sliding doors
  const leaves = [],
    dk = (dir) => {
      const k = new Kit(),
        w = doorW / 2,
        hW = w * 0.56;
      k.box(M.steel, 0, 0.45, 0, 0.035, 0.9, w);
      k.box(M.steel, 0, 1.78, 0, 0.035, 0.3, w);
      for (const t of [-1, 1]) k.box(M.steel, 0, 1.265, t * (w / 2 - (w - hW) / 4), 0.035, 0.75, (w - hW) / 2);
      k.box(M.glass, 0, 1.265, 0, 0.01, 0.75, hW);
      k.box(M.rubber, 0, 0.965, dir * (w / 2 - 0.008), 0.045, 1.93, 0.018);
      return k;
    };
  const lampM = spec.doorLights ? new THREE.MeshBasicMaterial({ color: '#dfe8ff' }) : null;
  for (const s of [-1, 1])
    for (const d of doorZ)
      for (const dir of [1, -1]) {
        const o = dk(dir).build(false);
        o.position.set(s * (H + 0.035), 0, d - (dir * doorW) / 4);
        o.userData = { side: s, dir, z0: o.position.z };
        group.add(o);
        leaves.push(o);
        if (lampM) {
          const l = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.7, 0.025), lampM);
          l.position.set(s * (H - 0.035), 1.0, d - dir * (doorW / 2 + 0.03));
          group.add(l);
        }
      }
  prints.doors(leaves);
  group.add(...prints.extras);
  // signs that change while you ride
  const live = signs(spec, route, data, group, bays, doorZ, prints.live);
  // neighbouring cars seen through the end windows
  for (const s of [-1, 1]) {
    const c = stat.clone();
    c.traverse((o) => {
      o.castShadow = false;
    });
    c.position.z = s * (L + (spec.open ? 0.62 : 0.75));
    const g = gates.find((o) => o.userData.end === s)?.clone(); // and the door at their far end
    if (g) c.add(g);
    group.add(c);
  }
  return {
    group,
    spec,
    M,
    seats,
    poles,
    bars,
    blocks,
    doorZ,
    live,
    L,
    H,
    leaves,
    maps: prints.maps,
    lampM,
    // slide the doors at one end (-1 or 1) open: k from 0 to 1
    ends(s, k) {
      for (const o of gates) if (o.userData.end === s) o.position.x = -0.76 * k;
    },
    setDoors(side, k) {
      for (const o of leaves)
        if (o.userData.side === side) o.position.z = o.userData.z0 - o.userData.dir * k * (doorW / 2 - 0.03);
      prints.doors(leaves);
    },
  };
}
let adI = 0;
const adMats = Array.from({ length: 8 }, (_, i) => {
  const t = ad(i);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, emissive: '#fff', emissiveMap: t, emissiveIntensity: 0.12 });
});

function signs(spec, route, data, group, bays, doorZ, screens) {
  const H = spec.half,
    L = spec.len,
    list = screens,
    glow = (t, i = 1) => new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(i, i, i) });
  const plane = (w, h, m, p, yaw, tilt = 0) => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(tilt), m);
    o.position.set(...p);
    o.rotation.y = yaw;
    group.add(o);
    return o;
  };
  const state = { stops: [], i: 0, at: false, to: '' };
  const N = (i) => data.stops[state.stops[i]]?.n || '';
  if (spec.era === 'old') {
    for (const s of [-1, 1]) {
      const roll = canvas(640, 128, () => {});
      list.push([
        roll,
        (g, w, h) => {
          g.fillStyle = '#0b0b0b';
          g.fillRect(0, 0, w, h);
          bullet(g, 66, 64, 46, route);
          g.fillStyle = '#f4f4ee';
          g.textBaseline = 'middle';
          const to = state.to.split('-')[0];
          fit(g, to, w - 160, 50);
          g.fillText(to, 136, 67);
        },
      ]);
      for (const d of doorZ)
        plane(
          0.62,
          0.124,
          new THREE.MeshStandardMaterial({
            map: roll,
            roughness: 0.4,
            emissive: '#fff',
            emissiveMap: roll,
            emissiveIntensity: 0.45,
          }),
          [s * (H - 0.032), 2.0, d],
          (-s * Math.PI) / 2,
        );
    }
  } else {
    const strip = canvas(2048, 176, () => {});
    list.push([
      strip,
      (g, w, h) => {
        const paper = spec.sign === 'strip';
        g.fillStyle = paper ? '#f5f5f1' : '#07090c';
        g.fillRect(0, 0, w, h);
        bullet(g, 78, h / 2, 54, route);
        const all = state.stops,
          from = paper ? 0 : Math.max(0, state.i - (state.at ? 0 : 1)),
          vis = paper ? all.length : Math.min(11, all.length - from),
          x0 = 180,
          x1 = w - 210,
          y = h - 42;
        g.strokeStyle = route.color;
        g.lineWidth = 11;
        g.beginPath();
        g.moveTo(x0, y);
        g.lineTo(x1, y);
        g.stroke();
        for (let k = 0; k < vis; k++) {
          const i = from + k,
            x = x0 + (vis > 1 ? k / (vis - 1) : 0) * (x1 - x0),
            next = i === state.i,
            done = i < state.i;
          g.fillStyle = next ? '#ff9d1c' : done ? '#777' : paper ? '#c23a10' : '#46e06a';
          g.beginPath();
          g.arc(x, y, next ? 13 : 8.5, 0, 7);
          g.fill();
          g.save();
          g.translate(x + 3, y - 20);
          g.rotate(-0.62);
          g.fillStyle = paper ? (next ? '#000' : '#333') : next ? '#ffb347' : '#e6e6e6';
          g.font = `${next ? 700 : 500} ${paper ? Math.min(19, 640 / vis) : 23}px ${FONT}`;
          const n = N(i);
          g.fillText(n.length > 20 ? n.split('-')[0] : n, 0, 0);
          g.restore();
        }
      },
    ]);
    const tick = canvas(1024, 96, () => {});
    list.push([
      tick,
      (g, w, h) => {
        g.fillStyle = '#0a0806';
        g.fillRect(0, 0, w, h);
        g.fillStyle = spec.led;
        g.textBaseline = 'middle';
        const t = `${state.at ? 'THIS IS ' : 'NEXT STOP: '}${N(state.i).toUpperCase()}`;
        fit(g, t, w - 50, 56);
        g.textAlign = 'center';
        g.fillText(t, w / 2, h / 2 + 2);
        g.globalCompositeOperation = 'destination-out';
        g.globalAlpha = 0.55;
        for (let x = 0; x < w; x += 5) g.fillRect(x, 0, 1.4, h);
        for (let y = 0; y < h; y += 5) g.fillRect(0, y, w, 1.4);
        g.globalCompositeOperation = 'source-over';
        g.globalAlpha = 1;
      },
    ]);
    for (const s of [-1, 1]) {
      bays.forEach(([a, b], i) => {
        if (b - a < 1.9 || s > 0) return;
        const w = Math.min(2.2, b - a - 0.3);
        plane(
          w,
          w * 0.086,
          glow(strip, spec.sign === 'strip' ? 0.85 : 1.25),
          [s * (H - 0.006), 1.845, (a + b) / 2],
          (-s * Math.PI) / 2,
        );
      });
      plane(0.95, 0.09, glow(tick, 1.7), [0, 2.1, s * (L / 2 - 0.012)], s > 0 ? Math.PI : 0);
    }
    if (spec.sign === 'screen') {
      const scr = canvas(768, 256, () => {});
      list.push([
        scr,
        (g, w, h) => {
          g.fillStyle = '#0d1420';
          g.fillRect(0, 0, w, h);
          bullet(g, 118, 128, 78, route);
          g.fillStyle = '#9fb4cc';
          g.font = `500 36px ${FONT}`;
          g.fillText(state.at ? 'This is' : 'Next stop', 236, 82);
          g.fillStyle = '#fff';
          fit(g, N(state.i), w - 270, 62);
          g.fillText(N(state.i), 236, 150);
          g.fillStyle = '#9fb4cc';
          g.font = `500 28px ${FONT}`;
          g.fillText('to ' + state.to.split('-')[0], 236, 206);
        },
      ]);
      for (const d of doorZ)
        for (const f of [0, Math.PI]) {
          const o = plane(0.62, 0.207, glow(scr, 1.15), [0, 2.07, d + (f ? -0.3 : 0.3)], f);
          const bx = new THREE.Mesh(
            new THREE.BoxGeometry(0.66, 0.235, 0.04),
            new THREE.MeshStandardMaterial({ color: '#15181d', roughness: 0.4 }),
          );
          bx.position.copy(o.position);
          bx.position.z += f ? 0.025 : -0.025;
          group.add(bx);
        }
    }
  }
  return {
    set(s) {
      Object.assign(state, s);
      for (const [t, d] of list) {
        const c = t.image;
        d(t.userData.g, c.width, c.height, state);
        t.needsUpdate = true;
      }
    },
  };
}
