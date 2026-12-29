// Which cars run on which line, and what each car type looks like inside.
// Assignments follow the public rosters for 2026. Lines that run a mix list every type; one is picked per ride.
export const FLEET = {
  1: ['R62A'],
  2: ['R142'],
  3: ['R62'],
  4: ['R142A', 'R142'],
  5: ['R142'],
  6: ['R62A'],
  '6X': ['R62A'],
  7: ['R188'],
  '7X': ['R188'],
  GS: ['R62A'],
  A: ['R211A', 'R179'],
  B: ['R68', 'R68A', 'R211A'],
  C: ['R211A', 'R179'],
  D: ['R68', 'R211A'],
  E: ['R160'],
  F: ['R160'],
  FX: ['R160'],
  G: ['R211T'],
  J: ['R160', 'R179'],
  Z: ['R160', 'R179'],
  L: ['R143', 'R160'],
  M: ['R160'],
  N: ['R68A', 'R46'],
  Q: ['R68', 'R46'],
  R: ['R160'],
  W: ['R68A', 'R46'],
  FS: ['R68'],
  H: ['R211A'],
  SI: ['R211S'],
};

const IRT = { len: 15.56, half: 1.24, doors: 3, doorW: 1.27 }; // numbered lines: 51 ft, narrow
const B60 = { len: 18.4, half: 1.44, doors: 4, doorW: 1.27 }; // 60 ft lettered-line cars
const B75 = { len: 22.77, half: 1.44, doors: 4, doorW: 1.27 }; // 75 ft lettered-line cars

const old = {
  era: 'old',
  seat: 'bucket',
  layout: 'bench',
  wall: '#b9b5ad',
  steelWall: true,
  guard: 'rail',
  floor: '#29282b',
  motor: 'dc',
  sign: 'roll',
};
const ntt = {
  era: 'new',
  seat: 'bench',
  layout: 'bench',
  wall: '#e9ebec',
  guard: 'bars',
  floor: '#2d2d33',
  led: '#ff3b30',
  motor: 'ac',
  sign: 'strip',
};

export const CARS = {
  R62: { ...IRT, ...old, seats: ['#d8432a', '#e8722c', '#f0a92f'], label: 'R62 (1983)' },
  R62A: { ...IRT, ...old, seats: ['#d8432a', '#ea7626', '#f0a92f'], label: 'R62A (1984)' },
  R142: { ...IRT, ...ntt, body: 'ntt', seats: ['#8f97c4'], label: 'R142 (1999)', song: true },
  R142A: { ...IRT, ...ntt, body: 'ntt', seats: ['#8f97c4'], label: 'R142A (1999)' },
  R188: { ...IRT, ...ntt, body: 'ntt', seats: ['#8a95c6'], label: 'R188 (2013)' },
  R46: {
    ...B75,
    ...old,
    seats: ['#dc4b2a', '#ec7c2b', '#e9a93a'],
    layout: 'L',
    wall: '#cdbf9c',
    steelWall: false,
    guard: 'wood',
    wood: true,
    label: 'R46 (1975)',
  },
  R68: { ...B75, ...old, seats: ['#e2552b', '#ee8a35', '#e8702b'], layout: 'L', label: 'R68 (1986)' },
  R68A: { ...B75, ...old, seats: ['#e2552b', '#ee8a35', '#eba03a'], layout: 'L', label: 'R68A (1988)' },
  R143: { ...B60, ...ntt, seats: ['#8ea6d6'], label: 'R143 (2001)' },
  R160: { ...B60, ...ntt, seats: ['#8aa3d8'], sign: 'find', label: 'R160 (2005)', song: true },
  R179: { ...B60, ...ntt, seats: ['#4a68b4'], sign: 'find', loop: true, label: 'R179 (2016)' },
  R211A: {
    ...B60,
    ...ntt,
    doorW: 1.47,
    seats: ['#1d2b5c'],
    priority: '#e0ac1c',
    sign: 'screen',
    loop: true,
    decals: true,
    doorLights: true,
    led: '#cfd2ff',
    wall: '#f1f3f4',
    floor: '#2a2c42',
    label: 'R211A (2021)',
  },
};
CARS.R211S = { ...CARS.R211A, label: 'R211S (2021)' };
CARS.R211T = { ...CARS.R211A, open: true, label: 'R211T open gangway (2021)' };

// Stations that are above ground: elevated, embankment or open cut.
const ids = (p, a, b, w = 2) => Array.from({ length: b - a + 1 }, (_, i) => p + String(a + i).padStart(w, '0'));
export const OUTDOOR = new Set([
  ...ids('', 101, 109),
  '116',
  ...ids('', 201, 220),
  ...ids('', 251, 257),
  ...ids('', 401, 414),
  '501',
  '502',
  '503',
  '505',
  ...ids('', 601, 612),
  ...ids('', 702, 719),
  ...ids('A', 59, 65),
  ...ids('H', 1, 15),
  ...ids('B', 12, 23),
  ...ids('D', 26, 43),
  ...ids('F', 22, 23),
  ...ids('F', 29, 39),
  ...ids('J', 12, 31),
  ...ids('M', 1, 16),
  'L22',
  ...ids('L', 24, 29),
  ...ids('N', 2, 10),
  ...ids('R', 1, 9),
  ...ids('S', 1, 31),
]);
// Stretches where the train leaves the tunnel to cross the East River.
const BR = [
  ['Q01', 'R30'],
  ['Q01', 'R31'],
  ['D22', 'R30'],
  ['D22', 'D24'],
  ['D22', 'R31'],
  ['Q01', 'D24'],
];
export const isBridge = (a, b) => BR.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
