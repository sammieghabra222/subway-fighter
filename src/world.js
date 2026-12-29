import * as THREE from 'three';
import { Kit } from './car.js';
import { canvas, concrete, tiles, speckle, bullet, fit, rnd, ad, FONT } from './textures.js';

const S = (p) => new THREE.MeshStandardMaterial(p),
  SEG = 12,
  NSEG = 26;
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
export const PLAT = 150; // platform length in metres

// Everything outside the car. The car stays put; the world slides past along -z.
export class World {
  constructor(scene, H) {
    this.scene = scene;
    this.H = H;
    this.root = new THREE.Group();
    scene.add(this.root);
    const wall = concrete('#3b3833', [1, 1]),
      M = (this.M = {
        wall: S({ map: wall, roughness: 0.95 }),
        beam: S({ color: '#3a3f45', roughness: 0.7, metalness: 0.4 }),
        pipe: S({ color: '#4d3c30', roughness: 0.7, metalness: 0.4 }),
        bed: S({ map: concrete('#2a2723', [2, 4]), roughness: 1 }),
        rail: S({ color: '#8d8f94', metalness: 1, roughness: 0.3 }),
        lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd9a0').multiplyScalar(3) }),
        blue: new THREE.MeshBasicMaterial({ color: new THREE.Color('#3c7dff').multiplyScalar(3) }),
        wood: S({ color: '#4a3a2b', roughness: 1 }),
        green: S({ color: '#2f5b46', roughness: 0.6, metalness: 0.3 }),
      });
    const X = H + 0.75;
    // tunnel piece: walls, steel columns between tracks, cables and work lights
    const tun = new Kit();
    tun.tbox(M.wall, -X - 0.2, 1.6, 0, 0.4, 7, SEG, 4);
    tun.tbox(M.wall, X + 4.2, 1.6, 0, 0.4, 7, SEG, 4);
    tun.tbox(M.wall, 1.7, 4.1, 0, 2 * X + 6, 0.4, SEG, 4);
    for (let i = 0; i < 4; i++) {
      const z = -SEG / 2 + 1.5 + i * 3;
      tun.box(M.beam, X + 0.15, 1.4, z, 0.1, 5.4, 0.3);
      tun.box(M.beam, X + 0.06, 1.4, z, 0.03, 5.4, 0.34);
      tun.box(M.beam, X + 0.24, 1.4, z, 0.03, 5.4, 0.34);
      tun.box(M.beam, 1.6, 3.8, z, 2 * X + 6, 0.25, 0.28);
    }
    for (let k = 0; k < 4; k++)
      tun.tube(M.pipe, [-X + 0.04, 2.1 + k * 0.13, -SEG / 2], [-X + 0.04, 2.1 + k * 0.13, SEG / 2], 0.035, 6);
    tun.box(M.lamp, -X + 0.06, 2.75, 0, 0.1, 0.12, 0.5);
    tun.box(M.blue, X + 3.95, 1.7, 3, 0.08, 0.14, 0.14);
    tun.box(M.wall, -X + 0.15, -0.3, 0, 0.5, 0.5, SEG);
    const bed = new Kit();
    bed.tbox(M.bed, 1.7, -1.35, 0, 2 * X + 6, 0.3, SEG, 3);
    for (const x of [-0.72, 0.72, 3.4, 4.8]) bed.box(M.rail, x, -1.1, 0, 0.07, 0.14, SEG);
    for (let i = 0; i < 16; i++) {
      bed.box(M.wood, 0, -1.2, -SEG / 2 + i * 0.75, 2.5, 0.12, 0.24);
      bed.box(M.wood, 4.1, -1.2, -SEG / 2 + i * 0.75, 2.5, 0.12, 0.24);
    }
    // elevated piece: open deck, girders and railing
    const el = new Kit();
    for (const x of [-X - 0.9, X + 4.2]) {
      el.box(M.green, x, -0.9, 0, 0.9, 0.1, SEG);
      el.box(M.green, x + Math.sign(x) * 0.45, -1.3, 0, 0.06, 1.3, SEG);
      el.box(M.green, x + Math.sign(x) * 0.45, 0.15, 0, 0.05, 0.05, SEG);
      el.box(M.green, x + Math.sign(x) * 0.45, -0.25, 0, 0.04, 0.04, SEG);
      for (let i = 0; i < 5; i++) el.box(M.green, x + Math.sign(x) * 0.45, -0.3, -SEG / 2 + i * 2.4, 0.05, 1, 0.05);
    }
    // buildings along the street
    // lit windows for after dark, on the same grid as the facades below
    const lamps = (lit) =>
      canvas(128, 256, (g, w, h) => {
        g.fillStyle = '#000';
        g.fillRect(0, 0, w, h);
        for (let r = 0; r < 8; r++)
          for (let c = 0; c < 4; c++) {
            if (Math.random() > lit) continue;
            g.fillStyle = ['#ffcf87', '#ffdfae', '#ffc06a', '#dfe6ff', '#8fb0ff'][(Math.random() * 4.3) | 0];
            g.globalAlpha = rnd(1, 0.45);
            g.fillRect(8 + c * 31, 8 + r * 31.5, 18, 20);
            g.globalAlpha = 1;
          }
      });
    const facade = (b, lit) =>
      canvas(
        256,
        512,
        (g, w, h) => {
          g.fillStyle = b;
          g.fillRect(0, 0, w, h);
          for (let y = 0; y < h; y += 7) {
            g.fillStyle = 'rgba(0,0,0,.09)';
            g.fillRect(0, y, w, 1.5);
          }
          for (let r = 0; r < 8; r++)
            for (let c = 0; c < 4; c++) {
              g.fillStyle = '#cfc4ad';
              g.fillRect(14 + c * 62, 12 + r * 63, 40, 4);
              g.fillStyle = Math.random() < lit ? '#ffe2a8' : '#27323b';
              g.fillRect(16 + c * 62, 16 + r * 63, 36, 40);
              g.fillStyle = 'rgba(255,255,255,.22)';
              g.fillRect(16 + c * 62, 35 + r * 63, 36, 2);
            }
        },
        { repeat: [1, 1] },
      );
    this.fac = ['#8b4b38', '#a4715a', '#7c6a5c', '#b9a58a', '#6a3b32'].map((c) =>
      S({ map: facade(c, 0.12), roughness: 0.9, emissive: '#fff', emissiveMap: lamps(0.42), emissiveIntensity: 0 }),
    );
    const roof = (this.M.roof = S({ color: '#4a4642', roughness: 1 }));
    // street lamps at the height of the elevated tracks
    const sl = new Kit();
    this.M.street = new THREE.MeshBasicMaterial({ color: '#000' });
    for (const [x, z] of [
      [-X - 4.6, -2],
      [X + 7.4, 3.5],
    ]) {
      sl.box(M.beam, x, -5.2, z, 0.1, 9, 0.1);
      sl.box(M.beam, x - Math.sign(x) * 0.6, -0.75, z, 1.2, 0.07, 0.07);
      sl.box(this.M.street, x - Math.sign(x) * 1.15, -0.82, z, 0.55, 0.08, 0.2);
    }
    this.segs = Array.from({ length: NSEG }, (_, i) => {
      const g = new THREE.Group(),
        t = tun.build(false),
        b = bed.build(false),
        e = el.build(false),
        city = new THREE.Group();
      city.add(sl.build(false));
      g.add(t, b, e, city);
      this.root.add(g);
      for (const s of [-1, 1]) {
        const h = rnd(13, 5),
          d = rnd(9, 7),
          m = new THREE.Mesh(new THREE.BoxGeometry(d, h + 9, SEG - rnd(1.4, 0.1)), [
            this.fac[i % 5],
            this.fac[i % 5],
            roof,
            roof,
            this.fac[(i + 2) % 5],
            this.fac[(i + 2) % 5],
          ]);
        m.position.set(s * (X + rnd(9, 6) + d / 2 + (s > 0 ? 4 : 0)), h / 2 - 9, 0);
        city.add(m);
      }
      return { g, t, e, city, k: null };
    });
    // far skyline and river for the bridges
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(600, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { d: { value: 1 }, u: { value: 0 }, sd: { value: new THREE.Vector3(0, 0, 1) } },
        vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:
          'varying vec3 p;uniform float d;uniform float u;uniform vec3 sd;void main(){vec3 n=normalize(p);float h=n.y;vec3 c=mix(vec3(.78,.84,.88),vec3(.27,.47,.72),smoothstep(0.,.5,h))*1.15*d;float a=.5+.5*dot(normalize(n.xz),sd.xz);c+=u*(vec3(1.,.38,.12)*exp(-max(h,0.)*7.)*(.25+.75*a*a)+vec3(.2,.13,.25)*exp(-max(h,0.)*3.))*.8;c+=(1.-d)*(vec3(.05,.034,.026)*exp(-max(h,0.)*5.)+vec3(.006,.008,.016));gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
      }),
    );
    this.sky.visible = false;
    this.root.add(this.sky);
    this.far = new THREE.Group();
    const fk = new Kit(),
      fm = (this.M.far = S({ color: '#8ea0b0', roughness: 1, emissive: '#fff', emissiveIntensity: 0 }));
    fm.emissiveMap = canvas(128, 256, (g, w, h) => {
      g.fillStyle = '#000';
      g.fillRect(0, 0, w, h);
      for (let y = 3; y < h; y += 5)
        for (let x = 3; x < w; x += 6) {
          if (Math.random() > 0.32) continue;
          g.fillStyle = Math.random() < 0.75 ? '#ffd79a' : '#cfe0ff';
          g.globalAlpha = rnd(0.9, 0.2);
          g.fillRect(x, y, 2.4, 2);
        }
    });
    for (let i = 0; i < 90; i++) {
      const s = i % 2 ? 1 : -1,
        z = rnd(400, -400),
        h = Math.pow(Math.random(), 3) * 110 + 18;
      fk.box(fm, s * rnd(330, 230), h / 2 - 26, z, rnd(26, 12), h, rnd(26, 12));
    }
    this.far.add(fk.build(false));
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(1200, 1200).rotateX(-Math.PI / 2),
      (this.M.water = S({ color: '#40606b', roughness: 0.22, metalness: 0.3 })),
    );
    this.day0 = {};
    water.position.y = -26;
    this.far.add(water);
    this.root.add(this.far);
    this.far.visible = false;
    this.X = X;
    this.type = () => 'tunnel';
    this.station = null;
  }
  // the hour of the day outside: sun = {el, az}, z = +1 when +z is north. Returns the haze colour.
  setSky(sun, z) {
    const day = Math.min(1, Math.max(0, (sun.el + 0.1) / 0.3)),
      low = Math.exp(-(((sun.el - 0.03) / 0.13) ** 2)),
      haze = (this.haze ||= new THREE.Color());
    if (Math.abs(sun.el - (this.el ?? 9)) < 0.002) return haze;
    this.el = sun.el;
    const M = this.M,
      u = this.sky.material.uniforms,
      night = 1 - day;
    u.d.value = day;
    u.u.value = low;
    u.sd.value.set(Math.sin(sun.az) * z, 0, -Math.cos(sun.az) * z);
    haze.setRGB(0.028 + day * 0.484 + low * 0.12, 0.022 + day * 0.55 + low * 0.03, 0.022 + day * 0.592);
    // the car's lights are scene lights, so after dark the street has to be dimmed by hand
    for (const m of this.fac) {
      m.color.setScalar(0.05 + 0.95 * day);
      m.emissiveIntensity = 1.05 * Math.min(1, night * 1.4);
    }
    for (const [k, lo] of [
      ['roof', 0.04],
      ['green', 0.22],
      ['far', 0.03],
      ['water', 0.08],
    ]) {
      const c = (this.day0[k] ||= M[k].color.clone());
      M[k].color.copy(c).multiplyScalar(lo + (1 - lo) * day);
    }
    if (this.station?.open)
      for (const m of this.station.g.dim) m.color.copy((m.userData.day ||= m.color.clone())).multiplyScalar(0.34 + 0.66 * day);
    M.far.emissiveIntensity = 3 * Math.min(1, night * 1.4);
    M.street.color.set('#ffb765').multiplyScalar(0.05 + 3.4 * Math.max(0, night * 1.6 - 0.6));
    return haze;
  }
  // type(s): what surrounds the track at distance s
  setTrack(type) {
    this.type = type;
    for (const s of this.segs) s.k = null;
  }
  setStation(info) {
    if (this.station) {
      this.root.remove(this.station.g);
      this.station.g.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
      });
    }
    this.station = info ? { ...info, g: this.buildStation(info) } : null;
    this.el = 9; // light the new platform for the time of day
    if (info) this.root.add(this.station.g);
  }

  update(s) {
    const k0 = Math.round(s / SEG) - (NSEG >> 1);
    let out = 0;
    for (let i = 0; i < NSEG; i++) {
      const k = k0 + i,
        seg = this.segs[((k % NSEG) + NSEG) % NSEG],
        c = k * SEG;
      seg.g.position.z = c - s;
      if (seg.k !== k) {
        seg.k = k;
        const t = this.type(c);
        seg.out = t;
        seg.t.visible = t === 'tunnel';
        seg.e.visible = t !== 'tunnel';
        seg.city.visible = t === 'open';
      }
      const st = this.station;
      const near = st && Math.abs(c - st.pos) < PLAT / 2 + 1;
      seg.t.visible = seg.out === 'tunnel' && !near;
      if (near && seg.out !== 'tunnel') seg.e.visible = false;
      if (Math.abs(c - s) < 40 && seg.out !== 'tunnel') out++;
    }
    const near = this.type(s);
    this.out = out / 7;
    this.sky.visible = out > 0;
    this.far.visible = near === 'bridge' || (near !== 'tunnel' && this.far.visible && out > 5);
    if (this.station) this.station.g.position.z = this.station.pos - s;
  }

  buildStation({ id, name, routes, side, open, era }) {
    const g = new THREE.Group(),
      k = new Kit(),
      H = this.H,
      h = hash(id + name),
      pw = open ? 4.2 : 5.6,
      e = H + 0.14,
      s = side;
    const tint = open ? null : ['#1f5d86', '#8b2f2a', '#2f6b4a', '#a06a1e', '#5a3a74', '#24505a'][h % 6];
    const M = {
      plat: S({ map: speckle(open ? '#8d8a83' : '#6d6a66', ['#3d3a37', '#a7a39b', '#514d49'], 7000), roughness: 0.8 }),
      edge: S({ color: '#efc21b', roughness: 0.75 }),
      tile: S({ map: tiles([1, 1]), roughness: 0.22 }),
      band: S({ color: tint || '#444', roughness: 0.3 }),
      col: S({ color: open ? '#2f5b46' : ['#3a5f7d', '#5d6b57', '#7a2f2b', '#d8d4c6'][h % 4], roughness: 0.45, metalness: 0.2 }),
      ceil: S({ map: concrete('#8f8a80'), roughness: 0.9 }),
      lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 0.95).multiplyScalar(open ? 1 : 2.4) }),
      wood: S({ color: '#8a6238', roughness: 0.6 }),
      dark: S({ color: '#191b1e', roughness: 0.5 }),
      can: S({ color: '#5b6167', metalness: 0.6, roughness: 0.45 }),
    };
    k.tbox(M.plat, s * (e + pw / 2), -0.14, 0, pw, 0.2, PLAT, 2);
    k.box(M.dark, s * (e + 0.12), -0.75, 0, 0.2, 1.05, PLAT);
    k.box(M.edge, s * (e + 0.31), -0.034, 0, 0.6, 0.014, PLAT);
    const wx = s * (e + pw);
    if (open) {
      // canopy on posts, windscreen panels behind
      k.tbox(M.ceil, s * (e + pw / 2 + 0.1), 3.15, 0, pw + 0.4, 0.1, PLAT * 0.62, 3);
      for (let z = -PLAT / 2 + 1; z < PLAT / 2; z += 2.5) {
        k.box(M.col, wx, 0.75, z, 0.08, 1.7, 2.44);
        k.box(M.dark, wx, 2.0, z, 0.03, 0.06, 2.5);
        k.box(M.col, wx, 1.6, z + 1.25, 0.1, 3.2, 0.1);
      }
    } else {
      k.tbox(M.tile, wx, 1.5, 0, 0.2, 3.5, PLAT, 1.2);
      k.box(M.band, wx - s * 0.11, 2.33, 0, 0.03, 0.34, PLAT);
      k.box(M.band, wx - s * 0.11, 0.0, 0, 0.03, 0.16, PLAT);
      k.tbox(M.ceil, s * (e + pw / 2 - 1.2), 3.3, 0, pw + 5, 0.15, PLAT, 3); // over the platform and the track
      k.tbox(this.M.wall, -s * (this.X + 0.2), 1.6, 0, 0.4, 7, PLAT, 4);
    }
    // the far side of the track gets a plain wall or rail
    if (open) {
      k.box(M.col, -s * (this.X + 0.7), -0.3, 0, 0.06, 1.2, PLAT);
    }
    for (let z = -PLAT / 2 + 3; z < PLAT / 2; z += 4.6) {
      if (open && Math.abs(z) > PLAT * 0.31) continue;
      k.box(M.col, s * (e + 1.75), 1.55, z, 0.24, 3.3, 0.1);
      for (const t of [-1, 1]) k.box(M.col, s * (e + 1.75) + t * 0.11, 1.55, z, 0.035, 3.3, 0.26);
    }
    for (let z = -PLAT / 2 + 2; z < PLAT / 2; z += 3.4)
      if (!open || Math.abs(z) < PLAT * 0.3) k.box(M.lamp, s * (e + 0.95), open ? 3.07 : 3.19, z, 0.16, 0.05, 2.3);
    for (let z = -PLAT / 2 + 8; z < PLAT / 2; z += 19) {
      const bx = wx - s * 0.55;
      k.box(M.wood, bx, 0.42, z, 0.5, 0.06, 2.2);
      k.box(M.wood, bx + s * 0.23, 0.72, z, 0.05, 0.3, 2.2);
      for (const t of [-1, 0, 1]) k.box(M.wood, bx, 0.17, z + t, 0.46, 0.46, 0.06);
      k.add(new THREE.CylinderGeometry(0.27, 0.24, 0.85, 14), M.can, [bx, 0.39, z + 2.4]);
    }
    // name signs: black enamel with a white rule, plus the mosaic name tablet underground
    const sign = S({
      map: canvas(1024, 256, (c, w, hh) => {
        c.fillStyle = '#0c0c0d';
        c.fillRect(0, 0, w, hh);
        c.fillStyle = '#f2f2f2';
        c.fillRect(0, 26, w, 7);
        const n = Math.min(routes.length, 9);
        routes.slice(0, n).forEach((r, i) => bullet(c, 62 + i * 84, 206, 35, r));
        c.fillStyle = '#fff';
        fit(c, name, w - 60, 92);
        c.fillText(name, 30, 136);
      }),
      roughness: 0.35,
    });
    sign.emissive.set('#fff');
    sign.emissiveMap = sign.map;
    sign.emissiveIntensity = 0.22;
    const tab = open
      ? null
      : S({
          map: canvas(1024, 256, (c, w, hh) => {
            c.fillStyle = tint;
            c.fillRect(0, 0, w, hh);
            c.strokeStyle = '#d9c58c';
            c.lineWidth = 16;
            c.strokeRect(20, 20, w - 40, hh - 40);
            c.fillStyle = '#f3efe2';
            c.textAlign = 'center';
            const t = name.split('-')[0].toUpperCase();
            fit(c, t, w - 130, 118, 800);
            c.fillText(t, w / 2, 166);
            c.globalAlpha = 0.3;
            c.fillStyle = '#000';
            for (let x = 0; x < w; x += 11) c.fillRect(x, 0, 1.4, hh);
            for (let y = 0; y < hh; y += 11) c.fillRect(0, y, w, 1.4);
          }),
          roughness: 0.3,
        });
    const ry = (-s * Math.PI) / 2;
    for (let z = -PLAT / 2 + 5; z < PLAT / 2; z += 9.2) {
      if (!open || Math.abs(z) < PLAT * 0.31) {
        k.add(new THREE.PlaneGeometry(1.7, 0.425), sign, [s * (e + 1.6), 2.42, z], [0, ry, 0]);
        k.box(M.dark, s * (e + 1.64), 2.42, z, 0.05, 0.45, 1.74);
      }
      if (tab) k.add(new THREE.PlaneGeometry(2.3, 0.575), tab, [wx - s * 0.135, 1.72, z + 4], [0, ry, 0]);
      else k.add(new THREE.PlaneGeometry(1.7, 0.425), sign, [wx - s * 0.06, 1.5, z + 4], [0, ry, 0]);
      const m = this.ads || (this.ads = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => S({ map: ad(i), roughness: 0.3 })));
      if (!open) k.add(new THREE.PlaneGeometry(1.9, 0.95), m[(h + (z | 0) + 99) % 8], [wx - s * 0.13, 1.35, z + 0.4], [0, ry, 0]);
    }
    g.add(k.build(false));
    g.dim = [M.plat, M.col, M.ceil];
    return g;
  }
}
