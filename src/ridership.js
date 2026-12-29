// How full is this car, and what time is it? Turns hourly station entries into the number of people on board.
//
// crowd.json holds entries (people going IN) per station per hour. Its `source` field says where they came from;
// the shipped file is a hand-made estimate, not MTA counts. Everything else here is a deliberately simple model:
//  - A complex's entries are split between the lines that stop there by how often each one runs, then raised at
//    transfer points (and by a flat BOOST) because people changing trains board too and never pass a turnstile.
//  - Nobody counts exits, so where people get OFF is guessed by mirroring the day: the stations people leave from
//    at 5 pm are the ones they were travelling to at 8 am, and late at night everyone is heading home.
//  - Someone boarding at A picks a stop B on the same line with a chance proportional to B's mirrored entries,
//    fading with distance. That alone makes trains run full toward Manhattan in the morning and away from it at night.
//  - Load between stops = everyone who boarded earlier and has not got off, divided by trains per hour and cars per train.
//  - A game car can hold about 60 people, a real one 110 to 175, so squeeze() shrinks the real figure
//    and levels it off at the car's cap.
import { json } from './assets.js';

let T = null;
const hr = (h) => ((h % 24) + 24) % 24;
export async function loadRidership() {
  T = await json('crowd.json');
}
export const source = () => T?.source;

// entries per hour at a stop, sliding smoothly between the hours
export function entries(id, h, we) {
  const s = T[we ? 'we' : 'wd'][id];
  if (!s) return 60;
  const f = hr(h - 0.5),
    i = Math.floor(f),
    v = (k) => 1.13 ** (s.charCodeAt(hr(k)) - 40) - 1;
  return v(i) + (v(i + 1) - v(i)) * (f - i);
}
// the hour whose entries stand in for the exits at hour h
const MIRROR = [7, 7, 7, 7, 18, 17, 17, 17, 17, 17, 15, 14, 13, 12, 10, 8, 8, 8, 8, 8, 8, 8, 7, 7];
const WEMIRROR = [9, 9, 9, 9, 18, 18, 18, 18, 18, 17, 17, 17, 16, 16, 14, 12, 11, 10, 10, 10, 10, 9, 9, 9];

// trains per hour in one direction at the busiest time
const TPH = { 1: 17, 2: 10, 3: 9, 4: 12, 5: 11, 6: 20, 7: 25, A: 14, C: 7, E: 14, B: 8, D: 9, F: 14, M: 8, G: 9, J: 9, L: 19, N: 8, Q: 9, R: 9, W: 6, GS: 16, FS: 6, H: 4, SI: 4 };
const FREQ = [0.2, 0.18, 0.18, 0.18, 0.22, 0.4, 0.7, 1, 1, 0.9, 0.65, 0.6, 0.6, 0.6, 0.7, 0.8, 0.95, 1, 1, 0.8, 0.6, 0.5, 0.42, 0.33];
const LEN = { 7: 11, 3: 9, GS: 6, C: 8, J: 8, L: 8, M: 8, G: 5, FS: 2, H: 4, SI: 4, B: 8, D: 8, N: 8, Q: 8, W: 8 };
const baseId = (id) => ({ Z: 'J' })[id] || id.replace(/X$/, '');
function trains(id, h, we) {
  const p = TPH[baseId(id)] || 8,
    f = FREQ[Math.floor(hr(h))];
  return Math.max(Math.min(3, p), p * (we ? Math.min(f, 0.58) : f));
}
const BOOST = 1.45;
const km = (a, b) => Math.hypot(a.la - b.la, (a.lo - b.lo) * 0.758) * 111;

