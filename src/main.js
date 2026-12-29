import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CARS, FLEET, isBridge } from './fleet.js';
import { setStations, stationOf, isOut, lineKind, layout } from './stations.js';
import { buildCar } from './car.js';
import { World } from './world.js';
import { loadPeople, clamp } from './people.js';
import { Player } from './player.js';
import { Director } from './director.js';
import { Sound } from './audio.js';
import { json } from './assets.js';
import { Loadout, CARRY } from './loadout.js';
import { Crowd } from './crowd.js';
import { loadPrints, Reader } from './prints.js';
import { loadLods } from './lod.js';
import { Clock, TIMES, loadRidership } from './ridership.js';

const $ = (i) => document.getElementById(i),
  Q = new URLSearchParams(location.search),
  R = (a, b = 0) => b + Math.random() * (a - b);
const canvas = $('view'),
  rr = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
rr.shadowMap.enabled = true;
rr.shadowMap.type = THREE.PCFShadowMap;
rr.shadowMap.autoUpdate = false; // drawn every other frame, see frame()
rr.toneMapping = THREE.ACESFilmicToneMapping;
rr.toneMappingExposure = 0.86;
const cam = new THREE.PerspectiveCamera(74, 1, 0.04, 900);
let scene,
  composer,
  ao,
  G = null,
  data,
  sound,
  ready = false,
  sel = null,
  when = 'now',
  carry = 'none',
  sens = 1,
  reader = null, // the map, held up to your face
  fx = !Q.has('nofx');
let pr = Math.min(devicePixelRatio, 1.75),
  slow = 0;
function size() {
  rr.setPixelRatio(pr);
  rr.setSize(innerWidth, innerHeight, false);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
  composer?.setPixelRatio(pr);
  composer?.setSize(innerWidth, innerHeight);
}
addEventListener('resize', size);
// Which way a surface faces is worked out from the depth around it. In a gap a pixel or two wide there is no surface to
// measure, so there it is taken to face you: a guess that shades softly, where a wrong direction would leave black specks.
const EDGES = `
  vec3 n = normalize(cross(dpdx, dpdy)), e = normalize(-ce);
  float off = max(min(dl, dr), min(db, dt));
  float gap = abs(getViewPosition(uv, c0 + off).z - ce.z) / max(0.05, -ce.z);
  n = normalize(mix(n, e, smoothstep(0.004, 0.02, gap)));
  return normalize(n + e * max(0.0, 0.15 - dot(n, e)));`;
function pipeline() {
  composer?.dispose();
  const rt = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType,
    samples: 4,
    depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType),
  });
  composer = new EffectComposer(rr, rt);
  composer.addPass(new RenderPass(scene, cam));
  ao = new GTAOPass(scene, cam, 4, 4);
  ao.blendIntensity = 0.95;
  ao.updateGtaoMaterial({ radius: 0.32, distanceExponent: 1.4, thickness: 0.6, scale: 1.15, samples: 12 });
  ao.enabled = fx;
  // read depth from the picture just drawn, rather than drawing the whole train a second time to get it
  for (const m of [ao.gtaoMaterial, ao.pdMaterial]) m.fragmentShader = m.fragmentShader.replace('return normalize(cross(dpdx, dpdy));', EDGES);
  ao.gtaoMaterial.fragmentShader = ao.gtaoMaterial.fragmentShader.replace('ao = pow(ao, scale);', 'ao = max(pow(ao, scale), 0.5);'); // no black specks in thin gaps
  const base = ao.render;
  let depth = null;
  ao.render = function (r, w, b) {
    if (depth !== b.depthTexture) this.setGBuffer((depth = b.depthTexture));
    base.call(this, r, w, b);
  };
  composer.addPass(ao);
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(4, 4), 0.2, 0.5, 1.05));
  composer.addPass(new OutputPass());
  size();
}

// ---- the ride: positions and motion along the line
const A = 0.95,
  B = 1.05,
  VM = 15.5;
