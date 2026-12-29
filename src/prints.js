// Everything printed or lit on the walls: the system map, posters, notices, number plates and scratched glass.
// All of it is our own drawing and wording. The map itself is drawn by tools/assets/map.mjs.
import * as THREE from 'three';
import { bytes, json } from './assets.js';
import { canvas, bullet, fit, rnd, FONT } from './textures.js';

export const MAP = { url: null, at: null, img: null, tex: null };
export const PIER = 0.74; // the stretch of wall between a door and the window, where the panels hang
const PW = 0.64,
  PH = 0.74,
  PY = 1.34;

export async function loadPrints() {
  const [b, at] = await Promise.all([bytes('map.webp'), json('map.json')]);
  MAP.at = at;
  MAP.url = URL.createObjectURL(new Blob([b], { type: 'image/webp' }));
  MAP.img = new Image();
  MAP.img.src = MAP.url;
  await MAP.img.decode();
  MAP.tex = canvas(1774, 2048, (g, w, h) => {
    g.imageSmoothingQuality = 'high';
    g.drawImage(MAP.img, 0, 0, w, h);
  });
  MAP.tex.anisotropy = 16;
}

// ---- posters and notices share one texture
const CELL = {};
const AW = 2048,
  AH = 1700;
let atlas = null;
function sheet() {
  const jobs = [];
  const cell = (k, x, y, w, h, d) => {
    CELL[k] = [x, y, w, h];
    jobs.push([x, y, w, h, d]);
  };
  const R = (id, name, color, text = '#fff') => ({ id, name, color, text });
  const red = R('1', '1', '#d8232f'),
    grn = R('6', '6', '#0a9150'),
    blu = R('A', 'A', '#0d5fc4'),
    org = R('F', 'F', '#ee6b14'),
    yel = R('N', 'N', '#f5bb1d', '#000');
  const para = (g, L, x, y, size, lh, weight = 500) => {
    g.font = `${weight} ${size}px ${FONT}`;
    L.forEach((t, i) => g.fillText(t, x, y + i * lh));
  };
  const P = (i) => [(i % 4) * 512, Math.floor(i / 4) * 594, 508, 588];
  const work = (title, when, bul, L) => (g, w, h) => {
    g.fillStyle = '#f7f6f1';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#17191c';
    g.fillRect(0, 0, w, 128);
    g.fillStyle = '#fff';
    g.font = `700 50px ${FONT}`;
    g.fillText('Planned work', 28, 62);
    g.font = `500 28px ${FONT}`;
    g.fillText(when, 28, 104);
    bul.forEach((r, k) => bullet(g, 68 + k * 88, 194, 38, r));
    g.fillStyle = '#17191c';
    para(g, title, 28, 292, 40, 46, 700);
    para(g, L, 28, 292 + title.length * 46 + 14, 25, 33);
    g.fillStyle = '#f5bb1d';
    g.fillRect(0, h - 26, w, 26);
  };
  cell('work1', ...P(0), work(['Some trains skip', 'some stops'], 'Nights, 11:30 PM to 5 AM', [red, grn], ['We are replacing track.', 'Ride past your stop, then take', 'a train back the other way.', 'The crew will call it out.']));
  cell('work2', ...P(1), work(['Buses replace', 'trains'], 'Three weekends this month', [org, yel, blu], ['Free buses stop outside each', 'closed station. Leave an extra', '20 minutes. Bring a book.']));
  const plain = (bg, fg, T, S, art) => (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.save();
    art(g, w, h);
    g.restore();
    g.fillStyle = fg;
    para(g, T, 30, 78, 54, 58, 800);
    para(g, S, 30, h - 26 - (S.length - 1) * 30, 24, 30, 500);
  };
  cell('off', ...P(2), plain('#0d5fc4', '#fff', ['Let them off.', 'Then get on.'], ['It is quicker for everybody.'], (g, w) => {
    g.fillStyle = '#0a4a9b';
    g.fillRect(150, 214, 208, 290);
    g.fillStyle = '#cfe0f7';
    g.fillRect(250, 214, 8, 290);
    for (const [x, d, c] of [[70, 1, '#f5bb1d'], [w - 70, -1, '#f5bb1d'], [205, 0, '#fff'], [305, 0, '#fff']]) {
      g.fillStyle = c;
      g.beginPath();
      g.arc(x, 300, 26, 0, 7);
      g.fill();
      g.beginPath();
      g.roundRect(x - 34, 334, 68, 150, 26);
      g.fill();
      if (!d) g.fillRect(x - 5, 470, 10, 34);
    }
  }));
  cell('bag', ...P(3), plain('#f5bb1d', '#17191c', ['Your bag', 'rode free.'], ['Take it off your back,', 'or off the seat.'], (g) => {
    g.fillStyle = '#d8232f';
    g.beginPath();
    g.roundRect(150, 236, 210, 240, 60);
    g.fill();
    g.fillStyle = '#a5141f';
    g.beginPath();
    g.roundRect(180, 356, 150, 90, 20);
    g.fill();
    g.strokeStyle = '#17191c';
    g.lineWidth = 12;
    g.beginPath();
    g.arc(255, 236, 34, Math.PI, 0);
    g.stroke();
    g.fillStyle = '#17191c';
    g.beginPath();
    g.arc(222, 306, 9, 0, 7);
    g.arc(288, 306, 9, 0, 7);
    g.fill();
  }));
  cell('poem', ...P(4), (g, w, h) => {
    g.fillStyle = '#efe7d6';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#b5472a';
    g.fillRect(28, 34, 60, 8);
    g.fillStyle = '#2a2520';
    g.font = '700 38px Georgia, serif';
    g.fillText('Local', 28, 96);
    g.font = '400 28px Georgia, serif';
    ['The express goes by', 'all lit, like a party', 'I was too tired for.', '', 'My stop has one bulb,', 'one bench, one man with a horn', 'who knows when I get in.'].forEach((t, i) => g.fillText(t, 28, 160 + i * 42));
    g.font = '500 21px Georgia, serif';
    g.fillStyle = '#8a7a66';
    g.fillText('A poem for the ride', 28, h - 34);
  });
  cell('art', ...P(5), (g, w, h) => {
    const s = g.createLinearGradient(0, 0, 0, h);
    s.addColorStop(0, '#f4a259');
    s.addColorStop(0.6, '#e4572e');
    s.addColorStop(1, '#7a2333');
    g.fillStyle = s;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffe3b0';
    g.beginPath();
    g.arc(350, 190, 78, 0, 7);
    g.fill();
    for (let k = 0; k < 3; k++) {
      g.fillStyle = ['#a63446', '#5a2340', '#2b1730'][k];
      for (let x = -10, i = 0; x < w; i++) {
        const bw = 34 + ((i * 37 + k * 23) % 40),
          bh = 90 + ((i * 71 + k * 53) % 150);
        g.fillRect(x, h - 130 - bh + k * 62, bw, bh + 200);
        if (k > 1) {
          g.fillStyle = '#f5bb1d';
          for (let q = 0; q < 6; q++) if ((q * 7 + i * 3) % 4 === 0) g.fillRect(x + 8 + (q % 2) * 14, h - bh + 14 + q * 18, 6, 8);
          g.fillStyle = '#2b1730';
        }
        x += bw + 3;
      }
    }
    g.fillStyle = '#e9e2d0';
    g.fillRect(0, h - 178, w, 34);
    g.fillStyle = '#17191c';
    for (let x = 12; x < w; x += 34) g.fillRect(x, h - 172, 24, 16);
  });
  cell('van', ...P(6), plain('#114a35', '#f7f3e4', ['Two cousins', 'and a van'], ['Fourth floor? No lift?', 'We have seen worse.'], (g) => {
    g.fillStyle = '#f5bb1d';
    g.beginPath();
    g.roundRect(90, 290, 230, 150, 14);
    g.roundRect(310, 340, 110, 100, 18);
    g.fill();
    g.fillStyle = '#bfe0ea';
    g.fillRect(338, 356, 56, 38);
    for (const x of [160, 352]) {
      g.fillStyle = '#17191c';
      g.beginPath();
      g.arc(x, 446, 32, 0, 7);
      g.fill();
      g.fillStyle = '#ddd';
      g.beginPath();
      g.arc(x, 446, 13, 0, 7);
      g.fill();
    }
  }));
  cell('night', ...P(7), plain('#2b1d52', '#ffd6ee', ['Finish your', 'degree at night'], ['Classes after nine.', 'Coffee until eight.'], (g) => {
    g.fillStyle = '#ffd6ee';
    g.beginPath();
    g.arc(260, 336, 96, 0, 7);
    g.fill();
    g.fillStyle = '#2b1d52';
    g.beginPath();
    g.arc(304, 306, 88, 0, 7);
    g.fill();
    g.fillStyle = '#ffd6ee';
    for (const [x, y] of [[90, 250], [420, 260], [400, 420], [110, 420]]) g.fillRect(x, y, 9, 9);
  }));
  const strip = (T, S) => (g, w, h) => {
    g.fillStyle = '#131416';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.fillRect(0, h * 0.09, w, h * 0.045);
    if (S) {
      fit(g, T, w - 40, h * 0.42);
      g.fillText(T, 20, h * 0.56);
      fit(g, S, w - 40, h * 0.25, 500);
      g.fillText(S, 20, h * 0.86);
    } else {
      fit(g, T, w - 40, h * 0.6);
      g.fillText(T, 20, h * 0.76);
    }
  };
  cell('prio', 0, 1200, 760, 130, strip('Priority seating', 'Please offer it to anyone who needs it more than you do'));
  cell('lean', 770, 1200, 520, 72, strip('Do not lean on door'));
  cell('exit', 770, 1280, 520, 110, (g, w, h) => {
    g.fillStyle = '#c4202b';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    fit(g, 'Emergency exit', w - 40, 50);
    g.fillText('Emergency exit', 20, 54);
    g.font = `500 25px ${FONT}`;
    g.fillText('Wait for the crew to tell you to leave', 20, 92);
  });
  cell('brake', 1300, 1200, 330, 190, (g, w, h) => {
    g.fillStyle = '#c4202b';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.font = `700 40px ${FONT}`;
    g.fillText('Emergency', 18, 54);
    g.fillText('brake', 18, 96);
    g.font = `500 23px ${FONT}`;
    g.fillText('Pull only if moving', 18, 136);
    g.fillText('would hurt someone', 18, 164);
  });
  cell('between', 1640, 1200, 210, 250, (g, w, h) => {
    g.fillStyle = '#f4f4f0';
    g.fillRect(0, 0, w, h);
    g.lineWidth = 15;
    g.strokeStyle = '#17191c';
    g.beginPath();
    g.arc(w / 2, 58, 18, 0, 7);
    g.moveTo(w / 2, 84);
    g.lineTo(w / 2, 124);
    g.moveTo(w / 2 - 28, 156);
    g.lineTo(w / 2, 122);
    g.lineTo(w / 2 + 28, 156);
    g.stroke();
    g.strokeStyle = '#c4202b';
    g.lineWidth = 13;
    g.beginPath();
    g.arc(w / 2, 98, 82, 0, 7);
    g.moveTo(w / 2 - 58, 40);
    g.lineTo(w / 2 + 58, 156);
    g.stroke();
    g.fillStyle = '#17191c';
    g.textAlign = 'center';
    g.font = `700 21px ${FONT}`;
    g.fillText('Do not ride', w / 2, 208);
    g.fillText('between cars', w / 2, 234);
  });
  // stickers people have left behind
  const st = (i, d) => cell('st' + i, i * 180, 1345, 170, 120, d);
  st(0, (g, w, h) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c4202b';
    g.fillRect(0, 0, w, 42);
    g.fillRect(0, h - 10, w, 10);
    g.fillStyle = '#fff';
    g.font = `700 22px ${FONT}`;
    g.fillText('HELLO I AM', 18, 30);
    g.strokeStyle = '#23262b';
    g.lineWidth = 6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(22, 88);
    g.bezierCurveTo(40, 40, 60, 110, 74, 66);
    g.bezierCurveTo(90, 50, 92, 104, 112, 78);
    g.bezierCurveTo(124, 60, 130, 100, 150, 64);
    g.stroke();
  });
  st(1, (g, w, h) => {
    g.fillStyle = '#17191c';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#7cd35a';
    g.beginPath();
    g.ellipse(85, 60, 50, 42, 0, 0, 7);
    g.fill();
    g.fillStyle = '#17191c';
    g.beginPath();
    g.ellipse(66, 52, 13, 17, 0, 0, 7);
    g.ellipse(104, 52, 13, 17, 0, 0, 7);
    g.fill();
    g.fillRect(62, 82, 46, 6);
  });
  st(2, (g, w, h) => {
    g.fillStyle = '#f2e7c9';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#17191c';
    g.font = `800 25px ${FONT}`;
    g.fillText('LOST CAT', 16, 38);
    g.font = `500 17px ${FONT}`;
    g.fillText('Grey. Answers to', 16, 66);
    g.fillText('nothing. Still, call.', 16, 88);
  });
  st(3, (g, w, h) => {
    g.fillStyle = '#e94f9b';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.font = `800 30px ${FONT}`;
    g.fillText('BE NICE', 20, 52);
    g.fillText('OR WALK', 20, 90);
  });
  const t = canvas(AW, AH, (g) => {
    for (const [x, y, w, h, d] of jobs) {
      g.save();
      g.translate(x, y);
      g.beginPath();
      g.rect(0, 0, w, h);
      g.clip();
      d(g, w, h);
      g.restore();
    }
  });
  t.anisotropy = 16;
  return t;
}
export const lit = (map, o) => new THREE.MeshStandardMaterial({ map, emissive: '#fff', emissiveMap: map, emissiveIntensity: 0.1, ...o });

