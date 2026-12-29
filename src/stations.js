// What each station looks like, from public/assets/stations.json. Every entry was researched one station at a time;
// `unv` lists what no source settled, and those parts are drawn plain.
import * as THREE from 'three';
import { Kit } from './car.js';
import { canvas, concrete, speckle, bullet, fit, rnd, ad, FONT } from './textures.js';

const S = (p) => new THREE.MeshStandardMaterial(p);
const RIVET = new THREE.OctahedronGeometry(0.014, 0);
export const PLAT = 150, // platform length in metres
  FLOOR = -0.04,
  BED = -1.36;
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
let DB = {};
export const setStations = (d) => (DB = d);
export const stationOf = (id) => DB[id] || { section: 'W P d u P W', structure: 'underground' };
export const isOut = (id) => stationOf(id).structure !== 'underground';
// how the line runs between stations of this kind
export const lineKind = (id) => {
  const s = stationOf(id),
    n = s.surroundings || [];
  if (s.structure === 'opencut') return 'cut';
  if (s.structure === 'embankment' || s.structure === 'atgrade') return n.includes('water') || n.includes('marsh') ? 'water' : 'grade';
  return 'open';
};

// Lays the cross-section out in metres around the track this train is on.
// Sections are written left to right facing the way dir 0 trains run; the train always faces +z, so its right is -x.
export function layout(id, route, dir, H, flip = false) {
  const st = stationOf(id),
    out = st.structure !== 'underground',
    e = H + 0.14,
    t = st.section.split(' '),
    size = st.platform_width || 'normal',
    d0 = (String(dir) === '0') !== flip,
    trk = (c) => c && 'dDuUbx'.includes(c),
    plat = (c) => c === 'P' || c === 'X',
    els = [];
  let r = 0;
  t.forEach((c, i) => {
    let w = 0;
    const a = t[i - 1],
      b = t[i + 1];
    if (trk(c)) {
      if (trk(a)) r += 1.05;
      else if (a === 'W') r += 0.6;
      w = 2 * e;
    } else if (plat(c)) {
      const isl = (trk(a) || a === 'c') && (trk(b) || b === 'c');
      w = isl ? { narrow: 4.4, normal: 6.6, wide: 9.4 }[size] : out ? { narrow: 3, normal: 4.2, wide: 5.6 }[size] : { narrow: 3.4, normal: 5, wide: 6.8 }[size];
      els.push({ c, a: r, b: r + w, isl });
      r += w;
      return;
    } else if (c === 'c' || c === '|') w = 1.25;
    else if (c === 'o') w = (st.features || []).includes('trolley_terminal') ? 13 : 3.6;
    else if (c === 'W' && i && trk(a)) r += 0.6;
    els.push({ c, a: r, b: r + w, i });
    r += w;
  });
  // our track: by direction, and by local or express
  const ex = (st.express || []).includes(route),
    want = d0 ? (ex ? 'Uub' : 'ubU') : ex ? 'Ddb' : 'dbD',
    by = (k) => els[k - 1]?.c === 'P' || els[k + 1]?.c === 'P';
  let k = -1;
  for (const c of want + (d0 ? 'dDx' : 'uUx')) if ((k = els.findIndex((o, j) => o.c === c && by(j))) >= 0) break;
  if (id === 'M18' && d0) k = els.findLastIndex((o) => o.c === 'u'); // the track beside the old trolley terminal
  if (k < 0) k = els.findIndex((o) => trk(o.c));
  const me = els[k],
    r0 = (me.a + me.b) / 2,
    sg = d0 ? -1 : 1; // x = sg * (r - r0)
  for (const o of els) {
    const p = sg * (o.a - r0),
      q = sg * (o.b - r0);
    o.x0 = Math.min(p, q);
    o.x1 = Math.max(p, q);
    o.x = (p + q) / 2;
    o.w = o.x1 - o.x0;
  }
  if (sg < 0) els.reverse(); // now in order of x
  const m = els.indexOf(me),
    L = els[m - 1]?.c === 'P',
    R = els[m + 1]?.c === 'P',
    side = L && R ? -1 : R ? 1 : -1,
    pl = els[m + side] || { w: 4, isl: false };
  const where = st.columns?.where,
    kind = st.columns?.kind;
  for (const o of els)
    if (plat(o.c)) {
      o.cols = out ? (o.isl ? [o.w / 2] : [1.75]) : kind === 'none' || where === 'none' ? [] : o.isl ? (where === 'center' || o.w < 5 ? [o.w / 2] : [1.3, o.w - 1.3]) : [1.5];
      if (!out && !kind && st.columns === null && (st.ceiling?.kind === 'vault' || st.ceiling?.kind === 'highvault')) o.cols = [];
    }
  return {
    st,
    out,
    e,
    els,
    me,
    m,
    side,
    d0,
    pw: pl.w,
    isl: !!pl.isl,
    colx: pl.cols || [],
    ext: [-els[0].x0, els.at(-1).x1],
  };
}