class Ride {
  constructor(route, pat, i) {
    this.route = route;
    this.pat = pat;
    this.i = i;
    const S = pat.s;
    this.P = [0];
    this.T = [];
    for (let k = 0; k < S.length - 1; k++) {
      const T = clamp(20 + pat.t[k] * 0.15, 30, 56),
        v = Math.min(VM, (T / (1 / A + 1 / B)) * 0.92),
        D = v * (T - v / (2 * A) - v / (2 * B));
      this.T.push([T, v]);
      this.P.push(this.P[k] + D);
    }
    this.out = S.map(isOut);
    this.kind = S.map((s) => (isOut(s) ? lineKind(s) : 'tunnel'));
    this.s = this.P[i];
    this.v = 0;
    this.a = 0;
    this.phase = 'dwell';
    this.t = 0;
  }
  type(x) {
    const { P, kind, pat } = this;
    if (x <= P[0]) return kind[0];
    let k = P.findIndex((p) => p > x) - 1;
    if (k < 0) k = P.length - 2;
    const u = (x - P[k]) / (P[k + 1] - P[k]);
    if (
      isBridge(pat.s[k], pat.s[k + 1]) ||
      (pat.s[k] === 'M16' && pat.s[k + 1] === 'M18') ||
      (pat.s[k] === 'M18' && pat.s[k + 1] === 'M16')
    ) {
      if (u > 0.24 && u < 0.76) return 'bridge';
    }
    if (x >= P.at(-1)) return kind.at(-1);
    return u < 0.5 ? kind[k] : kind[k + 1];
  }
  move(dt) {
    const [T, v] = this.T[this.i - 1],
      t = this.t,
      ta = v / A,
      tb = v / B,
      p0 = this.P[this.i - 1];
    if (t < ta) {
      this.v = A * t;
      this.a = A;
      this.s = p0 + (A * t * t) / 2;
    } else if (t < T - tb) {
      this.v = v;
      this.a = 0;
      this.s = p0 + (v * ta) / 2 + v * (t - ta);
    } else {
      const r = Math.max(0, T - t);
      this.v = B * r;
      this.a = r > 0 ? -B : 0;
      this.s = this.P[this.i] - (B * r * r) / 2;
    }
    return t >= T;
  }
  get left() {
    return this.T[this.i - 1][0] - this.t;
  }
}

