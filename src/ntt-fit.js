// Seats, grab rails, poles and doors of the newer numbered-line cars. Distances written "in" are measured from the wall.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Kit } from './car.js';
import { canvas, rnd } from './textures.js';

const PITCH = 0.45, // room for one rider
  BACK = 0.075, // gap between the wall and the seat back
  TUBE = 0.0165;

const std = (p) => new THREE.MeshStandardMaterial(p);

export function fitMaterials() {
  const holes = canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#c3beb2';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#26241f';
    for (let r = 0; r < 14; r++)
      for (let c = 0; c < 14; c++) {
        g.beginPath();
        g.arc(16 + c * 17.2, 16 + r * 17.2, 4.4, 0, 7);
        g.fill();
      }
  });
  // one door leaf from top to bottom: fine horizontal grain, scratches, and grime that gathers near the floor
  const leaf = canvas(512, 1536, (g, w, h) => {
    g.fillStyle = '#c3c2bd';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5200; i++) {
      const v = rnd(225, 145) | 0;
      g.fillStyle = `rgba(${v},${v},${v - 5},.2)`;
      g.fillRect(rnd(w, -120), rnd(h), rnd(260, 40), rnd(1.6, 0.6));
    }
    const low = g.createLinearGradient(0, h * 0.6, 0, h);
    low.addColorStop(0, 'rgba(70,66,60,0)');
    low.addColorStop(0.55, 'rgba(70,66,60,.24)');
    low.addColorStop(1, 'rgba(58,52,45,.42)');
    g.fillStyle = low;
    g.fillRect(0, h * 0.6, w, h * 0.4);
    const blot = (x, y, rx, ry, c, a) => {
      g.save();
      g.translate(x, y);
      g.scale(rx, ry);
      const r = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      r.addColorStop(0, `rgba(${c},${a})`);
      r.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = r;
      g.fillRect(-1, -1, 2, 2);
      g.restore();
    };
    for (let i = 0; i < 16; i++) blot(rnd(w), rnd(h, h * 0.68), rnd(110, 30), rnd(80, 24), '54,50,46', rnd(0.2, 0.06));
    for (let i = 0; i < 46; i++) blot(rnd(w * 0.95, w * 0.05), rnd(h * 0.97, h * 0.7), rnd(11, 2), rnd(15, 2), '132,84,34', rnd(0.55, 0.2));
    for (let i = 0; i < 34; i++) {
      g.strokeStyle = i % 3 ? 'rgba(240,240,236,.35)' : 'rgba(60,58,54,.25)';
      g.lineWidth = rnd(1.5, 0.5);
      const x = rnd(w),
        y = rnd(h, h * 0.35);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + rnd(50, -50), y + rnd(110, -110));
      g.stroke();
    }
    g.fillStyle = '#17181a'; // the rubber takes its color from here
    g.fillRect(0, 0, 12, 12);
  });
  // beads of condensation, a few of them running
  const wet = canvas(256, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const haze = g.createLinearGradient(0, 0, 0, h);
    haze.addColorStop(0, 'rgba(215,222,222,.16)');
    haze.addColorStop(1, 'rgba(200,205,200,.07)');
    g.fillStyle = haze;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3600; i++) {
      const y = h * Math.pow(Math.random(), 1.25);
      g.fillStyle = i % 5 ? `rgba(235,240,240,${rnd(0.34, 0.1)})` : 'rgba(25,30,30,.3)';
      g.fillRect(rnd(w), y, rnd(2, 0.8), rnd(3, 1));
    }
    for (let i = 0; i < 38; i++) {
      g.fillStyle = `rgba(225,232,232,${rnd(0.16, 0.04)})`;
      g.fillRect(rnd(w), rnd(h * 0.7), rnd(2, 0.7), rnd(210, 40));
    }
  });
  return {
    pole: std({ color: '#eeeeec', metalness: 0.72, roughness: 0.27, envMapIntensity: 1.6 }),
    seat: std({ color: '#8a8fbd', roughness: 0.24, side: THREE.DoubleSide }),
    perf: std({ map: holes, roughness: 0.6, metalness: 0.2 }),
    leaf: std({ map: leaf, color: '#e8e8e6', metalness: 0.45, roughness: 0.42, envMapIntensity: 1.4 }),
    doorGlass: new THREE.MeshStandardMaterial({ map: wet, transparent: true, roughness: 0.12, side: THREE.DoubleSide, depthWrite: false }),
  };
}

