// Everything printed or lit inside the newer numbered-line cars: strip maps, ads, art card, stickers, plates, red sign.
// All of it is our own drawing and wording.
import * as THREE from 'three';
import { canvas, bullet, fit, ad, FONT } from './textures.js';
import { stock, quad, lit, NUM } from './prints.js';

const AW = 2048,
  AH = 2560,
  CELL = {};
const TAU = 7;
const ADS = ['tap', 'soup', 'soup2', 'lawyer', 'week', 'bench', 'loud', 'room', 'ad0', 'ad3', 'ad5', 'ad7'];

function dot(g, x, y, r, c) {
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}
function limb(g, w, c, pts) {
  g.strokeStyle = c;
  g.lineWidth = w;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
}
const text = (g, t, x, y, max, size, color, weight = 700) => {
  fit(g, t, max, size, weight);
  g.fillStyle = color;
  g.fillText(t, x, y);
};
// a red ring with a bar through it, over a small white figure
function barred(g, x, y, r, lean) {
  dot(g, x, y, r, '#fff');
  const k = r / 40;
  dot(g, x + (lean ? 5 : 0) * k, y - 19 * k, 6.5 * k, '#111');
  if (lean) {
    limb(g, 9 * k, '#111', [[x + 4 * k, y - 8 * k], [x - 5 * k, y + 10 * k]]);
    limb(g, 6 * k, '#111', [[x - 5 * k, y + 10 * k], [x - 7 * k, y + 27 * k]]);
    limb(g, 4 * k, '#111', [[x + 14 * k, y - 28 * k], [x + 14 * k, y + 28 * k]]);
  } else {
    limb(g, 11 * k, '#111', [[x, y - 7 * k], [x, y + 9 * k]]);
    limb(g, 5 * k, '#111', [[x - 24 * k, y - 12 * k], [x, y - 7 * k], [x + 24 * k, y - 12 * k]]);
    limb(g, 5 * k, '#111', [[x - 6 * k, y + 28 * k], [x, y + 8 * k], [x + 6 * k, y + 28 * k]]);
  }
  g.strokeStyle = '#d3202e';
  g.lineWidth = r * 0.17;
  g.beginPath();
  g.arc(x, y, r * 0.92, 0, TAU);
  g.moveTo(x - r * 0.62, y - r * 0.62);
  g.lineTo(x + r * 0.62, y + r * 0.62);
  g.stroke();
}
// the little people on the art card; x, y is where the feet are
function person(g, x, y, k, skin, top, leg, pose) {
  const P = (...p) => p.map(([a, b]) => [x + a * k, y + b * k]);
  const [l1, l2, a1, a2] = {
    stand: [[[-4, 0], [-3, -26]], [[4, 0], [3, -26]], [[-7, -44], [-10, -28]], [[7, -44], [10, -28]]],
    dance: [[[-14, 0], [-8, -14], [0, -27]], [[10, 0], [6, -14], [1, -27]], [[-6, -45], [-17, -54], [-20, -66]], [[6, -45], [17, -40], [24, -50]]],
    skate: [[[2, 0], [5, -13], [0, -27]], [[-28, -18], [-14, -22], [0, -27]], [[-6, -44], [-20, -46]], [[6, -44], [22, -50]]],
    hold: [[[-4, 0], [-3, -26]], [[4, 0], [3, -26]], [[-7, -44], [-10, -28]], [[6, -44], [13, -40], [12, -54]]],
  }[pose];
  limb(g, 6 * k, leg, P(...l1));
  limb(g, 6 * k, leg, P(...l2));
  limb(g, 13 * k, top, P([0, -30], [0, -43]));
  limb(g, 4.5 * k, top, P(...a1));
  limb(g, 4.5 * k, top, P(...a2));
  dot(g, x, y - 58 * k, 7 * k, skin);
  g.fillStyle = '#1d1420';
  g.beginPath();
  g.arc(x, y - 60 * k, 7.4 * k, Math.PI, 0);
  g.fill();
}
const strokes = (g, L) => {
  for (const [x, y, l, w, c] of L) limb(g, w, c, [[x, y], [x + l * 0.8, y - l * 0.6]]);
};
function card(g, w, h) {
  const s = g.createLinearGradient(0, 0, 0, h);
  s.addColorStop(0, '#171243');
  s.addColorStop(0.7, '#2a1f6d');
  s.addColorStop(1, '#3b2a78');
  g.fillStyle = s;
  g.fillRect(0, 0, w, h);
  // a viaduct across the top, hills and lamp posts below
  g.fillStyle = '#5c1f4e';
  g.fillRect(0, 16, w, 10);
  for (let x = 20; x < w; x += 150) g.fillRect(x, 26, 9, 60);
  g.fillStyle = '#8a5a35';
  g.beginPath();
  g.moveTo(0, h);
  for (let x = 0; x <= w; x += 32) g.lineTo(x, h - 20 - 11 * Math.sin(x / 150));
  g.lineTo(w, h);
  g.fill();
  for (let x = 118; x < w; x += 390) {
    limb(g, 7, '#14533f', [[x, h], [x, h - 82]]);
    dot(g, x, h - 94, 17, '#7fe0a4');
  }
  const F = [
    [36, 34, 128, 150, '#f39a5b', '#e6503f', 'dance', 2],
    [206, 62, 100, 130, '#8fd6e8', '#2f7fb5', 'hold', 1],
    [360, 22, 150, 166, '#f8d66a', '#e9a13a', 'stand', 3],
    [560, 58, 110, 134, '#b38cf0', '#5d3fb0', 'dance', 1],
    [716, 28, 150, 152, '#a8ecf4', '#3d9ec9', 'skate', 1],
    [918, 50, 116, 142, '#ff9fb0', '#c43d6b', 'stand', 2],
    [1086, 24, 146, 160, '#ffe08a', '#d5822e', 'dance', 2],
    [1282, 60, 104, 130, '#9ff0bf', '#2f8f66', 'stand', 1],
    [1436, 26, 144, 160, '#bfe3ff', '#4a72c8', 'umbrella', 1],
    [1632, 56, 112, 136, '#f7a86b', '#bb4b2c', 'skate', 1],
    [1792, 28, 140, 158, '#f5e58c', '#7da23b', 'umbrella', 2],
  ];
  const skin = ['#6b4028', '#e4b08a', '#a86e48', '#f1c9a5', '#83502f'],
    tops = ['#d8232f', '#1f4e9e', '#f5bb1d', '#0c8a5a', '#7b2d8b', '#ef6c35'];
  F.forEach(([x, y, a, b, c, d, pose, n], i) => {
    g.save();
    g.shadowColor = c;
    g.shadowBlur = 26;
    const q = g.createLinearGradient(0, y, 0, y + b);
    q.addColorStop(0, c);
    q.addColorStop(1, d);
    g.fillStyle = q;
    g.beginPath();
    g.roundRect(x, y, a, b, 24);
    g.fill();
    g.shadowBlur = 0;
    g.clip();
    g.fillStyle = 'rgba(255,255,255,.3)';
    g.beginPath();
    g.ellipse(x + a / 2, y + b, a * 0.75, 24, 0, 0, TAU);
    g.fill();
    for (let j = 0; j < n; j++) {
      const px = x + (a * (j + 1)) / (n + 1),
        k = 1.62 - (n === 3 && j === 1 ? 0.55 : 0),
        um = pose === 'umbrella' && j === n - 1;
      person(g, px, y + b - 12, k, skin[(i + j * 2) % 5], tops[(i * 2 + j) % 6], j % 2 ? '#22264d' : '#3a2233', um ? 'hold' : pose === 'umbrella' ? 'stand' : pose);
      if (um) {
        const ux = px + 12 * k,
          uy = y + b - 12 - 74 * k;
        limb(g, 4, '#4a2c1a', [[ux, uy], [ux, y + b - 12 - 50 * k]]);
        g.fillStyle = '#ffd02b';
        g.beginPath();
        g.arc(ux - 8, uy + 8, 42, Math.PI, 0);
        g.fill();
      }
    }
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,.7)';
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(x, y, a, b, 24);
    g.stroke();
  });
  g.font = `600 17px ${FONT}`;
  g.fillStyle = '#fff';
  g.textAlign = 'right';
  g.fillText('Every Window, 2026', w - 14, h - 9);
}