function start(route, force = {}) {
  teardown();
  const type = force.car || FLEET[route.id][(Math.random() * FLEET[route.id].length) | 0],
    spec = CARS[type],
    pats = route.p,
    pat = pats[force.dir ?? (Math.random() * pats.length) | 0],
    n = pat.s.length;
  const i = force.stop ?? Math.floor(Math.random() * Math.max(1, n - Math.min(8, Math.ceil(n / 2))));
  scene = new THREE.Scene();
  const fog = (scene.fog = new THREE.Fog('#0a0a0b', 30, 150));
  scene.background = new THREE.Color('#050506');
  const car = buildCar(spec, route, data),
    world = new World(scene, car.H),
    ride = new Ride(route, pat, i);
  scene.add(car.group);
  world.setTrack((x) => ride.type(x));
  const hemi = new THREE.HemisphereLight('#ffffff', '#c9c2b4', 0.62),
    key = new THREE.DirectionalLight('#fffaf0', 1.15);
  key.position.set(0.7, 6, 1.1);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 0.5, far: 12 });
  key.shadow.radius = 5;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.02;
  const f1 = new THREE.DirectionalLight('#ffffff', 0.42),
    f2 = f1.clone(),
    sun = new THREE.DirectionalLight('#fff0d2', 0);
  f1.position.set(4, 3, 2);
  f2.position.set(-4, 3, -2);
  sun.position.set(-9, 6, 5);
  scene.add(hemi, key, f1, f2, sun);
  if (spec.era === 'old') {
    key.color.set('#ffefd2');
    hemi.color.set('#fff3dd');
  }
  // the ceiling lights the floor, not the roof, so let shadows come from the seats, poles and people only
  car.group.traverse((o) => {
    if (o.isMesh && [car.M.ceil, car.M.wall, car.M.end, car.M.floor, car.M.glass, car.M.dark].includes(o.material))
      o.castShadow = false;
  });
  const clock = new Clock(force.time ?? when);
  const player = new Player(cam, scene, car, sound || mute),
    dir = new Director(scene, car, sound || mute, {
      hit: (d, fin) => {
        G.stop = 0.035 + d * 0.0012 + (fin ? 0.07 : 0);
      },
      ko: () => {
        $('ko').textContent = dir.ko;
      },
      msg: say,
      combo,
      pa: () => performance.now() < (cap.busy || 0),
      cash: (n) => ($('cash').textContent = '$' + n),
      // what the ranting riders shout, unless an announcement is on screen
      rant: (t, s) => performance.now() > (cap.busy || 0) && (cap(t, s), (cap.busy = 0)),
      // people talking close by, in their own language with a translation underneath
      talk: (t, en, lang, s) => {
        if (performance.now() < (cap.busy || 0)) return;
        cap(t, s);
        cap.busy = 0;
        const c = $('cap'),
          a = Object.assign(document.createElement('span'), { lang, textContent: t });
        c.replaceChildren(a);
        if (en) c.append(Object.assign(document.createElement('small'), { textContent: en }));
      },
      announcing: () => performance.now() < (cap.busy || 0),
    });
  player.people = dir.people;
  player.reachOut = (h, c, b) => dir.visitors.arm(h, c, b);
  const kind = force.carry ?? carry;
  if (kind !== 'none') player.weapon = new Loadout(player, dir, scene, kind);
  $('cash').textContent = '$' + dir.visitors.cash;
  if (force.visitors !== undefined) dir.visitors.rate = force.visitors;
  const crowd = new Crowd(dir, car, ride, route, clock, data.stops, force);
  G = {
    clock,
    crowd,
    route,
    spec,
    car,
    world,
    ride,
    player,
    dir,
    hemi,
    key,
    f1,
    f2,
    sun,
    fog,
    keys: {},
    t: 0,
    door: 0,
    doorT: 0,
    stops: 0,
    side: 1,
    sway: { x: 0, z: 0, p: 0 },
    jolt: 0,
    paused: false,
    stop: 0,
    lights: 1,
  };
  player.onHit = () => {};
  sound?.setCar(spec);
  placeStation(i);
  world.update(ride.s);
  player.p.set(0, 0, car.doorZ[1] ?? 0);
  crowd.fill(player);
  player.yaw = Math.PI * (Math.random() < 0.5 ? 0 : 1);
  G.door = 1;
  car.setDoors(G.side, 1);
  signs();
  pipeline();
  // reflections come from a snapshot of this car's own interior
  const pm = new THREE.PMREMGenerator(rr),
    ct = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }),
    cc = new THREE.CubeCamera(0.1, 200, ct);
  cc.position.set(0, 1.35, 0.7);
  player.body.rig.visible = false;
  dir.people.forEach((p) => (p.root.visible = false));
  scene.add(cc);
  cc.update(rr, scene);
  cc.update(rr, scene);
  G.env = pm.fromCubemap(ct.texture).texture;
  scene.environment = G.env;
  scene.environmentIntensity = 0.6;
  scene.remove(cc);
  player.body.rig.visible = true;
  dir.people.forEach((p) => (p.root.visible = true));
  ct.dispose();
  pm.dispose();
  const to = pat.to.split('-')[0];
  $('hb').innerHTML = '';
  $('hb').append(bul(route));
  $('ht').textContent = `${route.name.replace('X', '')} to ${to} · ${spec.label}`;
  $('ko').textContent = 0;
  $('sc').textContent = 0;
  G.ride.t = -3.5;
  if (sound && !force.quiet) sound.doors(true);
}
function placeStation(k) {
  const { ride, world, car } = G,
    id = ride.pat.s[k],
    st = data.stops[id],
    // M trains run the other way round from the J on the tracks they share
    lay = layout(id, ride.route.id, ride.pat.dir, car.H, ride.route.id === 'M' && /^M1[1-8]$/.test(id)),
    side = lay.side;
  lay.view = [...(stationOf(id).surroundings || []), ...(stationOf(id).features || [])].join();
  world.setStation({
    id,
    name: st.n,
    routes: st.x.map((x) => byId[x]).filter((r) => r && !/X$/.test(r.id)),
    side,
    lay,
    open: ride.out[k],
    pos: ride.P[k],
  });
  G.crowd.station(k, world.station, side, ride.out[k]);
  G.stSide = side;
  G.stK = k;
  if (ride.phase === 'dwell') G.side = side;
}
function signs() {
  const { car, ride } = G;
  const at = ride.phase === 'dwell';
  car.live.set({ stops: ride.pat.s, i: ride.i, at, to: ride.pat.to });
  $('hk').textContent = at ? 'This is' : 'Next stop';
  $('hn').textContent = data.stops[ride.pat.s[ride.i]].n;
  reader?.mark(ride);
}
function teardown() {
  if (!G) return;
  reader?.close();
  sound?.hush();
  G.dir.over = true;
  G.player.weapon?.dispose();
  G.dir.people.forEach((p) => {
    p.dispose(scene);
  });
  scene.traverse((o) => {
    if (o.isMesh && !o.isSkinnedMesh) o.geometry.dispose();
  });
  G.player.body.rig.traverse((o) => {
    if (o.isSkinnedMesh) o.visible = true;
  });
  const o = G.player.body;
  [...o.arms, ...o.legs].forEach((m) => m.removeFromParent());
  G.env?.dispose();
  G = null;
}
let byId = {};
const mute = new Proxy({}, { get: (_, k) => (k === 'c' ? null : () => {}) }); // stands in when the browser gives us no audio
const cap = (t, s) => {
  $('cap').textContent = t;
  cap.busy = performance.now() + s * 1000;
  clearTimeout(cap.t);
  cap.t = setTimeout(() => ($('cap').textContent = ''), s * 1000 + 400);
};
function say(t) {
  const m = $('msg');
  m.textContent = t;
  m.style.opacity = 1;
  clearTimeout(say.t);
  say.t = setTimeout(() => (m.style.opacity = 0), 1500);
}