// Real people per car: board[i], alight[i] and load[i] (after leaving stop i) for a pattern at hour h
export function flow(route, pat, h, we, stops) {
  const S = pat.s,
    n = S.length,
    st = S.map((s) => stops[s]),
    at = [0];
  for (let i = 1; i < n; i++) at.push(at[i - 1] + km(st[i - 1], st[i]));
  const me = baseId(route.id),
    per = st.map((s) => {
      const all = [...new Set([me, ...s.x.map(baseId)])];
      return ((TPH[me] || 8) / all.reduce((t, r) => t + (TPH[r] || 8), 0)) * all.length ** 0.3 * BOOST;
    }),
    m = (we ? WEMIRROR : MIRROR)[Math.floor(hr(h))] + 0.5,
    E = S.map((s, i) => entries(s, h, we) * per[i]),
    X = S.map((s, i) => entries(s, m, we) * per[i]);
  const cars = trains(route.id, h, we) * (LEN[baseId(route.id)] || 10),
    far = !we && ((h > 6 && h < 9.5) || (h > 15.5 && h < 19)) ? 10 : 6, // km; commutes are longer than errands
    fade = (i, j) => {
      const d = Math.abs(at[i] - at[j]);
      return Math.exp(-d / far) * (1 - Math.exp(-d / 0.9));
    },
    board = Array(n).fill(0),
    alight = Array(n).fill(0),
    load = Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    let all = 1e-9;
    for (let j = 0; j < n; j++) if (j !== i) all += X[j] * fade(i, j);
    for (let j = i + 1; j < n; j++) {
      const q = (E[i] * X[j] * fade(i, j)) / all / cars;
      board[i] += q;
      alight[j] += q;
    }
  }
  for (let i = 0, l = 0; i < n; i++) load[i] = l += board[i] - alight[i];
  return { board, alight, load };
}
// real people per car -> people in the game's car: 2 -> 1.5, 10 -> 4.6, 25 -> 14, 60 -> 38, 110 -> 57 with room for 63
export const squeeze = (n, cap) => Math.max(6 * (1 - Math.exp(-n / 7)), cap * (1 - Math.exp(-((n / 62) ** 1.5))));

// ---- the clock, always in New York
export const TIMES = {
  now: 'Now',
  am: 'Morning rush',
  mid: 'Midday',
  pm: 'Evening rush',
  night: 'Late night',
  sat: 'Saturday afternoon',
};
const FIX = { am: 8.4, mid: 12.75, pm: 17.4, night: 2, sat: 15 },
  DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export class Clock {
  // pick: a key of TIMES, or {h: hour 0-24, d: weekday 0-6 with Sunday 0} for tests
  constructor(pick = 'now', date = new Date()) {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        hourCycle: 'h23',
        weekday: 'long',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        timeZoneName: 'shortOffset',
      })
        .formatToParts(date)
        .map((x) => [x.type, x.value]),
    );
    this.d = DAYS.indexOf(p.weekday);
    this.h = +p.hour + +p.minute / 60;
    this.dst = p.timeZoneName === 'GMT-4' ? 1 : 0;
    this.doy = (+p.month - 1) * 30.44 + +p.day;
    if (typeof pick === 'object') {
      this.h = pick.h ?? this.h;
      this.d = pick.d ?? this.d;
    } else if (FIX[pick] !== undefined) {
      this.h = FIX[pick] + (Math.random() - 0.5) * 0.3;
      if (pick === 'sat') this.d = 6;
      else if (this.d === 0 || this.d === 6) this.d = 2;
    }
  }
  tick(hours) {
    this.h += hours;
    if (this.h >= 24) {
      this.h -= 24;
      this.d = (this.d + 1) % 7;
    }
  }
  get weekend() {
    return this.d === 0 || this.d === 6;
  }
  // 0 by day, 1 in the dead of night: how strange the train feels
  get late() {
    const x = this.h < 12 ? this.h + 24 : this.h; // 12..36
    return Math.max(0, Math.min(1, (x - 21) / 3.5)) * Math.max(0, Math.min(1, (30 - x) / 1.5));
  }
  get label() {
    const m = Math.floor(this.h * 60 + 1e-6);
    return `${DAYS[this.d]} ${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m < 720 ? 'am' : 'pm'}`;
  }
  // the sun's height and compass bearing in radians, for New York on today's date
  get sun() {
    const lat = 0.7107,
      dec = -0.4093 * Math.cos((2 * Math.PI * (this.doy + 10)) / 365),
      a = ((this.h - this.dst + 0.07 - 12) * Math.PI) / 12,
      el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(a));
    return { el, az: Math.atan2(Math.sin(a), Math.cos(a) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) }; // az from south, west positive
  }
}