// The seat in section: how far it stands out from its back edge, and height.
const PROFILE = [
  [0.375, 0.335], [0.42, 0.35], [0.448, 0.385], [0.455, 0.415], [0.447, 0.438], [0.425, 0.449], [0.38, 0.45], [0.3, 0.44],
  [0.2, 0.43], [0.13, 0.432], [0.09, 0.45], [0.068, 0.49], [0.055, 0.55], [0.036, 0.66], [0.018, 0.78], [0.004, 0.835], [-0.02, 0.855], [-0.07, 0.857],
];
// One molded shell for the whole bench, running along x, facing +z like seatGeo does.
function benchGeo(places) {
  const w = places * PITCH,
    N = places * 4,
    M = PROFILE.length,
    pos = [],
    idx = [];
  for (let i = 0; i <= N; i++) {
    const c = 0.5 - 0.5 * Math.cos((i / 4) * Math.PI * 2), // 0 between two places, 1 in the middle of one
      e = Math.min(i, N - i) === 0 ? 1 : 0; // the outer edges are rolled over
    PROFILE.forEach(([d, y], j) => {
      const pan = j > 4 && j < 11 ? Math.sin(((j - 4) / 7) * Math.PI) : 0,
        back = j > 10 && j < 16 ? Math.sin(((j - 10) / 6) * Math.PI) : 0;
      pos.push((i / N - 0.5) * w, y - pan * 0.019 * c - e * 0.008, d - back * 0.018 * c - e * 0.006);
    });
  }
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M - 1; j++) {
      const a = i * M + j,
        b = a + M;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // the closed ends: the section with a thickness of a few centimetres
  const s = new THREE.Shape();
  PROFILE.forEach(([d, y], j) => (j ? s.lineTo(d, y) : s.moveTo(d, y)));
  s.lineTo(-0.07, 0.8);
  s.lineTo(-0.02, 0.6);
  s.lineTo(0.0, 0.42);
  s.lineTo(0.06, 0.375);
  const cap = (x) => {
    const c = new THREE.ShapeGeometry(s);
    c.rotateY(-Math.PI / 2); // section x becomes z
    c.translate(x, 0, 0);
    return c;
  };
  return mergeGeometries([g.toNonIndexed(), cap(-w / 2).toNonIndexed(), cap(w / 2).toNonIndexed()]);
}