// Scratches in the plastic over the panels, and names cut into the windows.
const scuffs = () =>
  canvas(512, 592, (g, w, h) => {
    const gl = g.createLinearGradient(0, 0, w, h);
    gl.addColorStop(0.25, 'rgba(255,255,255,0)');
    gl.addColorStop(0.36, 'rgba(255,255,255,.10)');
    gl.addColorStop(0.44, 'rgba(255,255,255,.03)');
    gl.addColorStop(0.5, 'rgba(255,255,255,.09)');
    gl.addColorStop(0.56, 'rgba(255,255,255,0)');
    g.fillStyle = gl;
    g.fillRect(0, 0, w, h);
    g.lineCap = 'round';
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = i % 4 ? 'rgba(255,255,255,.2)' : 'rgba(60,60,60,.16)';
      g.lineWidth = rnd(1.3, 0.4);
      const x = rnd(w),
        y = rnd(h);
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + rnd(60, -60), y + rnd(50, -50), x + rnd(120, -120), y + rnd(80, -80));
      g.stroke();
    }
    for (let i = 0; i < 40; i++) {
      g.fillStyle = 'rgba(70,62,48,.1)';
      g.beginPath();
      g.arc(rnd(w), h - rnd(50) * rnd(), rnd(26, 5), 0, 7);
      g.fill();
    }
  });
