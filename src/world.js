import * as THREE from 'three';
import { Kit } from './car.js';
import { canvas, concrete, speckle, rnd } from './textures.js';
import { PLAT, buildStation } from './stations.js';

const S = (p) => new THREE.MeshStandardMaterial(p),
  SEG = 12,
  NSEG = 26;
export { PLAT };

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
    // our track, and the one beside it, which stations replace with their own layout
    const bed = new Kit(),
      bed2 = new Kit();
    bed.tbox(M.bed, 0, -1.35, 0, 3.4, 0.3, SEG, 3);
    this.trackTo(bed, 0, SEG);
    bed2.tbox(M.bed, (X + 4.7 + 1.7) / 2, -1.35, 0, X + 3, 0.3, SEG, 3);
    bed2.tbox(M.bed, -(X + 1.3 + 1.7) / 2, -1.35, 0, X - 0.4, 0.3, SEG, 3);
    this.trackTo(bed2, 4.1, SEG, true);
    // open cut: concrete walls up to the street, railings and trees above
    const cut = new Kit(),
      gnd = new Kit(),
      leaf = (M.leaf = S({ color: '#4d5a36', roughness: 1 })),
      grass = (M.grass = S({ map: speckle('#5c6442', ['#454b2e', '#75794f', '#6a5f45'], 9000), roughness: 1 })),
      road = (M.road = S({ map: speckle('#4a4a4b', ['#3a3a3b', '#5b5b5c', '#525253'], 6000), roughness: 1 })),
      wallC = (M.cut = S({ map: concrete('#a39e92'), roughness: 0.95 })),
      tree = (k, x, y, z, s) => {
        k.add(new THREE.CylinderGeometry(0.1 * s, 0.16 * s, 3 * s, 6), M.wood, [x, y + 1.5 * s, z]);
        for (let i = 0; i < 4; i++) k.add(new THREE.IcosahedronGeometry(rnd(1.5, 0.9) * s, 1), leaf, [x + rnd(1, -1) * s, y + rnd(4.4, 2.9) * s, z + rnd(1, -1) * s]);
      };
    for (const [x, s] of [
      [-X - 1.2, -1],
      [X + 4.8, 1],
    ]) {
      cut.tbox(wallC, x + s * 0.2, 1.2, 0, 0.4, 5.4, SEG, 4);
      cut.tbox(grass, x + s * 5.4, 3.8, 0, 10, 0.2, SEG, 4);
      cut.box(M.beam, x + s * 0.3, 4.9, 0, 0.05, 0.05, SEG);
      for (let i = 0; i < 12; i++) cut.box(M.beam, x + s * 0.3, 4.4, -SEG / 2 + i, 0.04, 1.1, 0.04);
      tree(cut, x + s * 3, 3.9, rnd(4, -4), rnd(1.2, 0.8));
      // embankment or ground level: ballast, a fence, grass falling away
      gnd.tbox(grass, x + s * 9, -1.75, 0, 18.4, 0.6, SEG, 4);
      for (let i = 0; i < 5; i++) gnd.box(M.beam, x + s * 0.8, -0.7, -SEG / 2 + i * 2.4, 0.06, 1.6, 0.06);
      gnd.box(M.beam, x + s * 0.8, 0.1, 0, 0.05, 0.05, SEG);
      tree(gnd, x + s * rnd(7, 3), -1.5, rnd(4, -4), rnd(1.4, 0.9));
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
    const st = new Kit(); // the street far below the elevated tracks
    st.tbox(M.road, 1.7, -9.6, 0, 60, 0.2, SEG * NSEG, 6);
    st.box(M.cut, -X - 5.6, -9.45, 0, 2.6, 0.16, SEG * NSEG);
    st.box(M.cut, X + 8.4, -9.45, 0, 2.6, 0.16, SEG * NSEG);
    this.road = st.build(false);
    this.root.add(this.road);
    this.segs = Array.from({ length: NSEG }, (_, i) => {
      const g = new THREE.Group(),
        t = tun.build(false),
        b = bed.build(false),
        b2 = bed2.build(false),
        e = el.build(false),
        c = cut.build(false),
        n = gnd.build(false),
        lamps = sl.build(false),
        city = new THREE.Group(),
        bl = [];
      g.add(t, b, b2, e, c, n, lamps, city);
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
        bl.push({ m, s, x: m.position.x, y: m.position.y });
      }
      return { g, t, b2, e, c, n, lamps, city, bl, k: null };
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
    this.far.add((this.skyline = fk.build(false)));
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(1200, 1200).rotateX(-Math.PI / 2),
      (this.M.water = S({ color: '#40606b', roughness: 0.22, metalness: 0.3 })),
    );
    this.day0 = {};
    water.position.y = -26;
    this.sea = water;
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
      ['leaf', 0.1],
      ['grass', 0.1],
      ['road', 0.12],
      ['cut', 0.2],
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
      const mine = new Set([...Object.values(this.M), ...(this.ads || []), ...Object.values(this.other || {})]);
      this.station.g.traverse((o) => {
        if (!o.geometry) return;
        o.geometry.dispose();
        if (o.isInstancedMesh || mine.has(o.material)) return; // people and shared surfaces outlive the station
        o.material.map?.dispose();
        o.material.dispose();
      });
    }
    this.station = info ? { ...info, g: buildStation(this, info) } : null;
    this.el = 9; // light the new platform for the time of day
    if (info) this.root.add(this.station.g);
  }

  update(s) {
    const k0 = Math.round(s / SEG) - (NSEG >> 1),
      st = this.station;
    let out = 0;
    for (let i = 0; i < NSEG; i++) {
      const k = k0 + i,
        seg = this.segs[((k % NSEG) + NSEG) % NSEG],
        c = k * SEG;
      seg.g.position.z = c - s;
      const near = !!st && Math.abs(c - st.pos) < PLAT / 2 + 6;
      if (seg.k !== k || seg.near !== near || seg.st !== st) this.dress(seg, k, c, near ? st : null, near);
      if (Math.abs(c - s) < 40 && seg.out !== 'tunnel') out++;
    }
    const near = this.type(s),
      view = st && Math.abs(st.pos - s) < 120 && /water|skyline|beach/.test(st.lay.view);
    this.out = out / 7;
    this.sky.visible = out > 0;
    this.road.visible = this.segs.some((g) => g.out === 'open');
    this.road.position.z = -(((s % 6) + 6) % 6);
    this.far.visible = near === 'bridge' || near === 'water' || (view && out > 0) || (near !== 'tunnel' && this.far.visible && out > 5);
    const low = near === 'water' || (view && !/skyline/.test(st.lay.view) && near !== 'bridge');
    this.skyline.visible = !low;
    this.sea.position.y = low && near !== 'open' ? -2.2 : -26;
    if (this.station) this.station.g.position.z = this.station.pos - s;
  }
  // what stands around the track in one 12 m piece
  dress(seg, k, c, st, near) {
    seg.k = k;
    seg.near = near;
    seg.st = this.station;
    const t = (seg.out = this.type(c)),
      up = t === 'open' || t === 'bridge',
      v = st?.lay.view || '',
      bare = /water|marsh|beach|park|cemetery|yard|trees/.test(v) && !/city|rowhouses|highrise/.test(v);
    seg.t.visible = t === 'tunnel' && !near;
    seg.b2.visible = !near;
    seg.e.visible = up && !near;
    seg.c.visible = t === 'cut' && !near;
    seg.n.visible = t === 'grade' && !near;
    seg.lamps.visible = t === 'open' && !near;
    seg.city.visible = t !== 'tunnel' && t !== 'bridge' && t !== 'water' && !(near && bare);
    if (!seg.city.visible) return;
    // buildings step back to make room for wide stations, and sit at street level
    const lift = t === 'cut' ? 12.4 : t === 'grade' ? 7.4 : 0,
      tall = /highrise/.test(v) ? 2.1 : t === 'grade' ? 0.4 : /rowhouses/.test(v) ? 0.62 : 1;
    for (const b of seg.bl) {
      const ext = near ? st.lay.ext[b.s < 0 ? 0 : 1] - (this.X + (b.s > 0 ? 5 : 1)) : 0;
      b.m.position.x = b.x + b.s * (Math.max(0, ext) + (t === 'open' ? 0 : 6));
      b.m.scale.y = tall;
      b.m.position.y = -9 + (b.y + 9) * tall + lift;
    }
  }

  // rails and ties for one more track, alongside ours
  trackTo(k, x, len, flat) {
    const { rail, wood } = this.M;
    for (const t of [-0.72, 0.72]) k.box(rail, x + t, -1.1, 0, 0.07, 0.14, len);
    for (let z = -len / 2 + 0.4; z < len / 2; z += 0.75)
      flat ? k.add(new THREE.PlaneGeometry(2.5, 0.24), wood, [x, -1.14, z], [-Math.PI / 2, 0, 0]) : k.box(wood, x, -1.2, z, 2.5, 0.12, 0.24);
  }
}