export function fittings({ kit, M, H, D, bays, doorZ }) {
  const seats = [],
    poles = [],
    bars = [],
    blocks = [],
    geo = {},
    tube = (pts, r = TUBE) =>
      kit.add(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.2), pts.length * 2 + 2, r, 7),
        M.pole,
      ),
    cone = (x, y, z, r0 = 0.024, r1 = 0.034, h = 0.075) => kit.add(new THREE.CylinderGeometry(r1, r0, h, 10), M.alu, [x, y, z]);
  const R = D.rail;
  for (const s of [-1, 1])
    bays.forEach(([a, b], bi) => {
      const X = (d) => s * (H - d),
        yaw = (-s * Math.PI) / 2,
        ends = [bi === 0 ? null : a, bi === bays.length - 1 ? null : b], // null: the end wall of the car
        m = Math.floor((b - a - 0.2) / PITCH),
        mid = (a + b) / 2,
        st = mid - (m * PITCH) / 2,
        en = st + m * PITCH;
      // the bench
      geo[m] ||= benchGeo(m);
      kit.add(geo[m], M.seat, [X(BACK), 0, mid], [0, yaw, 0]);
      for (let k = 0; k < m; k++) seats.push({ x: X(BACK + 0.23), z: st + (k + 0.5) * PITCH, yaw, side: s, free: true });
      blocks.push([s > 0 ? H - 0.5 : -H, s > 0 ? H : -H + 0.5, st, en]);
      // what hangs under it
      kit.box(M.dark, X(0.17), 0.2, mid, 0.34, 0.27, en - st - 0.12);
      kit.box(M.dark, X(0.25), 0.35, mid, 0.42, 0.03, en - st - 0.04);
      for (const [z, t] of [[st, 1], [en, -1]]) kit.box(M.perf, X(0.19), 0.205, z + t * 0.19, 0.4, 0.29, 0.3);

      // the overhead rail bends down at the doorways and becomes the first pole of the bench
      const y = R.y,
        rx = X(R.x),
        z0 = ends[0] === null ? a + 0.14 : a + 0.045,
        z1 = ends[1] === null ? b - 0.14 : b - 0.045,
        run = [];
      const foot = (z, t) => [
        [X(0.3), 0.3, z],
        [X(0.42), 0.3, z],
        [X(0.485), 0.35, z],
        [X(0.5), 0.45, z],
        [X(0.535), 0.95, z],
        [X(0.535), 1.3, z],
        [X(0.515), 1.6, z + t * 0.012],
        [rx, 1.77, z + t * 0.05],
        [rx, 1.85, z + t * 0.12],
        [rx, y, z + t * 0.22],
      ];
      const roof = (z, t) => [
        [X(0.6), 2.21, z],
        [X(0.6), 2.04, z],
        [X(0.57), 1.93, z + t * 0.02],
        [rx, y, z + t * 0.1],
      ];
      run.push(...(ends[0] === null ? roof(z0, 1) : foot(z0, 1)), [rx, y, mid - 0.3], [rx, y, mid + 0.3]);
      run.push(...(ends[1] === null ? roof(z1, -1) : foot(z1, -1)).reverse());
      tube(run);
      bars.push({ x: rx, y, a: z0 + 0.15, b: z1 - 0.15 });
      ends.forEach((e, i) => e === null && cone(X(0.6), 2.185, i ? z1 : z0));
      const drop = (z) => {
        tube([
          [X(0.6), 2.21, z],
          [X(0.6), 2.05, z],
          [X(0.585), 1.96, z],
          [X(0.545), 1.9, z],
          [rx, y, z],
        ]);
        cone(X(0.6), 2.185, z);
      };
      const full = b - a > 3;
      for (const z of full ? [a + 0.55, mid + 0.36, b - 0.55] : [ends[0] === null ? b - 0.55 : a + 0.55]) drop(z);
      // the pole halfway along a long bench, leaning into the rail
      if (full) {
        tube([
          [X(0.44), 0.36, mid],
          [X(0.5), 0.4, mid],
          [X(0.52), 0.55, mid],
          [X(0.555), 1.0, mid],
          [X(0.55), 1.4, mid + 0.005],
          [X(0.525), 1.68, mid + 0.05],
          [rx, y, mid + 0.16],
        ]);
        poles.push({ x: X(0.54), z: mid });
      }

      // arm guards beside the doorways
      ends.forEach((e, i) => {
        if (e === null) return;
        const z = i ? z1 : z0;
        poles.push({ x: X(0.53), z });
        tube([
          [X(0.05), 0.46, z],
          [X(0.05), 0.8, z],
          [X(0.05), 1.1, z],
          [X(0.075), 1.185, z],
          [X(0.14), 1.2, z],
          [X(0.21), 1.165, z],
          [X(0.535), 0.95, z],
        ], 0.015);
        for (let k = 1; k <= 4; k++) {
          const hi = 1.27 - k * 0.15;
          kit.tube(M.pole, [X(0.05), hi, z], [X(0.53 - k * 0.006), hi - 0.32, z], 0.0125, 7);
        }
        kit.box(M.steel, X(0.012), 0.8, z, 0.024, 0.86, 0.05);
      });
    });

  // poles down the middle, one at each pair of doors
  for (const z of doorZ) {
    kit.tube(M.pole, [0, 0, z], [0, D.ceil, z], 0.0185, 10);
    kit.add(new THREE.CylinderGeometry(0.05, 0.055, 0.012, 14), M.alu, [0, 0.006, z]);
    kit.add(new THREE.CylinderGeometry(0.024, 0.032, 0.05, 10), M.alu, [0, 0.036, z]);
    cone(0, D.ceil - 0.035, z, 0.026, 0.036, 0.07);
    poles.push({ x: 0, z, center: true });
  }
  // the bar along the ceiling between them, turned up into the roof at each end and held in the middle by a casting
  const by = D.ceil - 0.13;
  for (let i = 0; i < doorZ.length - 1; i++) {
    const a = doorZ[i] + (i ? 0.62 : 0.95), // clear of the sign over the first and last doors
      b = doorZ[i + 1] - (i + 2 < doorZ.length ? 0.62 : 0.95),
      c = (a + b) / 2;
    tube([[0, D.ceil, a], [0, by + 0.06, a], [0, by + 0.012, a + 0.02], [0, by, a + 0.08], [0, by, c], [0, by, b - 0.08], [0, by + 0.012, b - 0.02], [0, by + 0.06, b], [0, D.ceil, b]], 0.017);
    for (const z of [a, b]) cone(0, D.ceil - 0.035, z, 0.025, 0.037, 0.07);
    kit.add(new THREE.CylinderGeometry(0.05, 0.05, 0.01, 14), M.alu, [0, D.ceil - 0.006, c]);
    kit.add(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 10), M.alu, [0, D.ceil - 0.05, c]);
    kit.add(new THREE.SphereGeometry(0.036, 12, 8), M.alu, [0, by + 0.004, c], [0, 0, 0], [0.9, 1.05, 1.75]);
  }
  return { seats, poles, bars, blocks };
}