const tags = () =>
  canvas(1024, 512, (g, w, h) => {
    g.lineCap = g.lineJoin = 'round';
    for (let k = 0; k < 4; k++)
      for (let pass = 0; pass < 3; pass++) {
        // a few looping letters and a flourish under them, gone over more than once
        g.strokeStyle = `rgba(238,244,246,${0.55 - pass * 0.14})`;
        g.lineWidth = 5 - pass * 1.5;
        let x = 50 + (k % 2) * 520 + pass * 4,
          y = 150 + (k >> 1) * 250 + pass * 3;
        g.beginPath();
        g.moveTo(x, y);
        for (let i = 0; i < 5 + (k % 2); i++) {
          const t = 60 + ((i * 37 + k * 53) % 60),
            w1 = 46 + ((i * 29 + k * 17) % 34);
          g.bezierCurveTo(x + w1 * 1.3, y - t, x - w1 * 0.5, y - t * 1.25, x + w1 * 0.35, y - 6);
          if ((i + k) % 2) g.bezierCurveTo(x + w1 * 0.5, y + 46, x + w1 * 0.1, y + 60, x + w1, y - 10);
          else g.quadraticCurveTo(x + w1 * 0.8, y + 14, x + w1, y - 14);
          x += w1;
          y -= 4;
        }
        g.bezierCurveTo(x + 90, y - 60, x + 60, y + 60, x - 130, y + 58);
        g.quadraticCurveTo(x - 220, y + 56, x - 250, y + 74);
        g.stroke();
      }
  });
