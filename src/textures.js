import * as THREE from 'three';
export const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
export function canvas(w, h, draw, opt = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (!opt.data) t.colorSpace = THREE.SRGBColorSpace;
  if (opt.repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...opt.repeat);
  }
  t.anisotropy = 8;
  t.userData = { g, draw };
  return t;
}
export const rnd = (a = 1, b = 0) => b + Math.random() * (a - b);
export function speckle(base, dots, n = 9000, repeat = [1, 1]) {
  return canvas(
    512,
    512,
    (g, w, h) => {
      g.fillStyle = base;
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < n; i++) {
        g.fillStyle = dots[i % dots.length];
        g.globalAlpha = rnd(0.8, 0.2);
        const s = rnd(3, 0.7);
        g.fillRect(rnd(w), rnd(h), s, s);
      }
      g.globalAlpha = 0.05;
      g.fillStyle = '#000';
      for (let i = 0; i < 70; i++) {
        g.beginPath();
        g.ellipse(rnd(w), rnd(h), rnd(38, 4), rnd(22, 3), rnd(3), 0, 7);
        g.fill();
      }
    },
    { repeat },
  );
}
export function brushed(repeat = [1, 1]) {
  return canvas(
    512,
    512,
    (g, w, h) => {
      g.fillStyle = '#8a8a8a';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) {
        const v = rnd(190, 90) | 0;
        g.strokeStyle = `rgba(${v},${v},${v},.25)`;
        const y = rnd(h),
          x = rnd(w);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + rnd(240, 30), y);
        g.stroke();
      }
      for (let i = 0; i < 40; i++) {
        g.strokeStyle = 'rgba(235,235,235,.35)';
        g.lineWidth = rnd(1.2, 0.3);
        const x = rnd(w),
          y = rnd(h);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + rnd(60, -60), y + rnd(60, -60));
        g.stroke();
      }
    },
    { data: true, repeat },
  );
}
export function concrete(base = '#4a4742', repeat = [1, 1]) {
  return canvas(
    512,
    512,
    (g, w, h) => {
      g.fillStyle = base;
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 5000; i++) {
        g.fillStyle = i % 2 ? '#000' : '#fff';
        g.globalAlpha = rnd(0.07);
        g.fillRect(rnd(w), rnd(h), rnd(6, 1), rnd(6, 1));
      }
      for (let i = 0; i < 26; i++) {
        const x = rnd(w),
          gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, 'rgba(0,0,0,.6)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalAlpha = rnd(0.55, 0.1);
        g.fillStyle = gr;
        g.fillRect(x, 0, rnd(26, 3), h * rnd(1, 0.3));
      }
    },
    { repeat },
  );
}
export function tiles(repeat, tint = '#e8e6dc') {
  return canvas(
    512,
    512,
    (g, w, h) => {
      g.fillStyle = '#a19c8f';
      g.fillRect(0, 0, w, h);
      const tw = 64,
        th = 32;
      for (let r = 0; r < h / th; r++)
        for (let c = -1; c < w / tw; c++) {
          g.fillStyle = tint;
          const x = c * tw + (r % 2) * 32;
          g.fillRect(x + 1.5, r * th + 1.5, tw - 3, th - 3);
          g.fillStyle = `rgba(60,45,20,${rnd(0.13)})`;
          g.fillRect(x + 1.5, r * th + 1.5, tw - 3, th - 3);
          g.fillStyle = 'rgba(255,255,255,.35)';
          g.fillRect(x + 3, r * th + 3, tw - 7, 2);
        }
    },
    { repeat },
  );
}
export function bullet(g, x, y, r, route) {
  const ex = /X$/.test(route.id);
  g.save();
  g.translate(x, y);
  g.fillStyle = route.color;
  g.beginPath();
  if (ex) {
    g.moveTo(0, -r * 1.12);
    g.lineTo(r * 1.12, 0);
    g.lineTo(0, r * 1.12);
    g.lineTo(-r * 1.12, 0);
  } else g.arc(0, 0, r, 0, 7);
  g.fill();
  g.fillStyle = route.text;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const n = route.name.replace('X', '');
  g.font = `700 ${r * (n.length > 1 ? 0.85 : 1.35)}px ${FONT}`;
  g.fillText(n, 0, r * 0.09);
  g.restore();
}
export function fit(g, text, max, size, weight = 700) {
  do {
    g.font = `${weight} ${size}px ${FONT}`;
    size -= 2;
  } while (g.measureText(text).width > max && size > 8);
  return size;
}
// The car's system map, plotted from the real station coordinates.
export function systemMap(data) {
  return canvas(900, 1100, (g, w, h) => {
    g.fillStyle = '#cfe0ea';
    g.fillRect(0, 0, w, h);
    const P = (s) => [((s.lo + 74.26) / 0.52) * (w - 60) + 30, h - 60 - ((s.la - 40.505) / 0.41) * (h - 130)];
    g.lineJoin = g.lineCap = 'round';
    g.globalAlpha = 0.9;
    g.strokeStyle = '#f3efdf';
    g.lineWidth = 74;
    for (const r of data.routes) {
      g.beginPath();
      r.p[0].s.forEach((id, i) => {
        const [x, y] = P(data.stops[id]);
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      });
      g.stroke();
    }
    g.globalAlpha = 1;
    g.lineWidth = 4.5;
    data.routes.forEach((r, k) => {
      g.strokeStyle = r.color;
      g.beginPath();
      const o = ((k % 4) - 1.5) * 1.8;
      r.p[0].s.forEach((id, i) => {
        const [x, y] = P(data.stops[id]);
        i ? g.lineTo(x + o, y + o) : g.moveTo(x + o, y + o);
      });
      g.stroke();
    });
    for (const s of Object.values(data.stops)) {
      const [x, y] = P(s);
      g.fillStyle = '#111';
      g.beginPath();
      g.arc(x, y, 2.6, 0, 7);
      g.fill();
      g.fillStyle = '#333';
      g.font = `5px ${FONT}`;
      g.fillText(s.n, x + 4, y + 2);
    }
    g.fillStyle = '#12284b';
    g.fillRect(0, 0, w, 58);
    g.fillStyle = '#fff';
    g.font = `700 32px ${FONT}`;
    g.fillText('Subway Map', 26, 41);
  });
}
const ADS = [
  ['#0c3b6f', '#ffd23d', 'Bad knees?', 'Dr. Feld has seen worse. Canal St.'],
  ['#7a1420', '#fff', 'INJURED ON THE TRAIN?', 'Call Moe. He also takes the train.'],
  ['#f2c230', '#1b1b1b', 'Learn English at night', 'Classes start Monday. They always do.'],
  ['#114a35', '#e9ffdf', 'Your mattress misses you', 'Delivered in a box you cannot lift'],
  ['#f4f1ea', '#c3301c', 'A crowded train is no excuse', 'Keep your hands to yourself.'],
  ['#2b1d52', '#ff9ad2', 'Clear skin by Coney Island', 'Results vary by borough'],
  ['#e8541f', '#fff', 'Oat milk. Again.', 'We are also surprised'],
  ['#dfe9f1', '#12284b', 'Showtime is not worth it', 'Keep your feet on the floor'],
];
export const ad = (i) =>
  canvas(768, 256, (g, w, h) => {
    const [b, f, t, s] = ADS[i % ADS.length];
    g.fillStyle = b;
    g.fillRect(0, 0, w, h);
    g.fillStyle = f;
    g.globalAlpha = 0.13;
    g.beginPath();
    g.arc(w - 90, h / 2, 170, 0, 7);
    g.fill();
    g.globalAlpha = 1;
    fit(g, t, w - 80, 74, 800);
    g.fillText(t, 36, 122);
    fit(g, s, w - 80, 34, 500);
    g.fillText(s, 38, 186);
  });