// ---- textures
const shade = (g, x, y, w, h, a) => {
  g.fillStyle = `rgba(${Math.random() < 0.5 ? '40,30,15' : '255,255,255'},${rnd(a)})`;
  g.fillRect(x, y, w, h);
};
// film-style tone mapping deepens paint colours, so lift them to land on the shade in the photos
const lift = (h) => {
  if (!/^#[0-9a-f]{6}$/i.test(h || '')) return h;
  const n = parseInt(h.slice(1), 16),
    c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round((v + (170 - v) * 0.12) * 1.16)));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
};
const lum = (h) => {
  const n = parseInt(h.slice(1), 16);
  return (((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255;
};
const SERIF = 'Georgia, "Times New Roman", serif';
const letters = (g, t, x, y, max, size, font, weight = 700) => {
  do g.font = `${weight} ${size--}px ${font}`;
  while (g.measureText(t).width > max && size > 7);
  g.fillText(t, x, y);
};
// small square stones over a painted area
function tesserae(g, x, y, w, h, s = 5) {
  for (let j = 0; j < h; j += s)
    for (let i = 0; i < w; i += s) if (Math.random() < 0.55) shade(g, x + i, y + j, s, s, 0.16);
  g.fillStyle = 'rgba(0,0,0,.2)';
  for (let i = 0; i <= w; i += s) g.fillRect(x + i, y, 0.8, h);
  for (let j = 0; j <= h; j += s) g.fillRect(x, y + j, w, 0.8);
}
// painted concrete overhead: mottled, sooty, a few flaked patches
const soffit = (c) => speckle(c, [c, '#8d877a', '#b3ad9f', '#9c968a'], 1500);
// platform floors: speckled concrete, or foot-square tiles
const floorTex = (c, kind) =>
  kind === 'tile' || kind === 'terrazzo'
    ? canvas(
        512,
        512,
        (g, w, h) => {
          g.fillStyle = c;
          g.fillRect(0, 0, w, h);
          const t = w / 6;
          for (let y = 0; y < 6; y++)
            for (let x = 0; x < 6; x++) {
              shade(g, x * t, y * t, t, t, 0.06);
              g.fillStyle = 'rgba(45,40,34,.55)';
              g.fillRect(x * t, y * t, t, 2.4);
              g.fillRect(x * t, y * t, 2.4, t);
            }
          for (let i = 0; i < 700; i++) shade(g, rnd(w), rnd(h), rnd(3, 1), rnd(3, 1), 0.4);
          for (let i = 0; i < 26; i++) {
            g.fillStyle = `rgba(20,18,15,${rnd(0.5, 0.15)})`; // old gum
            g.beginPath();
            g.arc(rnd(w), rnd(h), rnd(5, 2), 0, 7);
            g.fill();
          }
        },
        { repeat: [1, 1] },
      )
    : speckle(c, ['#3d3a37', '#a7a39b', '#514d49'], 7000);
const TILE = { white_3x6: [0.152, 0.076, 1], white_square: [0.108, 0.108, 0], large_panel: [1.25, 0.84, 0], glazed_block: [0.4, 0.2, 1], brick: [0.2, 0.068, 1], stone: [0.9, 0.45, 1], metal_panel: [1.25, 3.4, 0] };
export const WALL = { len: 10, h: 3.36 };
// ten metres of station wall: tile, trim line, small captions, one name tablet
function wallTex(st, name) {
  const W = 2048,
    P = W / WALL.len,
    H = Math.round(WALL.h * P);
  return canvas(
    W,
    H,
    (g) => {
      const kind = st.wall?.tile || 'white_3x6',
        base = st.wall?.color || (kind === 'concrete' ? '#9a958b' : kind === 'brick' ? '#8a5a46' : '#e6e3d8'),
        T = TILE[kind];
      g.fillStyle = base;
      g.fillRect(0, 0, W, H);
      const lay = (color, y0, y1, k = T) => {
        if (!k) return;
        const tw = k[0] * P,
          th = k[1] * P;
        g.save();
        g.beginPath();
        g.rect(0, y0, W, y1 - y0);
        g.clip();
        g.fillStyle = lum(color) > 0.25 ? 'rgba(70,64,52,.55)' : 'rgba(0,0,0,.6)';
        const n = Math.round(W / tw),
          t = W / n;
        for (let r = 0, y = y0; y < y1; y += th, r++) {
          for (let c = -1; c < n + 1; c++) shade(g, c * t + (k[2] && r % 2 ? t / 2 : 0), y, t, th, 0.075);
          g.fillStyle = 'rgba(60,54,44,.5)';
          g.fillRect(0, y, W, 1.6);
          for (let c = 0; c <= n; c++) g.fillRect(c * t + (k[2] && r % 2 ? t / 2 : 0), y, 1.6, th);
        }
        g.restore();
      };
      lay(base, 0, H);
      if (!T) for (let i = 0; i < 900; i++) shade(g, rnd(W), rnd(H), rnd(60, 4), rnd(20, 2), 0.05);
      const b = st.band && { ...st.band, color: lift(st.band.color), border: lift(st.band.border) },
        rows = Math.min(b?.rows || 2, 5),
        by = (st.ceiling?.kind === 'vault' ? 0.7 : 0.36) * P,
        bh = b ? Math.max(rows * 0.108, 0.16) * P : 0;
      if (b?.color) {
        g.fillStyle = b.border || b.color;
        g.fillRect(0, by - 0.05 * P, W, bh + 0.1 * P);
        g.fillStyle = b.color;
        g.fillRect(0, by, W, bh);
        if (b.style === 'mosaic' || b.style === 'relief') {
          // repeating lozenges in the border colour
          g.fillStyle = b.border || (lum(b.color) > 0.5 ? '#6b5a3a' : '#d9cfae');
          for (let x = 0; x < W; x += W / 40) {
            g.beginPath();
            g.moveTo(x + 6, by + bh / 2);
            g.lineTo(x + 25, by + bh * 0.2);
            g.lineTo(x + 45, by + bh / 2);
            g.lineTo(x + 25, by + bh * 0.8);
            g.fill();
          }
          tesserae(g, 0, by - 0.05 * P, W, bh + 0.1 * P);
        } else if (b.style === 'checker') {
          g.fillStyle = b.border || '#f0ece0';
          const c = bh / 2;
          for (let x = 0, i = 0; x < W; x += c, i++) g.fillRect(x, by + (i % 2) * c, c, c);
        } else lay(b.color, by, by + bh, [0.152, 0.108, 1]);
      }
      const short = name.split(/-| \(/)[0].toUpperCase(),
        t = st.tablet && { ...st.tablet, bg: lift(st.tablet.bg), border: lift(st.tablet.border) },
        ty = by + bh + (st.caption?.text ? 0.34 : 0.2) * P;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (t) {
        const txt = (t.text || short).toUpperCase(),
          font = t.font === 'serif' ? SERIF : FONT,
          words = txt.split(/[ ]*[\n/|][ ]*/),
          two = words.length > 1 || txt.length > 17,
          ls = words.length > 1 ? words.slice(0, 3) : two ? wrap2(txt) : [txt],
          h = (0.3 + ls.length * 0.3) * P,
          w = Math.min(3.6, 0.75 + Math.max(...ls.map((l) => l.length)) * 0.19) * P,
          x = W / 2 - w / 2,
          bg = t.style === 'tile_letters' && !t.bg ? null : t.bg || b?.color || '#33383f';
        if (bg) {
          g.fillStyle = t.border || b?.border || b?.color || '#c9b98a';
          g.fillRect(x, ty, w, h);
          if (t.style === 'mosaic' || t.style === 'ceramic') {
            g.fillStyle = 'rgba(0,0,0,.35)';
            g.fillRect(x + 0.05 * P, ty + 0.05 * P, w - 0.1 * P, h - 0.1 * P);
          }
          g.fillStyle = bg;
          const m = (t.style === 'metal_sign' || t.style === 'painted' ? 0.02 : 0.08) * P;
          g.fillRect(x + m, ty + m, w - 2 * m, h - 2 * m);
        }
        g.fillStyle = t.fg || (bg && lum(bg) > 0.6 ? '#1a1a1a' : bg ? '#f4f0e4' : '#1a1a1a');
        ls.forEach((l, i) => letters(g, l, W / 2, ty + h / 2 + (i - (ls.length - 1) / 2) * 0.31 * P, w - 0.3 * P, 0.33 * P, font));
        if (t.style === 'mosaic') tesserae(g, x, ty, w, h, 4.6);
        else if (t.style === 'tile_letters') tesserae(g, x, ty, w, h, 15);
        const q = st.plaque;
        if (q) for (const s of [-1, 1]) cartouche(g, W / 2 + s * W * 0.33, by + bh / 2, 0.33 * P, q, b);
      } else if (st.plaque) for (const s of [-1, 1]) cartouche(g, W / 2 + s * W * 0.25, by + bh / 2, 0.33 * P, st.plaque, b);
      if (st.caption?.text) {
        const dark = st.caption.style === 'white_on_black';
        for (const x of t ? [0.09, 0.91] : [0.16, 0.5, 0.84]) {
          const c = st.caption.text.toUpperCase(),
            w = Math.min(c.length * 0.1 + 0.16, 1.5) * P,
            y = by + bh + 0.14 * P;
          g.fillStyle = dark ? '#141414' : '#f1eee4';
          g.fillRect(x * W - w / 2, y, w, 0.16 * P);
          g.fillStyle = dark ? '#f4f1e6' : '#161616';
          letters(g, c, x * W, y + 0.085 * P, w * 0.92, 0.14 * P, FONT);
        }
      }
      // years of drips and grime
      const n = st.wall?.rough ? 60 : 14;
      for (let i = 0; i < n; i++) {
        const gr = g.createLinearGradient(0, 0, 0, H);
        gr.addColorStop(0, 'rgba(50,36,18,.35)');
        gr.addColorStop(1, 'rgba(50,36,18,0)');
        g.globalAlpha = rnd(0.5, 0.1);
        g.fillStyle = gr;
        g.fillRect(rnd(W), 0, rnd(16, 2), H * rnd(1, 0.2));
      }
      g.globalAlpha = 1;
    },
    { repeat: [1, 1] },
  );
}
const wrap2 = (t) => {
  const w = t.split(' ');
  let best = [t],
    d = 1e9;
  for (let i = 1; i < w.length; i++) {
    const a = w.slice(0, i).join(' '),
      b = w.slice(i).join(' '),
      q = Math.abs(a.length - b.length);
    if (q < d) [best, d] = [[a, b], q];
  }
  return best;
};
function cartouche(g, x, y, s, q, b) {
  const c = q.colors?.length ? q.colors : [b?.color || '#3d5a73', '#e6dcc0'];
  g.fillStyle = c[1] || '#e6dcc0';
  g.fillRect(x - s, y - s, 2 * s, 2 * s);
  g.fillStyle = c[0];
  g.fillRect(x - s * 0.84, y - s * 0.84, 1.68 * s, 1.68 * s);
  g.strokeStyle = g.fillStyle = c[1] || '#e6dcc0';
  g.lineWidth = s * 0.07;
  g.beginPath();
  g.arc(x, y, s * 0.68, 0, 7);
  g.stroke();
  if (q.text) letters(g, q.text.toUpperCase(), x, y + s * 0.04, s * 1.15, s * 0.95, SERIF);
  else {
    // the relief itself is not copied: a plain blocked-out shape in the plaque's colours
    c.slice(1).forEach((k, i) => {
      g.fillStyle = k;
      g.beginPath();
      g.ellipse(x + (i - 0.5) * s * 0.3, y + s * (0.1 + i * 0.12), s * 0.42, s * 0.22, i * 0.5, 0, 7);
      g.fill();
    });
  }
  tesserae(g, x - s, y - s, 2 * s, 2 * s, 5);
}
// Platform art, as broken glass or tile in the real piece's colours. The artists' own designs are not reproduced.
function artTex(a, seed) {
  return canvas(768, 384, (g, w, h) => {
    let n = seed;
    const r = () => ((n = (n * 16807 + 11) % 2147483647) / 2147483647),
      c = a.colors.length ? a.colors : ['#50708a', '#c9b068', '#8a4a3c'];
    g.fillStyle = c[0];
    g.fillRect(0, 0, w, h);
    const f = [r() * 6, r() * 6, 2 + r() * 3];
    for (let y = 0; y < h; y += 12)
      for (let x = 0; x < w; x += 12) {
        const v = Math.sin(x / 90 + f[0] + Math.sin(y / 70 + f[1]) * f[2] * 0.6) * 0.5 + 0.5;
        g.fillStyle = c[Math.min(c.length - 1, ((v * 0.94 + r() * 0.16) * c.length) | 0)];
        g.fillRect(x + r() * 2, y + r() * 2, 11, 11);
        shade(g, x, y, 11, 11, 0.14);
      }
    g.strokeStyle = 'rgba(20,20,20,.7)';
    g.lineWidth = 9;
    g.strokeRect(0, 0, w, h);
  });
}
function screenTex(kind, color) {
  return canvas(
    256,
    256,
    (g, w, h) => {
      g.fillStyle = color;
      g.fillRect(0, 0, w, h);
      if (kind === 'corrugated')
        for (let x = 0; x < w; x += 16) {
          const k = g.createLinearGradient(x, 0, x + 16, 0);
          k.addColorStop(0, 'rgba(0,0,0,.32)');
          k.addColorStop(0.5, 'rgba(255,255,255,.18)');
          k.addColorStop(1, 'rgba(0,0,0,.32)');
          g.fillStyle = k;
          g.fillRect(x, 0, 16, h);
        }
      else if (kind === 'glass_block' || kind === 'brick' || kind === 'square') {
        const a = kind === 'brick' ? 32 : 32,
          b = kind === 'brick' ? 11 : 32;
        for (let y = 0, r = 0; y < h; y += b, r++)
          for (let x = -a; x < w; x += a) {
            const o = kind === 'brick' && r % 2 ? a / 2 : 0;
            shade(g, x + o, y, a, b, kind === 'square' ? 0.07 : 0.2);
            g.fillStyle = 'rgba(30,26,20,.45)';
            g.fillRect(x + o, y, 1.5, b);
            g.fillRect(x, y, a, 1.5);
          }
      } else if (kind === 'wood')
        for (let y = 0; y < h; y += 32) {
          shade(g, 0, y, w, 32, 0.25);
          g.fillStyle = 'rgba(0,0,0,.4)';
          g.fillRect(0, y, w, 2);
        }
      else {
        g.fillStyle = 'rgba(0,0,0,.28)';
        g.fillRect(0, 0, 3, h);
        g.fillRect(w / 2, 0, 2, h);
        g.fillRect(0, h * 0.62, w, 3);
      }
      for (let i = 0; i < 50; i++) shade(g, rnd(w), rnd(h), rnd(30, 3), rnd(30, 3), 0.07);
    },
    { repeat: [1, 1] },
  );
}

// ---- the station itself
export function buildStation(world, info) {
  barMats.clear();
  const { id, name, routes, lay } = info,
    { st, out, e, els, me } = lay,
    g = new THREE.Group(),
    k = new Kit(),
    W = world.M,
    f = new Set(st.features || []),
    seed = hash(id + name),
    ck = st.ceiling?.kind,
    high = ck === 'highvault' || ck === 'vault' || f.has('high_ceiling') ? 5.4 : ck === 'mezzanine' ? 4.4 : 3.3,
    HL = PLAT / 2,
    con = st.structure === 'viaduct';
  const floorC = st.floor?.color || (out ? '#8d8a83' : '#6d6a66'),
    colC = st.columns?.color || (out ? st.canopy?.posts || '#5d6a62' : '#77797a'),
    postC = st.canopy?.posts || colC;
  const M = {
    plat: S({ map: floorTex(floorC, st.floor?.kind), roughness: 0.8 }),
    edge: S({ color: '#efc21b', roughness: 0.75 }),
    ceil: S({ map: soffit(st.ceiling?.color || '#a5a096'), roughness: 0.95, emissive: '#fff', emissiveIntensity: out ? 0 : 0.0 }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 0.95).multiplyScalar(out ? 1 : 2.4) }),
    wood: S({ color: '#8a6238', roughness: 0.6 }),
    dark: S({ color: '#191b1e', roughness: 0.5 }),
    void: new THREE.MeshBasicMaterial({ color: '#020203' }),
    can: S({ color: '#5b6167', metalness: 0.6, roughness: 0.45 }),
    steel: S({ color: '#4c4f4e', roughness: 0.6, metalness: 0.3 }),
    grey: S({ color: '#8b8f91', roughness: 0.6, metalness: 0.3 }),
    base: S({ color: '#6f6b63', roughness: 0.8 }),
    square: S({ map: squareTex(), roughness: 0.3 }),
    stair: S({ color: '#77746d', roughness: 0.85 }),
    pipe: S({ color: '#a39d90', roughness: 0.6 }),
  };
  const letterText = st.columns?.letter || '',
    letter = letterText
      ? S({
          map: canvas(64, 64, (c, w) => {
            c.fillStyle = '#e8e5da';
            c.fillRect(0, 0, w, w);
            c.strokeStyle = c.fillStyle = st.band?.color || '#3a3f8f';
            c.lineWidth = 4;
            c.strokeRect(4, 4, 56, 56);
            c.textAlign = 'center';
            letters(c, letterText, 32, 47, 44, 44, FONT);
          }),
          roughness: 0.3,
        })
      : null;
  const colMat = new Map(),
    cmat = (c, kind = '') => {
      const key = c + kind;
      if (!colMat.has(key))
        colMat.set(key, kind === 'tiled' ? S({ map: screenTex('square', c), roughness: 0.3 }) : S({ color: lift(c), roughness: 0.5, metalness: kind === 'ibeam' ? 0.1 : 0 }));
      return colMat.get(key);
    };
  const column = (spec, x, z, y0, y1) => {
    const kind = spec?.kind || 'ibeam',
      c = spec?.color || colC,
      m = cmat(c, kind),
      two = spec?.two_tone, // dark paint to shoulder height, a stripe, then a light colour up to the roof
      parts = two?.lower ? [[y0, y0 + 1.72, cmat(two.lower, kind)], [y0 + 1.72, y0 + 1.84, cmat(two.stripe || two.lower, kind)], [y0 + 1.84, y1, m]] : [[y0, y1, m]];
    let r = 0.14;
    for (const [a, b, m] of parts) {
      const h = b - a,
        y = (a + b) / 2;
      if (kind === 'round' || kind === 'castiron') {
        r = kind === 'castiron' ? 0.13 : 0.2;
        k.add(new THREE.CylinderGeometry(r, r, h, 14), m, [x, y, z]);
        if (kind === 'castiron' && b === y1) k.add(new THREE.CylinderGeometry(0.3, 0.13, 0.4, 14), m, [x, y1 - 0.2, z]);
      } else if (kind === 'tiled' || kind === 'concrete') {
        r = 0.26;
        k.tbox(m, x, y, z, 0.5, h, 0.5, kind === 'tiled' ? 0.86 : 2);
      } else {
        k.box(m, x, y, z, 0.24, h, 0.1);
        for (const t of [-1, 1]) k.box(m, x + t * 0.11, y, z, 0.035, h, 0.26);
      }
    }
    if (kind === 'tiled') {
      k.box(M.base, x, y0 + 0.14, z, 0.53, 0.28, 0.53);
      if (letter) for (const s of [-1, 1]) k.add(new THREE.PlaneGeometry(0.22, 0.22), letter, [x + s * 0.262, 1.62, z + 0.001], [0, (s * Math.PI) / 2, 0]);
    } else if (kind === 'ibeam' && !out && Math.abs(z) < 14) for (const s of [-1, 1]) for (const t of [-1, 1]) for (let y = y0 + 0.1; y < y1; y += 0.26) k.add(RIVET, m, [x + s * 0.13, y, z + t * 0.08], [0, 0, 0]);
    return r;
  };
  const wallM = out ? null : S({ map: wallTex(st, name), roughness: st.wall?.tile === 'concrete' || st.wall?.tile === 'brick' ? 0.9 : 0.28 });
  // a wall seen from s = +1 (from larger x) or -1, with the lettering the right way round
  const wall = (x, s, y0) => {
    const n = PLAT / WALL.len;
    for (let i = 0; i < n; i++) k.add(new THREE.PlaneGeometry(WALL.len, WALL.h), wallM, [x + s * 0.02, FLOOR + WALL.h / 2, -HL + (i + 0.5) * WALL.len], [0, (s * Math.PI) / 2, 0]);
    if (y0 === FLOOR) k.box(M.base, x + s * 0.03, FLOOR + 0.09, 0, 0.05, 0.18, PLAT);
    if (y0 < FLOOR) k.tbox(W.wall, x + s * 0.03, (y0 + FLOOR) / 2, 0, 0.1, FLOOR - y0, PLAT, 4);
    if (high > WALL.h) k.tbox(M.ceil, x + s * 0.03, (high + WALL.h + FLOOR) / 2, 0, 0.1, high - WALL.h - FLOOR, PLAT, 3);
  };
  const x0 = els[0].x0,
    x1 = els.at(-1).x1;
  // track beds and the floor under everything
  k.tbox(W.bed, (x0 + x1) / 2, BED - 0.12, 0, x1 - x0 + 1, 0.2, PLAT, 3);
  const isT = (o) => o && 'dDuUbx'.includes(o.c),
    isP = (o) => o && (o.c === 'P' || o.c === 'X');
  els.forEach((o, i) => {
    if (isT(o) && o !== me) world.trackTo(k, o.x, PLAT, true);
    if (o.c === 'c' && !out) for (let z = -HL + 1; z < HL; z += 3) column({ kind: 'ibeam', color: '#4a4d50' }, o.x, z, BED, high);
    if (o.c === '|' && !out) {
      if (els[i - 1]) wall(o.x0, -1, BED);
      wall(o.x1, 1, BED);
    }
  });
  if (!out) {
    k.tbox(M.ceil, (x0 + x1) / 2, high + 0.08, 0, x1 - x0 + 1, 0.15, PLAT, 7);
    const L = els[1],
      R = els.at(-2);
    if (f.has('trolley_terminal') && els.some((o) => o.c === 'o')) {
      const o = els.find((q) => q.c === 'o'),
        far = o.x > 0 ? 1 : -1; // the terminal is always the outermost thing on its side
      wall(far > 0 ? x0 : x1, far, isP(far > 0 ? L : R) ? FLOOR : BED);
      terminal(k, o, far, W, high);
    } else {
      wall(x0, 1, isP(L) ? FLOOR : BED);
      wall(x1, -1, isP(R) ? FLOOR : BED);
    }
    if (ck === 'jackarch' || ck === 'beams')
      for (let z = -HL + 0.75; z < HL; z += 1.5) k.box(cmat(st.ceiling?.color || '#b5b1a6', 'beam'), (x0 + x1) / 2, high - 0.09, z, x1 - x0, 0.2, 0.16);
    if (ck === 'vault' || ck === 'highvault') {
      // springing curves where the walls meet the roof
      for (const [x, s] of [[x0, 1], [x1, -1]])
        for (let a = 0; a < 4; a++) {
          const t = (a + 0.5) * (Math.PI / 8);
          k.add(new THREE.BoxGeometry(0.8, 0.06, PLAT), M.ceil, [x + s * (1.9 - 1.9 * Math.cos(t)), high - 1.9 + 1.9 * Math.sin(t), 0], [0, 0, s * (Math.PI / 2 - t)]);
        }
    }
    if (ck === 'mezzanine') for (const s of [-1, 1]) k.tbox(M.ceil, (x0 + x1) / 2, high - 0.45, s * (HL * 0.72), x1 - x0, 1, HL * 0.5, 3);
    // the ends: tunnel mouths for the tracks, solid wall behind the platforms
    for (const s of [-1, 1]) {
      const z = s * (HL + 0.05);
      for (const o of els) {
        if (o === me || o.w < 0.1) continue;
        k.box(isT(o) ? M.void : W.wall, o.x, (BED + high) / 2, z, o.w + (isT(o) ? 1.1 : 0.05), high - BED, 0.1);
      }
      for (const q of [-1, 1]) k.box(W.wall, q * (world.X + 0.2), 1.4, s * (HL + 6.2), 0.4, 6, 12.6);
      k.box(W.wall, 0, 3.9, s * (HL + 6.2), 2 * world.X + 0.4, 0.4, 12.6);
      if (high > 3.7) k.box(W.wall, 0, (high + 3.7) / 2, z, 2 * world.X, high - 3.7, 0.1);
    }
  }
  // now and then a train is standing on another track
  const others = els.filter((o) => isT(o) && o !== me && o.c !== 'x');
  if (others.length && Math.random() < 0.3) {
    const o = others[(Math.random() * others.length) | 0],
      t = (world.other ||= otherTrain()),
      n = 8,
      len = 17;
    for (let i = 0; i < n; i++) {
      const z = (i - n / 2 + 0.5) * len;
      for (const s of [-1, 1]) k.add(new THREE.PlaneGeometry(len - 0.5, 2.55), t.side, [o.x + s * (e - 0.16), 1.2, z], [0, (s * Math.PI) / 2, 0]);
      k.box(t.roof, o.x, 2.56, z, 2 * e - 0.4, 0.2, len - 0.5);
      k.box(t.roof, o.x, -0.5, z, 2 * e - 0.7, 0.8, len - 2);
      for (const s of [-1, 1]) k.box(t.roof, o.x, 1.2, z + s * (len / 2 - 0.3), 2 * e - 0.36, 2.5, 0.06);
    }
  }
  // ---- platforms
  const sign = nameSign(name, routes),
    plate = S({
      map: canvas(256, 160, (c, w, h) => {
        c.fillStyle = '#0c0c0d';
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#fff';
        c.fillRect(0, 12, w, 4);
        const n = name.split('-')[0],
          q = / (St|Av|Rd|Blvd|Pkwy|Hwy|Pl|Dr|Sq|Sts|Avs)$/.exec(n),
          ls = q ? [n.slice(0, q.index), { St: 'Street', Av: 'Avenue', Rd: 'Road', Blvd: 'Boulevard', Pkwy: 'Parkway', Hwy: 'Highway', Pl: 'Place', Dr: 'Drive', Sq: 'Square', Sts: 'Streets', Avs: 'Avenues' }[q[1]]] : n.length > 12 && n.includes(' ') ? wrap2(n) : [n];
        c.fillStyle = '#fff';
        ls.forEach((l, i) => {
          fit(c, l, w - 30, 46);
          c.fillText(l, 16, h / 2 + 16 + (i - (ls.length - 1) / 2) * 50);
        });
      }),
      roughness: 0.4,
    }),
    clock = clockFace(routes, seed),
    cover = { full: 1, center: /^S(09|[123])/.test(id) ? 0.24 : 0.62, end: 0.4, none: 0 }[st.canopy?.cover ?? (out ? 'center' : 'none')],
    shed = out && (st.canopy?.style === 'trainshed' || f.has('trainshed')),
    czo = st.canopy?.cover === 'end' ? HL * 0.6 : 0, // canopy at one end only
    under = (z) => Math.abs(z - czo) < HL * cover;
  const roofM = out ? S({ color: lift(st.canopy?.color) || '#8a8a84', roughness: 0.8 }) : null;
  if (out) M.plat.color.setScalar(0.72); // concrete in daylight, not chalk
  M.post = S({ color: lift(postC), roughness: 0.5, metalness: 0.2 });
  const wk = st.windscreen?.kind || 'metal_panel',
    wc = st.windscreen?.color || '#a9a79c',
    glassy = wk === 'glass' || wk === 'mesh',
    screenM = out ? S({ map: screenTex(wk, wc), roughness: 0.7, transparent: glassy, opacity: wk === 'glass' ? 0.45 : wk === 'mesh' ? 0.6 : 1, side: THREE.DoubleSide }) : null;
  const arts = (st.art || []).map((a, i) => ({ ...a, m: S({ map: artTex(a, (seed % 9999) + i * 77 + 5), roughness: 0.35 }) }));
  if (out) arts.forEach((a) => (a.where === 'windscreen' ? (a.m.emissive.set('#fff'), (a.m.emissiveMap = a.m.map), (a.m.emissiveIntensity = 0.12)) : 0));
  const dirOf = (o, i) => ([els[i - 1], els[i + 1]].some((t) => t && 'dD'.includes(t.c) && t.c) ? 'd' : 'u');
  els.forEach((o, i) => {
    if (!isP(o)) return;
    const shut = o.c === 'X',
      ours = o === els[lay.m + lay.side],
      nb = [els[i - 1], els[i + 1]];
    k.tbox(shut ? W.bed : M.plat, o.x, FLOOR - 0.1, 0, o.w, 0.2, PLAT, 2);
    // the edges that face a track
    for (const [n, s] of [[nb[0], -1], [nb[1], 1]]) {
      if (!isT(n) && n?.c !== 'c' && n?.c !== 'o') continue;
      const ex = s < 0 ? o.x0 : o.x1;
      k.box(M.dark, ex - s * 0.1, FLOOR - 0.72, 0, 0.2, 1.05, PLAT);
      if (!shut) k.box(M.edge, ex - s * 0.31, FLOOR + 0.006, 0, 0.6, 0.014, PLAT);
      if (!shut && f.has('platform_barriers')) for (let z = -HL + 4; z < HL; z += 7.6) if (Math.abs(((z + 700) % 4.6) - 2.3) < 9 && !(ours && Math.abs(z) < 12)) bars(k, M.grey, ex - s * 0.72, z, 2.6);
    }
    const inner = isT(nb[0]) ? 1 : -1, // which way "away from the track" points
      near = inner > 0 ? o.x0 : o.x1,
      d = dirOf(o, i),
      spec = (!out && st.columns?.by_dir?.[d]) || (out ? { kind: 'ibeam', color: postC } : st.columns);
    // columns, with a name plate on every other one
    const gap = st.columns?.spacing === 'wide' ? 7.4 : 4.6;
    let n = 0;
    for (const c of o.cols || [])
      for (let z = -HL + 3; z < HL; z += gap) {
        if (out && (!under(z) || shed)) continue;
        const x = near + inner * c,
          h = column(spec, x, z, FLOOR, out ? 3.15 : high);
        if (n++ % 2 === 0 && !shut)
          for (const s of [-1, 1]) if (Math.abs(x - o.x) < 0.1 || s === -inner || (o.isl && true)) k.add(new THREE.PlaneGeometry(0.46, 0.29), plate, [x + s * (h + 0.02), 1.78, z], [0, (s * Math.PI) / 2, 0]);
      }
    if (shut) return;
    // lights
    for (let z = -HL + 2; z < HL; z += 3.4)
      if (!out || (under(z) && !shed)) for (const x of o.isl ? [near + inner * 0.95, near + inner * (o.w - 0.95)] : [near + inner * 0.95]) k.box(M.lamp, x, out ? 3.03 : Math.min(high, 3.5) - 0.1, z, 0.16, 0.05, 2.3);
    if (!out && high > 3.6) for (const x of o.isl ? [near + inner * 0.95, near + inner * (o.w - 0.95)] : [near + inner * 0.95]) k.box(M.grey, x, 3.46, 0, 0.3, 0.06, PLAT);
    if (out && cover && !shed) canopyOn(k, st.canopy?.style, roofM, M.post, o, inner, near, czo, HL * cover);
    // outdoors: the screen or fence along the back of a side platform, or down the middle of an island
    if (out) {
      const bx = o.isl ? null : inner > 0 ? o.x1 - 0.06 : o.x0 + 0.06,
        full = st.windscreen?.height !== 'waist';
      if (bx !== null && wk !== 'none') {
        for (let z = -HL + 1.25; z < HL; z += 2.5) {
          const tall = full && (under(z) || cover === 0),
            h = tall ? 2.35 : 1.15;
          if (wk === 'iron_fence' || !tall) bars(k, tall ? M.post : M.steel, bx, z, 2.5, h);
          else k.tbox(screenM, bx, FLOOR + h / 2, z, 0.05, h, 2.42, 1.25);
          k.box(M.post, bx, FLOOR + (tall ? 1.55 : 0.6), z + 1.25, 0.1, tall ? 3.1 : 1.2, 0.1);
          if (tall && wk !== 'iron_fence') {
            // panels sit in a painted steel frame
            k.box(M.post, bx - inner * 0.03, FLOOR + 1.2, z, 0.06, 2.3, 0.06);
          }
        }
        if (full && wk !== 'iron_fence') {
          const [a, b] = cover === 0 ? [-HL, HL] : [Math.max(-HL, czo - HL * cover), Math.min(HL, czo + HL * cover)];
          for (const y of [0.05, 0.82, 2.35]) k.box(M.post, bx - inner * 0.03, FLOOR + y, (a + b) / 2, 0.07, 0.08, b - a);
        }
      } else if (bx !== null) for (let z = -HL + 1.25; z < HL; z += 2.5) bars(k, M.steel, bx, z, 2.5, 1.15);
      if (o.isl && st.windscreen && wk !== 'none') for (const z of [-34, -12, 12, 34]) if (under(z)) k.tbox(screenM, o.x, FLOOR + 1.1, z + 3, 0.05, 2.2, 3.4, 1.25);
    }
    // gooseneck lamps where the canopy stops
    if (out && !shed)
      for (let z = -HL + 6; z < HL; z += 11.5) {
        if (under(z)) continue;
        const x = o.isl ? o.x : (inner > 0 ? o.x1 : o.x0) - inner * 0.25;
        k.box(M.dark, x, 1.75, z, 0.08, 3.6, 0.08);
        for (const q of o.isl ? [-1, 1] : [-inner]) {
          k.box(M.dark, x + q * 0.35, 3.5, z, 0.7, 0.05, 0.05);
          k.add(new THREE.CylinderGeometry(0.06, 0.2, 0.18, 10), M.dark, [x + q * 0.68, 3.4, z]);
          k.add(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 10), world.M.street, [x + q * 0.68, 3.31, z]);
        }
      }
    // stairs: up through the roof underground, down through the floor of an elevated platform
    if (o.w > 3.1) {
      const w = Math.min(o.isl ? 1.9 : 1.7, o.w - 2.6),
        x = o.isl ? o.x : inner > 0 ? o.x1 - w / 2 - 0.1 : o.x0 + w / 2 + 0.1,
        y1 = Math.min(high, 3.3);
      for (const [z, s] of [[19, 1], [-19, -1], [52, -1], [-52, 1]]) {
        if (out && !under(z)) continue;
        if (!out) {
          const run = 5.4,
            shape = new THREE.Shape([[0, 0], [run, 0], [run, y1 - FLOOR], [0, 0.95]].map((p) => new THREE.Vector2(...p)));
          for (const q of o.isl ? [-1, 1] : [-inner]) k.add(new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false }), M.square, [x + q * (w / 2) + (s > 0 ? 0.06 : -0.06), FLOOR, z], [0, (-s * Math.PI) / 2, 0]);
          for (let i = 0; i < 18; i++) k.box(M.stair, x, FLOOR + 0.09 + i * 0.18, z + s * (0.15 + i * 0.3), w - 0.1, 0.18, 0.3);
          for (const q of [-1, 1]) k.tube(M.grey, [x + q * (w / 2 - 0.1), FLOOR + 0.95, z], [x + q * (w / 2 - 0.1), y1, z + s * 4.2], 0.022, 8);
        } else {
          for (const q of [-1, 1]) bars(k, M.post, x + (q * w) / 2, z + s * 2.2, 4.4, 1.15);
          k.box(M.void, x, FLOOR + 0.008, z + s * 2.2, w - 0.06, 0.01, 4.4);
          for (let i = 0; i < 4; i++) k.box(M.stair, x, FLOOR - 0.02 + 0.005 * i, z + s * (0.2 + i * 0.3), w - 0.1, 0.05, 0.28);
          k.box(M.post, x, FLOOR + 1.15, z + s * 4.4, w, 0.05, 0.05);
        }
      }
    }
    // countdown clocks, and conduit along the roof
    for (const z of [-24, 13.5]) {
      if (out && (!under(z) || shed)) continue;
      const x = near + inner * (o.isl ? o.w / 2 : 1.6),
        top = out ? 3.1 : high;
      k.box(M.dark, x, 2.46, z, 1.3, 0.4, 0.14);
      for (const s of [-1, 1]) k.add(new THREE.PlaneGeometry(1.22, 0.33), clock, [x, 2.46, z + s * 0.075], [0, s > 0 ? 0 : Math.PI, 0]);
      for (const t of [-0.5, 0.5]) k.box(M.dark, x + t, (2.66 + top) / 2, z, 0.03, top - 2.66, 0.03);
    }
    if (!out) for (const [c, r] of [[0.62, 0.03], [0.7, 0.022], [1.24, 0.045]]) k.tube(M.pipe, [near + inner * c, high - 0.07, -HL], [near + inner * c, high - 0.07, HL], r, 7);
    // benches and bins
    for (let z = -HL + 8; z < HL; z += 19) {
      const bx = o.isl ? o.x : inner > 0 ? o.x1 - 0.55 : o.x0 + 0.55;
      if (o.isl && out && o.w < 5) continue;
      k.box(M.wood, bx, 0.42, z, 0.5, 0.06, 2.2);
      if (!o.isl) k.box(M.wood, bx + inner * 0.23, 0.72, z, 0.05, 0.3, 2.2);
      for (const t of [-1, 0, 1]) k.box(M.wood, bx, 0.17, z + t, 0.46, 0.46, 0.06);
      k.add(new THREE.CylinderGeometry(0.27, 0.24, 0.85, 14), M.can, [bx, 0.39, z + 2.4]);
    }
    // black name signs hanging over the platform, square to neither track nor wall: they face the train
    for (let z = -HL + 5; z < HL; z += 9.2) {
      if (out && !under(z)) continue;
      const x = near + inner * (o.isl ? o.w / 2 : 1.6);
      for (const s of [-1, 1]) k.add(new THREE.PlaneGeometry(1.7, 0.425), sign, [x + s * 0.03, 2.42, z], [0, (s * Math.PI) / 2, 0]);
      k.box(M.dark, x, 2.42, z, 0.05, 0.45, 1.74);
      for (const t of [-0.6, 0.6]) k.box(M.dark, x, (2.6 + (out ? 3.1 : high)) / 2, z + t, 0.03, (out ? 3.1 : high) - 2.6, 0.03);
    }
    if (!o.isl) {
      const bx = inner > 0 ? o.x1 : o.x0,
        ry = (-inner * Math.PI) / 2;
      if (out) for (let z = -HL + 9; z < HL; z += 9.2) if (wk !== 'none' && (under(z) || cover === 0)) k.add(new THREE.PlaneGeometry(1.7, 0.425), sign, [bx - inner * 0.12, 1.9, z], [0, ry, 0]);
      const m = world.ads || (world.ads = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => S({ map: ad(q), roughness: 0.3 })));
      const art = arts.filter((a) => (a.where === 'platform_wall' || a.where === 'windscreen') && (!a.dir || a.dir === d));
      if (!out) for (let j = 0, z = -HL + 2.4; z < HL; z += 10, j++) if (j % 2 || !art.length) k.add(new THREE.PlaneGeometry(1.7, 0.85), m[(seed + j) % 8], [bx - inner * 0.05, 1.02, z], [0, ry, 0]);
      art.forEach((a, j) => {
        for (const z of [-46, -7.5, 7.5, 46]) {
          const q = z + j * 4.4;
          if (out && !under(q) && cover) continue;
          k.add(new THREE.PlaneGeometry(out ? 2.1 : 3.8, out ? 1.05 : 1.75), a.m, [bx - inner * (out ? 0.13 : 0.06), out ? 1.35 : 1.05, q], [0, ry, 0]);
        }
      });
    }
  });
  // art on the wall across the tracks, or in the ceiling
  arts.filter((a) => a.where === 'track_wall' && !out).forEach((a) => {
    for (const [o, x, s] of [[els[1], x0, 1], [els.at(-2), x1, -1]]) if (isT(o)) for (const z of [-30, 0, 30]) k.add(new THREE.PlaneGeometry(4.6, 1.9), a.m, [x + s * 0.06, 1.3, z], [0, (s * Math.PI) / 2, 0]);
  });
  if (shed) {
    // one roof across every track
    const w = x1 - x0,
      c = (x0 + x1) / 2;
    for (const [a, s] of [[0.22, 1], [-0.22, -1]]) k.add(new THREE.BoxGeometry(w / 2 + 0.6, 0.12, PLAT), roofM, [c - (s * w) / 4, 5.9, 0], [0, 0, a]);
    for (let z = -HL + 2; z < HL; z += 8) {
      k.box(M.post, c, 4.9, z, w + 0.6, 0.22, 0.16);
      for (const x of [x0 + 0.1, x1 - 0.1]) k.box(M.post, x, 1.8, z, 0.24, 6.4, 0.24);
    }
    for (let z = -HL + 6; z < HL; z += 8) k.box(M.lamp, c, 4.6, z, w * 0.6, 0.06, 0.16);
  }
  // greenery beyond the fence
  if (out && /trees|park|cemetery/.test(lay.view || '') && st.structure !== 'elevated')
    for (let z = -HL + 4; z < HL; z += rnd(11, 6))
      for (const [x, q] of [[x0, -1], [x1, 1]]) {
        const a = x + q * rnd(7, 2.6),
          b = st.structure === 'opencut' ? 3.6 : -1.4,
          c = rnd(1.5, 0.9);
        k.add(new THREE.CylinderGeometry(0.1 * c, 0.17 * c, 3 * c, 5), W.wood, [a, b + 1.5 * c, z]);
        for (let i = 0; i < 3; i++) k.add(new THREE.IcosahedronGeometry(rnd(1.7, 1) * c, 1), W.leaf, [a + rnd(1, -1) * c, b + rnd(4.4, 2.8) * c, z + rnd(1, -1) * c]);
      }
  // what the platforms stand on
  if (out) {
    const w = x1 - x0,
      c = (x0 + x1) / 2;
    if (st.structure === 'elevated' || con) {
      k.tbox(con ? M.ceil : M.steel, x0 - 0.1, -1.7, 0, 0.25, 1.9, PLAT, 3);
      k.tbox(con ? M.ceil : M.steel, x1 + 0.1, -1.7, 0, 0.25, 1.9, PLAT, 3);
      k.box(M.dark, c, -2.4, 0, w, 0.3, PLAT);
    } else if (st.structure === 'opencut') {
      const wallC = S({ map: concrete(st.wall?.color || '#a39e92'), roughness: 0.95 });
      for (const [x, s] of [[x0, -1], [x1, 1]]) {
        k.tbox(wallC, x + s * 0.55, 1.2, 0, 0.4, 5.6, PLAT, 4);
        bars(k, M.steel, x + s * 0.6, 0, PLAT, 1.2, 4);
      }
    }
  }
  g.add(k.build(false));
  g.dim = [M.plat, M.ceil, M.post, M.steel, ...(out ? [roofM, screenM] : []), ...colMat.values(), ...barMats.values()];
  return g;
}
// upright bars with a top and bottom rail; the bars themselves are a cut-out texture
const barMats = new Map();
function bars(k, m, x, z, len, h = 1.15, y0 = FLOOR) {
  k.box(m, x, y0 + h, z, 0.05, 0.05, len);
  k.box(m, x, y0 + 0.12, z, 0.04, 0.04, len);
  if (!barMats.has(m)) {
    const b = m.clone();
    b.map = canvas(
      64,
      8,
      (g) => {
        g.clearRect(0, 0, 64, 8);
        g.fillStyle = '#fff';
        for (const q of [0, 32]) g.fillRect(q + 12, 0, 8, 8);
      },
      { repeat: [1, 1] },
    );
    b.alphaTest = 0.4;
    b.side = THREE.DoubleSide;
    barMats.set(m, b);
  }
  const g = new THREE.PlaneGeometry(len, h),
    u = g.attributes.uv;
  for (let i = 0; i < 4; i++) u.setX(i, (u.getX(i) * len) / 0.28);
  k.add(g, barMats.get(m), [x, y0 + h / 2, z], [0, Math.PI / 2, 0]);
}
function canopyOn(k, style, roof, post, o, inner, near, z, half) {
  const w = o.w + 0.3,
    L = 2 * half,
    tilt = (a, x, y, ww) => k.add(new THREE.BoxGeometry(ww, 0.09, L), roof, [x, y, z], [0, 0, a]);
  if (style === 'peaked' || (style === 'gullwing' && o.isl)) {
    const s = style === 'peaked' ? 1 : -1;
    tilt(-0.16 * s, o.x + w / 4, 3.3, w / 2 + 0.05);
    tilt(0.16 * s, o.x - w / 4, 3.3, w / 2 + 0.05);
  } else if (style === 'gullwing') tilt(0.14 * inner, o.x, 3.35, w);
  else k.box(roof, o.x, 3.2, z, w, style === 'modern' ? 0.18 : 0.1, L);
  for (const x of [o.x0 - 0.08, o.x1 + 0.08]) k.box(post, x, 3.18, z, 0.08, 0.24, L);
  for (let q = z - half + 1; q < z + half; q += 4.6) k.box(post, o.x, 3.1, q, w, 0.14, 0.1);
}
function nameSign(name, routes) {
  const m = S({
    map: canvas(1024, 256, (c, w, h) => {
      c.fillStyle = '#0c0c0d';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#f2f2f2';
      c.fillRect(0, 26, w, 7);
      routes.slice(0, 9).forEach((r, i) => bullet(c, 62 + i * 84, 206, 35, r));
      c.fillStyle = '#fff';
      fit(c, name, w - 60, 92);
      c.fillText(name, 30, 136);
    }),
    roughness: 0.35,
  });
  m.emissive.set('#fff');
  m.emissiveMap = m.map;
  m.emissiveIntensity = 0.22;
  return m;
}
// next-train screen
function clockFace(routes, seed) {
  const m = new THREE.MeshBasicMaterial({
    map: canvas(512, 140, (c, w, h) => {
      c.fillStyle = '#06080c';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 2; i++) {
        const r = routes[(seed + i) % routes.length],
          to = r.p[(seed >>> (i + 2)) % r.p.length].to.split('-')[0];
        bullet(c, 40, 36 + i * 68, 25, r);
        c.fillStyle = '#fff';
        c.textAlign = 'left';
        fit(c, to, 280, 38);
        c.fillText(to, 80, 49 + i * 68);
        c.textAlign = 'right';
        fit(c, `${i * 4} min`, 120, 38);
        c.fillText(i ? `${2 + ((seed >>> 4) % 7)} min` : '0 min', w - 12, 49 + i * 68);
      }
    }),
  });
  return m;
}
// stair sides: four-inch square white tile
const squareTex = () =>
  canvas(
    256,
    256,
    (g, w, h) => {
      g.fillStyle = '#e4e2d9';
      g.fillRect(0, 0, w, h);
      const t = w / 9;
      for (let y = 0; y < 9; y++)
        for (let x = 0; x < 9; x++) {
          shade(g, x * t, y * t, t, t, 0.09);
          g.fillStyle = 'rgba(70,64,54,.6)';
          g.fillRect(x * t, y * t, t, 1.5);
          g.fillRect(x * t, y * t, 1.5, t);
        }
    },
    { repeat: [1, 1] },
  );