let shared = null;
export function stock() {
  if (shared) return shared;
  atlas = sheet();
  const plate = canvas(256, 96, () => {});
  shared = {
    map: MAP.tex && lit(MAP.tex, { roughness: 0.5 }),
    post: lit(atlas, { roughness: 0.55 }),
    film: new THREE.MeshPhysicalMaterial({ map: scuffs(), transparent: true, roughness: 0.16, envMapIntensity: 1.2, depthWrite: false }),
    tags: new THREE.MeshBasicMaterial({ map: tags(), transparent: true, opacity: 0.6, depthWrite: false }),
    plate,
    plateM: lit(plate, { roughness: 0.4 }),
    bezel: new THREE.MeshStandardMaterial({ color: '#101215', roughness: 0.35 }),
    red: new THREE.MeshStandardMaterial({ color: '#c4202b', roughness: 0.45 }),
  };
  for (const k in shared) if (shared[k].isMaterial) shared[k].userData.noShadow = true;
  return shared;
}
export const quad = (w, h, cell) => {
  const g = new THREE.PlaneGeometry(w, h);
  if (cell) {
    const [x, y, cw, ch] = CELL[cell],
      u = g.attributes.uv;
    for (let i = 0; i < 4; i++) u.setXY(i, (x + 1 + u.getX(i) * (cw - 2)) / AW, 1 - (y + 1 + (1 - u.getY(i)) * (ch - 2)) / AH);
  }
  return g;
};

