// Floor, ceiling, walls, windows, door frames and end walls of the newer numbered-line cars. Sizes come from D in ntt.js.
import * as THREE from 'three';
import { Kit } from './car.js';
import { canvas, brushed, rnd } from './textures.js';

const S = (p) => new THREE.MeshStandardMaterial(p);
const GRIME = 3.9; // metres of ceiling covered by one repeat of the grime

const floorTex = () =>
  canvas(1024, 1024, (g, w, h) => {
    g.fillStyle = '#343438';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      // where feet have worn it lighter
      const x = rnd(w), y = rnd(h), r = rnd(170, 50), gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, i % 2 ? 'rgba(98,92,90,.10)' : 'rgba(0,0,0,.13)');
      gr.addColorStop(1, 'rgba(60,60,60,0)');
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const fleck = (n, colors, a, b) => {
      for (let i = 0; i < n; i++) {
        g.fillStyle = colors[i % colors.length];
        const s = rnd(b, a);
        g.save();
        g.translate(rnd(w), rnd(h));
        g.rotate(rnd(3));
        g.fillRect(0, 0, s, s * rnd(1.1, 0.5));
        g.restore();
      }
    };
    fleck(9000, ['#222226', '#46464d', '#29292e'], 1, 3);
    fleck(2600, ['#77757a', '#8d8a8c', '#5d5b62'], 0.8, 2);
    fleck(1500, ['#d9d6d2', '#f1efec', '#b9b5b3'], 1.2, 3);
    fleck(130, ['#f4f2ee', '#dcd8d2'], 2.8, 4.4);
  }, { repeat: [1, 1] });

