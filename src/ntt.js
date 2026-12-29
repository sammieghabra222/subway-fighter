// The newer numbered-line cars (R142, R142A, R188: the 2, 4, 5 and 7), modeled from photos taken aboard in December 2026.
// The shell is in ntt-shell.js, seats, poles and doors in ntt-fit.js, and everything printed or lit in ntt-prints.js.
import * as THREE from 'three';
import { Kit } from './car.js';
import { shell, shellMaterials } from './ntt-shell.js';
import { fittings, leaves as doorLeaves, fitMaterials } from './ntt-fit.js';
import { prints as hangPrints } from './ntt-prints.js';

// The cross-section, in metres: x is measured from the middle of the car toward a wall, y up from the floor.
export const D = {
  ceil: 2.25, // flat middle panel, out to slot[0]
  slot: [0.46, 0.53], // the dark air slot between the middle panel and the side panel
  side: [[0.53, 2.235], [0.84, 2.17], [0.89, 2.125]], // side panel, curving down to the light
  light: [[0.89, 2.125], [0.99, 2.105]], // lens of the continuous light
  cove: [[0.995, 2.1], [1.205, 1.905]], // the slanted panel that holds ads and strip maps, the whole length of the car
  doorH: 1.9, // top of the door opening, and of the wall under the cove
  pod: 0.045, // how far the molded window surround stands out from the wall
  art: [1.6, 1.82], // bottom and top of the art card over the window, on the pod
  sign: 3.35, // how far from the car's end the ceiling drops and the LED sign hangs
  win: [0.9, 1.55], // bottom and top of the window glass
  pier: 0.8, // wall between a door and the window pod, where the map and posters hang
  panel: { w: 0.6, h: 0.78, y: 1.34 }, // map and poster size, and the height of their middle
  bench: 0.5, // how far the seats reach into the car
  rail: { x: 0.5, y: 1.88 }, // the overhead grab rail: distance from the wall, height
  end: 0.44, // half the width of the doorway to the next car
  endH: 1.86,
};

export function buildNtt(spec, route, data) {
  const { len: L, half: H, doors, doorW } = spec,
    group = new THREE.Group(),
    kit = new Kit(),
    M = { ...shellMaterials(spec), ...fitMaterials(spec) },
    doorZ = Array.from({ length: doors }, (_, i) => ((i + 0.5) / doors) * L - L / 2),
    bays = []; // stretches of wall between the doors: [from z, to z]. The first and last are at the car's ends.
  let z = -L / 2;
  for (const d of doorZ) {
    bays.push([z, d - doorW / 2]);
    z = d + doorW / 2;
  }
  bays.push([z, L / 2]);
  const C = { spec, route, data, L, H, doorW, doorZ, bays, group, kit, M, D, type: spec.label.split(' ')[0] };
  const { gates } = shell(C); // [{ o, end: -1|1, dir: -1|1 }], leaves of the doors to the next car
  const { seats, poles, bars, blocks } = fittings(C);
  const P = hangPrints(C); // { live, maps, doors(leaves), extras }
  for (const k in M) if (k !== 'pole' && k !== 'seat') M[k].userData.noShadow = true; // only poles and seats throw a shadow worth drawing
  const stat = kit.build();
  group.add(stat);
  const leaves = doorLeaves(C); // userData: { side, dir, z0 }
  P.doors(leaves);
  if (P.extras.length) group.add(...P.extras);
  for (const g of gates) g.x0 = g.o.position.x;
  // the cars in front and behind, seen through the end windows
  const tiny = [M.speaker, M.lampR, M.lampY, M.sill, M.perf];
  for (const s of [-1, 1]) {
    const c = stat.clone();
    c.remove(...c.children.filter((o) => tiny.includes(o.material))); // too small to see from here
    c.traverse((o) => (o.castShadow = false));
    c.position.z = s * (L + 0.75);
    for (const g of gates) if (g.end === s) c.add(g.o.clone());
    group.add(c);
  }
  const state = { stops: [], i: 0, at: false, to: '' };
  return {
    group,
    spec,
    M,
    seats,
    poles,
    bars,
    blocks,
    doorZ,
    L,
    H,
    leaves,
    maps: P.maps,
    lampM: null,
    live: {
      set(s) {
        Object.assign(state, s);
        for (const [t, d] of P.live) {
          d(t.userData.g, t.image.width, t.image.height, state);
          t.needsUpdate = true;
        }
      },
    },
    ends(s, k) {
      for (const g of gates) if (g.end === s) g.o.position.x = g.x0 + g.dir * k * (D.end - 0.02);
    },
    setDoors(side, k) {
      for (const o of leaves)
        if (o.userData.side === side) o.position.z = o.userData.z0 - o.userData.dir * k * (doorW / 2 - 0.03);
      P.doors(leaves);
    },
  };
}