// Roughly what number each fleet carries on its plates.
export const NUM = { R62: 1301, R62A: 1651, R142: 6301, R142A: 7591, R188: 7811, R46: 5482, R68: 2500, R68A: 5001, R143: 8101, R160: 8313, R179: 3010, R211A: 4060, R211S: 100, R211T: 4040 };

// Hangs everything in the car being built. Static things go into the car's own kit, so they are a handful of draw calls.
// Returns where the maps are, screens that change as you ride, and the notices on the sliding doors.
export function hang(kit, M, spec, type, route, data, bays, doorZ, wins) {
  const S = stock(),
    H = spec.half,
    L = spec.len,
    maps = [],
    live = [],
    screens = [],
    digital = spec.sign === 'screen',
    n = bays.length - 1; // bays 1 to n-1 lie between two doors
  const wall = (g, m, s, y, z, off = 0.004) => kit.add(g, m, [s * (H - off), y, z], [0, (-s * Math.PI) / 2, 0]);
  const frame = (m, s, z, w, h, t = 0.028, d = 0.018) => {
    for (const k of [-1, 1]) {
      kit.box(m, s * (H - d / 2), PY, z + (k * (w + t)) / 2, d, h + t * 2, t);
      kit.box(m, s * (H - d / 2), PY + (k * (h + t)) / 2, z, d, t, w);
    }
  };
  // near one door on each side of the car, so wherever you stand there is one a few steps ahead
  const mapAt = n > 3 ? { 1: ['1a', '2a', '3b'], '-1': ['1b', '2b', '3a'] } : { 1: ['1a', '2a'], '-1': ['1b', '2b'] };
  const list = ['work1', 'off', 'poem', 'van', 'work2', 'art', 'bag', 'night'];
  let k = (Math.random() * 8) | 0;
  for (const s of [-1, 1])
    for (let b = 1; b < n; b++)
      for (const e of ['a', 'b']) {
        const [z0, z1] = bays[b],
          z = e === 'a' ? z0 + PIER / 2 + 0.015 : z1 - PIER / 2 - 0.015,
          isMap = mapAt[s].includes(b + e);
        if (isMap) maps.push({ x: s * H, y: PY, z, s });
        // the newest cars have a lit panel in place of the paper on one side
        if (digital && (s < 0 ? isMap : !isMap && b < 3)) {
          frame(S.bezel, s, z, PW, PH, 0.035, 0.03);
          screens.push([isMap ? 'map' : 'next', s, z]);
          continue;
        }
        if (isMap) wall(quad(PW, PH), S.map, s, PY, z);
        else wall(quad(PW, PH, list[k++ % 8]), S.post, s, PY, z);
        wall(quad(PW, PH), S.film, s, PY, z, 0.009);
        frame(M.steel, s, z, PW, PH);
      }
  // seats kept for people who need them, by the doors
  for (const s of [-1, 1])
    for (let b = 1; b < n; b++) {
      const z = s > 0 ? bays[b][0] + 0.25 : bays[b][1] - 0.25;
      wall(quad(0.38, 0.065, 'prio'), S.post, s, 1.802, z);
    }
  // names cut into the windows; the old cars have had longer to collect them
  wins.forEach(([s, z, w], i) => {
    if ((i * 7 + 3) % (spec.era === 'old' ? 3 : 7)) return;
    const g = new THREE.PlaneGeometry(Math.min(0.62, w * 0.7), 0.31),
      u = g.attributes.uv,
      q = i % 4;
    for (let j = 0; j < 4; j++) u.setXY(j, (u.getX(j) + (q % 2)) / 2, (u.getY(j) + (q >> 1)) / 2);
    kit.add(g, S.tags, [s * (H + 0.022), 1.16, z + (i % 2 ? 0.12 : -0.12)], [0, (-s * Math.PI) / 2, 0]);
  });
  // stickers, on the end walls
  for (let i = 0; i < 3 && !spec.open; i++)
    kit.add(quad(0.095, 0.067, 'st' + ((k + i) % 4)), S.post, [0.52 + i * 0.16, 1.62 - ((i * 7) % 3) * 0.12, L / 2 - 0.0085], [0, Math.PI, 0.08 - i * 0.09]);
  // the end walls: number plate, way out, brake
  const base = NUM[type] || 1000,
    no = String(base + ((Math.random() * 90) | 0));
  S.plate.userData.g.fillStyle = '#131416';
  S.plate.userData.g.fillRect(0, 0, 256, 96);
  S.plate.userData.g.fillStyle = '#fff';
  S.plate.userData.g.textAlign = 'center';
  S.plate.userData.g.font = `700 76px ${FONT}`;
  S.plate.userData.g.fillText(no, 128, 76);
  S.plate.needsUpdate = true;
  const gap = spec.open ? 0.72 : 0.4,
    bx = -(gap + 0.2); // the other side of the end wall is the crew's cab
  for (const t of [-1, 1]) {
    const yaw = t > 0 ? Math.PI : 0,
      z = t * (L / 2 - 0.0085),
      put = (g, m, x, y, o = 0) => kit.add(g, m, [x, y, z - t * o], [0, yaw, 0]);
    put(quad(0.16, 0.06), S.plateM, bx, 1.87);
    if (!spec.open) {
      kit.add(quad(0.44, 0.093, 'exit'), S.post, [0, 1.83, t * (L / 2 - 0.004)], [0, yaw, 0]);
      kit.add(quad(0.36, 0.05, 'lean'), S.post, [0, 0.93, t * (L / 2 - 0.004)], [0, yaw, 0]);
      kit.add(quad(0.13, 0.155, 'between'), S.post, [t * 0.12, 0.78, t * (L / 2 - 0.004)], [0, yaw, 0]);
    }
    put(quad(0.2, 0.115, 'brake'), S.post, bx, 1.6);
    kit.box(M.steel, bx, 1.43, z - t * 0.02, 0.12, 0.16, 0.04);
    kit.add(new THREE.TorusGeometry(0.032, 0.008, 6, 16), S.red, [bx, 1.4, z - t * 0.05]);
    kit.box(S.red, bx, 1.455, z - t * 0.045, 0.018, 0.06, 0.018);
  }
  const lines = MAP.at?.lines[route.id] || [],
    [mw, mh] = MAP.at?.size || [1, 1];
  const extras = [];
  if (screens.length) {
    const face = (t) => new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(0.95, 0.95, 0.95) });
    const T = {
      map: canvas(1024, 1182, () => {}),
      next: canvas(768, 886, () => {}),
    };
    T.map.anisotropy = T.next.anisotropy = 16;
    for (const kind of ['map', 'next']) {
      const list = screens.filter((x) => x[0] === kind);
      if (!list.length) continue;
      const m = face(T[kind]);
      for (const [, s, z] of list) {
        const o = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), m);
        o.position.set(s * (H - 0.012), PY, z);
        o.rotation.y = (-s * Math.PI) / 2;
        extras.push(o);
      }
    }
    live.push([T.map, (g, w, h, st) => mapScreen(g, w, h, st, route, data, lines, mw, mh)]);
    live.push([T.next, (g, w, h, st) => nextScreen(g, w, h, st, route, data)]);
  }
  // the notice on every door leaf slides with the door, so it is one instanced strip
  const lean = new THREE.InstancedMesh(quad(0.3, 0.0415, 'lean'), S.post, doorZ.length * 4);
  lean.frustumCulled = false;
  extras.push(lean);
  const mt = new THREE.Matrix4(),
    Q = { '-1': new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)), 1: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0)) },
    one = new THREE.Vector3(1, 1, 1),
    at = new THREE.Vector3();
  const doors = (leaves) => {
    leaves.forEach((o, i) => lean.setMatrixAt(i, mt.compose(at.set(o.userData.side * (H + 0.016), 0.83, o.position.z), Q[o.userData.side], one)));
    lean.instanceMatrix.needsUpdate = true;
  };
  return { maps, live, extras, doors };
}
const nm = (data, st, i) => data.stops[st.stops[i]]?.n || '';

