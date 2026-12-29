// People who ride together: friends, couples, families, coworkers, students, a night out, and visitors to the city.
// A party boards at one door, takes places next to each other, talks, reacts to trouble as one, and gets off together.
// What they say is in talk.json (spoken by voice-groups.bin). crowd.js still decides how many people ride: a party only
// uses up places in its numbers. Every member carries p.party = {g: the party, r: their part in the talk, ...}.
import * as THREE from 'three';
import TALK from './talk.json';
import { CAST, clips, clamp, worldTurn } from './people.js';
import { loudness } from './manic.js';
import { gear, held } from './party-props.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  R = (a, b = 0) => b + Math.random() * (a - b),
  pick = (a) => a[(Math.random() * a.length) | 0],
  mix = (a) => [...a].sort(() => Math.random() - 0.5),
  wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const { asks: ASKS, ...PARTIES } = TALK;

// Where visitors are found, 0 to 1. The first number is for the name; Manhattan and the near side of Brooklyn only,
// except for the places marked 'any', because half the names on the map are used twice
const FAME = [
  [/^Times Sq/, 1],
  [/^Grand Central/, 0.85],
  [/^(South Ferry|Whitehall|Bowling Green)/, 0.95],
  [/^(World Trade|WTC|Cortlandt)/, 0.95],
  [/^Brooklyn Bridge/, 0.8],
  [/^Coney Island/, 0.9, 'any'],
  [/^(59 St-Columbus|5 Av\/|81 St-Museum|47-50)/, 0.85],
  [/^(34 St-|42 St-)/, 0.75],
  [/^(York St|High St|Fulton St|Wall St|Rector St|Park Place|Chambers St|49 St|50 St|57 St)/, 0.6],
  [/^(Canal St|Prince St|Spring St|Bleecker|W 4 St|14 St|23 St|66 St|72 St|86 St|7 Av$)/, 0.4],
  [/^(Howard Beach|Sutphin Blvd-Archer|Eastern Pkwy|161 St|W 8 St|Bedford Av|116 St-Columbia)/, 0.4, 'any'],
];
export function fame(s) {
  const mid = s.la > 40.695 && s.la < 40.79 && s.lo > -74.02 && s.lo < -73.955;
  let f = mid ? 0.12 : 0.02;
  for (const [re, v, any] of FAME) if ((mid || any) && re.test(s.n)) f = Math.max(f, v);
  return f;
}
// lines on which a language is part of the daily noise (home neighbourhoods, not visitors)
const HOME = { es: '1,2,4,6,7,A,D,E,F,J,L,M,R', zh: '7,B,D,E,F,J,N,Q,R,M', hi: '7,A,E,F,M,R' };
const heardAt = {}; // when each scene was last used, so another ride does not start with the same one
let clock = 0;

// Seated people talk with their hands too: arms from a standing conversation on top of a sitting body
function seatedTalk() {
  if (clips.m_sit_talk_1) return;
  for (const [n, sit, talk] of [
    ['m_sit_talk_1', 'm_sit_chair_idle_neutral_01', 'm_gestic_talk_neutral_01'],
    ['m_sit_talk_2', 'm_sit_chair_breathe_01', 'm_gestic_talk_relaxed_01'],
    ['f_sit_talk_1', 'f_sit_chair_breathe_01', 'f_gestic_talk_neutral_02'],
    ['f_sit_talk_2', 'f_sit_chair_breathe_01', 'f_gestic_talk_excited_01'],
  ]) {
    const arms = /(UpperArm|Forearm|Hand|Finger)/;
    clips[n] = new THREE.AnimationClip(n, 11, [
      ...clips[sit].tracks.filter((t) => !arms.test(t.name)),
      ...clips[talk].tracks.filter((t) => arms.test(t.name)),
    ]);
  }
}
const TALKS = { m: ['m_gestic_talk_neutral_01', 'm_gestic_talk_relaxed_01'], f: ['f_gestic_talk_neutral_02', 'f_gestic_talk_relaxed_01', 'f_gestic_talk_excited_01'] };

