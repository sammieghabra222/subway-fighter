import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvas, speckle, brushed, bullet, fit, systemMap, ad, FONT } from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export class Kit { // collects geometry by material and merges it, so a whole car is a few draw calls
  constructor() { this.m = new Map(); }
  add(geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(...scl)));
    if (!this.m.has(mat)) this.m.set(mat, []); this.m.get(mat).push(g); return this;
  }
  box(mat, x, y, z, w, h, d, rot) { return this.add(new THREE.BoxGeometry(w, h, d), mat, [x, y, z], rot); }
  // a box whose texture is scaled in metres
  tbox(mat, x, y, z, w, h, d, s = 1) {
    const g = new THREE.BoxGeometry(w, h, d), n = g.attributes.normal, u = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < u.count; i++) { const X = p.getX(i) + x, Y = p.getY(i) + y, Z = p.getZ(i) + z; Math.abs(n.getX(i)) > .5 ? u.setXY(i, Z / s, Y / s) : Math.abs(n.getY(i)) > .5 ? u.setXY(i, X / s, Z / s) : u.setXY(i, X / s, Y / s); }
    return this.add(g, mat, [x, y, z]);
  }
  tube(mat, a, b, r = .016, seg = 10) {
    const d = V(...b).sub(V(...a)), l = d.length(), g = new THREE.CylinderGeometry(r, r, l, seg, 1);
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize());
    g.applyQuaternion(q); return this.add(g, mat, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
  }
  pipe(mat, pts, r = .016) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p)), false, 'catmullrom', .2), pts.length * 6, r, 9), mat); }
  build(shadow = true) {
    const o = new THREE.Group();
    for (const [mat, gs] of this.m) { const me = new THREE.Mesh(mergeGeometries(gs), mat); me.castShadow = shadow && !mat.transparent && !mat.userData.noShadow; me.receiveShadow = !mat.transparent; o.add(me); }
    return o;
  }
}