const pane = (w, h, r, Path = THREE.Shape) => {
  const s = new Path(),
    x = w / 2,
    y = h / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  s.lineTo(x, y - r);
  s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y);
  s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-x, -y + r);
  s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return s;
};
export function leaves({ group, doorZ, H, doorW, M, D }) {
  M.doorGlass.color = M.glass.color; // dims with the other windows
  const w = doorW / 2,
    hh = D.doorH,
    T = 0.035,
    cy = 1.285, // middle of the window
    GW = 0.365,
    GH = 0.7,
    slab = (outer, hole, depth, x, bevel = 0) => {
      // drawn flat, then stood up so that it faces the riders (-x)
      outer.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(outer, {
        depth: depth - bevel, curveSegments: 4, bevelEnabled: !!bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1,
      });
      g.rotateY(-Math.PI / 2);
      g.translate(x, cy, 0);
      return g;
    };
  const make = (dir) => {
    const kit = new Kit(),
      body = new THREE.Shape(),
      nose = 0.022;
    const z0 = dir > 0 ? -w / 2 : -w / 2 + nose,
      z1 = dir > 0 ? w / 2 - nose : w / 2;
    body.moveTo(z0, -cy);
    body.lineTo(z1, -cy);
    body.lineTo(z1, hh - cy);
    body.lineTo(z0, hh - cy);
    const hole = () => pane(GW, GH, 0.115, THREE.Path);
    const steel = [
      slab(body, hole(), T, T / 2),
      slab(pane(GW + 0.115, GH + 0.135, 0.17), pane(GW + 0.072, GH + 0.086, 0.15, THREE.Path), 0.009, -T / 2 + 0.001, 0.004),
      slab(pane(GW + 0.06, GH + 0.072, 0.142), hole(), 0.013, -T / 2 + 0.001, 0.005),
    ];
    for (const g of steel) {
      const p = g.attributes.position,
        u = g.attributes.uv;
      for (let i = 0; i < p.count; i++) u.setXY(i, p.getZ(i) / w + 0.5, p.getY(i) / hh);
      kit.add(g, M.leaf);
    }
    // the shadowed groove between the two frames
    // and the rubber edge, both colored from the black corner of the door picture
    const groove = slab(pane(GW + 0.074, GH + 0.088, 0.151), pane(GW + 0.058, GH + 0.07, 0.141, THREE.Path), 0.002, -T / 2),
      edge = new THREE.BoxGeometry(0.045, hh, nose).translate(0, hh / 2, dir * (w / 2 - nose / 2));
    for (const g of [groove, edge]) {
      g.attributes.uv.array.fill(0);
      for (let i = 0; i < g.attributes.uv.count; i++) g.attributes.uv.setXY(i, 0.008, 0.996);
      kit.add(g, M.leaf);
    }
    const gl = new THREE.ShapeGeometry(pane(GW + 0.01, GH + 0.01, 0.118), 5),
      p = gl.attributes.position,
      u = gl.attributes.uv;
    for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / GW + 0.5, p.getY(i) / GH + 0.5);
    gl.rotateY(-Math.PI / 2);
    gl.translate(0, cy, 0);
    kit.add(gl, M.doorGlass);
    return kit.build(false);
  };
  const kinds = { 1: make(1), '-1': make(-1) }; // rubber edge toward +z, toward -z
  const out = [];
  for (const s of [-1, 1])
    for (const d of doorZ)
      for (const dir of [1, -1]) {
        const o = kinds[s * dir].clone(); // turned around for the other side of the car
        o.rotation.y = s > 0 ? 0 : Math.PI;
        o.position.set(s * (H + 0.035), 0, d - (dir * doorW) / 4);
        o.userData = { side: s, dir, z0: o.position.z };
        group.add(o);
        out.push(o);
      }
  return out;
}