function combo(name, n) {
  // hits in a row, with the name of the combination when one lands
  const m = $('combo');
  if (n < 2) return;
  if (name) m.firstChild.textContent = name;
  else if (n === 2 || m.style.opacity === '0') m.firstChild.textContent = '';
  m.lastChild.textContent = `${n} hits`;
  m.style.opacity = 1;
  clearTimeout(combo.t);
  combo.t = setTimeout(() => (m.style.opacity = 0), 1250);
}

function tick(dt) {
  const g = G,
    { ride: r, car, world: w, player: P, dir: D } = g,
    S = r.pat.s,
    nm = (k) => data.stops[S[k]].n,
    old = g.spec.era === 'old',
    last = S.length - 1;
  g.t += dt;
  r.t += dt;
  if (r.phase === 'dwell') {
    r.v = 0;
    r.a = 0;
    const hold = r.i === last ? Infinity : 8.5 + g.crowd.extra;
    if (!g.told && r.t > 0.4) {
      g.told = true;
      if (r.i === last) {
        sound?.announce([old ? 'm:clast' : 'm:last'], cap);
      } else
        sound?.announce(
          old
            ? ['m:cnext', 'c:' + nm(r.i + 1), 250, 'chime', 'm:cdoors']
            : [`b:${g.route.id}:${r.pat.to}`, 200, 'n:' + nm(r.i + 1), 250, 'chime', 'm:doors'],
          cap,
        );
    }
    if (r.i === last && r.t > 5 && !g.done) {
      g.done = true;
      finish(true);
    }
    if (r.t > hold && g.doorT !== -1) {
      g.doorT = -1;
      sound?.doors(false);
    }
    if (r.t > hold + 2.2) {
      r.phase = 'run';
      sound?.depart();
      r.i++;
      r.t = 0;
      g.told = g.arr = g.brk = g.moved = false;
      signs();
      if (D.stage === 0) D.next = Math.min(D.next, 7);
    }
  } else {
    const end = r.move(dt);
    if (!g.moved && r.s > r.P[r.i - 1] + 118) {
      g.moved = true;
      placeStation(r.i);
    }
    if (!g.brk && r.left < 8.8) {
      g.brk = true;
      sound?.arrive();
    }
    if (!g.arr && r.left < 13.5) {
      g.arr = true;
      sound?.announce(old ? ['m:cthis', 'c:' + nm(r.i)] : ['f:' + nm(r.i)], cap);
    }
    if (end) {
      r.phase = 'dwell';
      r.t = 0;
      r.v = 0;
      g.side = g.stSide;
      g.doorT = 1;
      g.told = false;
      g.stops++;
      D.stage = g.stops;
      P.hp = Math.min(100, P.hp + 14);
      P.weapon?.resupply();
      $('sc').textContent = g.stops;
      signs();
      sound?.brake();
      g.crowd.arrive(g.side);
      setTimeout(() => {
        if (G === g) {
          sound?.doors(true);
          D.station(g.side, 0);
        }
      }, 500);
    }
  }
  if (g.doorT) {
    const k = g.doorT > 0 ? (r.t > 0.8 ? 1 : 0) : 0;
    g.door += clamp(k - g.door, -dt * 0.85, dt * 0.95);
    car.setDoors(g.side, g.door * g.door * (3 - 2 * g.door));
  }
  if (car.lampM) {
    const c = car.lampM.color;
    r.phase === 'dwell' ? (g.doorT < 0 ? c.setRGB(1.8, 0.12, 0.1) : c.setRGB(0.15, 1.7, 0.3)) : c.setRGB(0.8, 0.85, 1);
  }
  w.update(r.s);
  // the clock keeps the timetable's pace, so an hour's ride takes an hour of the day
  const leg = r.phase === 'dwell' ? r.pat.t[Math.min(r.i, last - 1)] : r.pat.t[r.i - 1];
  g.clock.tick((dt * (leg || 90)) / 3600 / 52);
  if (g.clock.label !== g.clk) $('hc').textContent = g.clk = g.clock.label;
  g.crowd.tick(dt, g);
  // body of the train: sway, rail joints, lurches
  const v = r.v / 16,
    T = g.t;
  if (sound?.c && sound.ride(dt, r.v, r.a, w.out, r.phase === 'dwell' ? 1 : 0.25)) g.jolt = 0.5 + v;
  g.jolt *= Math.exp(-9 * dt);
  g.ax = (g.ax || 0) + (r.a - (g.ax || 0)) * dt * 2.4;
  g.sway.x = (Math.sin(T * 1.9) * 0.6 + Math.sin(T * 3.3 + 1) * 0.4 + Math.sin(T * 7.1) * 0.12) * 0.017 * v;
  g.sway.z = -g.ax * 0.16;
  g.sway.p = Math.sin(T * 31) * 0.0035 * g.jolt;
  w.root.rotation.z = -g.sway.x * 1.1;
  w.root.position.y = Math.sin(T * 27) * 0.006 * g.jolt;
  // light: old cars flicker, daylight pours in above ground
  g.lights += (1 - g.lights) * Math.min(1, dt * 14);
  if (old && r.v > 4 && Math.random() < dt * 0.09) g.lights = 0.25;
  car.M.flick.color.set('#fff6e2').multiplyScalar(2.2 * (Math.sin(T * 47) * Math.sin(T * 3.1) > 0.55 ? 0.35 : 1));
  car.M.light.color.set(old ? '#fff6e2' : '#ffffff').multiplyScalar(2.2 * g.lights);
  g.o = (g.o || 0) + (w.out - (g.o || 0)) * Math.min(1, dt * 2.2);
  const o = g.o,
    li = g.lights;
  // o = how far out of the tunnel we are, day = how much daylight there is out there
  const sun = g.clock.sun,
    day = o * clamp((sun.el + 0.1) / 0.3),
    low = o * Math.exp(-(((sun.el - 0.03) / 0.13) ** 2)),
    zd = r.pat.dir === '0' ? 1 : -1,
    sky = w.setSky(sun, zd);
  g.hemi.intensity = (1.15 + day * 0.7) * li;
  g.key.intensity = 1.35 * li;
  g.f1.intensity = g.f2.intensity = 0.6 * li;
  car.M.glass.color.set('#8fa3a8').multiplyScalar(1 - 0.75 * (o - day)); // no milky glass against a dark street
  g.sun.intensity = day * 2.3;
  g.sun.position.set(Math.sin(sun.az) * zd * 10, 2 + Math.max(0, sun.el) * 9, -Math.cos(sun.az) * zd * 10);
  g.sun.color.setRGB(1, 0.94 - low * 0.32, 0.82 - low * 0.5);
  g.fog.color.setRGB(0.012, 0.012, 0.014).lerp(sky, o);
  g.fog.near = 25 + o * 60;
  g.fog.far = 130 + o * 470;
  rr.toneMappingExposure = 0.96 - day * 0.2;
  // people
  if (P.weapon) {
    P.weapon.reading = !!reader?.on;
    P.weapon.doorsOpen = g.door > 0.05;
  }
  P.block = !!g.keys.KeyQ && !P.seat;
  P.update(dt, g.over ? {} : g.keys, -g.ax, g.sway, (A, o) => D.strike(P, A, o));
  D.update(dt, P, g.sway, r.phase === 'dwell', cam);
  g.crowd.detail(g);
  if (sound?.c) sound.listener(cam.position, P.forward());
  if (P.hp < 30 && T - (g.hb || 0) > 0.95) {
    g.hb = T;
    sound?.heart();
  }
  $('hp').style.transform = `scaleX(${clamp(P.hp / 100)})`;
  $('st').style.transform = `scaleX(${clamp(P.st / 100)})`;
  $('hurt').style.opacity = clamp((P.hp < 30 ? 0.4 : 0) + Math.max(P.shake * 0.85, (P.sore?.k || 0) * 1.1));
  $('hurt').className = P.sore?.kind || '';
  const gt = !P.act && P.grabTarget();
  const near = D.hot.some((q) => q.state === 'fight' || q.state === 'approach'),
    st = !near && P.seatTarget();
  $('hint').textContent = (!near && D.visitors.prompt()) || (P.seat
    ? P.sitK === 1 && !near
      ? 'C: stand up'
      : ''
    : near && gt
      ? gt.kind === 'pole'
        ? 'E: swing around the pole'
        : 'E: swing from the bar'
      : st
        ? 'C: sit down'
        : gt && D.hot.length
          ? gt.kind === 'pole'
            ? 'E: swing around the pole'
            : 'E: swing from the bar'
          : '');
  // a map within reach. Being hit, or walking off, takes your nose out of it
  g.map = !g.over && !near ? reader?.near(car, cam, P.forward()) : null;
  if (g.map && !P.act) $('hint').textContent = ['M: look at the map', $('hint').textContent].filter(Boolean).join('  ·  ');
  arm(P.weapon, near);
  if (reader?.on && (g.over || P.hp < g.mapHp || (g.keys.KeyW || g.keys.KeyA || g.keys.KeyS || g.keys.KeyD))) reader.close();
  g.mapHp = P.hp;
  if (P.hp <= 0 && !g.over) finish(false);
}
function arm(w, near) {
  // what is being carried, beside the health bars
  const t = w ? w.label.join('|') : '';
  if (t !== arm.was) {
    arm.was = t;
    $('arm').hidden = !w;
    [$('arm').firstChild.textContent, $('arm').lastChild.textContent] = w?.label || ['', ''];
  }
  const h = w?.hint(near);
  if (h) $('hint').textContent = [h, $('hint').textContent].filter(Boolean).join('  ·  ');
}
function finish(win) {
  const g = G,
    at = data.stops[g.ride.pat.s[g.ride.i]].n;
  g.over = true;
  g.dir.over = true;
  setTimeout(
    () => {
      if (G !== g) return;
      panel(
        win ? `You made it to ${at}` : `Knocked out before ${at}`,
        `${g.dir.ko} put down over ${g.stops} ${g.stops === 1 ? 'stop' : 'stops'} on the ${g.route.name}.`,
        false,
      );
    },
    win ? 2600 : 900,
  );
}
function panel(h, p, resume) {
  const o = $('over');
  o.querySelector('h2').textContent = h;
  o.querySelector('p').textContent = p;
  o.querySelector('[data-a=resume]').hidden = !resume;
  o.hidden = false;
  G.paused = true;
  document.exitPointerLock?.();
  sound?.quiet();
  if (resume) sound?.c?.suspend();
}
function resume() {
  $('over').hidden = true;
  G.paused = false;
  sound?.c?.resume();
  lock();
}

