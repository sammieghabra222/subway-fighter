import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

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

// Origin in the palm, blade or barrel along +Z, up is +Y, metres. userData.tip is the point of the blade or the muzzle.
export function makeWeapon(kind) {
  const g = new THREE.Group(),
    box = (w, h, d, x, y, z, c) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, metalness: 0.6 }));
      m.position.set(x, y, z);
      m.castShadow = true;
      g.add(m);
    };
  if (kind === 'knife') {
    box(0.022, 0.03, 0.12, 0, 0, 0, '#18181a');
    box(0.004, 0.026, 0.16, 0, 0, 0.14, '#c8ccd0');
    g.userData.tip = V(0, 0, 0.22);
  } else {
    box(0.028, 0.1, 0.045, 0, -0.02, 0, '#18181a');
    box(0.026, 0.035, 0.18, 0, 0.045, 0.06, '#26272a');
    g.userData.tip = V(0, 0.045, 0.155);
  }
  g.userData.kind = kind;
  return g;
}

const a = V(),
  b = V(),
  m = new THREE.Matrix4();
// Call after the body has been posed. bones are the model's own (Person.bn, Body.b); dir is the world direction to point.
// The weapon must be a child of the scene itself.
export function putInHand(w, bones, s, dir, up = UP) {
  const h = bones[`Bip01_${s}_Hand`],
    f = bones[`Bip01_${s}_Finger2`];
  a.setFromMatrixPosition(h.matrixWorld);
  b.setFromMatrixPosition(f.matrixWorld);
  w.position.copy(a).lerp(b, 0.85);
  w.quaternion.setFromRotationMatrix(m.lookAt(dir, ZERO, up)); // +Z along dir
}
const UP = V(0, 1, 0),
  ZERO = V();