// the outside of a train: stainless steel, lit windows, doors
function otherTrain() {
  const draw = (lit) => (g, w, h) => {
    const m = w / 16.5;
    g.fillStyle = lit ? '#000' : '#9b9fa2';
    g.fillRect(0, 0, w, h);
    if (!lit) {
      for (let y = h * 0.62; y < h; y += 5) {
        g.fillStyle = 'rgba(0,0,0,.18)';
        g.fillRect(0, y, w, 1.6);
      }
      g.fillStyle = '#c4c7c9';
      g.fillRect(0, h * 0.1, w, 4);
    }
    const win = (x, y, a, b) => {
      g.fillStyle = lit ? '#fff3d8' : '#2a2f33';
      g.beginPath();
      g.roundRect(x, y, a, b, 6);
      g.fill();
    };
    for (let i = 0; i < 4; i++) {
      const x = (2 + i * 4.15) * m;
      if (!lit) {
        g.fillStyle = '#85898c';
        g.fillRect(x - 0.65 * m, h * 0.14, 1.3 * m, h * 0.86);
        g.fillStyle = '#1c1e20';
        g.fillRect(x - 2, h * 0.14, 4, h * 0.86);
      }
      win(x - 0.52 * m, h * 0.2, 0.4 * m, h * 0.36);
      win(x + 0.12 * m, h * 0.2, 0.4 * m, h * 0.36);
      if (i < 3) win(x + 1 * m, h * 0.2, 2.1 * m, h * 0.33);
    }
  };
  const side = S({ map: canvas(1024, 160, draw(false)), metalness: 0.35, roughness: 0.45, emissive: '#fff', emissiveMap: canvas(1024, 160, draw(true)), emissiveIntensity: 0.75 });
  return { side, roof: S({ color: '#4b4e50', roughness: 0.7 }) };
}
// Essex St: the Williamsburg Bridge trolley terminal, shut since 1948, open to view across the track
function terminal(k, o, far, W, high) {
  const near = far > 0 ? o.x0 : o.x1,
    back = far > 0 ? o.x1 : o.x0,
    red = S({ color: '#96301f', roughness: 0.6 }),
    rust = S({ color: '#3c2a22', roughness: 0.9 }),
    glow = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc46a').multiplyScalar(2.2) }),
    stripe = S({
      map: canvas(
        128,
        64,
        (g, w, h) => {
          g.fillStyle = '#e9e4d8';
          g.fillRect(0, 0, w, h);
          g.fillStyle = '#b3301f';
          for (let x = -64; x < w; x += 64) {
            g.beginPath();
            g.moveTo(x, h);
            g.lineTo(x + 32, h);
            g.lineTo(x + 96, 0);
            g.lineTo(x + 64, 0);
            g.fill();
          }
          for (let i = 0; i < 60; i++) shade(g, rnd(w), rnd(h), rnd(20, 2), rnd(10, 2), 0.2);
        },
        { repeat: [1, 1] },
      ),
      roughness: 0.8,
    }),
    wall = S({
      map: canvas(1024, 256, (g, w, h) => {
        g.fillStyle = '#2b2620';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 500; i++) shade(g, rnd(w), rnd(h), rnd(60, 5), rnd(20, 3), 0.08);
        // old paint on the back wall: loops of spray, no words
        for (let i = 0; i < 26; i++) {
          g.strokeStyle = ['#8d9a4a', '#a8552f', '#4d7c86', '#c8b45a', '#9a9a92'][i % 5];
          g.globalAlpha = 0.6;
          g.lineWidth = rnd(9, 3);
          g.beginPath();
          let x = rnd(w),
            y = h * rnd(0.85, 0.4);
          g.moveTo(x, y);
          for (let j = 0; j < 6; j++) g.quadraticCurveTo(x + rnd(30, -10), y + rnd(50, -50), (x += rnd(34, 6)), y + rnd(20, -20));
          g.stroke();
        }
        g.globalAlpha = 1;
      }),
      roughness: 0.95,
    });
  // striped blocks along our track, red columns standing on them
  for (let z = -PLAT / 2 + 1.5; z < PLAT / 2; z += 3) {
    k.tbox(W.wall, near + far * 0.35, -0.75, z, 0.5, 1.2, 2.3, 4);
    const g = new THREE.PlaneGeometry(2.3, 0.3),
      u = g.attributes.uv;
    for (let i = 0; i < 4; i++) u.setX(i, u.getX(i) * 4);
    k.add(g, stripe, [near + far * 0.09, -0.32, z], [0, (-far * Math.PI) / 2, 0]);
  }
  for (let z = -PLAT / 2 + 3; z < PLAT / 2; z += 4.5) {
    k.box(red, near + far * 0.35, (high - 0.15) / 2, z, 0.3, high + 0.4, 0.14);
    for (const t of [-1, 1]) k.box(red, near + far * 0.35 + t * 0.14, (high - 0.15) / 2, z, 0.04, high + 0.4, 0.34);
    for (let x = 4; x < o.w; x += 4.2) k.box(rust, near + far * x, 0.9, z, 0.26, high + 1.6, 0.26);
  }
  for (let x = 2.4; x < o.w; x += 4.2) {
    k.box(rust, near + far * (x + 1.6), high - 0.2, 0, 0.24, 0.4, PLAT);
    for (let z = -PLAT / 2 + 5; z < PLAT / 2; z += 9) k.add(new THREE.IcosahedronGeometry(0.11, 1), glow, [near + far * x, high - 0.85, z + (x % 3)]);
  }
  for (let i = 0; i < 8; i++) k.add(new THREE.PlaneGeometry(PLAT / 8, 5), wall, [back - far * 0.1, 0.9, -PLAT / 2 + ((i + 0.5) * PLAT) / 8], [0, (-far * Math.PI) / 2, 0]);
  k.box(rust, back, 1, 0, 0.1, 5, PLAT);
  k.box(rust, (near + back) / 2 + far * 0.4, high - 0.24, 0, o.w - 0.6, 0.06, PLAT);
}