// ---- input. Pointer lock where the browser allows it, plain mouse movement where it doesn't
const lock = () => {
  try {
    const p = canvas.requestPointerLock({ unadjustedMovement: true });
    p?.catch?.(() => canvas.requestPointerLock()?.catch?.(() => {}));
  } catch {}
};
let wasLocked = false;
document.addEventListener('pointerlockchange', () => {
  const on = document.pointerLockElement === canvas;
  // the browser takes Esc for itself and lets go of the mouse: with the map up, that puts the map down instead of pausing
  if (!on && wasLocked && reader?.on) reader.close();
  else if (!on && wasLocked && G && !G.paused && !G.over) panel('Paused', `Next stop: ${data.stops[G.ride.pat.s[G.ride.i]].n}`, true);
  wasLocked = on;
});
addEventListener('mousemove', (e) => {
  if (!G || G.paused) return;
  if (reader?.on) return reader.pan(clamp(e.movementX, -160, 160), clamp(e.movementY, -160, 160));
  const k = 0.0021 * sens;
  G.player.look(clamp(e.movementX, -160, 160) * k, clamp(e.movementY, -160, 160) * k);
});
addEventListener('mousedown', (e) => {
  if (!G || G.paused || G.over || e.target.closest('#over,#menu')) return;
  if (reader?.on) return reader.close();
  if (document.pointerLockElement !== canvas) {
    lock();
    if (reader?.shut > 0) return void (reader.shut = 0); // the click that takes the mouse back after the map is not a punch
  }
  e.button === 2 ? G.player.kickOut() : G.player.punch();
});
addEventListener('wheel', (e) => reader?.on && reader.zoom(e.deltaY), { passive: true });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => {
  if (!G) return;
  if (e.code === 'Escape' && reader?.on) return reader.close();
  if (e.code === 'Escape' && performance.now() - (reader?.shut || 0) < 250) return; // the same key press, already dealt with
  if (e.code === 'Escape' && document.pointerLockElement !== canvas && !G.over)
    return G.paused ? resume() : panel('Paused', '', true);
  if (G.paused || G.over || e.repeat) return;
  G.keys[e.code] = 1;
  if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
  const P = G.player,
    k = G.keys;
  if (e.code === 'KeyM') {
    if (reader?.on) reader.close();
    else if (G.map) {
      reader.ride = G.ride;
      reader.open(G.route, G.ride.pat, bul(G.route));
    }
    return;
  }
  if (reader?.on) reader.close();
  if (e.code === 'KeyF') P.kickOut();
  if (e.code === 'KeyE') P.grab();
  if (e.code === 'KeyX') P.weapon?.toggle();
  if (e.code === 'KeyR') P.weapon?.reload();
  if (e.code === 'KeyG') G.dir.visitors.use();
  if (e.code === 'Space') P.jump();
  if (e.code === 'KeyC') P.seat ? P.stand() : P.sitDown();
  if (e.code.startsWith('Shift')) P.dash((k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0), (k.KeyS ? 1 : 0) - (k.KeyW ? 1 : 0));
});
addEventListener('keyup', (e) => {
  if (G) delete G.keys[e.code];
});
addEventListener('blur', () => {
  if (G) G.keys = {};
});
$('sens').oninput = (e) => (sens = +e.target.value);
$('fx').onchange = (e) => {
  fx = e.target.checked;
  if (ao) ao.enabled = fx;
};
$('over').onclick = (e) => {
  const a = e.target.dataset.a;
  if (!a) return;
  if (a === 'resume') return resume();
  sound?.c?.resume();
  $('over').hidden = true;
  if (a === 'again') {
    const r = G.route;
    start(r);
    lock();
  } else {
    teardown();
    sound?.quiet();
    $('hud').hidden = true;
    $('menu').hidden = false;
  }
};