function seatGeo(kind, w) {
  const bucket = kind === 'bucket';
  const prof = [[.40, .33], [.455, .37], [.475, .415], [.455, .445], [.40, .45], [.30, .435], [.20, .425], [.12, .43], [.075, .465], [.055, .54], [.035, .66], [.015, .78], [.0, .845], [-.03, .855]];
  const N = 12, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N * 2 - 1, e = Math.pow(Math.abs(u), bucket ? 8 : 24), sc = 1 - u * u;
    prof.forEach(([d, y], j) => {
      const pan = j > 2 && j < 9, back = j >= 9;
      let Y = y, D = d;
      if (pan) Y -= (bucket ? .03 : .008) * sc; if (back) D -= (bucket ? .035 : .008) * sc * Math.sin((j - 8) / 6 * Math.PI);
      if (pan || j === 2) Y -= e * .035; if (back) D -= e * .03;
      const nar = bucket && back ? 1 - .2 * Math.pow((j - 8) / 5, 3) : 1; if (bucket && j >= 12) Y -= Math.pow(Math.abs(u), 6) * .035;
      pos.push(u * w / 2 * .975 * nar, Y, D); uv.push(i / N, j / prof.length);
    });
  }
  const M = prof.length;
  for (let i = 0; i < N; i++) for (let j = 0; j < M - 1; j++) { const a = i * M + j, b = a + M; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export function buildCar(spec, route, data) {
  const { len: L, half: H, doors, doorW } = spec, isNew = spec.era === 'new';
  const group = new THREE.Group(), kit = new Kit(), S = (p) => new THREE.MeshStandardMaterial(p);
  const br = brushed([1, 1]);
  const M = {
    steel: S({ color: '#c4c7ca', metalness: .5, roughness: .62, roughnessMap: br, envMapIntensity: 1.5 }),
    pole: S({ color: spec.yellow ? '#f2c313' : '#dfe2e6', metalness: spec.yellow ? .1 : 1, roughness: spec.yellow ? .38 : .17 }),
    bar: S({ color: '#dfe2e6', metalness: 1, roughness: .17 }),
    wall: spec.steelWall ? S({ color: spec.wall, metalness: .55, roughness: .55, roughnessMap: br, envMapIntensity: 1.4, side: THREE.DoubleSide }) : S({ color: spec.wall, roughness: isNew ? .38 : .5, side: THREE.DoubleSide }),
    shell: S({ color: '#d8cfb8', roughness: .5 }),
    end: spec.wood ? S({ map: canvas(512, 512, (g, w, h) => { g.fillStyle = '#8a5c33'; g.fillRect(0, 0, w, h); for (let i = 0; i < 420; i++) { g.strokeStyle = i % 3 ? 'rgba(60,32,12,.22)' : 'rgba(205,150,95,.2)'; g.lineWidth = 1 + Math.random() * 3; const x = Math.random() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 16, h * .3, x - 16, h * .6, x + 6, h); g.stroke(); } }), roughness: .45 }) : null,
    ceil: S({ color: isNew ? '#f4f5f5' : '#e6e0d0', roughness: .42, side: THREE.DoubleSide }),
    floor: S({ map: speckle(spec.floor, ['#17171a', '#3b3b42', '#55555e', '#0f0f12'], 9000), roughness: .36 }),
    rubber: S({ color: '#17181a', roughness: .85 }),
    dark: S({ color: '#2b2d30', roughness: .7, metalness: .3 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#8fa3a8', transparent: true, opacity: .1, roughness: .04, metalness: 0, envMapIntensity: .7, side: THREE.DoubleSide, depthWrite: false }),
    light: new THREE.MeshBasicMaterial({ color: isNew ? '#ffffff' : '#fff6e2' }),
    flick: new THREE.MeshBasicMaterial({ color: '#fff6e2' }),
    sill: S({ color: '#e8c21c', roughness: .7 }),
  };
  if (!M.end) M.end = spec.era === 'old' ? M.steel : M.wall; M.light.userData.noShadow = M.flick.userData.noShadow = true;
  M.light.color.multiplyScalar(2.2); M.flick.color.multiplyScalar(2.2);
  const seatM = spec.seats.map(c => S({ color: c, roughness: .34, side: THREE.DoubleSide }));
  const prioM = spec.priority ? S({ color: spec.priority, roughness: .34, side: THREE.DoubleSide }) : seatM[0];
  const DH = 1.93, seats = [], poles = [], bars = [], blocks = [], doorZ = [];
  for (let i = 0; i < doors; i++) doorZ.push((i + .5) / doors * L - L / 2);

  // floor and ceiling
  kit.tbox(M.floor, 0, -.05, 0, H * 2 + .1, .1, L, 1.6);
  const arc = [[H, 1.97], [H - .05, 2.06], [H - .16, 2.15], [H - .33, 2.2], [H - .6, 2.225], [0, 2.25]];
  const prof = [...arc, ...arc.slice(0, -1).reverse().map(([x, y]) => [-x, y])], rp = [], ri = [], ru = [];
  prof.forEach(([x, y], i) => { rp.push(x, y, -L / 2, x, y, L / 2); ru.push(i, 0, i, 1); if (i) { const a = i * 2 - 2; ri.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2)); cg.setIndex(ri); cg.computeVertexNormals();
  kit.add(cg, M.ceil);
  // light strips, and air vents down the middle
  const lx = H - .62, tubeL = isNew ? L - .5 : 1.24, n = isNew ? 1 : Math.floor((L - .6) / 1.42);
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const z = isNew ? 0 : (i - (n - 1) / 2) * 1.42;
    kit.box(M.steel, s * lx, 2.213, z, .2, .025, tubeL + .06); kit.box(s > 0 && i === 2 ? M.flick : M.light, s * lx, 2.197, z, .145, .014, tubeL);
  }
  for (let i = 0; i < Math.floor(L / .9); i++) { const z = -L / 2 + .7 + i * .9; for (let k = -3; k <= 3; k++) kit.box(M.dark, k * .045, 2.243, z, .014, .012, .55); }

  // side walls with windows
  const sg = { 0: seatGeo(spec.seat, .44) };
  const bays = []; let zz = -L / 2;
  for (const d of [...doorZ, null]) { const e = d === null ? L / 2 : d - doorW / 2; bays.push([zz, e]); if (d !== null) zz = d + doorW / 2; }
  for (const s of [-1, 1]) {
    bays.forEach(([a, b], bi) => {
      const w = b - a, c = (a + b) / 2, x = s * (H + .03);
      kit.tbox(isNew ? M.wall : M.wall, x, .46, c, .06, .96, w);
      kit.box(M.wall, x, 1.86, c, .06, .26, w); kit.box(M.steel, s * (H - .002), .06, c, .012, .12, w);
      const nW = w > 2 ? 2 : 1, ww = Math.min(1.45, (w - .22) / nW - .1);
      for (let i = 0; i < nW; i++) {
        const wz = a + w * (i + .5) / nW; kit.box(M.glass, x, 1.335, wz, .012, .8, ww);
        for (const t of [-1, 1]) { kit.box(M.rubber, s * (H + .002), 1.335, wz + t * ww / 2, .03, .82, .03); kit.box(M.rubber, s * (H + .002), 1.335 + t * .4, wz, .03, .03, ww); }
        if (!isNew) kit.box(M.steel, s * (H + .004), 1.58, wz, .022, .022, ww); // the drop-sash rail
      }
      let p = a; for (let i = 0; i < nW; i++) { const wz = a + w * (i + .5) / nW, l = wz - ww / 2; kit.box(M.wall, x, 1.335, (p + l) / 2, .06, .82, l - p); p = wz + ww / 2; } kit.box(M.wall, x, 1.335, (p + b) / 2, .06, .82, b - p);

      // seats
      const endBay = bi === 0 || bi === bays.length - 1, pad = .1, room = w - pad * 2;
      const put = (sx, sz, yaw, k, mat) => { kit.add(sg[0], mat || seatM[k % seatM.length], [sx, 0, sz], [0, yaw, 0]); const f = .23; seats.push({ x: sx + Math.sin(yaw) * f, z: sz + Math.cos(yaw) * f, yaw, side: s, free: true }); };
      const wallYaw = -s * Math.PI / 2;
      const cab = endBay && bi === 0 && s > 0; // operator's cab side
      if (cab) { kit.box(M.steel, s * (H - .45), 1.1, a + Math.min(w, 1.0) / 2, .9, 2.2, Math.min(w, 1.0)); blocks.push([s > 0 ? H - .9 : -H, s > 0 ? H : -H + .9, a, a + Math.min(w, 1.0)]); }
      else if (spec.layout === 'L' && w > 2.4) {
        // conversational seating: a pair of forward- or back-facing seats by the window, then a bench along the wall
        const flip = (bi + (s > 0 ? 1 : 0)) % 2, dir = flip ? 1 : -1, z0 = flip ? a + pad : b - pad;
        const py = dir > 0 ? 0 : Math.PI, back = z0;
        for (let k = 0; k < 2; k++) put(s * (H - .27 - k * .45), back + dir * .03, py, spec.wood ? 2 : (bi + 1) % 2 ? 0 : 2);
        kit.box(M.steel, s * (H - .48), .5, back - dir * .0, .94, .86, .03);
        blocks.push([s > 0 ? H - .96 : -H, s > 0 ? H : -H + .96, Math.min(back, back + dir * .5), Math.max(back, back + dir * .5)]);
        const from = back + dir * 1.12, left = room - 1.12, m = Math.floor(left / .45);
        for (let k = 0; k < m; k++) put(s * (H - .075), from + dir * (.225 + k * .45), wallYaw, spec.wood || s > 0 ? k % 2 : (k + 1) % 2);
        kit.box(M.shell, s * (H - .29), .345, (from + from + dir * m * .45) / 2, .5, .06, m * .45 + .04); kit.box(M.shell, s * (H - .48), .345, back + dir * .25, .92, .06, .46); if (spec.wood) kit.box(M.end, s * (H - .48), .5, back - dir * .025, .94, .84, .02);
        const e = from + dir * m * .45; blocks.push([s > 0 ? H - .5 : -H, s > 0 ? H : -H + .5, Math.min(from, e), Math.max(from, e)]);
        kit.box(M.dark, s * (H - .2), .2, (from + e) / 2, .34, .28, Math.abs(e - from));
        kit.pipe(M.pole, [[s * (H - .97), .02, back], [s * (H - .97), 1, back], [s * (H - .97), 1.98, back], [s * (H - .8), 2.21, back]]); poles.push({ x: s * (H - .97), z: back });
      } else {
        const m = Math.floor(room / .45), st = c - m * .45 / 2;
        for (let k = 0; k < m; k++) put(s * (H - .075), st + (k + .5) * .45, wallYaw, spec.era === 'old' ? (k < 2 || k >= m - 2 ? 2 : (bi + (s > 0 ? 1 : 0)) % 2) : 0, spec.priority && (k === 0 || k === m - 1) ? prioM : null);
        blocks.push([s > 0 ? H - .5 : -H, s > 0 ? H : -H + .5, st, st + m * .45]); kit.box(M.dark, s * (H - .17), .2, c, .3, .3, m * .45);
        kit.box(isNew ? M.steel : M.shell, s * (H - .29), isNew ? .34 : .345, c, .5, isNew ? .03 : .06, m * .45 + .03);
      }
      // windscreens at the doorways
      for (const [e, t] of [[a, 1], [b, -1]]) {
        if ((bi === 0 && e === a) || (bi === bays.length - 1 && e === b)) continue;
        const z = e + t * .035;
        const X = x => s * (H - x), P = pts => kit.pipe(M.pole, pts.map(([x, y]) => [X(x), y, z]), .015);
        P([[.5, .3], [.5, 1.0], [.5, 1.75], [.42, 2.12], [.32, 2.2]]); kit.tube(M.pole, [X(.5), 0, z], [X(.5), .32, z], .015);
        if (spec.guard === 'bars') { P([[.5, 1.0], [.44, 1.22], [.3, 1.28], [.04, 1.28]]); for (let i = 0; i < 5; i++) kit.tube(M.pole, [X(.5), .42 + i * .13, z], [X(.03), .54 + i * .15, z], .011); }
        else if (spec.guard === 'wood') { kit.box(M.end, X(.25), .62, z, .47, .78, .03); P([[.02, 1.03], [.38, 1.03], [.5, .94], [.51, .6], [.5, .3], [.38, .21], [.02, .21]]); }
        else P([[.02, .98], [.3, .95], [.45, .82], [.52, .6], [.5, .44]]);
        poles.push({ x: s * (H - .5), z });
      }
      // overhead grab bar
      if (w > 1.2 && !cab) { const bx = s * (H - .56); kit.pipe(M.bar, [[bx, 2.2, a + .12], [bx, 1.98, a + .16], [bx, 1.93, a + .3], [bx, 1.93, c], [bx, 1.93, b - .3], [bx, 1.98, b - .16], [bx, 2.2, b - .12]], .017); bars.push({ x: bx, y: 1.93, a: a + .2, b: b - .2 }); }
      if (!isNew && spec.layout === 'bench') for (let z = a + .5; z < b - .4; z += .42) { const bx = s * (H - .56); kit.add(new THREE.TorusGeometry(.055, .009, 6, 16), M.bar, [bx, 1.84, z], [0, Math.PI / 2, 0]); }
      // ad cards in the cove
      if (w > 1.4 && !(isNew && s < 0)) for (let i = 0, m = Math.floor(w / 1.25); i < m; i++) { const mt = adMats[(adI++) % adMats.length]; const q = new THREE.PlaneGeometry(1.12, .27); q.rotateX(.42); q.rotateY(-s * Math.PI / 2); kit.add(q, mt, [s * (H - .075), 1.985, a + w * (i + .5) / m]); }
    });
    if (spec.decals) for (const d of doorZ) for (const t of [-1, 0, 1]) { const g = new THREE.ConeGeometry(.09, .22, 3); g.scale(1, 1, .02); g.rotateX(-Math.PI / 2); g.rotateY(s * -Math.PI / 2); kit.add(g, M.sill, [s * (H - .3), .004, d + t * .38]); }
    for (const d of doorZ) { // door headers and pockets
      kit.box(M.steel, s * (H + .02), 2.0, d, .1, .16, doorW + .1); kit.box(M.sill, s * (H - .03), .002, d, .07, .006, doorW);
      for (const t of [-1, 1]) kit.box(M.steel, s * (H + .01), .98, d + t * (doorW / 2 + .025), .08, 1.96, .05);
    }
  }
  // center poles
  const cz = []; doorZ.forEach((d, i) => { cz.push(d); if (i < doorZ.length - 1) cz.push((d + doorZ[i + 1]) / 2); });
  for (const z of cz) {
    if (spec.loop) { kit.tube(M.pole, [0, 0, z], [0, .75, z], .018); for (const t of [-1, 0, 1]) kit.pipe(M.pole, [[0, .72, z], [t * .02, .82, z + t * .05], [0, 1.05, z + t * .11], [0, 1.5, z + t * .11], [0, 1.72, z + t * .05], [0, 1.8, z]], .014); kit.tube(M.pole, [0, 1.78, z], [0, 2.25, z], .018); }
    else kit.tube(M.pole, [0, 0, z], [0, 2.25, z], .018);
    kit.add(new THREE.CylinderGeometry(.045, .05, .02, 16), M.bar, [0, .01, z]); kit.add(new THREE.CylinderGeometry(.045, .045, .02, 16), M.bar, [0, 2.24, z]); poles.push({ x: 0, z, center: true });
  }
  // end walls
  for (const s of [-1, 1]) {
    const z = s * (L / 2 + .02), gap = spec.open ? .72 : .4, dh = spec.open ? 2.02 : 1.9;
    for (const t of [-1, 1]) { kit.box(M.end, t * (gap + (H - gap) / 2), 1.12, z, H - gap, 2.24, .05); kit.box(M.steel, t * gap, dh / 2, z, .05, dh, .09); }
    kit.box(M.end, 0, (dh + 2.25) / 2, z, gap * 2, 2.25 - dh, .05);
    if (spec.open) { for (const t of [-1, 1]) for (let i = 0; i < 7; i++) kit.box(M.rubber, t * (gap + .03), 1.0, z + s * (.05 + i * .07), .06 + (i % 2) * .04, 2.0, .05); kit.box(M.floor, 0, -.04, z + s * .3, gap * 2, .09, .6); kit.box(M.ceil, 0, 2.04, z + s * .3, gap * 2, .04, .6); }
    else { kit.box(M.steel, 0, .5, z, .8, 1.0, .04); kit.box(M.steel, 0, 1.78, z, .8, .24, .04); for (const t of [-1, 1]) kit.box(M.steel, t * .33, 1.33, z, .14, .68, .04); kit.box(M.glass, 0, 1.33, z, .52, .68, .012); kit.box(M.bar, .27, 1.02, z - s * .04, .03, .14, .05); }
  }
  const stat = kit.build(); group.add(stat);

  // sliding doors
  const leaves = [], dk = (dir) => { const k = new Kit(), w = doorW / 2, hW = w * .56; k.box(M.steel, 0, .45, 0, .035, .9, w); k.box(M.steel, 0, 1.78, 0, .035, .3, w); for (const t of [-1, 1]) k.box(M.steel, 0, 1.265, t * (w / 2 - (w - hW) / 4), .035, .75, (w - hW) / 2); k.box(M.glass, 0, 1.265, 0, .01, .75, hW); k.box(M.rubber, 0, .965, dir * (w / 2 - .008), .045, 1.93, .018); return k; };
  const lampM = spec.doorLights ? new THREE.MeshBasicMaterial({ color: '#dfe8ff' }) : null;
  for (const s of [-1, 1]) for (const d of doorZ) for (const dir of [1, -1]) {
    const o = dk(dir).build(false); o.position.set(s * (H + .035), 0, d - dir * doorW / 4); o.userData = { side: s, dir, z0: o.position.z }; group.add(o); leaves.push(o);
    if (lampM) { const l = new THREE.Mesh(new THREE.BoxGeometry(.02, 1.7, .025), lampM); l.position.set(s * (H - .035), 1.0, d - dir * (doorW / 2 + .03)); group.add(l); }
  }
  // signs that change while you ride
  const live = signs(spec, route, data, group, bays, doorZ);
  // neighbouring cars seen through the end windows
  for (const s of [-1, 1]) { const c = stat.clone(); c.traverse(o => { o.castShadow = false; }); c.position.z = s * (L + (spec.open ? .62 : .75)); group.add(c); }
  return {
    group, spec, M, seats, poles, bars, blocks, doorZ, live, L, H, leaves, lampM,
    setDoors(side, k) { for (const o of leaves) if (o.userData.side === side) o.position.z = o.userData.z0 - o.userData.dir * k * (doorW / 2 - .03); },
  };
}
let adI = 0; const adMats = Array.from({ length: 8 }, (_, i) => { const t = ad(i); return new THREE.MeshStandardMaterial({ map: t, roughness: .5, emissive: '#fff', emissiveMap: t, emissiveIntensity: .12 }); });

function signs(spec, route, data, group, bays, doorZ) {
  const H = spec.half, L = spec.len, list = [], glow = (t, i = 1) => new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(i, i, i) });
  const plane = (w, h, m, p, yaw, tilt = 0) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(tilt), m); o.position.set(...p); o.rotation.y = yaw; group.add(o); return o; };
  const state = { stops: [], i: 0, at: false, to: '' };
  const N = i => data.stops[state.stops[i]]?.n || '';
  if (spec.era === 'old') {
    const map = new THREE.MeshStandardMaterial({ map: systemMap(data), roughness: .35 });
    for (const s of [-1, 1]) {
      const [a, b] = bays[s > 0 ? 1 : bays.length - 2], w = b - a; plane(.5, .61, map, [s * (H - .004), 1.35, a + w / 2], -s * Math.PI / 2);
      const t = canvas(256, 128, (g, w, h) => { g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, w, h); bullet(g, 64, 64, 46, route); g.fillStyle = '#fff'; });
      const roll = canvas(640, 128, () => { }); list.push([roll, (g, w, h) => { g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, w, h); bullet(g, 66, 64, 46, route); g.fillStyle = '#f4f4ee'; g.textBaseline = 'middle'; const to = state.to.split('-')[0]; fit(g, to, w - 160, 50); g.fillText(to, 136, 67); }]);
      for (const d of doorZ) plane(.62, .124, new THREE.MeshStandardMaterial({ map: roll, roughness: .4, emissive: '#fff', emissiveMap: roll, emissiveIntensity: .45 }), [s * (H - .032), 2.0, d], -s * Math.PI / 2);
    }
  } else {
    const strip = canvas(2048, 176, () => { });
    list.push([strip, (g, w, h) => {
      const paper = spec.sign === 'strip'; g.fillStyle = paper ? '#f5f5f1' : '#07090c'; g.fillRect(0, 0, w, h); bullet(g, 78, h / 2, 54, route);
      const all = state.stops, from = paper ? 0 : Math.max(0, state.i - (state.at ? 0 : 1)), vis = paper ? all.length : Math.min(11, all.length - from), x0 = 180, x1 = w - 210, y = h - 42;
      g.strokeStyle = route.color; g.lineWidth = 11; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
      for (let k = 0; k < vis; k++) {
        const i = from + k, x = x0 + (vis > 1 ? k / (vis - 1) : 0) * (x1 - x0), next = i === state.i, done = i < state.i;
        g.fillStyle = next ? '#ff9d1c' : done ? '#777' : paper ? '#c23a10' : '#46e06a'; g.beginPath(); g.arc(x, y, next ? 13 : 8.5, 0, 7); g.fill();
        g.save(); g.translate(x + 3, y - 20); g.rotate(-.62); g.fillStyle = paper ? (next ? '#000' : '#333') : next ? '#ffb347' : '#e6e6e6'; g.font = `${next ? 700 : 500} ${paper ? Math.min(19, 640 / vis) : 23}px ${FONT}`; const n = N(i); g.fillText(n.length > 20 ? n.split('-')[0] : n, 0, 0); g.restore();
      }
    }]);
    const tick = canvas(1024, 96, () => { });
    list.push([tick, (g, w, h) => { g.fillStyle = '#0a0806'; g.fillRect(0, 0, w, h); g.fillStyle = spec.led; g.textBaseline = 'middle'; const t = `${state.at ? 'THIS IS ' : 'NEXT STOP: '}${N(state.i).toUpperCase()}`; fit(g, t, w - 50, 56); g.textAlign = 'center'; g.fillText(t, w / 2, h / 2 + 2); g.globalCompositeOperation = 'destination-out'; g.globalAlpha = .55; for (let x = 0; x < w; x += 5) g.fillRect(x, 0, 1.4, h); for (let y = 0; y < h; y += 5) g.fillRect(0, y, w, 1.4); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }]);
    for (const s of [-1, 1]) {
      bays.forEach(([a, b], i) => { if (b - a < 1.9 || s > 0) return; const w = Math.min(2.2, b - a - .3); plane(w, w * .086, glow(strip, spec.sign === 'strip' ? .85 : 1.25), [s * (H - .006), 1.845, (a + b) / 2], -s * Math.PI / 2); });
      plane(.95, .09, glow(tick, 1.7), [0, 2.1, s * (L / 2 - .012)], s > 0 ? Math.PI : 0);
    }
    if (spec.sign === 'screen') { const scr = canvas(768, 256, () => { }); list.push([scr, (g, w, h) => { g.fillStyle = '#0d1420'; g.fillRect(0, 0, w, h); bullet(g, 118, 128, 78, route); g.fillStyle = '#9fb4cc'; g.font = `500 36px ${FONT}`; g.fillText(state.at ? 'This is' : 'Next stop', 236, 82); g.fillStyle = '#fff'; fit(g, N(state.i), w - 270, 62); g.fillText(N(state.i), 236, 150); g.fillStyle = '#9fb4cc'; g.font = `500 28px ${FONT}`; g.fillText('to ' + state.to.split('-')[0], 236, 206); }]); for (const d of doorZ) for (const f of [0, Math.PI]) { const o = plane(.62, .207, glow(scr, 1.15), [0, 2.07, d + (f ? -.3 : .3)], f); const bx = new THREE.Mesh(new THREE.BoxGeometry(.66, .235, .04), new THREE.MeshStandardMaterial({ color: '#15181d', roughness: .4 })); bx.position.copy(o.position); bx.position.z += f ? .025 : -.025; group.add(bx); } }
  }
  return { set(s) { Object.assign(state, s); for (const [t, d] of list) { const c = t.image; d(t.userData.g, c.width, c.height); t.needsUpdate = true; } } };
}