function draw() {
  const jobs = [],
    cell = (k, x, y, w, h, d) => {
      CELL[k] = [x, y, w, h];
      jobs.push([x, y, w, h, d]);
    };
  const A = {
    tap(g, w, h) {
      g.fillStyle = '#0e0e11';
      g.fillRect(0, 0, w, h);
      strokes(g, [[40, 120, 120, 17, '#d43bb4'], [150, 70, 90, 17, '#38c763'], [60, 240, 80, 17, '#f59a23'], [880, 100, 110, 17, '#3478e8'], [930, 210, 100, 17, '#f0522b'], [820, 262, 70, 17, '#e4c21f']]);
      g.textAlign = 'center';
      text(g, 'Tap, sit, stare at nothing.', w / 2, 122, 580, 62, '#fff');
      text(g, 'Your phone is your fare. Then it is your excuse.', w / 2, 172, 560, 32, '#d9d9de', 500);
      g.fillStyle = '#f2c820';
      g.beginPath();
      g.roundRect(w / 2 - 170, 198, 340, 40, 20);
      g.fill();
      text(g, 'Hold it flat on the reader', w / 2, 226, 300, 24, '#111', 600);
    },
    week(g, w, h) {
      g.fillStyle = '#121016';
      g.fillRect(0, 0, w, h);
      strokes(g, [[560, 240, 220, 24, '#8a4be0'], [660, 260, 260, 24, '#f59a23'], [800, 250, 190, 24, '#2f86f0'], [900, 262, 150, 24, '#3fc866'], [520, 110, 90, 24, '#e0389a']]);
      text(g, 'Ride enough', 40, 108, 460, 78, '#fff');
      text(g, 'and it is free.', 40, 184, 460, 78, '#f2c820');
      text(g, 'Pay the same way all week. We do the counting.', 42, 232, 470, 27, '#cfcfd6', 500);
    },
    soup(g, w, h) {
      g.fillStyle = '#d6ea1f';
      g.fillRect(0, 0, w, h);
      text(g, 'Lunch was a mistake.', 44, 165, 930, 100, '#23260a', 500);
    },
    soup2(g, w, h) {
      g.fillStyle = '#d6ea1f';
      g.fillRect(0, 0, w, h);
      text(g, 'lentl', 44, 178, 400, 150, '#23260a', 800);
      text(g, 'Soup that arrives', 500, 124, 480, 46, '#23260a', 500);
      text(g, 'before you regret it.', 500, 178, 480, 46, '#23260a', 500);
    },
    lawyer(g, w, h) {
      const s = g.createLinearGradient(0, 0, 0, h);
      s.addColorStop(0, '#5a2f86');
      s.addColorStop(0.55, '#e8673c');
      s.addColorStop(1, '#f8b84a');
      g.fillStyle = s;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#4a3a34'; // a courthouse
      g.beginPath();
      g.moveTo(560, 86);
      g.lineTo(790, 14);
      g.lineTo(1024, 86);
      g.fill();
      g.fillRect(570, 86, 454, 184);
      for (let x = 592; x < 1024; x += 62) {
        g.fillStyle = '#c9b394';
        g.fillRect(x, 100, 34, 150);
        g.fillStyle = 'rgba(0,0,0,.22)';
        g.fillRect(x + 22, 100, 12, 150);
      }
      g.fillStyle = '#7d6a58';
      g.fillRect(560, 248, 464, 22);
      const o = (t, x, y, z, max, f) => {
        g.font = `italic 900 ${z}px ${FONT}`;
        while (g.measureText(t).width > max) g.font = `italic 900 ${(z -= 2)}px ${FONT}`;
        g.lineJoin = 'round';
        g.lineWidth = z * 0.2;
        g.strokeStyle = f === '#fff' ? '#d9790f' : '#fff';
        if (z < 40) g.strokeStyle = '#1b1413';
        g.strokeText(t, x, y);
        g.fillStyle = f;
        g.fillText(t, x, y);
      };
      g.translate(0, 12);
      g.rotate(-0.012);
      o('ABOGADO RAMIRO', 60, 62, 58, 640, '#f29a1d');
      o('¡EL TIBURÓN!', 44, 164, 118, 860, '#fff');
      o('¿TE CAÍSTE? ¿TE EMPUJARON? LLAMA', 60, 208, 32, 800, '#fff');
      o('212-555-0142', 60, 246, 34, 400, '#f8b32c');
      o('CONSULTA GRATIS', 330, 246, 32, 400, '#fff');
    },
    bench(g, w, h) {
      g.fillStyle = '#efe6cf';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#d8ccb0';
      g.lineWidth = 2;
      g.beginPath();
      for (let x = 0; x < w; x += 44) g.moveTo(x, 0), g.lineTo(x, 180);
      for (let y = 0; y < 190; y += 30) g.moveTo(0, y), g.lineTo(w, y);
      g.stroke();
      g.fillStyle = '#e2622a';
      g.fillRect(0, 150, w, 62);
      g.fillStyle = '#b8461a';
      g.fillRect(0, 206, w, 18);
      g.fillStyle = '#3b3a40';
      g.fillRect(0, 238, w, 32);
      const C = ['#1f4e9e', '#7b2d8b', '#0c8a5a', '#d8232f', '#f5bb1d', '#17191c'],
        K = ['#6b4028', '#e4b08a', '#a86e48', '#f1c9a5'];
      for (let i = 0; i < 6; i++) {
        const x = 480 + i * 92;
        limb(g, 44, C[i], [[x, 132], [x, 176]]);
        limb(g, 20, C[(i + 5) % 6], [[x - 11, 192], [x - 13, 212], [x - 13, 246]]);
        limb(g, 20, C[(i + 5) % 6], [[x + 11, 192], [x + 13, 212], [x + 13, 246]]);
        dot(g, x, 82, 22, K[i % 4]);
        g.fillStyle = i % 2 ? '#2b1c16' : C[(i + 3) % 6];
        g.beginPath();
        g.arc(x, 78, 24, Math.PI, 0);
        g.fill();
        g.fillStyle = '#f7f5ee';
        if (i % 3 === 0) g.fillRect(x - 22, 148, 44, 30);
      }
      text(g, 'Six strangers.', 36, 74, 400, 62, '#17191c', 800);
      text(g, 'One armrest.', 36, 136, 400, 62, '#17191c', 800);
      text(g, 'A new comic about the commute', 36, 192, 390, 28, '#fff', 600);
    },
    loud(g, w, h) {
      g.fillStyle = '#17181b';
      g.fillRect(0, 0, w, h);
      text(g, 'No, you do not have to listen', 30, 84, 960, 78, '#fff', 900);
      text(g, 'to his whole podcast idea.', 30, 164, 960, 78, '#fff', 900);
      g.fillStyle = '#e9d61d';
      g.fillRect(30, 196, 520, 48);
      text(g, 'HEADPHONES. FROM NINE DOLLARS.', 44, 231, 490, 32, '#17181b', 900);
    },
    room(g, w, h) {
      g.fillStyle = '#f7b7cf';
      g.fillRect(0, 0, w, h);
      text(g, 'One bedroom.', 40, 82, 560, 72, '#a3123d', 900);
      text(g, 'Three roommates.', 40, 154, 560, 72, '#a3123d', 900);
      text(g, 'Find a fourth at nestmaybe', 42, 214, 540, 36, '#5b1330', 600);
      for (let i = 0; i < 4; i++) {
        const x = 660 + i * 86;
        g.fillStyle = ['#d8232f', '#1f4e9e', '#0c8a5a', '#f5bb1d'][i];
        g.beginPath();
        g.roundRect(x, 90 - i * 14, 70, 180 + i * 14, [34, 34, 0, 0]);
        g.fill();
        dot(g, x + 24, 130 - i * 14, 7, '#fff');
        dot(g, x + 48, 130 - i * 14, 7, '#fff');
      }
    },
  };
  ADS.forEach((k, i) => {
    const n = k.match(/^ad(\d)/)?.[1];
    cell(k, (i % 2) * 1024, (i >> 1) * 270, 1024, 270, n === undefined ? A[k] : (g, w, h) => g.drawImage(ad(+n).image, 0, 26, 768, 202, 0, 0, w, h));
  });
  cell('card', 0, 1620, 2048, 216, card);
  const black = (g, w, h) => {
    g.fillStyle = '#101114';
    g.fillRect(0, 0, w, h);
  };
  cell('hold', 0, 1840, 720, 120, (g, w, h) => {
    black(g, w, h);
    barred(g, 66, 60, 46, false);
    text(g, 'Do not hold doors', 130, 80, 566, 66, '#f4f4f0', 600);
  });
  cell('lean', 730, 1840, 720, 120, (g, w, h) => {
    black(g, w, h);
    g.fillStyle = '#f4f4f0';
    g.fillRect(0, 9, w, 7);
    barred(g, 62, 68, 40, true);
    text(g, 'Do not lean on door', 122, 90, 574, 64, '#f4f4f0', 700);
  });
  ['R1', 'R2', 'R3', 'L1', 'L2', 'L3'].forEach((t, i) =>
    cell(t, 1460 + (i % 3) * 130, 1840 + (i > 2 ? 130 : 0), 120, 120, (g) => {
      g.fillStyle = '#101114';
      g.beginPath();
      g.roundRect(0, 0, 120, 120, 14);
      g.fill();
      g.textAlign = 'center';
      text(g, t, 60, 86, 100, 74, '#fff');
    }),
  );
  cell('staff', 0, 1970, 480, 330, (g, w, h) => {
    black(g, w, h);
    g.fillStyle = '#fff';
    g.fillRect(0, 14, w, 8);
    text(g, 'Hands off the crew', 24, 82, 432, 58, '#fff', 800);
    text(g, 'Hitting a transit worker is', 24, 136, 432, 33, '#fff', 500);
    text(g, 'a felony. It can put you away', 24, 176, 432, 33, '#fff', 500);
    text(g, 'for as long as', 24, 216, 220, 33, '#fff', 500);
    text(g, '7 years', 24, 296, 400, 84, '#fff', 800);
  });
  cell('prio', 490, 1970, 960, 130, (g, w, h) => {
    black(g, w, h);
    g.fillStyle = '#1e62c0';
    g.fillRect(0, 0, 130, h);
    dot(g, 62, 28, 12, '#fff');
    limb(g, 12, '#fff', [[62, 48], [62, 76], [92, 76], [102, 106]]);
    g.strokeStyle = '#fff';
    g.lineWidth = 8;
    g.beginPath();
    g.arc(60, 84, 27, 1, 4.1);
    g.stroke();
    text(g, 'These seats are saved', 154, 58, 780, 48, '#fff');
    text(g, 'for anyone who is older, pregnant, or finds standing hard', 154, 102, 780, 30, '#fff', 500);
  });
  cell('exit', 490, 2110, 720, 150, (g, w, h) => {
    g.fillStyle = '#c4202b';
    g.fillRect(0, 0, w, h);
    text(g, 'Emergency exit', 28, 76, 660, 72, '#fff');
    text(g, 'Wait for the crew to tell you to leave', 28, 122, 660, 34, '#fff', 500);
  });
  cell('brake', 490, 2270, 460, 240, (g, w, h) => {
    g.fillStyle = '#c4202b';
    g.fillRect(0, 0, w, h);
    text(g, 'Emergency brake', 22, 72, 416, 60, '#fff');
    text(g, 'Pull the cord only if', 22, 130, 416, 36, '#fff', 500);
    text(g, 'moving would hurt someone.', 22, 172, 416, 36, '#fff', 500);
    text(g, 'Not for fire or illness.', 22, 214, 416, 36, '#fff', 500);
  });
  cell('stop', 1220, 2110, 300, 300, (g) => {
    g.fillStyle = '#d8dadb';
    g.fillRect(0, 0, 300, 300);
    const oct = (r, c) => {
      g.fillStyle = c;
      g.beginPath();
      for (let i = 0; i < 8; i++) g.lineTo(150 + r * Math.cos((i + 0.5) * (Math.PI / 4)), 150 + r * Math.sin((i + 0.5) * (Math.PI / 4)));
      g.fill();
    };
    oct(150, '#fff');
    oct(139, '#cf1f2c');
    g.textAlign = 'center';
    text(g, 'STOP', 150, 116, 200, 74, '#fff', 800);
    text(g, 'Moving between', 150, 176, 220, 30, '#fff', 600);
    text(g, 'cars can kill you', 150, 210, 210, 30, '#fff', 600);
  });
  cell('between', 1530, 2110, 230, 300, (g, w, h) => {
    g.fillStyle = '#f4f4f0';
    g.fillRect(0, 0, w, h);
    barred(g, w / 2, 112, 96, false);
    g.textAlign = 'center';
    text(g, 'Do not ride', w / 2, 248, 210, 32, '#17191c');
    text(g, 'between cars', w / 2, 282, 210, 32, '#17191c');
  });
  cell('head', 960, 2430, 800, 116, (g, w, h) => {
    black(g, w, h);
    text(g, 'Every line, every stop', 26, 78, 740, 60, '#fff');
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
let sheet = null;
const mats = () => {
  if (sheet) return sheet;
  sheet = lit(draw(), { roughness: 0.42, emissiveIntensity: 0.22 });
  sheet.userData.noShadow = true;
  return sheet;
};
const UV = (k) => {
  const [x, y, w, h] = CELL[k];
  return [(x + 1.5) / AW, 1 - (y + h - 1.5) / AH, (x + w - 1.5) / AW, 1 - (y + 1.5) / AH];
};
const piece = (w, h, k) => {
  const g = new THREE.PlaneGeometry(w, h),
    u = g.attributes.uv,
    [a, b, c, d] = UV(k);
  for (let i = 0; i < 4; i++) u.setXY(i, a + u.getX(i) * (c - a), b + u.getY(i) * (d - b));
  return g;
};

// ---- the strip map: every stop on this train's run, with a light for each
const service = (r) => r.long.replace('Avenue', 'Av');
function strip(g, w, h, st, route, data, flip) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#0b0c0f';
  g.fillRect(0, 0, w, h);
  const n = st.stops.length;
  if (!n) return;
  const x0 = 90,
    x1 = w - 540,
    y = 238,
    gap = (x1 - x0) / (n - 1),
    X = (i) => x0 + (flip ? n - 1 - i : i) * gap,
    size = Math.min(31, gap * 0.42),
    ang = -0.8;
  g.strokeStyle = route.color;
  g.lineWidth = 20;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x0, y);
  g.lineTo(x1, y);
  g.stroke();
  const cols = Math.max(1, Math.min(4, Math.floor((gap - 6) / 27)));
  const xs = st.stops.map((id) => (data.stops[id]?.x || []).filter((r) => r !== route.id.replace('X', '') && !/X$/.test(r)));
  const name = service(route);
  for (let i = 0; i < n; i++) {
    const x = X(i),
      next = i === st.i,
      past = i < st.i;
    dot(g, x, y, next ? 15 : 9.5, '#000');
    if (next) {
      const q = g.createRadialGradient(x, y, 3, x, y, 30);
      q.addColorStop(0, 'rgba(255,214,90,1)');
      q.addColorStop(0.45, 'rgba(255,170,30,.75)');
      q.addColorStop(1, 'rgba(255,150,0,0)');
      dot(g, x, y, 30, q);
      dot(g, x, y, 11, '#fff3c4');
    } else dot(g, x, y, 7, past ? '#3a2f22' : '#ffab1f');
    const full = data.stops[st.stops[i]]?.n || '',
      cut = full.length > 19 ? full.indexOf('-') : -1,
      a = cut > 0 ? full.slice(0, cut) : full,
      b = cut > 0 && gap > 85 ? full.slice(cut + 1) : ''; // no room for second lines on the long runs
    g.save();
    g.translate(x + size * 0.3, y - 22);
    g.rotate(ang);
    text(g, a, 0, b ? -size * 0.18 : 0, 292, size, next ? '#ffd98a' : '#fff', next ? 700 : 600);
    if (b) text(g, b, 2, size * 0.5, 280, size * 0.66, next ? '#ffd98a' : '#d9d9d9', 500);
    g.restore();
    const B = xs[i],
      c = B.length > cols * 4 ? cols + 1 : cols,
      r = Math.min(13, gap / c / 2 - 1);
    B.forEach((id, k) => {
      const R = data.routes.find((z) => z.id === id),
        row = Math.floor(k / c),
        m = Math.min(c, B.length - row * c);
      if (R) bullet(g, x + ((k % c) - (m - 1) / 2) * (r * 2 + 2), y + 30 + row * (r * 2 + 3), r, { ...R, name: R.id === 'GS' || R.id === 'FS' ? 'S' : R.name });
    });
  }
  // which way the train is going, in the corner past the last name
  const bx = w - 300;
  g.textAlign = 'left';
  text(g, 'Direction', bx + (flip ? 90 : 0), 62, 170, 38, '#ff9d1c', 600);
  g.textAlign = 'left';
  const ax = flip ? bx : bx + 184,
    d = flip ? -1 : 1,
    cx = ax + 38;
  limb(g, 11, '#ff9d1c', [[cx - 30 * d, 49], [cx + 28 * d, 49]]);
  limb(g, 11, '#ff9d1c', [[cx + 8 * d, 28], [cx + 30 * d, 49], [cx + 8 * d, 70]]);
  label(g, route, name, xs, X, n, gap, h, w, y);
}
// under the line at the lower left, moved along to the first stretch without transfers that is long enough
function label(g, route, name, xs, X, n, gap, h, w, y) {
  g.font = `600 46px ${FONT}`;
  const need = g.measureText(name).width + 96,
    at = [...xs.keys()].sort((a, b) => X(a) - X(b));
  let x = null,
    from = 24;
  for (const i of at) {
    if (!xs[i].length) continue;
    if (X(i) - gap / 2 - from >= need) {
      x = from;
      break;
    }
    from = X(i) + gap / 2 + 6;
  }
  if (x === null && w - 20 - from >= need) x = from;
  const by = h - 52,
    s = x === null ? 34 : 46;
  if (x === null) x = 24; // no room: a smaller line along the bottom edge
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  bullet(g, x + s * 0.62, by, s * 0.62, route);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  text(g, name, x + s * 1.55, by + s * 0.35, 900, s, '#fff', 600);
}

// ---- the red sign: round lights on a 128 by 13 grid, letters 5 by 7
const GL = {};
`A 0E11111F111111|B 1E11111E11111E|C 0E11101010110E|D 1E11111111111E|E 1F10101E10101F|F 1F10101E101010|G 0E11101711110F|H 1111111F111111|I 0E04040404040E|J 0702020202120C|K 11121418141211|L 1010101010101F|M 111B1515111111|N 11191915131311|O 0E11111111110E|P 1E11111E101010|Q 0E11111115120D|R 1E11111E141211|S 0F10100E01011E|T 1F040404040404|U 1111111111110E|V 11111111110A04|W 11111115151B11|X 11110A040A1111|Y 11110A04040404|Z 1F01020408101F|0 0E11131519110E|1 040C040404040E|2 0E11010204081F|3 1F02040201110E|4 02060A121F0202|5 1F101E0101110E|6 0608101E11110E|7 1F010204080808|8 0E11110E11110E|9 0E11110F01020C|- 0000001F000000|/ 01010204081010|( 02040808080402|) 08040202020408|. 00000000000C0C|' 0C040800000000|& 0C12140815120D|: 000C0C000C0C00`
  .split('|')
  .forEach((s) => {
    const [c, h] = s.split(' ');
    GL[c] = h.match(/../g).map((x) => parseInt(x, 16));
  });
const COLS = 128,
  ROWS = 13,
  PX = 16,
  PAGES = 4,
  ROOM = 17; // letters that fit to the right of the route
function pages(name, at) {
  const out = [at ? 'THIS IS' : 'THE NEXT STOP IS'];
  let line = '';
  for (const w of name.toUpperCase().replace(/-/g, ' - ').split(' ').filter((x) => x)) {
    if (w === '-' && line.length > 9) {
      out.push(line);
      line = '';
      continue;
    }
    if (w === '-' && !line) continue;
    const j = line ? (w === '-' || line.endsWith('-') ? line + w : line + ' ' + w) : w;
    if (j.length > ROOM) {
      out.push(line.replace(/-$/, ''));
      line = w;
    } else line = j;
  }
  if (line) out.push(line);
  return out.slice(0, PAGES);
}
function ledFace(g, w, h, st, route, data, info) {
  g.globalAlpha = 1;
  g.fillStyle = '#060506';
  g.fillRect(0, 0, w, h);
  const P = pages(data.stops[st.stops[st.i]]?.n || '', st.at);
  info.n = P.length;
  const glyphs = (t, col, page, c) => {
    for (const ch of t) {
      (GL[ch] || []).forEach((row, r) => {
        for (let b = 0; b < 5; b++)
          if ((row >> (4 - b)) & 1) dot(g, (col + b + 0.5) * PX, (page * ROWS + 3 + r + 0.5) * PX, PX * 0.44, c);
      });
      col += 6;
    }
  };
  P.forEach((t, p) => {
    glyphs(`(${route.name.replace('X', '')})`, 2, p, '#5cf04a');
    glyphs(t, 22 + Math.max(0, Math.floor((104 - t.length * 6) / 2)), p, '#ff2a3c');
  });
}

// ---- hanging it all
export function prints(C) {
  const { spec, route, data, L, H, doorW, doorZ, bays, kit, M, D, type } = C,
    S = stock(),
    A = mats(),
    live = [],
    maps = [],
    extras = [],
    n = bays.length - 1,
    wall = (g, m, s, y, z, off = 0.004, tilt = 0) => kit.add(g, m, [s * (H - off), y, z], [0, (-s * Math.PI) / 2, tilt]),
    frame = (s, y, z, w, h, off = 0, t = 0.022, d = 0.014) => {
      for (const k of [-1, 1]) {
        kit.box(M.steel, s * (H - off - d / 2), y, z + (k * (w + t)) / 2, d, h + t * 2, t);
        kit.box(M.steel, s * (H - off - d / 2), y + (k * (h + t)) / 2, z, d, t, w);
      }
    };

  // the cove, end to end
  const [[tx, ty], [bx, by]] = D.cove,
    len = Math.hypot(bx - tx, by - ty),
    nx = -(ty - by) / len, // off the panel, into the car
    ny = -(bx - tx) / len;
  const slab = (s, z0, z1, uv, o = 0.003) => {
    const P = (x, y, z) => [s * (x + nx * o), y + ny * o, z],
      l = s > 0 ? z0 : z1,
      r = s > 0 ? z1 : z0,
      q = [P(bx, by, l), P(bx, by, r), P(tx, ty, r), P(tx, ty, l)],
      g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((i) => q[i]), 3));
    const [a, b, c, d] = uv,
      t = [[a, b], [c, b], [c, d], [a, d]];
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((i) => t[i]), 2));
    g.computeVertexNormals();
    return g;
  };
  const divider = (s, z) =>
    kit.box(M.steel, s * ((tx + bx) / 2 + nx * 0.004), (ty + by) / 2 + ny * 0.004, z, 0.01, len, 0.018, [0, 0, s * Math.atan2(bx - tx, ty - by)]);
  const SW = 3.0; // strip map length
  let k = (Math.random() * ADS.length) | 0;
  for (const s of [-1, 1]) {
    const cv = canvas(4096, 392, () => {}),
      flip = s < 0, // the train runs toward +z, which is to the left when you face this wall
      m = lit(cv, { roughness: 0.3, emissiveIntensity: 0.55 });
    cv.anisotropy = 16;
    m.userData.noShadow = true;
    live.push([cv, (g, w, h, st) => strip(g, w, h, st, route, data, flip)]);
    const at = [];
    for (let b = 1; b < n; b++) if (s < 0 || b % 2) at.push((bays[b][0] + bays[b][1]) / 2);
    let z = -L / 2 + 0.01;
    for (const c of [...at, null]) {
      const e = c === null ? L / 2 - 0.01 : c - SW / 2,
        q = Math.max(1, Math.round((e - z) / 1.09));
      for (let i = 0; i < q; i++) {
        const a = z + ((e - z) * i) / q,
          b = z + ((e - z) * (i + 1)) / q;
        kit.add(slab(s, a, b, UV(ADS[k++ % ADS.length])), A);
        if (i) divider(s, a);
      }
      if (c !== null) {
        divider(s, e);
        divider(s, e + SW);
        kit.add(slab(s, e, e + SW, [0, 0, 1, 1]), m);
        z = e + SW;
      }
    }
    k += 5;
  }

  // over the windows: the art card
  for (const s of [-1, 1])
    for (let b = 1; b < n; b++) {
      const z = (bays[b][0] + bays[b][1]) / 2,
        h = D.art[1] - D.art[0] - 0.04,
        w = Math.min(h * (2048 / 216), bays[b][1] - bays[b][0] - 2 * D.pier - 0.14),
        y = (D.art[0] + D.art[1]) / 2;
      wall(piece(w, h, 'card'), A, s, y, z, D.pod + 0.003);
      frame(s, y, z, w, h, D.pod, 0.014, 0.01);
    }

  // maps and posters between the doors and the windows
  const mapAt = { 1: ['1a', '2a'], '-1': ['1b', '2b'] },
    list = ['off', 'art', 'work1', 'van', 'night', 'poem', 'bag', 'work2'],
    { w: pw, h: ph, y: py } = D.panel;
  let p = (Math.random() * 8) | 0;
  for (const s of [-1, 1])
    for (let b = 1; b < n; b++)
      for (const e of ['a', 'b']) {
        const z = e === 'a' ? bays[b][0] + D.pier / 2 : bays[b][1] - D.pier / 2;
        if (mapAt[s].includes(b + e) && S.map) {
          const mh = pw * (2048 / 1774),
            hh = ph - mh;
          maps.push({ x: s * H, y: py, z, s });
          wall(quad(pw, mh), S.map, s, py - hh / 2, z);
          wall(piece(pw, hh, 'head'), A, s, py + (ph - hh) / 2, z);
          wall(piece(0.36, 0.049, 'prio'), A, s, 1.815, z);
        } else {
          wall(quad(pw, ph, list[p++ % 8]), S.post, s, py, z);
          wall(piece(0.16, 0.11, 'staff'), A, s, 1.822, z + (e === 'a' ? 0.2 : -0.2));
        }
        wall(quad(pw, ph), S.film, s, py, z, 0.008);
        frame(s, py, z, pw, ph);
      }
  // door labels, on the steel by each door
  for (const s of [-1, 1])
    doorZ.forEach((d, i) => wall(piece(0.05, 0.05, (s > 0 ? 'R' : 'L') + (i + 1)), A, s, 1.8, d - s * (doorW / 2 + 0.055), 0.014));

  // the end walls, on the panels beside the door
  const g = S.plate.userData.g;
  g.fillStyle = '#131416';
  g.fillRect(0, 0, 256, 96);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.font = `700 76px ${FONT}`;
  g.fillText(String((NUM[type] || 7591) + ((Math.random() * 90) | 0)), 128, 76);
  S.plate.needsUpdate = true;
  for (const t of [-1, 1]) {
    const put = (geo, m, x, y) => kit.add(geo, m, [x * -t, y, t * (L / 2 - 0.008)], [0, t > 0 ? Math.PI : 0, 0]); // x to the right as you face it
    put(quad(0.17, 0.064), S.plateM, 0.72, 1.875);
    put(piece(0.18, 0.094, 'brake'), A, 0.72, 1.765);
    put(piece(0.27, 0.056, 'exit'), A, -0.72, 1.88);
    put(piece(0.15, 0.15, 'stop'), A, -0.65, 1.755);
    put(piece(0.11, 0.143, 'between'), A, -0.8, 1.755);
  }

  // the stickers on the door leaves ride along with them
  const geo = mergePair(piece(0.36, 0.06, 'hold').translate(0, 1.77, 0), piece(0.34, 0.0567, 'lean').translate(0, 0.8, 0)),
    st = new THREE.InstancedMesh(geo, A, doorZ.length * 4),
    mt = new THREE.Matrix4(),
    one = new THREE.Vector3(1, 1, 1),
    at = new THREE.Vector3(),
    up = new THREE.Vector3(0, 1, 0),
    Q = { '-1': new THREE.Quaternion().setFromAxisAngle(up, Math.PI / 2), 1: new THREE.Quaternion().setFromAxisAngle(up, -Math.PI / 2) };
  st.frustumCulled = false;
  extras.push(st);

  // the red sign, both ways. Its pages are stacked in one texture and take turns.
  const face = canvas(COLS * PX, ROWS * PX * PAGES, () => {}),
    info = { n: 1, t0: 0 },
    ledM = new THREE.MeshBasicMaterial({ map: face, color: new THREE.Color(1.7, 1.7, 1.7) });
  face.repeat.set(1, 1 / PAGES);
  live.push([
    face,
    (g, w, h, s) => {
      ledFace(g, w, h, s, route, data, info);
      info.t0 = performance.now();
    },
  ]);
  for (const t of [-1, 1]) {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.12), ledM);
    o.position.set(0, 2.12, t * (L / 2 - D.sign - 0.004));
    o.rotation.y = t > 0 ? Math.PI : 0;
    o.onBeforeRender = () => {
      const T = (performance.now() - info.t0) / 1000 % (1.6 + (info.n - 1) * 2.8),
        q = T < 1.6 ? 0 : Math.min(info.n - 1, 1 + Math.floor((T - 1.6) / 2.8));
      face.offset.y = 1 - (q + 1) / PAGES;
      face.updateMatrix();
    };
    extras.push(o);
  }
  return {
    live,
    maps,
    extras,
    doors(leaves) {
      leaves.forEach((o, i) => st.setMatrixAt(i, mt.compose(at.set(o.userData.side * (H + 0.0155), 0, o.position.z), Q[o.userData.side], one)));
      st.instanceMatrix.needsUpdate = true;
    },
  };
}
function mergePair(a, b) {
  const g = new THREE.BufferGeometry(),
    x = a.toNonIndexed(),
    y = b.toNonIndexed();
  for (const k of ['position', 'normal', 'uv'])
    g.setAttribute(k, new THREE.Float32BufferAttribute([...x.attributes[k].array, ...y.attributes[k].array], x.attributes[k].itemSize));
  return g;
}