// "You are on the A": the whole map dimmed, except the line this train is running on.
function mapScreen(g, w, h, st, route, data, lines, mw, mh) {
  if (!MAP.img || !st.stops.length) return;
  g.imageSmoothingQuality = 'high';
  g.globalAlpha = 1;
  g.drawImage(MAP.img, 0, 0, w, h);
  g.fillStyle = 'rgba(240,238,230,.5)';
  g.fillRect(0, 0, w, h);
  const k = w / mw;
  g.lineJoin = g.lineCap = 'round';
  const trace = () => {
    g.beginPath();
    for (const l of lines) for (let i = 0; i < l.length; i += 2) i ? g.lineTo(l[i] * k, l[i + 1] * k) : g.moveTo(l[i] * k, l[i + 1] * k);
  };
  trace();
  g.lineWidth = 15;
  g.strokeStyle = '#fff';
  g.stroke();
  g.lineWidth = 10;
  g.strokeStyle = route.color;
  g.stroke();
  st.stops.forEach((id, i) => {
    const p = MAP.at.stops[id];
    if (!p) return;
    const past = i < st.i;
    g.fillStyle = past ? '#8b8e92' : '#14161a';
    g.beginPath();
    g.arc(p[0] * w, p[1] * h, 5.4, 0, 7);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(p[0] * w, p[1] * h, 3, 0, 7);
    g.fill();
  });
  const p = MAP.at.stops[st.stops[st.i]];
  if (p) {
    const x = p[0] * w,
      y = p[1] * h;
    g.fillStyle = '#14161a';
    g.beginPath();
    g.arc(x, y, 14, 0, 7);
    g.fill();
    g.fillStyle = '#ffd21f';
    g.beginPath();
    g.arc(x, y, 9.5, 0, 7);
    g.fill();
    g.font = `700 30px ${FONT}`;
    const t = nm(data, st, st.i),
      tw = g.measureText(t).width + 26,
      tx = Math.min(w - tw - 12, Math.max(12, x - tw / 2)),
      ty = y > 140 ? y - 66 : y + 24;
    g.fillStyle = '#14161a';
    g.beginPath();
    g.roundRect(tx, ty, tw, 44, 7);
    g.fill();
    g.fillStyle = '#fff';
    g.textBaseline = 'middle';
    g.fillText(t, tx + 13, ty + 23);
  }
  g.fillStyle = '#14161a';
  g.fillRect(0, h - 88, w, 88);
  bullet(g, 56, h - 44, 30, route);
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  const t = `You are on the ${route.name.replace('X', '')} to ${st.to.split('-')[0]}`;
  fit(g, t, w - 130, 38);
  g.fillText(t, 104, h - 42);
  g.textBaseline = 'alphabetic';
}
function nextScreen(g, w, h, st, route, data) {
  if (!st.stops.length) return;
  g.fillStyle = '#0d1016';
  g.fillRect(0, 0, w, h);
  bullet(g, 74, 78, 46, route);
  g.fillStyle = '#fff';
  g.textBaseline = 'alphabetic';
  const to = 'to ' + st.to.split('-')[0];
  fit(g, to, w - 180, 46);
  g.fillText(to, 142, 94);
  const from = st.i,
    m = Math.min(7, st.stops.length - from),
    y0 = 214,
    dy = 98;
  g.fillStyle = route.color;
  g.fillRect(65, y0, 18, (m - 1) * dy + (from + m < st.stops.length ? 60 : 0));
  for (let q = 0; q < m; q++) {
    const y = y0 + q * dy,
      id = st.stops[from + q],
      n = nm(data, st, from + q);
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(74, y, q ? 13 : 19, 0, 7);
    g.fill();
    if (!q) {
      g.fillStyle = '#0d1016';
      g.beginPath();
      g.arc(74, y, 10, 0, 7);
      g.fill();
      g.fillStyle = '#ffd21f';
      g.font = `600 24px ${FONT}`;
      g.fillText(st.at ? 'This is' : 'Next stop', 124, y - 30);
    }
    g.fillStyle = q ? '#d5dae2' : '#fff';
    const xs = (data.stops[id]?.x || []).filter((r) => r !== route.id && !/X$/.test(r)).slice(0, 7);
    fit(g, n, w - 160 - xs.length * 34, q ? 34 : 46, q ? 500 : 700);
    g.fillText(n, 124, y + 13);
    const tx = 124 + g.measureText(n).width + 34;
    xs.forEach((r, i) => {
      const R = data.routes.find((z) => z.id === r);
      if (R) bullet(g, tx + i * 34, y + 2, 14, R);
    });
  }
}