// across: 0 is the middle of the car and 1 is the wall; along: repeats every GRIME metres
const ceilTex = (half, D) =>
  canvas(1024, 512, (g, w, h) => {
    const Y = (x) => (x / half) * h;
    g.fillStyle = '#f6f3ee';
    g.fillRect(0, 0, w, h);
    const smear = (x, y, rx, ry, a) => {
      for (const o of [-w, 0, w]) {
        g.save();
        g.translate(x + o, y);
        g.scale(rx, ry);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
        gr.addColorStop(0, `rgba(96,82,66,${a})`);
        gr.addColorStop(1, 'rgba(96,82,66,0)');
        g.fillStyle = gr;
        g.fillRect(-1, -1, 2, 2);
        g.restore();
      }
    };
    const [s0, s1] = D.slot;
    // soot blown out of the air slots
    for (let i = 0; i < 46; i++) smear(rnd(w), Y(s0 - rnd(0.03)), rnd(130, 30), rnd(26, 8), rnd(0.34, 0.12));
    for (let i = 0; i < 60; i++) smear(rnd(w), Y(s1 + rnd(0.06)), rnd(150, 30), rnd(34, 10), rnd(0.36, 0.14));
    // the side panels are smudged all over, the middle one only a little
    for (let i = 0; i < 60; i++) smear(rnd(w), Y(rnd(0.9, 0.56)), rnd(190, 40), rnd(40, 10), rnd(0.2, 0.05));
    for (let i = 0; i < 26; i++) smear(rnd(w), Y(rnd(0.46)), rnd(200, 60), rnd(60, 16), rnd(0.05, 0.01));
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(58,46,34,${rnd(0.22, 0.06)})`; // flecks where the panel meets the light
      g.fillRect(rnd(w), Y(0.872) + rnd(4), rnd(5, 1), rnd(1.8, 0.8));
    }
    g.strokeStyle = 'rgba(70,58,46,.16)';
    for (let i = 0; i < 22; i++) {
      const x = rnd(w - 80), y = Y(rnd(0.86, 0.56));
      g.lineWidth = rnd(2, 0.6);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + rnd(80, 20), y + rnd(5, -5));
      g.stroke();
    }
  }, { repeat: [1, 1] });

// the loudspeaker, its hatch and the screws, drawn on clear
const speakerTex = () =>
  canvas(512, 512, (g, w) => {
    g.clearRect(0, 0, w, w);
    g.strokeStyle = 'rgba(34,30,28,.9)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(20, 30);
    g.lineTo(492, 30);
    g.lineTo(492, 482);
    g.lineTo(110, 482);
    g.lineTo(20, 350);
    g.closePath();
    g.stroke();
    const dot = (x, y, r, c) => {
      g.fillStyle = c;
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    };
    for (const [x, y] of [[40, 54], [472, 54], [472, 458], [126, 460]]) dot(x, y, 5, '#4a443f');
    const cx = 246, cy = 246;
    dot(cx + 2, cy + 4, 136, 'rgba(60,50,40,.35)');
    dot(cx, cy, 132, '#efede9');
    for (let x = -88; x <= 88; x += 11)
      for (let y = -88; y <= 88; y += 11) if (Math.abs(x) + Math.abs(y) < 128) dot(cx + x + ((y / 11) % 2 ? 0 : 5.5), cy + y, 3.3, '#4d4845');
    for (let i = 0; i < 4; i++) dot(cx + Math.cos(i * 1.571 + 0.7) * 114, cy + Math.sin(i * 1.571 + 0.7) * 114, 6, '#8b8680');
  });

export function shellMaterials(spec) {
  const D = { slot: [0.46, 0.53] };
  const br = brushed([1, 1]),
    grain = canvas(256, 256, (g, w, h) => {
      g.fillStyle = '#d2d1ce';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        const v = rnd(226, 192) | 0;
        g.fillStyle = `rgba(${v},${v},${v - 3},.35)`;
        g.fillRect(rnd(w, -60), rnd(h), rnd(200, 40), rnd(1, 0.4));
      }
    });
  const m = {
    steel: S({ map: grain, metalness: 0.5, roughness: 0.6, roughnessMap: br, envMapIntensity: 1.5 }),
    alu: S({ color: '#e8e9ea', metalness: 0.4, roughness: 0.4, envMapIntensity: 1.4 }),
    wall: S({ color: '#ebe9ec', roughness: 0.36, side: THREE.DoubleSide }),
    ceil: S({ map: ceilTex(spec.half, D), roughness: 0.45, side: THREE.DoubleSide }),
    floor: S({ map: floorTex(), roughness: 0.4 }),
    dark: S({ color: '#17181a', roughness: 0.8 }),
    rubber: S({ color: '#17181a', roughness: 0.85 }),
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
    speaker: S({ map: speakerTex(), transparent: true, roughness: 0.6, depthWrite: false }),
    sill: S({ color: '#e8c21c', roughness: 0.7 }),
    lampR: new THREE.MeshBasicMaterial({ color: '#ff2233' }),
    lampY: S({ color: '#d99a12', emissive: '#a86400', emissiveIntensity: 0.35, roughness: 0.25 }),
    light: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    flick: new THREE.MeshBasicMaterial({ color: '#fff6e2' }),
  };
  m.end = m.wall;
  for (const k of ['light', 'flick', 'lampR', 'speaker']) m[k].userData.noShadow = true;
  m.light.color.multiplyScalar(2.2);
  m.flick.color.multiplyScalar(2.2);
  return m;
}

// ---- rounded rectangles, whole or with a hole, pressed out to a depth
const rr = (P, x0, y0, x1, y1, r) => {
  const p = new P();
  p.moveTo(x0 + r, y0);
  p.lineTo(x1 - r, y0);
  p.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0);
  p.lineTo(x1, y1 - r);
  p.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2);
  p.lineTo(x0 + r, y1);
  p.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI);
  p.lineTo(x0, y0 + r);
  p.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5);
  return p;
};
const rect = (P, x0, y0, x1, y1) => new P([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p) => new THREE.Vector2(...p)));
const plate = (shape, holes, depth, bevel = 0) => {
  shape.holes.push(...holes);
  return new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel,
    curveSegments: 4,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 1,
  });
};
const ring = (x0, y0, x1, y1, r, t, depth) =>
  plate(rr(THREE.Shape, x0 - t, y0 - t, x1 + t, y1 + t, r + t), [rr(THREE.Path, x0, y0, x1, y1, r)], depth);

export function shell(C) {
  const { kit, M, H, L, D, bays, doorZ, doorW, group } = C,
    SM = THREE.Shape,
    PT = THREE.Path,
    wins = [];

  // a surface run along the car from z0 to z1, following [x, y] points; uv suits the grime
  const run = (mat, pts, s, z0, z1, clean) => {
    const p = [], u = [], idx = [];
    pts.forEach(([x, y], i) => {
      for (const z of [z0, z1]) {
        p.push(s * x, y, z);
        u.push(z / GRIME, 1 - (clean ? x * 0.3 : x) / H);
      }
      if (i) {
        const a = i * 2 - 2;
        s < 0 ? idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) : idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    kit.add(g, mat);
  };

  // ---- floor
  kit.tbox(M.floor, 0, -0.05, 0, H * 2 + 0.1, 0.1, L, 1.6);
  for (const z of [-L / 2 + 2.05, 1.3, L / 2 - 2.05]) kit.add(new THREE.CylinderGeometry(0.075, 0.075, 0.004, 14), M.steel, [0.16, 0.002, z]);

  // ---- ceiling
  const bulk = L / 2 - D.sign; // where the ceiling drops, with the sign on its face
  const [s0, s1] = D.slot;
  for (const s of [-1, 1]) {
    run(M.ceil, [[0, D.ceil], [s0, D.ceil]], s, -bulk, bulk);
    // the air slot: a black groove between two aluminium trims, with a rib down it
    run(M.dark, [[s0, D.ceil], [s0, D.ceil + 0.03], [s1, D.ceil + 0.03], [s1, 2.235]], s, -bulk, bulk);
    kit.box(M.alu, s * (s0 - 0.009), D.ceil - 0.004, 0, 0.02, 0.012, bulk * 2);
    kit.box(M.alu, s * (s1 + 0.012), 2.232, 0, 0.026, 0.014, bulk * 2);
    kit.box(M.alu, s * (s1 + 0.052), 2.226, 0, 0.012, 0.01, bulk * 2);
    kit.box(M.alu, s * ((s0 + s1) / 2 + 0.004), D.ceil + 0.004, 0, 0.012, 0.01, bulk * 2);
    const [, b, c] = D.side;
    run(M.ceil, [D.side[0], b, [b[0] + 0.03, b[1] - 0.012], [c[0] - 0.006, c[1] + 0.016], c], s, -L / 2, L / 2);
    // the light: one long lens, its clips and joints
    const [la, lb] = D.light,
      mid = [(la[0] + lb[0]) / 2, (la[1] + lb[1]) / 2 - 0.012],
      n = Math.round(L / 1.2);
    for (let i = 0; i < n; i++) {
      const z0 = -L / 2 + (i * L) / n,
        z1 = z0 + L / n;
      run(s > 0 && i === 3 ? M.flick : M.light, [la, mid, lb], s, z0, z1);
      if (i) {
        kit.box(M.ceil, s * mid[0], mid[1] + 0.004, z0, 0.1, 0.018, 0.018);
        kit.box(M.alu, s * lb[0], lb[1] - 0.004, z0, 0.01, 0.014, 0.04);
      }
      kit.box(M.dark, s * la[0], la[1] - 0.004, (z0 + z1) / 2, 0.012, 0.01, 0.012);
    }
    kit.box(M.alu, s * (la[0] - 0.002), la[1], 0, 0.008, 0.012, L);
    // the slanted panel under the light, and its two frames
    const [ca, cb] = D.cove,
      len = Math.hypot(cb[0] - ca[0], cb[1] - ca[1]),
      tilt = -s * Math.atan2(cb[0] - ca[0], ca[1] - cb[1]);
    run(M.wall, [lb, ca, cb], s, -L / 2, L / 2);
    for (const [x, y, k] of [[...ca, 1], [...cb, -1]]) {
      const u = [(cb[0] - ca[0]) / len, (cb[1] - ca[1]) / len];
      kit.box(M.alu, s * (x + u[0] * k * 0.006 + u[1] * 0.006), y + u[1] * k * 0.006 - u[0] * 0.006, 0, 0.012, 0.014, L, [0, 0, -tilt]);
    }
    kit.box(M.alu, s * (H - 0.019), D.doorH - 0.006, 0, 0.052, 0.026, L);
  }
  for (let z = -bulk + 1.05; z < bulk - 0.4; z += 1.2) if (Math.abs(z - 0.9) > 0.3) kit.box(M.dark, 0, D.ceil - 0.0005, z, s0 * 2 - 0.03, 0.002, 0.004);
  for (const z of [-bulk + 0.52, 0.9, bulk - 0.52]) {
    const g = new THREE.PlaneGeometry(0.5, 0.5);
    g.rotateX(Math.PI / 2);
    kit.add(g, M.speaker, [0, D.ceil - 0.003, z], [0, z > 0 ? Math.PI : 0, 0]);
  }
  for (const s of [-1, 1]) {
    // the box the sign is on, then the lower ceiling as far as the end wall
    const box = plate(rr(SM, -0.62, 2.06, 0.62, 2.29, 0.02), [], 0.14, 0.008);
    kit.add(box, M.ceil, [0, 0, s * (bulk + 0.14)], [0, s > 0 ? Math.PI : 0, 0]);
    for (const t of [-1, 1]) {
      run(M.ceil, [[0, 2.18], [0.81, 2.18]], t, s > 0 ? bulk + 0.06 : -L / 2, s > 0 ? L / 2 : -bulk - 0.06, true);
      kit.box(M.ceil, t * 0.7, 2.215, s * (bulk + 0.07), 0.2, 0.075, 0.02);
    }
    kit.box(M.dark, 0, 2.1795, s * (bulk + 0.62), 1.5, 0.002, 0.005);
    kit.add(new THREE.CylinderGeometry(0.075, 0.08, 0.008, 14), M.alu, [0, 2.177, s * (bulk + 0.36)]);
  }

  // ---- side walls
  for (const s of [-1, 1]) {
    const yaw = (-s * Math.PI) / 2,
      // stands a pressed plate on this wall: its face ends up `out` metres into the car
      on = (g, mat, depth, out) => kit.add(g, mat, [s * (H - out + depth), 0, 0], [0, yaw, 0]);
    bays.forEach(([a, b], bi) => {
      const first = bi === 0,
        last = bi === bays.length - 1,
        endBay = first || last,
        w = b - a;
      let za = a + D.pier,
        zb = b - D.pier;
      if (endBay) {
        // clear of the leaf that slides behind the wall, and close to the end of the car
        za = first ? a + 0.14 : a + 0.68;
        zb = first ? b - 0.68 : b - 0.14;
      }
      const has = zb - za > 0.7 && !(first && s > 0),
        [y0, y1] = D.win,
        m = endBay ? 0.11 : 0.15; // from the edge of the pod to the glass
      const X = (z) => s * z,
        span = (z0, z1) => (s > 0 ? [z0, z1] : [-z1, -z0]);
      const [wa, wb] = span(a, b),
        [pa, pb] = span(za, zb),
        [ga, gb] = span(za + m, zb - m);
      on(plate(rect(SM, wa, 0, wb, D.doorH + 0.03), has ? [rect(PT, ga - 0.05, y0 - 0.05, gb + 0.05, y1 + 0.05)] : [], 0.014), M.wall, 0.014, 0);
      if (has) {
        wins.push([s, (za + zb) / 2, zb - za - m * 2]);
        on(plate(rr(SM, pa, 0.8, pb, D.doorH - 0.012, 0.1), [rr(PT, ga - 0.024, y0 - 0.024, gb + 0.024, y1 + 0.024, 0.09)], D.pod + 0.012, 0.016), M.wall, D.pod + 0.012, D.pod);
        on(ring(ga, y0, gb, y1, 0.07, 0.022, 0.03), M.alu, 0.03, D.pod - 0.012);
        on(ring(ga + 0.007, y0 + 0.007, gb - 0.007, y1 - 0.007, 0.063, 0.008, 0.05), M.rubber, 0.05, D.pod - 0.018);
        const gw = zb - za - m * 2;
        kit.box(M.glass, s * (H + 0.004), (y0 + y1) / 2, (za + zb) / 2, 0.008, y1 - y0, gw);
        // some windows have an upper part that tips in
        if ((bi + (s > 0 ? 1 : 0)) % 2) {
          kit.box(M.alu, s * (H - 0.012), y1 - 0.17, (za + zb) / 2, 0.034, 0.03, gw);
          kit.box(M.rubber, s * (H - 0.012), y1 - 0.189, (za + zb) / 2, 0.026, 0.01, gw);
          for (const t of [-1, 1]) kit.box(M.alu, s * (H - 0.036), y1 - 0.15, (za + zb) / 2 + t * gw * 0.36, 0.02, 0.02, 0.07);
        } else if (!endBay) kit.box(M.rubber, s * (H - 0.004), (y0 + y1) / 2, (za + zb) / 2, 0.02, y1 - y0, 0.014);
        // the sill slopes down behind the seats
        const sill = new SM([[0, 0.93], [0.04, 0.912], [0.075, 0.865], [0.078, 0.8], [0, 0.8]].map((p) => new THREE.Vector2(...p)));
        const sg = new THREE.ExtrudeGeometry(sill, { depth: zb - za - 0.03, bevelEnabled: false });
        // shape x runs into the car, extrusion runs along it
        kit.add(sg, M.wall, [s * (H - 0.012), 0, s > 0 ? zb - 0.015 : za + 0.015], [0, s > 0 ? Math.PI : 0, 0]);
      } else {
        // an equipment hatch where there is no window
        const [ha, hb] = span((a + b) / 2 - 0.3, (a + b) / 2 + 0.3);
        on(ring(ha, 0.95, hb, 1.7, 0.02, 0.004, 0.003), M.dark, 0.003, 0.0015);
        kit.box(M.alu, s * (H - 0.004), 1.3, (a + b) / 2 + 0.24, 0.01, 0.07, 0.035);
      }
      if (!endBay)
        // seams between the wall panels
        for (const z of [za - 0.02, zb + 0.02]) kit.box(M.dark, s * (H - 0.0002), 1.36, z, 0.002, 1.05, 0.003);
      kit.box(M.steel, s * (H - 0.004), 0.06, (a + b) / 2, 0.012, 0.12, w);
      kit.box(M.dark, s * (H - 0.006), 0.004, (a + b) / 2, 0.03, 0.008, w);
    });

    // ---- door frames
    for (const d of doorZ) {
      for (const t of [-1, 1]) {
        const e = d + (t * doorW) / 2;
        kit.box(M.steel, s * (H + 0.0015), D.doorH / 2, e + t * 0.055, 0.019, D.doorH, 0.11);
        kit.box(M.steel, s * (H + 0.004), D.doorH / 2, e + t * 0.006, 0.04, D.doorH, 0.014);
        kit.box(M.rubber, s * (H + 0.012), D.doorH / 2, e - t * 0.004, 0.012, D.doorH, 0.008);
        for (let y = 0.2; y < 1.8; y += 0.26) kit.box(M.dark, s * (H - 0.0085), y, e + t * 0.1, 0.002, 0.007, 0.007);
        kit.add(new THREE.SphereGeometry(0.0125, 6, 5), M.lampR, [s * (H - 0.022), D.doorH - 0.026, e + t * 0.045]);
        kit.add(new THREE.CylinderGeometry(0.016, 0.016, 0.01, 8), M.alu, [s * (H - 0.022), D.doorH - 0.02, e + t * 0.045]);
      }
      // the header, with its two hatches and the yellow lamp
      kit.box(M.steel, s * (H + 0.035), D.doorH + 0.02, d, 0.09, 0.045, doorW);
      kit.box(M.steel, s * (H - 0.026), D.doorH - 0.013, d, 0.062, 0.034, doorW + 0.22);
      for (const t of [-1, 1]) {
        kit.box(M.dark, s * (H - 0.0575), D.doorH - 0.013, d + t * 0.27, 0.001, 0.024, 0.302);
        kit.box(M.alu, s * (H - 0.0585), D.doorH - 0.013, d + t * 0.27, 0.002, 0.021, 0.299);
        kit.box(M.dark, s * (H - 0.0598), D.doorH - 0.013, d + t * 0.25, 0.002, 0.007, 0.045);
      }
      kit.add(new THREE.CylinderGeometry(0.024, 0.028, 0.008, 10), M.alu, [s * (H - 0.03), D.doorH - 0.033, d]);
      kit.add(new THREE.SphereGeometry(0.018, 8, 5), M.lampY, [s * (H - 0.03), D.doorH - 0.036, d], [0, 0, 0], [1, 0.6, 1]);
      // threshold
      kit.box(M.steel, s * (H + 0.01), 0.002, d, 0.13, 0.008, doorW);
      for (let i = 0; i < 4; i++) kit.box(M.dark, s * (H - 0.035 + i * 0.022), 0.0062, d, 0.006, 0.001, doorW);
      kit.box(M.sill, s * (H - 0.064), 0.0015, d, 0.018, 0.005, doorW);
    }
  }

  // ---- end walls
  const gates = [],
    W = [0.64, 1.02, 0.98, 1.64]; // the window beside the doorway: x from, x to, y from, y to
  for (const s of [-1, 1]) {
    const zf = s * (L / 2 - 0.005), // the face
      yaw = s > 0 ? Math.PI : 0,
      on = (g, mat, depth, out = 0) => kit.add(g, mat, [0, 0, zf + s * (depth - out)], [0, yaw, 0]);
    const wall = rect(SM, -H - 0.06, 0, H + 0.06, D.ceil + 0.03),
      holes = [rect(PT, -D.end, 0.0001, D.end, D.endH)];
    for (const t of [-1, 1]) {
      const [x0, x1] = t > 0 ? [W[0], W[1]] : [-W[1], -W[0]];
      holes.push(rr(PT, x0 - 0.02, W[2] - 0.02, x1 + 0.02, W[3] + 0.02, 0.09));
      on(ring(x0, W[2], x1, W[3], 0.07, 0.03, 0.03), M.alu, 0.03, 0.012);
      on(ring(x0 + 0.006, W[2] + 0.006, x1 - 0.006, W[3] - 0.006, 0.064, 0.007, 0.03), M.rubber, 0.03, 0.006);
      kit.box(M.glass, (x0 + x1) / 2, (W[2] + W[3]) / 2, zf + s * 0.02, x1 - x0, W[3] - W[2], 0.008);
      kit.box(M.steel, t * (D.end + 0.022), D.endH / 2, zf + s * 0.018, 0.044, D.endH, 0.06);
      kit.box(M.steel, t * ((D.end + H) / 2 + 0.02), 0.06, zf - s * 0.004, H - D.end - 0.04, 0.12, 0.01);
    }
    on(plate(wall, holes, 0.04), M.end, 0.04);
    kit.box(M.steel, 0, D.endH + 0.02, zf + s * 0.018, D.end * 2 + 0.088, 0.04, 0.06);
    kit.box(M.steel, 0, 0.003, zf + s * 0.19, D.end * 2, 0.008, 0.4); // the plate between the cars
    // the two leaves of the door, ours and then theirs across the gap
    for (const t of [-1, 1]) {
      const k = new Kit(),
        w = D.end;
      for (const far of [0, 1]) {
        const f = far ? -s : s, // which way is out of the car this door belongs to
          at = far ? s * 0.66 : 0, // theirs is this much further on
          put = (g, mat, depth, out = 0) => k.add(g, mat, [0, 0, at + f * (depth - out)], [0, f > 0 ? Math.PI : 0, 0]);
        const x = 0.115,
          y = [0.92, 1.64];
        put(plate(rect(SM, -w / 2 + 0.003, 0.012, w / 2 - 0.003, D.endH), [rr(PT, -x - 0.01, y[0] - 0.01, x + 0.01, y[1] + 0.01, 0.1)], 0.03), M.steel, 0.03);
        put(ring(-x, y[0], x, y[1], 0.095, 0.03, 0.02), M.steel, 0.02, 0.008);
        put(ring(-x + 0.005, y[0] + 0.005, x - 0.005, y[1] - 0.005, 0.09, 0.006, 0.02), M.rubber, 0.02, 0.004);
        k.box(M.glass, 0, (y[0] + y[1]) / 2, at + f * 0.015, x * 2, y[1] - y[0], 0.008);
        k.box(M.rubber, -t * (w / 2 - 0.005), D.endH / 2, at + f * 0.012, 0.012, D.endH - 0.02, 0.036);
        k.box(M.steel, -t * (w / 2 - 0.05), 0.985, at - f * 0.004, 0.06, 0.12, 0.01);
        k.box(M.steel, -t * (w / 2 - 0.075), 0.985, at - f * 0.034, 0.1, 0.018, 0.014);
        k.box(M.steel, -t * (w / 2 - 0.045), 0.985, at - f * 0.018, 0.018, 0.018, 0.03);
      }
      const o = k.build(false);
      o.position.set((t * w) / 2, 0, s * (L / 2 + 0.045));
      group.add(o);
      gates.push({ o, end: s, dir: t });
    }
  }
  C.wins = wins; // [side, z of the middle, width], for anyone who wants to mark the glass
  return { gates, wins };
}