function bul(r) {
  const s = document.createElement('span'),
    ex = /X$/.test(r.id),
    n = r.name.replace('X', '');
  s.className = 'bullet' + (ex ? ' ex' : '') + (n.length > 1 ? ' long' : '');
  s.style.background = r.color;
  s.style.color = r.text;
  s.innerHTML = `<span>${n}</span>`;
  return s;
}
function menu() {
  const L = $('lines'),
    order = [
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '6X',
      '7',
      '7X',
      'A',
      'C',
      'E',
      'B',
      'D',
      'F',
      'FX',
      'M',
      'G',
      'J',
      'Z',
      'L',
      'N',
      'Q',
      'R',
      'W',
      'GS',
      'FS',
      'H',
      'SI',
    ];
  for (const id of order) {
    const r = byId[id];
    if (!r) continue;
    const b = document.createElement('button'),
      ex = /X$/.test(id),
      nm =
        { GS: '42 St Shuttle', FS: 'Franklin Av Shuttle', H: 'Rockaway Park Shuttle', SI: 'Staten Island Railway' }[id] ||
        `${r.name.replace('X', '')} ${ex ? 'express' : 'train'}`;
    b.title = nm;
    b.setAttribute('aria-label', nm);
    b.append(bul(r));
    b.onclick = () => {
      sel = r;
      L.classList.add('on');
      L.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
      const far = (d) => r.p.filter((p) => p.dir === d).sort((a, b) => b.s.length - a.s.length)[0],
        e = [far('0'), far('1')];
      $('info').innerHTML = `<b></b><span></span>`;
      $('info').firstChild.textContent = `${nm}: ${e.map((x) => x?.to.split('-')[0]).join(' to ')}`;
      $('info').lastChild.textContent =
        `${Math.max(...r.p.map((p) => p.s.length))} stops. Cars: ${FLEET[id].map((c) => CARS[c].label).join(', ')}`;
      go();
    };
    L.append(b);
  }
}
function times() {
  const T = $('when');
  for (const [k, n] of Object.entries(TIMES)) {
    const l = document.createElement('label'),
      i = document.createElement('input');
    Object.assign(i, { type: 'radio', name: 'when', value: k, checked: k === when });
    i.onchange = () => (when = k);
    l.append(i, n);
    T.append(l);
  }
}
function carrying() {
  // remembered between visits, where the browser lets us
  try {
    const k = localStorage.getItem('carry');
    if (Object.hasOwn(CARRY, k)) carry = k;
  } catch {}
  for (const [k, n] of Object.entries(CARRY)) {
    const l = document.createElement('label'),
      i = document.createElement('input');
    Object.assign(i, { type: 'radio', name: 'carry', value: k, checked: k === carry });
    i.onchange = () => {
      carry = k;
      try {
        localStorage.setItem('carry', k);
      } catch {}
    };
    l.append(i, n);
    $('carry').append(l);
  }
}
function go() {
  const b = $('go');
  b.disabled = !(ready && sel);
  b.textContent = !ready ? b.textContent : sel ? 'Get on the train' : 'Pick a line';
}
$('go').onclick = async () => {
  const b = $('go');
  b.disabled = true;
  b.textContent = 'Doors opening';
  if (!sound) {
    const s = new Sound();
    try {
      await s.init();
      sound = s;
    } catch (e) {
      console.error(e);
    }
  }
  sound?.c?.resume();
  await new Promise((r) => setTimeout(r, 30));
  $('menu').hidden = true;
  $('hud').hidden = false;
  lock();
  start(sel);
  go();
};