let ids = 0;
export class Parties {
  constructor(crowd) {
    Object.assign(this, { crowd, dir: crowd.dir, car: crowd.car });
    this.list = [];
    this.used = new Set();
    this.asked = 0;
    this.askT = 25;
    seatedTalk();
  }
  // -- how many, and who
  near(k) {
    // the pull of the sights around stop k: where they have been, and where they are going
    const { ride, stops } = this.crowd,
      S = ride.pat.s;
    let f = 0;
    for (let i = Math.max(0, k - 4); i <= Math.min(S.length - 1, k + 3); i++) f = Math.max(f, fame(stops[S[i]]) * (i <= k ? 0.86 ** (k - i) : 0.7 ** (i - k)));
    return f;
  }
  share(k) {
    // the part of the riders who came with somebody
    const { clock: c } = this.crowd,
      h = c.h,
      out = (c.d === 5 || c.d === 6 ? h >= 20 : false) || ((c.d === 6 || c.d === 0) && h < 4.5);
    const s = out ? 0.5 : c.weekend ? (h > 9 && h < 22 ? 0.38 : 0.22) : h < 5 ? 0.14 : h < 9.7 ? 0.1 : h < 15 ? 0.22 : h < 19.5 ? 0.2 : 0.28;
    return Math.min(0.52, s + this.near(k) * (h > 9.5 && h < 23 ? 0.13 : 0.03));
  }
  weight(id, k) {
    const { clock: c, route } = this.crowd,
      E = PARTIES[id],
      h = c.h,
      we = c.weekend,
      late = h >= 21 || h < 4.5,
      fri = (h >= 21 && (c.d === 5 || c.d === 6)) || (h < 4.5 && (c.d === 6 || c.d === 0));
    let w = { friends: 1, couple: 0.8, family: h > 8 && h < 22 ? 0.7 : 0.1 }[E.kind] ?? 0;
    if (E.kind === 'work') w = we ? 0.15 : h > 16 && h < 20 ? 1.6 : h > 7 && h < 16 ? 0.5 : id === 'kitchen' && late ? 1.4 : 0.2;
    if (E.kind === 'students') w = !we && h > 13 && h < 18.5 ? 1.6 : h > 9 ? 0.4 : 0.1;
    if (E.kind === 'night') w = late ? (fri ? 3.5 : 1) : 0;
    if (E.kind === 'tourist') w = 0.03 + 2 * this.near(k) ** 1.5 * (h > 9 && h < 23 ? (we ? 1.3 : h > 10 && h < 16 ? 1.15 : 0.6) : 0.08);
    else if (E.lang) w *= HOME[E.lang].split(',').includes(route.id[0]) ? 0.9 : 0.25;
    if (E.h && (h < E.h[0] || h > E.h[1])) w *= 0.1;
    if (this.list.some((g) => g.id === id)) return 0;
    return E.scenes.some((_, s) => !this.used.has(`${id}:${s}`)) ? w : w * 0.15;
  }
  make(max, k) {
    if (this.list.length > 7) return null; // enough voices to tell apart
    const ok = Object.keys(PARTIES).filter((i) => PARTIES[i].roles.length <= max),
      ws = ok.map((i) => this.weight(i, k));
    let x = Math.random() * ws.reduce((a, b) => a + b, 0);
    const id = ok.find((_, i) => (x -= ws[i]) < 0);
    if (!id) return null;
    const E = PARTIES[id],
      r = Math.random(),
      more = E.kind === 'couple' ? 0 : r < 0.6 ? 0 : r < 0.83 ? 1 : r < 0.94 ? 2 : 3,
      n = Math.min(5, max, E.roles.length + more),
      g = { n: ++ids, id, E, kind: E.kind, all: [], line: null, wait: R(7, 1), hush: 0, nerve: 0, cool: 0, stops: 0, far: pick([-1, 1]) };
    const busy = {};
    for (const p of this.dir.people) busy[p.name] = (busy[p.name] || 0) + 1;
    for (let i = 0; i < n; i++) {
      const own = E.roles[i]?.cast || (E.kind === 'tourist' || E.lang ? E.roles.flatMap((q) => q.cast) : CAST.map((c) => c[0]).filter((c) => !/06$|business|delivery/.test(c))),
        used = (c) => (busy[c] || 0) + (g.all.some((m) => m.cast[0] === c) ? 4 : 0) + Math.random() * 0.9,
        name = own.map((c) => [used(c), c]).sort((a, b) => a[0] - b[0])[0][1];
      g.all.push({ g, r: E.roles[i] ? i : -1, i, cast: CAST.find((c) => c[0] === name), eye: V(), say: null, arm: 0, want: 0, side: 'R' });
    }
    if (E.kind === 'tourist') gear(g);
    this.list.push(g);
    return g;
  }
  // people already aboard when the ride begins; returns how many it placed
  fill(n) {
    let left = n,
      quota = n * this.share(this.crowd.ride.i);
    while (left >= 2 && quota > 0 && Math.random() < quota / 2.4) {
      const g = this.make(Math.min(left, Math.max(2, Math.round(quota) + 1)), this.crowd.ride.i);
      if (!g) break;
      if (!this.place(g)) {
        this.drop(g);
        break;
      }
      for (const m of g.all) {
        this.crowd.next = { cast: m.cast };
        this.dir.spawn(true, { manic: false, party: m });
      }
      this.crowd.next = null;
      g.stops = 1;
      left -= g.all.length;
      quota -= g.all.length;
    }
    return n - left;
  }
  // waiting together on the platform; returns how many of the n it used
  queue(n, k, at) {
    let left = n,
      quota = n * this.share(k);
    const wait = this.crowd.wait;
    for (const g of [...this.list]) if (!g.all.some((m) => m.p)) this.drop(g); // the last platform's, who never got on
    while (left >= 2 && quota > 0 && Math.random() < quota / 2.4) {
      const g = this.make(Math.min(left, Math.max(2, Math.round(quota) + 1)), k);
      if (!g) break;
      const d = pick(this.car.doorZ),
        cx = R(1.15, 0.9),
        cz = d + pick([-1, 1]) * R(1.7, 1.25),
        a = R(6.3),
        r = 0.3 + g.all.length * 0.06,
        from = wait.length;
      g.all.forEach((m, i) => {
        for (let t = 0; t < 8; t++) {
          const b = a + (i / g.all.length) * 6.283 + t * 0.3,
            q = r + t * 0.07,
            x = Math.max(0.5, cx + Math.cos(b) * q),
            z = cz + Math.sin(b) * q;
          if (!at(x, z, d)) continue;
          const w = wait.at(-1);
          // the platform can be on either side, and x is measured away from the train
          Object.assign(w, { member: m, cast: m.cast, to: [cx, cz] });
          break;
        }
      });
      if (wait.length - from < g.all.length) {
        // no room to stand together: the odd ones out ride alone
        wait.splice(from);
        this.drop(g);
        break;
      }
      left -= g.all.length;
      quota -= g.all.length;
    }
    return n - left;
  }
  // which of the waiting parties get on, in order, as long as the train has room for all of them
  boarding(wait, on) {
    const out = [];
    for (const g of this.list) {
      const l = wait.filter((w) => w.member?.g === g && !w.gone);
      if (!l.length || out.length + l.length > on) continue;
      out.push(...l);
      g.aboard = l.length;
    }
    return out;
  }
  miss(w) {
    // the doors shut in their face: give back the place that was kept for them
    const m = w?.member;
    if (!m) return;
    if (m.slot) m.slot.o.free = true;
    m.slot = null;
    m.g.all.splice(m.g.all.indexOf(m), 1);
  }
  drop(g) {
    for (const m of g.all) if (m.slot && !m.p) m.slot.o.free = true;
    const i = this.list.indexOf(g);
    if (i >= 0) this.list.splice(i, 1);
  }
  // -- places next to each other: a row of seats, or some sitting with the rest standing over them
  place(g, door, away) {
    const { crowd, car } = this,
      P = crowd.pp,
      n = g.all.filter((m) => !m.p || m.p.state === 'calm').length,
      all = [],
      onFeet = Math.random() < 0.4 ? 1 : 0; // some would rather stand together
    const add = (o, seat) => {
      if (!o.free) return;
      if (away && ((o.z - away.z) * away.s < 3 || Math.abs(o.z - away.z) > 10)) return;
      if (!seat && P && Math.hypot(P.p.x - o.x, P.p.z - o.z) < 0.85) return;
      all.push({ o, seat, w: seat ? onFeet : 0.35 + Math.min(2.4, o.pri) * 0.22 });
    };
    for (const o of car.seats) add(o, true);
    for (const o of crowd.spots) add(o, false);
    if (all.length < n) return null;
    let best = null,
      bs = 1e9;
    for (const a of mix(all).slice(0, 26)) {
      const l = all
        .map((c) => ({ c, d: Math.hypot(c.o.x - a.o.x, c.o.z - a.o.z) }))
        .filter((q) => q.d < 1.2 + n * 0.07)
        .sort((x, y) => x.d + x.c.w - y.d - y.c.w)
        // not quite nose to nose
        .reduce((o, q) => (o.length < n && (q.c.seat || !o.some((b) => Math.hypot(b.c.o.x - q.c.o.x, b.c.o.z - q.c.o.z) < 0.56)) && o.push(q), o), []);
      if (l.length < n) continue;
      const s = l.reduce((t, q) => t + q.d + q.c.w, 0) / n + (door === undefined ? 0 : Math.abs(a.o.z - door) * 0.16) + R(0.5);
      if (s < bs) {
        bs = s;
        best = l.map((q) => q.c);
      }
    }
    if (!best) return null;
    const cx = best.reduce((t, c) => t + c.o.x, 0) / n,
      cz = best.reduce((t, c) => t + c.o.z, 0) / n;
    for (const c of best) {
      c.o.free = false;
      c.yaw = c.seat ? c.o.yaw : Math.atan2(cx - c.o.x, cz - c.o.z);
    }
    best.sort((a, b) => b.seat - a.seat);
    let i = 0;
    for (const m of g.all) if (!m.p || m.p.state === 'calm') m.slot = best[i++];
    return best;
  }
  // called by Director.spawn, before the person has a place
  join(p, m) {
    p.party = m;
    m.p = p;
    const bye = p.dispose;
    p.dispose = (s) => {
      if (m.src) this.cut(m.g);
      if (m.jaw) p.bn.Bip01_MJaw.quaternion.copy(m.jaw);
      m.kit?.forEach((o) => o.removeFromParent());
      const { g } = m;
      g.all.splice(g.all.indexOf(m), 1);
      if (!g.all.some((q) => q.p)) this.drop(g);
      bye.call(p, s);
    };
  }
  // called by Crowd.assign: the place kept for them
  claim(p) {
    const m = p.party;
    if (!m) return false;
    if (!m.slot && !m.g.placed) this.place(m.g, this.crowd.next?.door);
    m.g.placed = true;
    if (!m.slot) return false; // no room for them all together: every one for themselves
    this.take(p, m.slot);
    m.slot = null;
    return true;
  }
  take(p, c) {
    const m = p.party,
      o = c.o;
    this.crowd.freeUp(p);
    if (p.seat) p.seat.free = true;
    p.seat = null;
    p.gx = o.x;
    p.gz = o.z;
    if (c.seat) {
      p.seat = o;
      return;
    }
    p.spot = o;
    p.stand = { x: o.x, z: o.z, yaw: c.yaw };
    p.idle = pick(['m_idle_neutral_01', 'm_idle_neutral_04', 'm_idle_breathe_01']);
    const h = o.hold;
    if (!h || m.gear?.map || Math.random() < 0.2) return;
    const s = Math.sin(c.yaw),
      k = Math.cos(c.yaw);
    if ((h.x - o.x) * s + (h.z - o.z) * k < -0.2) return; // it is behind them
    p.hold = { ...h, s: (h.x - o.x) * k - (h.z - o.z) * s >= 0 ? 'L' : 'R' };
    m.side = p.hold.s === 'L' ? 'R' : 'L';
  }
  // -- who gets off here, n people or as near as makes no difference. Friends leave together
  off(calm, n) {
    const { ride, stops } = this.crowd,
      units = new Map(),
      here = fame(stops[ride.pat.s[ride.i]]);
    for (const p of calm) {
      const k = p.party?.g || p;
      if (!units.has(k)) units.set(k, { g: p.party?.g, l: [], x: Math.random() });
      units.get(k).l.push(p);
    }
    const out = [];
    for (const u of units.values()) {
      if (!u.g) continue;
      u.g.stops++;
      if (u.g.stops < 2) u.x += 0.35;
      if (u.g.kind === 'tourist') u.x += 0.25 - here * 0.6;
      if (u.g.all.some((m) => m.p && m.p.state !== 'calm')) u.x += 9; // nobody leaves a friend in the middle of a fight
    }
    for (const u of [...units.values()].sort((a, b) => a.x - b.x)) {
      const left = n - out.length;
      if (left <= 0) break;
      if (u.l.length > left && Math.random() > left / u.l.length) continue;
      if (u.x > 5 && n < calm.length) continue;
      out.push(...u.l);
      if (!u.g) continue;
      const z = u.l.reduce((t, p) => t + p.pos.z, 0) / u.l.length;
      u.g.door = this.car.doorZ.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a));
      this.cut(u.g);
      u.g.hush = 60;
    }
    return out;
  }

  // -- talk
  here(g) {
    return g.all.filter((m) => m.p && !m.p.gone && !m.p.boarding && !m.p.leaving && m.p.state === 'calm' && !m.p.path.length);
  }
  cut(g) {
    // stop in the middle of the sentence
    for (const m of g.all) {
      m.want = 0;
      if (m.src) {
        m.out.gain.setTargetAtTime(0, m.src.context.currentTime, 0.04);
        try {
          m.src.stop(m.src.context.currentTime + 0.25);
        } catch {}
      }
      m.src = null;
    }
    if (g.ask?.q) g.ask.q.asked = null;
    g.scene = g.line = g.ask = null;
  }
  fits(sc) {
    const { ride, stops } = this.crowd,
      rest = ride.pat.s.slice(ride.i).map((s) => stops[s].n);
    return (!sc.to || rest.some((n) => n.startsWith(sc.to))) && (!sc.no || !rest.some((n) => n.startsWith(sc.no)));
  }
  begin(g, l, near) {
    // pick something to talk about. Far away it is only a dumb show; close by it is one of the recorded scenes
    const who = (r) => l.find((m) => m.r === r);
    if (!near) {
      const turns = 3 + ((Math.random() * 4) | 0);
      g.scene = { mime: true, lines: Array.from({ length: turns }, () => [pick(l), '']) };
    } else {
      if (g.E.roles.some((_, r) => !who(r))) return;
      if (g.kind === 'tourist' && this.askT < 0) {
        this.askT = R(70, 35);
        if (this.ask(g, l)) return;
      }
      const todo = g.E.scenes.map((s, i) => [`${g.id}:${i}`, s, i]).filter(([k]) => !this.used.has(k));
      if (!todo.length) return void (g.wait = 30);
      const [k, s, i] = todo.sort((a, b) => (heardAt[a[0]] || Math.random()) - (heardAt[b[0]] || Math.random()))[0];
      this.used.add(k);
      heardAt[k] = 1 + ++clock;
      g.scene = { lines: s.map((q, j) => [who(q[0]), q[1], q[2], q[3], `t:${g.id}:${i}:${j}`]) };
    }
    g.at = 0;
    g.gap = 0;
  }
  ask(g, l) {
    // a visitor turns to a stranger, or to you
    const D = this.dir,
      P = this.P;
    const you = ASKS.you.map((y, i) => [y, i]).filter(([y]) => y.who === g.id),
      m = you.length && l.find((q) => q.r === (you[0][0].r || 0));
    if (m && !this.asked && !D.hot.length && Math.hypot(m.p.pos.x - P.p.x, m.p.pos.z - P.p.z) < 2.3) {
      const [y, i] = you[0];
      this.asked = 1;
      g.ask = { you: true, m, y, i, t: 0, seen: 0 };
      g.scene = { lines: [[m, y.q, '', '', `ty:${i}:q`]] };
      g.at = g.gap = 0;
      return true;
    }
    for (const [s, i] of mix(ASKS.scenes.map((s, i) => [s, i]))) {
      if (s.who !== g.id || this.used.has('ask' + i) || !this.fits(s)) continue;
      const a = l.find((q) => q.r === s.lines[0][0]);
      if (!a) continue;
      const q = D.people
        .filter((p) => p.state === 'calm' && !p.party && !p.leaving && !p.boarding && !p.path.length && p.fem === (s.s === 'f'))
        .map((p) => [p, p.pos.distanceTo(a.p.pos)])
        .filter((x) => x[1] < 2.1)
        .sort((x, y) => x[1] - y[1])[0]?.[0];
      if (!q) continue;
      this.used.add('ask' + i);
      const local = { p: q, g, r: 'L', eye: V(), arm: 0 };
      q.asked = local;
      g.ask = { q, m: a };
      g.scene = { lines: s.lines.map((x, j) => [x[0] === 'L' ? local : l.find((o) => o.r === x[0]), x[1], '', '', `ta:${i}:${j}`]) };
      if (g.scene.lines.some((x) => !x[0])) g.scene.lines = g.scene.lines.filter((x) => x[0]);
      g.at = g.gap = 0;
      return true;
    }
    return false;
  }
  speak(g, l, loud) {
    const [m, text, en, act, key] = l,
      A = this.dir.audio,
      wide = /[\u3040-\u9fff]/.test(text) ? 0.17 : 0.06,
      line = (g.line = { m, t: 0, dur: text ? 0.4 + text.length * wide : R(3.2, 1.1), loud, env: 0, act, text, en });
    if (act) this.act(g, m, act);
    if (!text) return;
    const show = () => {
      if (loud ? this.dist(m.p) < 9 : g === this.closest && this.dist(m.p) < 4.2) this.dir.hooks.talk?.(text, en, key[1] === 'a' || key[1] === 'y' ? 'en' : g.E.lang || 'en', line.dur + 0.3);
    };
    const b = A.c && A.buf(key);
    if (!b?.then) return show();
    b.then((buf) => {
      if (!buf || m.p?.gone || g.line !== line) return;
      const C = A.c,
        s = C.createBufferSource(),
        f = C.createBiquadFilter(),
        o = C.createGain();
      f.type = 'lowpass';
      f.frequency.value = 9000;
      o.gain.value = 0.0001;
      s.buffer = buf;
      s.connect(f)
        .connect(o)
        .connect(A.at(m.p.headPos(V()), 1.5));
      s.start();
      Object.assign(m, { src: s, out: o, lp: f });
      line.t = 0;
      line.dur = buf.duration;
      line.wave = loudness(buf);
      this.level(g, m, 1);
      show();
    });
  }
  level(g, m, now) {
    // clear beside you, a murmur further off, and always underneath the announcements
    const d = this.dist(m.p),
      C = m.src.context,
      v = g.line?.loud ? 1.15 : (g === this.closest ? 0.72 : 0.36) * (1 + this.crowd.ride.v * 0.022) * // people speak up when the train is moving
           (this.dir.hooks.announcing?.() ? 0.3 : 1) * (this.dir.manic.loud.length ? 0.6 : 1);
    m.out.gain.setTargetAtTime(v, C.currentTime, now ? 0.01 : 0.12);
    m.lp.frequency.setTargetAtTime(g.line?.loud ? 9000 : clamp(11000 - d * 1500, 900, 9000), C.currentTime, 0.1);
  }
  dist(p) {
    return this.P ? Math.hypot(this.P.p.x - p.pos.x, this.P.p.z - p.pos.z) : 99;
  }
  yell(g, k, not) {
    const m = pick(this.here(g).filter((q) => q !== not && q.r >= 0)),
      t0 = g.yelled ?? -99;
    g.hush = R(14, 9);
    if (this.dir.t - t0 < 5) return; // said it already
    g.yelled = this.dir.t;
    this.cut(g);
    if (!m) {
      const q = this.here(g).find((o) => o !== not);
      if (q) this.dir.audio.speak(`cr:0:${(Math.random() * 7) | 0}`, q.p.pos, 0.9);
      return;
    }
    const t = g.E[k][m.r];
    this.speak(g, [m, t.pop ? t[0] : t, t.pop ? t[1] : '', '', `t${k}:${g.id}:${m.r}`], true);
  }
  act(g, m, a) {
    // things people do while they talk: point at the map over the door or out of the window, take a picture
    const { car } = this,
      p = m.p,
      z = car.doorZ.reduce((x, y) => (Math.abs(y - p.pos.z) < Math.abs(x - p.pos.z) ? y : x)),
      s = p.sit ? -Math.sign(p.pos.x) : Math.sign(p.pos.x) || 1;
    m.act = a;
    m.want = 1;
    m.actT = a === 'photo' ? 3.6 : 3;
    m.to = (m.to || V()).set(s * car.H, a === 'map' ? 1.98 : 1.45, a === 'map' ? z + (p.pos.z > z ? 0.5 : -0.5) : p.pos.z + R(0.7, -0.7));
  }
  // -- every frame, before the body moves. Called by Director.calm; true means there is nothing more to decide
  calm(p, dt, n, d, P, eye) {
    const m = p.party || p.asked;
    if (!m) return false;
    const g = m.g;
    if (n && d < (n.state === 'manic' ? 4.5 : 7)) {
      if (g.scene || (g.line && !g.line.loud)) this.cut(g);
      g.hush = Math.max(g.hush, R(9, 5));
      this.rest(p, m, dt);
      if (n.state === 'manic') {
        p.nerve = 0; // they do not wander off one by one: see flee()
        return false;
      }
      p.look = n.headPos((p.lk ||= V()));
      p.nerve = (p.nerve || 0) + dt;
      p.lean = p.sit ? 0.12 : 0;
      return true;
    }
    p.nerve = 0;
    p.lean *= 0.95;
    const l = g.line,
      me = l?.m === m;
    m.t = (m.t || 0) - dt;
    // eyes: on whoever is talking, now and then on nothing in particular
    let to = null;
    if (m.act && m.want) to = m.act === 'phone' ? this.hand(m) : m.to;
    else if (g.ask?.you && g.ask.m === m) to = eye;
    else if (l && !me) to = l.m.want && l.m.act && l.m.act !== 'phone' ? l.m.to : l.m.p.headPos(m.eye);
    else if (g.scene) {
      if (m.t < 0 || !m.mate?.p || m.mate.p.gone) {
        m.mate = g.ask?.q ? (m === p.asked ? g.ask.m : p.asked ? m.mate : { p: g.ask.q }) : pick(g.all.filter((q) => q !== m && q.p));
        m.t = R(3.5, 1.2);
      }
      to = m.mate?.p && m.mate.p.b ? m.mate.p.headPos(m.eye) : null;
    } else if (p.party) {
      if (m.t < 0) {
        m.t = R(6, 2);
        m.mate = Math.random() < 0.4 ? pick(g.all.filter((q) => q !== m && q.p)) : null;
        if (m.gear?.phone && Math.random() < 0.35 && !m.want) Object.assign(m, { act: 'phone', want: 1, actT: R(9, 5) });
        else if (m.gear?.map && Math.random() < 0.5 && !m.want) Object.assign(m, { act: 'phone', want: 1, actT: R(14, 8) });
        else if (g.kind === 'tourist' && !m.want && Math.random() < 0.12) this.act(g, m, pick(['map', 'window', 'photo']));
      }
      to = m.mate?.p ? m.mate.p.headPos(m.eye) : g.all.find((q) => q !== m && q.act === 'phone' && q.want && q.p) ? this.hand(g.all.find((q) => q.act === 'phone' && q.want)) : null;
    }
    p.look = to;
    if (to) {
      // turn the shoulders a little as well
      const y = wrap(Math.atan2(to.x - p.pos.x, to.z - p.pos.z) - p.yaw);
      p.leanS += (clamp(y * 0.4, -0.38, 0.38) - p.leanS) * (1 - Math.exp(-3 * dt));
    } else p.leanS *= Math.exp(-3 * dt);
    // body
    if (!p.path.length && !p.step && !p.slide) {
      const f = p.fem ? 'f' : 'm';
      let c;
      if (me && !m.want) c = m.clip ||= p.sit ? pick([f + '_sit_talk_1', f + '_sit_talk_2']) : pick(TALKS[f]);
      else {
        m.clip = null;
        if (g.laugh > 0 && g.last !== m && !p.sit && !m.want) c = f + '_gestic_laugh_low';
        else if (g.scene && !p.sit && !m.want) c = f + '_gestic_listen_relaxed_01';
      }
      if (c) {
        p.play(c, { fade: 0.45 });
        m.talked = true;
      } else if (m.talked) {
        m.talked = false;
        p.play(p.sit ? (p.fem ? 'f_sit_chair_breathe_01' : pick(['m_sit_chair_idle_neutral_01', 'm_sit_chair_breathe_01'])) : p.idle, { fade: 0.6 });
      }
    }
    this.arms(p, m, dt);
    return true;
  }
  rest(p, m, dt) {
    m.want = 0;
    if (m.act) this.arms(p, m, dt);
    p.leanS *= Math.exp(-3 * dt);
  }
  arms(p, m, dt) {
    if (!m.act) return;
    if ((m.actT -= dt) < 0) m.want = 0;
    m.arm = clamp(m.arm + (m.want ? dt * 2.4 : -dt * 2.6));
    const two = m.gear?.map && m.act === 'phone',
      s = m.side,
      y = p.sit ? -0.4 : 0;
    if (m.act === 'map' || m.act === 'window')
      p.armT[s]
        .copy(m.to)
        .sub(a1.set(p.pos.x, 1.42 + y, p.pos.z))
        .setLength(0.62)
        .add(a1);
    else {
      const up = m.act === 'photo' ? 1.5 : p.sit ? 1.32 : 1.22,
        f = m.act === 'photo' ? 0.36 : two ? 0.34 : 0.3,
        yaw = m.act === 'photo' ? p.yaw + clamp(wrap(Math.atan2(m.to.x - p.pos.x, m.to.z - p.pos.z) - p.yaw), -1, 1) : p.yaw + p.leanS * 0.5;
      m.face = yaw;
      for (const q of two ? 'LR' : s) {
        const r = (q === 'L' ? 1 : -1) * (two ? 0.17 : 0.07);
        p.armT[q].set(p.pos.x + Math.sin(yaw) * f + Math.cos(yaw) * r, up + y, p.pos.z + Math.cos(yaw) * f - Math.sin(yaw) * r);
      }
    }
    if (!p.hold) p.arm[s] = m.arm * 0.95; // otherwise crowd.js hands it over, see Person.update there
    if (two) p.arm.L = p.arm.R = m.arm * 0.95;
    if (!m.arm && !m.want) m.act = null;
  }
  hand(m) {
    return m.p.armT[m.side];
  }

  // -- every frame, after the bodies have moved
  tick(dt, P, eye) {
    this.P = P;
    this.askT -= dt;
    const D = this.dir,
      aboard = this.list.filter((g) => g.all.some((m) => m.p));
    let best = 1e9;
    this.closest = null;
    for (const g of aboard) {
      g.d = 1e9;
      for (const m of g.all) if (m.p) g.d = Math.min(g.d, this.dist(m.p));
      if (g.d < best) {
        best = g.d;
        this.closest = g;
      }
    }
    const talking = aboard.filter((g) => g.scene && !g.scene.mime);
    for (const g of aboard) {
      this.watch(g);
      g.hush -= dt;
      g.laugh = (g.laugh || 0) - dt;
      this.flee(g, dt);
      const l = g.line;
      if (l) {
        l.t += dt;
        this.mouth(l, dt);
        if (l.m.src) this.level(g, l.m);
        if (l.t > l.dur || l.m.p?.gone) {
          this.shut(l.m);
          l.m.src = null;
          g.last = l.m;
          g.line = null;
          g.gap = R(0.5, 0.08);
        }
        continue;
      }
      if (D.over || g.hush > 0) continue;
      if (g.scene) {
        if ((g.gap -= dt) > 0) continue;
        const near = g.scene.mime && g.d < 4.5,
          n = !near && g.scene.lines[g.at++];
        if (n && n[0].p && !n[0].p.gone && !n[0].p.leaving && n[0].p.state === 'calm') this.speak(g, n);
        else if (!n && g.ask?.you) this.reply(g, dt, P);
        else if (!n) {
          const mime = g.scene.mime;
          if (!mime || Math.random() < 0.3) g.laugh = g.ask ? 0 : R(3.4, 2);
          this.cut(g);
          g.wait = mime ? R(near ? 1.5 : 9, 0.4) : R(38, 14);
        }
        continue;
      }
      if ((g.wait -= dt) > 0) continue;
      g.wait = R(3, 1);
      const who = this.here(g);
      if (who.length < 2) continue;
      const far = g.d > 7.5 || (talking.length > 1 && g.d > 4.5);
      if (far) this.begin(g, who, false);
      else if (talking.length < 2 && !D.hooks.announcing?.() && !(this.closest !== g && talking.includes(this.closest) && g.d < 4)) {
        this.begin(g, who, true);
        if (g.scene) talking.push(g);
      }
    }
    held(aboard, this.dir.scene, this);
  }
  reply(g, dt, P) {
    // they asked you. Looking at them is a yes, looking away is a New York no
    const a = g.ask,
      p = a.m.p,
      f = P.forward(),
      d = this.dist(p);
    a.t += dt;
    if (!a.told) this.dir.hooks.msg?.('Look at them to nod yes');
    a.told = true;
    if (((p.pos.x - P.p.x) * f.x + (p.pos.z - P.p.z) * f.z) / (d || 1) > 0.88) a.seen += dt;
    if (a.t < 3.2 && a.seen < 1.4) return;
    const k = a.seen >= 1.2 && d < 4 ? 'yes' : 'no';
    g.ask = null;
    g.scene.lines.push([a.m, a.y[k], '', '', `ty:${a.i}:${k}`]);
    g.at = 1;
  }
  mouth(l, dt) {
    const m = l.m,
      p = m.p,
      j = p?.bn.Bip01_MJaw;
    if (!j || this.dist(p) > 8) return;
    const e = l.wave ? l.wave[(l.t * 50) | 0] || 0 : l.t < l.dur - 0.2 ? Math.abs(Math.sin(l.t * 12) * Math.sin(l.t * 3.1)) * 0.7 : 0;
    l.env += (e - l.env) * (1 - Math.exp(-28 * dt));
    m.jaw ||= j.quaternion.clone();
    j.quaternion.copy(m.jaw);
    a1.setFromMatrixPosition(p.bn.Bip01_LEye.matrixWorld);
    a2.setFromMatrixPosition(p.bn.Bip01_REye.matrixWorld);
    a1.sub(a2).normalize();
    j.parent.updateWorldMatrix(true, false);
    worldTurn(j, q1.setFromAxisAngle(a1, l.env * (l.loud ? 0.36 : 0.21)));
  }
  shut(m) {
    if (!m.jaw || !m.p || m.p.gone) return;
    m.p.bn.Bip01_MJaw.quaternion.copy(m.jaw);
    m.p.bn.Bip01_MJaw.updateWorldMatrix(false, true);
  }
  // one of them is in trouble, or is the trouble
  watch(g) {
    const D = this.dir;
    for (const m of [...g.all]) {
      const p = m.p;
      if (!p) continue;
      if (p.leaving || p.boarding || p.state !== 'calm') {
        if (m.act || m.arm) {
          m.act = null;
          m.want = m.arm = 0;
          p.arm.L = p.arm.R = 0;
        }
        if (p.leaving && p.state === 'calm') p.leanS *= 0.9;
      }
      const was = m.state || 'calm';
      if (p.state === was) continue;
      m.state = p.state;
      if (was === 'calm') {
        this.cut(g);
        g.hush = 6;
        p.leanS = 0;
      }
      if (p.state === 'fight' && was !== 'approach' && was !== 'erratic') this.yell(g, 'hey', m);
      else if (p.state === 'erratic') this.yell(g, 'stop', m);
      else if (p.state === 'down') {
        this.yell(g, 'hey', m);
        this.tend(g, m);
      } else if (p.state === 'beaten') g.go = D.t + 1.6;
      else if (p.state === 'calm') this.regroup(g);
    }
    if (g.go && D.t > g.go) {
      // the hurt one is limping off, and nobody lets them go alone
      g.go = 0;
      const c = this.crowd;
      if (c.dwell && !c.shut)
        for (const m of this.here(g)) c.leave(m.p, c.openSide, this.car.doorZ.reduce((a, b) => (Math.abs(b - m.p.pos.z) < Math.abs(a - m.p.pos.z) ? b : a)));
    }
  }
  tend(g, m) {
    // the nearest friend goes to them
    const l = this.here(g).sort((a, b) => a.p.pos.distanceTo(m.p.pos) - b.p.pos.distanceTo(m.p.pos))[0];
    if (!l) return;
    const p = l.p,
      x = clamp(m.p.pos.x + (m.p.pos.x > 0 ? -0.55 : 0.55), -0.6, 0.6),
      z = m.p.pos.z;
    this.up(p);
    p.spot = { x, z, yaw: 0, pri: 9, hold: null, free: false }; // a place of their own, not one of the crowd's
    p.stand = { x, z, yaw: Math.atan2(m.p.pos.x - x, 0.001) };
    p.idle = 'm_crouch_idle';
    p.walk([{ x, z }], 1.6, 'm_walk_fast_01', () => p.play(p.idle));
  }
  up(p) {
    this.crowd.freeUp(p);
    if (p.seat) p.seat.free = true;
    p.seat = null;
    p.sit = false;
    p.slide = null;
    p.look = null;
  }
  regroup(g) {
    // they calmed down: everybody finds a place together again
    g.cool = 0;
    this.shift(g);
  }
  shift(g, away) {
    const l = this.here(g);
    if (l.length < 2 || !this.place(g, l[0].p.pos.z, away)) return false;
    for (const m of l) {
      const p = m.p,
        c = m.slot;
      m.slot = null;
      if (!c) continue;
      this.up(p);
      this.take(p, c);
      const e = p.seat ? this.dir.seatFront(p.seat) : p.stand,
        lane = (Math.sign(e.x) || 1) * 0.22;
      p.walk([{ x: p.pos.x * 0.45, z: p.pos.z }, { x: lane, z: e.z }, e], R(1.45, 1.25), 'm_walk_fast_01', () => this.dir.sitDown(p));
    }
    // anyone who was not free to come keeps no place
    for (const m of g.all) if (m.slot) (m.slot.o.free = true), (m.slot = null);
    return true;
  }
  flee(g, dt) {
    // too close for too long: one look between them and they all go, together
    const D = this.dir;
    if ((g.cool -= dt) > 0 || D.over) return;
    let t = null,
      d = 99;
    for (const q of D.people) {
      if (q.party?.g === g) continue;
      const hot = q.state === 'erratic' || q.state === 'fixated' || q.state === 'approach' || q.state === 'fight';
      if (!hot && q.state !== 'manic') continue;
      for (const m of g.all) {
        if (!m.p) continue;
        const e = q.pos.distanceTo(m.p.pos) + (hot ? 0 : 0.5);
        if (e < d) {
          d = e;
          t = q;
        }
      }
    }
    g.nerve = d < 2.6 ? g.nerve + dt : Math.max(0, g.nerve - dt * 0.4);
    const grit = (g.grit ||= R(2.6, 1.2));
    if (!t || g.nerve < grit * (t.state === 'manic' ? 3 : 1)) return;
    g.nerve = 0;
    g.cool = R(16, 9);
    const l = this.here(g);
    if (l.length < 2) return;
    const z = l.reduce((s, m) => s + m.p.pos.z, 0) / l.length;
    this.shift(g, { z: t.pos.z, s: Math.sign(z - t.pos.z) || 1 });
  }
}
const a1 = V(),
  a2 = V(),
  q1 = new THREE.Quaternion();