// ---- reading the map: M when you stand in front of one
export class Reader {
  constructor(el, data) {
    this.el = el;
    this.data = data;
    this.on = false;
    this.shut = 0;
    el.innerHTML = '<div class="sheet"><img alt=""><svg></svg></div><div class="bar"><span></span><p></p><small></small></div>';
    this.sheet = el.firstChild;
    this.svg = el.querySelector('svg');
    if (MAP.url) el.querySelector('img').src = MAP.url;
  }
  // the map you are close to and facing, if any
  near(car, cam, fwd) {
    for (const m of car.maps || []) {
      const x = m.x - cam.position.x,
        z = m.z - cam.position.z,
        d = Math.hypot(x, z);
      if (d < 1.3 && (x * fwd.x + z * fwd.z) / (d * (Math.hypot(fwd.x, fwd.z) || 1)) > 0.72) return m;
    }
    return null;
  }
  open(route, pat, bul) {
    const [w, h] = MAP.at.size;
    this.on = true;
    this.route = route;
    this.pat = pat;
    const k = Math.max(innerHeight * 1.9, innerWidth * 0.75 * (h / w), 1150) / h;
    this.k = Math.min(1, k);
    const b = this.el.querySelector('.bar span');
    b.innerHTML = '';
    b.append(bul);
    this.i = -1;
    this.el.hidden = false;
    this.mark();
    const [x, y] = MAP.at.stops[pat.s[this.i]] || [0.5, 0.5];
    this.x = x * w;
    this.y = y * h;
    this.place();
  }
  close() {
    if (!this.on) return;
    this.on = false;
    this.el.hidden = true;
    this.shut = document.pointerLockElement ? 0 : performance.now();
  }
  mark(ride = this.ride) {
    if (!ride || !this.on) return;
    const at = ride.phase === 'dwell',
      key = ride.i * 2 + (at ? 1 : 0);
    if (key === this.i2 && this.i === ride.i) return;
    this.i2 = key;
    this.i = ride.i;
    const [w, h] = MAP.at.size,
      { stops, lines } = MAP.at,
      p = (id) => stops[id] && [stops[id][0] * w, stops[id][1] * h],
      here = p(this.pat.s[ride.i]);
    const path = (lines[this.route.id] || [])
      .map((l) => 'M' + l.reduce((a, v, i) => a + (i ? (i % 2 ? ',' : 'L') : '') + v, ''))
      .join('');
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.svg.innerHTML =
      `<path class="halo" d="${path}"/><path d="${path}" stroke="${this.route.color}"/>` +
      this.pat.s
        .map((id, i) => {
          const q = p(id);
          return q ? `<circle cx="${q[0]}" cy="${q[1]}" r="${i < ride.i ? 7 : 9}" class="${i < ride.i ? 'past' : ''}"/>` : '';
        })
        .join('') +
      (here ? `<circle class="here" cx="${here[0]}" cy="${here[1]}" r="15"/><circle class="ping" cx="${here[0]}" cy="${here[1]}" r="30"/>` : '');
    this.el.querySelector('p').textContent =
      `${at ? 'This is' : 'Next stop:'} ${this.data.stops[this.pat.s[ride.i]].n}`;
    this.el.querySelector('small').textContent = 'Move the mouse to look around, wheel to zoom. M or Esc to put it down';
  }
  pan(dx, dy) {
    this.x += (dx * 1.5) / this.k;
    this.y += (dy * 1.5) / this.k;
    this.place();
  }
  zoom(d) {
    const h = MAP.at.size[1];
    this.k = Math.min(1.4, Math.max((innerHeight * 0.96) / h, this.k * (d > 0 ? 0.88 : 1.14)));
    this.place();
  }
  place() {
    const [w, h] = MAP.at.size,
      k = this.k,
      lim = (v, s, view) => (s * k <= view ? s / 2 : Math.min(s - view / 2 / k, Math.max(view / 2 / k, v)));
    this.x = lim(this.x, w, innerWidth);
    this.y = lim(this.y, h, innerHeight);
    this.sheet.style.width = w * k + 'px';
    this.sheet.style.height = h * k + 'px';
    this.sheet.style.transform = `translate(${innerWidth / 2 - this.x * k}px,${innerHeight / 2 - this.y * k}px)`;
  }
}
