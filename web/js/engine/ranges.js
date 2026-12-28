/* ---------- Engine: Ranges, Evaluator, Equity ---------- */
const RANKS = 'AKQJT98765432';
const TABLES = {
  2: ['SB', 'BB'],
  3: ['BTN', 'SB', 'BB'],
  4: ['CO', 'BTN', 'SB', 'BB'],
  5: ['HJ', 'CO', 'BTN', 'SB', 'BB'],
  6: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
  7: ['UTG', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
  8: ['UTG', 'UTG+1', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
  9: ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB']
};
let N = 6,
  POS = TABLES[6];
function setPlayers(n) {
  N = n;
  POS = TABLES[n];
}
const rv = ch => 12 - RANKS.indexOf(ch);
const rnd = n => (Math.random() * n) | 0;

function parseRange(str) {
  const a = new Float32Array(169);
  if (!str) return a;
  for (let tok of str.split(',')) {
    tok = tok.trim();
    if (!tok) continue;
    let w = 1;
    const ci = tok.indexOf(':');
    if (ci >= 0) {
      w = parseFloat(tok.slice(ci + 1));
      tok = tok.slice(0, ci);
    }
    const set = (hi, lo, t) => {
      const i = 12 - hi,
        j = 12 - lo;
      a[t === 'p' ? i * 13 + i : t === 's' ? i * 13 + j : j * 13 + i] = w;
    };
    if (tok.includes('-')) {
      const [x, y] = tok.split('-');
      if (x[0] === x[1]) {
        const lo = Math.min(rv(x[0]), rv(y[0])),
          hi = Math.max(rv(x[0]), rv(y[0]));
        for (let v = lo; v <= hi; v++) set(v, v, 'p');
      } else {
        const h = rv(x[0]),
          lo = Math.min(rv(x[1]), rv(y[1])),
          hi = Math.max(rv(x[1]), rv(y[1]));
        for (let v = lo; v <= hi; v++) set(h, v, x[2]);
      }
    } else {
      const plus = tok.endsWith('+');
      if (plus) tok = tok.slice(0, -1);
      if (tok[0] === tok[1]) {
        const v0 = rv(tok[0]);
        for (let v = v0; v <= (plus ? 12 : v0); v++) set(v, v, 'p');
      } else {
        const h = rv(tok[0]),
          l = rv(tok[1]);
        for (let v = l; v <= (plus ? h - 1 : l); v++) set(h, v, tok[2]);
      }
    }
  }
  return a;
}
function spot(r, c) {
  const R = parseRange(r),
    C = parseRange(c);
  for (let i = 0; i < 169; i++) if (R[i] + C[i] > 1) C[i] = 1 - R[i];
  return {r: R, c: C};
}
const ZERO = new Float32Array(169);

/* Preflop-Referenz-Charts (werkzeuge/charts/modell.js): RFI nach GTO-Vorbild je Anzahl Spieler dahinter, 3-Bets mit Value- und Bluff-Anteil,
   Calls über Equity × Realisierung, alle All-in-Knoten exakt über Fold Equity und Pot Odds mit Card Removal.
   Eröffner gegen jeden Spieler dahinter: Open, Call, 3-Bet, 4-Bet, 5-Bet-All-in. 6 bis 9 Spieler, 40/50/60/75/100 bb und tief 125/150/175/200 bb
   (gleiche Größen wie bei 100 bb; mehr Implied Odds für kleine Paare und Suited Connectors, siehe deepR). */
const PRE_D = [...new Set(Object.keys(PRE).map(k => +k.split('|')[1]))].sort(
  (a, b) => a - b
); /* Stack-Tiefen, für die es Charts gibt */
const _pre = new Map();
function preDec(s) {
  const a = new Float32Array(169);
  let k = 0;
  s.replace(/([A-U])(\d*)/g, (m, c, n) => {
    const v = (c.charCodeAt(0) - 65) / 20,
      r = n ? +n : 1;
    for (let x = 0; x < r && k < 169; x++) a[k++] = v;
    return '';
  });
  return a;
}
function preDepth() {
  const s = Math.max(40, Math.min(200, STACK));
  let b = PRE_D[0];
  for (const d of PRE_D) if (Math.abs(d - s) < Math.abs(b - s)) b = d;
  return b;
}
/* Größe des Open-Raise im Tab „Charts“ (Version 154): 0 = Standard (2,5 bb, unter 40 bb 2 bb). Nur mitOpen() setzt sie, für die Dauer eines Aufrufs;
   Drill, Spielen und Review rechnen immer mit dem Standard. Der Small Blind raist 0,5 bb mehr, 3-Bet und 4-Bet wachsen im selben Verhältnis. */
let OPENZ = 0;
const openStd = () => (STACK < 40 ? 2 : 2.5);
/* wählbare Größen beim aktuellen Stack */
const openWahl = () => (STACK < PF ? [] : STACK < 40 ? [2, 2.2, 2.5, 3] : [2, 2.2, 2.5, 3, 4]);
function mitOpen(s, f) {
  const o = OPENZ;
  OPENZ = s && s !== openStd() && openWahl().includes(s) ? s : 0;
  try {
    return f();
  } finally {
    OPENZ = o;
  }
}
/* Verhältnis zur Größe, für die die mitgelieferten 3-Bet- und 4-Bet-Größen gelten */
const openFaktor = o => (OPENZ && STACK >= 40 ? (o === N - 2 ? (OPENZ + 0.5) / 3 : OPENZ / 2.5) : 1);
/* Charts für andere Größen (PRE_OPEN): nur für 9 Spieler gerechnet, kleinere Tische sind die hinteren Positionen davon.
   Unter 40 bb braucht es nur die Open-Range, den Rest löst solveReshove. */
function preGetOpen(d) {
  const kurz = STACK < 40,
    key = [N, d, OPENZ, kurz].join('|');
  let o = _pre.get(key);
  if (!o) {
    const raw = kurz ? {f: PRE_OPEN.kurz[OPENZ]} : PRE_OPEN.tief[OPENZ][d],
      ab = 9 - N;
    o = {d, f: raw.f.slice(ab).map(preDec), p: {}, raw, ab};
    _pre.set(key, o);
  }
  return o;
}
function preGet() {
  const d = preDepth(),
    key = N + '|' + d;
  if (OPENZ) return preGetOpen(d);
  let o = _pre.get(key);
  if (!o) {
    const raw = PRE[key];
    o = {d, f: raw.f.map(preDec), p: {}, raw};
    _pre.set(key, o);
  }
  return o;
}
function prePair(o, k) {
  const P = preGet(),
    id = o + '-' + k;
  let x = P.p[id];
  if (x) return x;
  const a = P.raw.p[P.ab == null ? id : `${o + P.ab}-${k + P.ab}`].split(',').map(preDec),
    fb = (k >= N - 2 ? 23 : 18) * openFaktor(o);
  const j4 = fb >= 0.45 * P.d;
  /* Bindet die 4-Bet ohnehin den Stack, hat der Solver sie als All-in gerechnet: dann ist gegen die 4-Bet All-in die Hauptaktion und Call gleichwertig */
  x = {
    j4,
    open: {r: a[0], c: a[1]},
    v3: {r: a[2], c: a[3], aiEq: j4},
    v4: j4 ? {r: a[5], c: ZERO, callEq: true, contEq: true} : {r: a[4], c: a[5], contEq: true},
    v5: j4 ? {r: ZERO, c: ONE} : {r: ZERO, c: a[6]},
    jc: j4 ? a[5] : a[6]
  };
  for (const t of ['open', 'v3', 'v4', 'v5']) x[t].node = {t, o, k, d: P.d};
  P.p[id] = x;
  return x;
}
const rfi = p => preGet().f[Math.min(p, N - 2)];
const _rs = new Map();
function rfiSpot(p) {
  const r = rfi(p);
  if (!_rs.has(r)) _rs.set(r, {r, c: ZERO, node: {t: 'rfi', o: Math.min(p, N - 2), d: preDepth()}});
  return _rs.get(r);
}

/* Mischzone 15 bis 25 bb: Open-Raise oder All-in. Je kürzer der Stack, desto mehr Push-Hände gehen direkt All-in
   (bei 15 bb alle, bei 25 bb keine); die stärksten Hände (TT+, AK, AQs) raisen klein, um gegen All-ins Value zu bekommen. */
const PUSHMIX = 25;
const RV_TRAP = (() => {
  const x = new Uint8Array(169);
  for (let i = 0; i < 169; i++) {
    const a = (i / 13) | 0,
      b = i % 13;
    if ((a === b && a <= 4) || (a === 0 && b === 1) || (b === 0 && a === 1) || (a === 0 && b === 2)) x[i] = 1;
  }
  return x;
})();
const _mix = new Map();
function rfiMix(p) {
  if (STACK < PF || STACK >= PUSHMIX) return null;
  const key = [N, STACK, p, OPENZ].join('|');
  if (_mix.has(key)) return _mix.get(key);
  const ws = Math.max(0, Math.min(1, (PUSHMIX - STACK) / (PUSHMIX - PF))),
    push = solvePush(p).push.r,
    rs = rfiSpot(p).r;
  const r = new Float32Array(169),
    a = new Float32Array(169);
  for (let i = 0; i < 169; i++) {
    if (RV_TRAP[i]) {
      r[i] = Math.max(rs[i], push[i]);
      continue;
    }
    a[i] = push[i] >= 0.5 ? ws * push[i] : 0;
    r[i] = Math.min(rs[i], 1 - a[i]);
  }
  const o = {r, c: ZERO, a, node: rfiSpot(p).node};
  _mix.set(key, o);
  return o;
}
/* Gegen Open: hero antwortet auf die Eröffnung von opener */
function vsOpenSpot(hero, opener) {
  return prePair(opener, hero).open;
}
/* Gegen 3-Bet: hero hat eröffnet, v hat ge-3-bettet */
function vs3betSpot(hero, v) {
  return prePair(hero, v).v3;
}
/* Gegen 4-Bet: hero hat ge-3-bettet, v (Eröffner) 4-bettet; r = All-in, c = Call */
function vs4Spot(hero, v) {
  return prePair(v, hero).v4;
}
/* Eröffner gegen 5-Bet-All-in des 3-Bettors */
function vs5Spot(hero, v) {
  return prePair(hero, v).v5;
}
/* Wer callt ein All-in von rund 100 bb? Näherung: die Call-Range des Eröffners gegen einen 5-Bet-All-in */
const jamCall = (o, k) => prePair(o, k).jc;
/* Hat der Gegner mit seiner 4-Bet den Stack schon gebunden, callt er dein All-in immer */
const ONE = new Float32Array(169).fill(1);
const jamCall4 = (o, k) => {
  const x = prePair(o, k);
  return x.j4 ? ONE : x.v5.c;
};
let STACK = 100;
const PF = 15; /* darunter Push-or-Fold */
function setStack(x) {
  STACK = x;
}
const at = (x, f) => {
  const o = STACK;
  STACK = x;
  try {
    return f();
  } finally {
    STACK = o;
  }
};
/* Stack-Bereiche: ab 40 bb normale Charts, 15 bis 30 bb Raise mit All-in als 3-Bet, unter 15 bb Push-or-Fold */
const openSize = p => (STACK < PF ? STACK : (OPENZ || openStd()) + (p === N - 2 ? 0.5 : 0)),
  /* o = Eröffner, nur im Tab „Charts“ nötig */
  threeBetSize = (p, o) => (STACK < 40 ? STACK : (p >= N - 2 ? 10 : 7.5) * openFaktor(o));
/* Kleiner Raise unter 15 bb: neben dem All-in immer wählbar, solange danach noch mindestens so viel übrig ist wie der Raise selbst; 0 = nur All-in */
const kleinOpen = (p, e) => {
  const os = p === N - 2 ? 2.5 : 2;
  return e < PF && e >= 2 * os ? os : 0;
};
/* 3-Bet neben dem All-in bei 15 bis 39 bb: 3-fach, aus den Blinds 3,5-fach, höchstens der halbe Stack; 0 = wäre kein erlaubter Raise, also nur All-in */
const klein3 = (p, os, e) => {
  const z = Math.min(Math.round(os * (p >= N - 2 ? 3.5 : 3) * 2) / 2, Math.floor(e) / 2);
  return z >= 2 * os ? z : 0;
};
/* 5-Bet gegen eine 4-Bet auf fb (deine 3-Bet war tb): 2,2-fach, höchstens der halbe Stack; 0 = wäre kein erlaubter Raise, also nur All-in */
const klein5 = (tb, fb, e) => {
  const z = Math.min(Math.round(fb * 2.2), Math.floor(e) / 2);
  return z >= 2 * fb - tb ? z : 0;
};
/* knappe Hände: gemischt gespielt oder direkt an der Grenze der Range */
const _cl = new WeakMap();
function closeSet(sp) {
  let s = _cl.get(sp);
  if (s) return s;
  s = new Uint8Array(169);
  const dom = i => {
    const r = sp.r[i],
      c = sp.c[i],
      f = 1 - r - c;
    return r >= c && r >= f ? 0 : c >= f ? 1 : 2;
  };
  for (let i = 0; i < 169; i++) {
    const a = (i / 13) | 0,
      b = i % 13,
      r = sp.r[i],
      c = sp.c[i];
    if (Math.max(r, c, 1 - r - c) < 0.999) {
      s[i] = 1;
      continue;
    }
    const d = dom(i),
      nb =
        a === b
          ? [
              [a - 1, b - 1],
              [a + 1, b + 1]
            ]
          : [
              [a - 1, b],
              [a + 1, b],
              [a, b - 1],
              [a, b + 1]
            ];
    for (const [x, y] of nb)
      if (x >= 0 && x < 13 && y >= 0 && y < 13 && (a === b || (x !== y && x < y === a < b)) && dom(x * 13 + y) !== d) {
        s[i] = 1;
        break;
      }
  }
  _cl.set(sp, s);
  return s;
}