let lt = 0,
  odd = false;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - lt) / 1000);
  const raw = now - lt;
  lt = now;
  if (!G || Q.has('manual')) return;
  if (!G.paused) {
    if (G.stop > 0) {
      G.stop -= dt;
      dt *= 0.12;
    }
    tick(dt);
    if (raw > 26 && raw < 200) slow++;
    else slow = Math.max(0, slow - 0.5);
    if (slow > 90 && pr > 0.85) {
      pr = Math.max(0.85, pr * 0.8);
      slow = 0;
      size();
    } else if (slow > 90 && Crowd.max > 24) {
      Crowd.max = Math.round(Crowd.max * 0.75); // sharpness is already as low as it goes, so thin the crowd from here on
      G.crowd.cap = Math.min(G.crowd.cap, Crowd.max);
      slow = 0;
    }
  }
  if ((odd = !odd)) rr.shadowMap.needsUpdate = true;
  composer.render(dt);
}
(async () => {
  data = await json('lines.json');
  setStations(await json('stations.json'));
  byId = Object.fromEntries(data.routes.map((r) => [r.id, r]));
  menu();
  times();
  carrying();
  await loadPeople((p) => {
    $('go').textContent = `Loading ${Math.round(p * 100)}%`;
  });
  await Promise.all([loadLods(), loadRidership(), loadPrints()]);
  reader = new Reader($('map'), data);
  ready = true;
  go();
  requestAnimationFrame(frame);
  globalThis.GAME = {
    start: (id, f) => {
      $('menu').hidden = true;
      $('hud').hidden = false;
      start(byId[id], f);
    },
    step: (n = 1, dt = 1 / 30) => {
      for (let i = 0; i < n; i++) tick(dt);
    },
    place: placeStation,
    draw: () => {
      rr.shadowMap.needsUpdate = true;
      composer.render(0.016);
    },
    get g() {
      return G;
    },
    cam,
    rr,
    V: THREE.Vector3,
  };
})().catch((e) => {
  console.error(e);
  $('go').textContent = 'Could not load. Refresh to try again.';
});
