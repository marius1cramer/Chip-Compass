/* Referenz-Charts mit GTO-Struktur.
   - RFI: von Hand nach Solver-Vorbild, je Anzahl Spieler dahinter (6- bis 9-max konsistent), Tiefenanpassung.
   - Gegen Open: Value-3-Bets (oben nach Equity gegen die weiterspielende Open-Range), Bluff-3-Bets aus
     Suited-Assen/-Königen/Connectors, Calls über Equity × Realisierung gegen den Preis.
   - Gegen 3-Bet: Value-4-Bets (Equity gegen den Value-Teil der 3-Bet), 4-Bet-Bluffs mit Ass-Blockern, Calls über Realisierung.
   - Alle All-in-Knoten (4-Bet-Jam, 5-Bet-Jam, Call gegen Jam) exakt: Fold Equity + Equity mit Card Removal, iteriert. */
const {readData, load} = require('../app.js');
const {repair} = require('./dominanz.js');
const {eqrMeas} = load(['eqrMeas']); /* gemessene Equity-Realisierung, wie in der App */
const EQ = Buffer.from(readData('equity-169'), 'base64');
const H = 169,
  HH = H * H;
function clsOf(a, c) {
  const ra = a >> 2,
    rc = c >> 2,
    s = (a & 3) === (c & 3);
  const x = 12 - Math.max(ra, rc),
    y = 12 - Math.min(ra, rc);
  return x === y ? x * 13 + x : s ? x * 13 + y : y * 13 + x;
}
const WM = new Float32Array(HH);
{
  const all = [];
  for (let a = 0; a < 52; a++) for (let c = a + 1; c < 52; c++) all.push([a, c, clsOf(a, c)]);
  for (let i = 0; i < H; i++) {
    const x = (i / 13) | 0,
      y = i % 13,
      r1 = 12 - x,
      r2 = 12 - y;
    let c1, c2;
    if (x === y) {
      c1 = r1 * 4;
      c2 = r1 * 4 + 1;
    } else if (x < y) {
      c1 = r1 * 4;
      c2 = r2 * 4;
    } else {
      c1 = r2 * 4;
      c2 = r1 * 4 + 1;
    }
    for (const [a, c, k] of all) if (a !== c1 && a !== c2 && c !== c1 && c !== c2) WM[i * H + k]++;
  }
}
const NC = i => {
  const a = (i / 13) | 0,
    b = i % 13;
  return a === b ? 6 : a < b ? 4 : 12;
};
const RK = 'AKQJT98765432',
  rv = ch => 12 - RK.indexOf(ch);
const nm = i => {
  const a = (i / 13) | 0,
    b = i % 13;
  return a === b ? RK[a] + RK[a] : a < b ? RK[a] + RK[b] + 's' : RK[b] + RK[a] + 'o';
};
/* Hand-Merkmale: hi/lo als Rangwert 12=A..0=2 */
const F = Array.from({length: H}, (_, i) => {
  const a = (i / 13) | 0,
    b = i % 13,
    pair = a === b,
    su = a < b,
    hi = 12 - Math.min(a, b),
    lo = 12 - Math.max(a, b);
  return {pair, su, off: !pair && !su, hi, lo, gap: hi - lo - 1};
});
function parseRange(str) {
  const a = new Float32Array(H);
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
const pct = r => r.reduce((s, v, i) => s + v * NC(i), 0) / 13.26;
const combos = r => r.reduce((s, v, i) => s + v * NC(i), 0);
/* Equity jeder Hand gegen Range r (mit Card Removal) */
function eqv(r) {
  const e = new Float32Array(H);
  for (let i = 0; i < H; i++) {
    let s = 0,
      w = 0;
    const b = i * H;
    for (let j = 0; j < H; j++) {
      const q = WM[b + j] * r[j];
      w += q;
      s += q * EQ[b + j];
    }
    e[i] = w > 0 ? s / w / 255 : 0.5;
  }
  return e;
}
/* Anteil der Kombos aus r, die bei Hand i auch in sub liegen (sub ⊂ r als Häufigkeit) */
function share(r, sub) {
  const e = new Float32Array(H);
  for (let i = 0; i < H; i++) {
    let s = 0,
      w = 0;
    const b = i * H;
    for (let j = 0; j < H; j++) {
      const q = WM[b + j] * r[j];
      w += q;
      s += q * sub[j];
    }
    e[i] = w > 0 ? s / w : 0;
  }
  return e;
}
const mul = (a, b) => a.map((v, i) => v * b[i]);
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const sm = (x, w) => cl(0.5 + x / w);

/* ---------- RFI (100 bb, 2,5 bb Open, SB 3 bb raise-or-fold) je Anzahl Spieler dahinter ---------- */
const RFI100 = {
  8: '66+,55:0.6,44:0.4,33:0.2,22:0.2,ATs+,A9s:0.3,A5s:0.7,A4s:0.4,A3s:0.2,KTs+,K9s:0.2,QTs+,JTs,T9s:0.4,98s:0.1,AJo+,ATo:0.2,KQo,KJo:0.1',
  7: '55+,44:0.5,33:0.3,22:0.2,A9s+,A8s:0.4,A5s,A4s:0.6,A3s:0.4,A2s:0.2,KTs+,K9s:0.4,QTs+,Q9s:0.1,JTs,J9s:0.2,T9s:0.8,98s:0.3,AJo+,ATo:0.5,KQo,KJo:0.4,QJo:0.1',
  6: '44+,33:0.6,22:0.4,A8s+,A7s:0.5,A6s:0.3,A5s,A4s,A3s:0.6,A2s:0.4,K9s+,K8s:0.2,Q9s+,J9s+,T9s,T8s:0.2,98s:0.8,87s:0.3,76s:0.1,ATo+,KJo+,KTo:0.2,QJo:0.4',
  5: '33+,22:0.6,A2s+,K8s+,K7s:0.4,K6s:0.2,Q9s+,Q8s:0.2,J9s+,T8s+,98s,87s:0.8,76s:0.5,65s:0.3,54s:0.1,ATo+,KJo+,KTo:0.4,QJo:0.8,QTo:0.2,JTo:0.1',
  4: '22+,A2s+,K5s+,K4s:0.3,Q8s+,Q7s:0.2,J8s+,T8s+,97s+,87s,86s:0.5,76s,75s:0.3,65s,54s:0.6,A9o+,A8o:0.2,A5o:0.2,KTo+,K9o:0.1,QJo,QTo:0.6,JTo:0.5',
  3: '22+,A2s+,K3s+,K2s:0.6,Q6s+,Q5s:0.5,J7s+,T7s+,97s+,86s+,75s+,64s:0.5,65s,54s,53s:0.3,A9o+,A8o:0.7,A5o:0.6,A7o:0.2,KTo+,K9o:0.4,QTo+,Q9o:0.2,JTo,J9o:0.2,T9o:0.3',
  2: '22+,A2s+,K2s+,Q2s+,J4s+,J3s:0.5,J2s:0.3,T6s+,T5s:0.5,T4s:0.2,96s+,95s:0.3,85s+,84s:0.3,74s+,63s+,64s,53s+,43s,42s:0.1,A2o+,K8o+,K7o:0.5,K6o:0.3,K5o:0.1,Q9o+,Q8o:0.3,J9o+,J8o:0.3,T8o+,98o,97o:0.2,87o:0.2',
  1: '22+,A2s+,K2s+,Q3s+,Q2s:0.6,J5s+,J4s:0.5,T6s+,T5s:0.3,96s+,95s:0.3,85s+,84s:0.2,74s+,64s+,63s:0.3,53s+,43s,A2o+,K8o+,K7o:0.5,K6o:0.2,Q9o+,Q8o:0.4,J9o+,J8o:0.3,T8o+,98o,97o:0.1,87o:0.2'
};
const RFI_T = {8: 11, 7: 12.5, 6: 14.5, 5: 17.8, 4: 21.5, 3: 27.5, 2: 44, 1: 45};
/* Spekulative Hände (kleine Paare, Suited Connectors ohne Ass) verlieren mit kürzerem Stack an Wert, Offsuit-Broadways gewinnen */
let _rsc = null;
function rfiScore() {
  if (_rsc) return _rsc;
  const e = eqv(new Float32Array(H).fill(1));
  _rsc = e.map((v, i) => v * Rheur(i, 'ip', 10));
  return _rsc;
} /* Faustformel: die Messtabellen gelten für Caller, nicht für den Eröffner */
/* Range auf Zielbreite trimmen: schwächste Hände (Equity × Realisierung) zuerst */
function trim(r, target) {
  const sc = rfiScore(),
    idx = [...Array(H).keys()].filter(i => r[i] > 0).sort((a, b) => sc[a] - sc[b]);
  let ex = (pct(r) - target) * 13.26;
  for (const i of idx) {
    if (ex <= 0) break;
    const c = NC(i) * r[i];
    if (c <= ex) {
      ex -= c;
      r[i] = 0;
    } else {
      r[i] -= ex / NC(i);
      ex = 0;
    }
  }
  return r;
}
/* Andere Größe des Open-Raise (Version 154): faktor = Breite im Verhältnis zur Breite bei 2,5 bb, ausgerechnet mit dem Preflop-Rechner
   (breiten.json). Dazu kommen zuerst Hände, die eine Position später öffnet, weg fallen zuerst Hände, die eine Position früher nicht öffnet;
   innerhalb davon entscheidet wert[Hand], der EV des Open-Raise im Preflop-Rechner. So bleiben die Ranges bei 2,5 bb unverändert und die Reihenfolge der Hände passt. */
function aufBreite(r, behind, S, faktor, sc) {
  const ziel = Math.min(100, pct(r) * faktor),
    mehr = faktor > 1,
    stufen = [];
  if (behind > 1) for (let b = behind + (mehr ? -1 : 1); mehr ? b >= 2 : b <= 8; b += mehr ? -1 : 1) stufen.push(rfiAt(b, S));
  stufen.push(new Float32Array(H).fill(mehr ? 1 : 0));
  let offen = Math.abs(ziel - pct(r)) * 13.26;
  for (const g of stufen) {
    const idx = [...Array(H).keys()].filter(i => (mehr ? g[i] > r[i] : g[i] < r[i])).sort((a, b) => (mehr ? sc[b] - sc[a] : sc[a] - sc[b]));
    for (const i of idx) {
      if (offen <= 1e-6) return r;
      const d = Math.min(Math.abs(g[i] - r[i]), offen / NC(i));
      r[i] += mehr ? d : -d;
      offen -= d * NC(i);
    }
  }
  return r;
}
function rfiAt(behind, S) {
  const b = Math.min(8, behind),
    r = trim(parseRange(RFI100[b]), RFI_T[b]);
  const t = (100 - S) / 60;
  if (S > 100) {
    const u = cl(
      (S - 100) / 100
    ); /* tiefer: Spekulative Hände öfter, Offsuit-Broadways und schwache Offsuit-Asse seltener (nur gemischte Hände) */
    for (let i = 0; i < H; i++) {
      const f = F[i];
      if (!(r[i] > 0 && r[i] < 1)) continue;
      if ((f.pair && f.hi <= 6) || (f.su && f.hi <= 11 && f.gap <= 1)) r[i] = cl(r[i] + 0.3 * u);
      else if (f.off && (f.lo >= 8 || f.hi === 12)) r[i] = cl(r[i] - 0.3 * u);
    }
    return r;
  }
  if (t <= 0) return r;
  for (let i = 0; i < H; i++) {
    const f = F[i];
    const spec = (f.pair && f.hi <= 5) || (f.su && f.hi <= 10 && f.hi !== 12 && f.lo <= 7);
    if (spec && behind >= 3) r[i] *= 1 - 0.4 * t * (behind >= 5 ? 1 : 0.6);
    if (f.off && f.lo >= 8 && r[i] > 0 && r[i] < 1) r[i] = cl(r[i] + 0.3 * t);
    if (f.off && f.hi === 12 && f.lo >= 7 && r[i] > 0 && r[i] < 1) r[i] = cl(r[i] + 0.3 * t);
  }
  return r;
}

/* ---------- Realisierung (Anteil der Equity, die eine Hand postflop einfährt) ---------- */
/* role: 'ip' | 'oop' | 'sb' (SB als Caller, OOP gegen zwei Spieler); spr: Stack-zu-Pot nach dem Call */
/* Messwerte je Handklasse sind verrauscht (wenige Flops, Range-Kontext): nur begrenzt beimischen, damit die Reihenfolge der Hände stabil bleibt */
const EQR_MIX = +(process.env.EQR_MIX ?? 0.7),
  EQR_DEV = +(process.env.EQR_DEV ?? 0.12);
function R(i, role, spr, p3) {
  const h = Rheur(i, role, spr, p3),
    m = eqrMeas(i, role, spr, p3),
    dp = deepR(i, spr, p3);
  if (!m || !EQR_MIX) return h + dp;
  if ((p3 === 'c' || p3 === 'a') && spr < 4.5)
    return (
      (m[1] * cl(m[0], 0.3, 1.35) + 3 * h) / (m[1] + 3) + dp
    ); /* 4-Bet-Pots (Caller/4-Bettor): Solver-Messung zählt voll wie in der App */
  const K = 60,
    w = m[1] / (m[1] + K);
  return h + EQR_MIX * w * cl(m[0] - h, -EQR_DEV, EQR_DEV) + dp;
}
/* Tiefe Stacks (über 100 bb): mehr Implied Odds für kleine Paare und Suited Connectors, Offsuit-Hände ohne Verbindung
   werden öfter dominiert (Reverse Implied Odds). Greift erst über dem SPR, den es bei 100 bb gibt
   (Single-Raised-Pot bis ~18, 3-Bet-Pot bis ~6), die Charts bis 100 bb bleiben unverändert. */
function deepR(i, spr, p3) {
  const f = F[i],
    d = p3 ? cl((Math.min(spr, 12) - 6) / 6) : cl((Math.min(spr, 40) - 18) / 22);
  if (d <= 0) return 0;
  let x = 0;
  if (f.pair) {
    if (f.hi <= 6) x = 0.06;
    else if (f.hi <= 8) x = 0.03;
  } else if (f.su) {
    if (f.hi <= 11 && f.gap <= 1) x = 0.05;
    else if (f.hi <= 11 && f.gap === 2) x = 0.025;
    else if (f.hi === 12) x = 0.015;
  } else x = f.hi >= 10 ? -0.05 : -0.03;
  return x * d;
}
function Rheur(i, role, spr, p3 = 0) {
  const f = F[i];
  let r = role === 'ip' ? 0.98 : role === 'sb' ? 0.74 : 0.8;
  /* 3-Bet-Pots und größer: schwache Kicker werden dominiert, Gapper ohne Kicker spielen schlecht */
  if (p3 && !f.pair) {
    if (f.lo <= 7 && f.gap >= 2) r -= 0.08;
    else if (f.lo <= 7) r -= 0.03;
    if (f.off) r -= 0.03;
  } /* schwacher Kicker = 9 und kleiner */
  if (f.pair)
    r +=
      (role === 'ip' ? 0.02 : 0.04) +
      (f.hi <= 6 ? 0.012 * Math.min(spr, 13) - 0.06 : 0); /* kleine Paare: Set-Implied-Odds bei tiefem SPR */
  else {
    if (f.su) r += 0.07;
    if (f.off) r -= 0.03;
    if (!f.pair) {
      r += f.gap === 0 ? 0.04 : f.gap === 1 ? 0.02 : f.gap === 2 ? 0 : -0.04;
      if (f.off && f.gap >= 2) r -= 0.05;
      if (f.off && f.hi <= 9) r -= 0.05;
      if (f.hi >= 11) r += 0.02;
      if (f.su && f.hi === 12) r += 0.02;
    }
  }
  const k = p3
    ? cl(0.55 + (0.45 * Math.min(Math.max(spr, 4.5), 13)) / 13, 0.55, 1) * Math.min(1, spr / 0.85)
    : cl(0.75 + (0.25 * Math.min(spr, 13)) / 13, 0.75, 1);
  return 1 - (1 - r) * k;
} /* 4-Bet-Pots: Abschlag bleibt (gemessen), erst unter SPR 0,85 Richtung 1 */

/* Bluff-Reihenfolgen */
const BL3 = [
  'A5s',
  'A4s',
  'A3s',
  'A2s',
  'K9s',
  'K8s',
  'K7s',
  'Q9s',
  'J9s',
  '98s',
  '87s',
  '76s',
  '65s',
  '54s',
  'K6s',
  'K5s',
  'T8s',
  'Q8s',
  'J8s',
  '97s',
  '86s',
  'A9s',
  'A8s',
  'A7s',
  'A6s',
  'K4s',
  'Q7s',
  'T7s',
  '75s',
  '64s',
  'KTo',
  'QJo',
  'A5o',
  'A9o',
  'A8o',
  'K3s',
  'Q6s',
  'K2s',
  'J7s',
  '53s',
  'A4o',
  'A7o',
  'KJo',
  'QTo',
  'JTo'
].map(s => parseRange(s).findIndex(v => v > 0));
const BL4 = [
  'A5s',
  'A4s',
  'A3s',
  'A2s',
  'KJs',
  'KTs',
  'A9s',
  'A8s',
  'A7s',
  'A6s',
  'K9s',
  'QJs',
  'AJo',
  'KQo',
  'ATo',
  'K8s',
  'K7s',
  'K6s',
  'K5s',
  'QTs',
  'JTs',
  'T9s',
  '98s',
  '87s',
  '76s',
  '65s',
  'Q9s',
  'J9s',
  'KJo',
  'QJo'
].map(s =>
  parseRange(s).findIndex(v => v > 0)
); /* ab K8s: weitere Kandidaten, falls das Gleichgewicht mehr Bluffs verlangt (Version 109) */

/* Top-Auswahl nach Score mit weichem Rand: füllt bis 'target' Kombos (gewichtet mit avail) */
function topBy(score, avail, target, soft = 0.25) {
  const idx = [...Array(H).keys()].filter(i => avail[i] > 0).sort((a, b) => score[b] - score[a]);
  const out = new Float32Array(H);
  let cum = 0;
  const lo = target * (1 - soft),
    hi = target * (1 + soft);
  for (const i of idx) {
    const c = NC(i) * avail[i];
    const mid = cum + c / 2;
    const f = mid <= lo ? 1 : mid >= hi ? 0 : (hi - mid) / (hi - lo);
    out[i] = f;
    cum += c;
    if (cum > hi) break;
  }
  return out;
}

function build(N, S, opt = {}) {
  const T = Object.assign(
    {
      a3: 0.2,
      a3sb: 0.19,
      a3bb: 0.18,
      aN: 0.15,
      b3: [0.4, 0.8],
      sq: 0.022,
      sbm: 0.05,
      v4: 0.53,
      b4: [0.3, 0.5],
      m3oop: 0.05,
      m3ip: 0.015,
      m4oop: 0.04,
      m4ip: 0.02,
      mdf: 0.05,
      v4f: 0.42,
      tau: 0.1,
      it: 200,
      evtol: 0.3,
      evIt: 8,
      evW: 0.25,
      evCap: 0.3,
      evMerge: 2.2,
      blFloor: 0.5,
      bmMax: 2,
      tau4: 0.2
    },
    opt
  );
  const posted = q => (q === N - 2 ? 0.5 : q === N - 1 ? 1 : 0);
  /* opt.open: Größe des Open-Raise (SB 0,5 bb mehr), 3-Bet und 4-Bet wachsen im selben Verhältnis; opt.breite[p], opt.wert[p]: siehe aufBreite */
  const osz = p => (opt.open || 2.5) + (p === N - 2 ? 0.5 : 0),
    tsz = (o, k) => ((k >= N - 2 ? 10 : 7.5) * osz(o)) / (o === N - 2 ? 3 : 2.5);
  const rf = [];
  for (let p = 0; p < N - 1; p++) {
    const r = rfiAt(N - 1 - p, S);
    rf.push(opt.breite ? aufBreite(r, N - 1 - p, S, opt.breite[p], opt.wert[p]) : r);
  }
  /* Plausibilität: spätere Position öffnet jede Hand mindestens so oft wie eine frühere (ohne SB), dominierte Hände nie öfter */
  for (let p = 0; p < N - 1; p++) {
    if (p > 0 && p < N - 2) for (let i = 0; i < H; i++) rf[p][i] = Math.max(rf[p][i], rf[p - 1][i]);
    repair([rf[p]]);
  }
  const res = {rfi: rf, pair: {}};
  if (opt.nurRfi) return res;
  for (let o = 0; o < N - 1; o++)
    for (let k = o + 1; k < N; k++) {
      const W = rf[o],
        os = osz(o),
        D = 1.5 - posted(o) - posted(k),
        kIP = k <= N - 3 || (o === N - 2 && k === N - 1);
      const tb = Math.min(S, tsz(o, k));
      let fb = Math.min(S, tb * (k >= N - 2 ? 2.3 : 2.4));
      const j4 = fb >= 0.45 * S;
      if (j4) fb = S;
      const role = kIP ? 'ip' : k === N - 2 ? 'sb' : 'oop',
        behind = N - 1 - k,
        Wp = pct(W) / 100;
      /* --- Antwort auf das Open --- */
      const eqW = eqv(W);
      /* weiterspielender Teil der Open-Range gegen 3-Bet ≈ obere 50 % nach Equity */
      const Wc = topBy(eqW, W, combos(W) * 0.5, 0.2);
      for (let i = 0; i < H; i++) Wc[i] *= W[i];
      const eqWc = eqv(Wc);
      const a3 =
        (k === N - 1 ? T.a3bb : k === N - 2 ? T.a3sb : T.a3) +
        T.aN * Math.max(0, 0.44 - Wp); /* gegen enge Opens relativ mehr Value */
      const one = new Float32Array(H).fill(1);
      const vS = eqWc.map(
        (e, i) => e + (F[i].su ? 0.015 : F[i].off ? -0.012 : 0) - (F[i].pair && F[i].hi <= 7 ? 0.04 : 0)
      );
      const val = topBy(vS, one, a3 * Wp * 1326, 0.2);
      const spr1 = (S - os) / (2 * os + D),
        cost = os - posted(k),
        need = cost / (2 * os + D) + (k === N - 1 ? 0 : T.sq * behind) + (k === N - 2 ? T.sbm : 0);
      const callScore = eqW.map((e, i) => e * R(i, role, spr1) - need);
      let call = callScore.map(x => sm(x, 0.03));
      /* Bluffs: Anteil je nach Breite der Open-Range */
      const beta = cl(T.b3[0] + ((T.b3[1] - T.b3[0]) * (Wp - 0.1)) / 0.35, T.b3[0], T.b3[1]);
      let need3 = beta * combos(val);
      const r3 = Float32Array.from(val);
      const isBl = new Float32Array(H);
      for (const i of BL3) {
        if (need3 <= 0) break;
        if (r3[i] >= 0.95) continue;
        const free = 1 - r3[i];
        let f = free;
        f = free * (call[i] > 0.5 ? 0.5 : 0.8); /* Bluffs gemischt, gute Calls nur zur Hälfte */
        const c = NC(i) * f;
        if (c > need3) f *= need3 / c;
        r3[i] += f;
        isBl[i] = f;
        need3 -= NC(i) * f;
      }
      const c3 = new Float32Array(H);
      for (let i = 0; i < H; i++) c3[i] = cl(Math.min(call[i], 1 - r3[i]));
      /* --- Eröffner gegen 3-Bet (und alles danach) für gegebene 3-Bet-Range; excl4: ausgeschlossene 4-Bet-Bluffs --- */
      const down = (r3, isBl, excl4, bm = 1, ord = BL4) => {
        const R3 = r3,
          eqR3 = eqv(R3);
        const vpart = new Float32Array(H);
        for (let i = 0; i < H; i++) vpart[i] = Math.max(0, R3[i] - isBl[i]);
        const eqV = eqv(vpart);
        const spr3 = (S - tb) / (2 * tb + D),
          need3c = (tb - os) / (2 * tb + D);
        const oRole = kIP ? 'oop' : 'ip';
        const base3 = eqR3.map((e, i) => e * R(i, oRole, spr3, 1) - need3c - (oRole === 'oop' ? T.m3oop : T.m3ip));
        let callO = base3.map(x => sm(x, 0.03));
        /* Minimum Defense: Eröffner foldet nicht so viel, dass jeder 3-Bet-Bluff automatisch Gewinn macht */
        const pot0 = os + 1.5 - posted(o),
          rz = tb - posted(k),
          mdf = pot0 / (pot0 + rz) + T.mdf;
        const contOf = d => {
          let c = 0;
          for (let i = 0; i < H; i++)
            if (W[i]) c += W[i] * NC(i) * Math.max(sm(base3[i] + d, 0.03), eqV[i] > 0.55 ? 1 : 0);
          return c / combos(W);
        };
        if (contOf(0) < mdf) {
          let lo = 0,
            hi = 0.3;
          for (let q = 0; q < 30; q++) {
            const m = (lo + hi) / 2;
            if (contOf(m) < mdf) lo = m;
            else hi = m;
          }
          callO = base3.map(x => sm(x + hi, 0.03));
        }
        let valO = null;
        let v3r = new Float32Array(H),
          v3c = new Float32Array(H),
          v4r = new Float32Array(H),
          v4c = new Float32Array(H),
          v5c = new Float32Array(H);
        const potJ = 2 * S + D;
        if (j4) {
          /* 4-Bet = All-in. Iteration: Eröffner wählt Fold/Call/Jam nach EV, 3-Bettor callt nach Pot Odds */
          let J = Float32Array.from(W.map((w, i) => (eqV[i] > 0.5 ? 1 : 0))),
            C = new Float32Array(H).fill(0.5);
          const aJ = new Float64Array(H),
            aC = new Float64Array(H),
            aK = new Float64Array(H);
          let wsum = 0;
          for (let it = 1; it <= T.it; it++) {
            const fold = share(R3, C).map(x => 1 - x); /* Anteil der 3-Bet-Kombos, die gegen den Jam folden */
            const eqC = eqv(mul(R3, C));
            const st = new Float32Array(H),
              sc = new Float32Array(H);
            for (let i = 0; i < H; i++) {
              if (!W[i]) continue;
              const evJ = fold[i] * (tb + os + D) + (1 - fold[i]) * (eqC[i] * potJ - (S - os));
              const evC =
                (eqR3[i] * R(i, oRole, spr3, 1) - (oRole === 'oop' ? T.m3oop : T.m3ip)) * (2 * tb + D) - (tb - os);
              const m = Math.max(0, evJ, evC),
                eF = Math.exp((0 - m) / T.tau),
                eJ = Math.exp((evJ - m) / T.tau),
                eC = Math.exp((evC - m) / T.tau),
                z = eF + eJ + eC;
              st[i] = eJ / z;
              sc[i] = eC / z;
            }
            const w = it * it;
            wsum += w;
            for (let i = 0; i < H; i++) {
              aJ[i] += w * st[i];
              aC[i] += w * sc[i];
            }
            J = Float32Array.from(aJ, v => v / wsum);
            const eqJ = eqv(mul(W, J)),
              needK = (S - tb) / potJ,
              ck = eqJ.map((e, i) =>
                Math.max(sm(e - needK, 0.02), e > needK - 0.035 && val[i] > 0.3 ? 1 : 0)
              ); /* Value-3-Bets callen knappe Jams */
            for (let i = 0; i < H; i++) aK[i] += w * ck[i];
            C = Float32Array.from(aK, v => v / wsum);
          }
          v3r = J;
          v3c = Float32Array.from(aC, v => v / wsum);
          v4c = C;
          repair([v3r, v3c], W);
          repair([v4c], R3);
        } else {
          /* 4-Bet (nicht All-in): Value nach Equity gegen den Value-Teil der 3-Bet, Bluffs mit Blockern */
          const v4s = eqV.map((e, i) => (W[i] ? e : 0));
          /* Value-4-Bets: obere Hände nach Equity gegen den Value-Teil der 3-Bet, ca. 42 % von dessen Kombos */
          const vt = topBy(v4s, W, T.v4f * combos(vpart), 0.25);
          valO = vt.map((v, i) => v * sm(v4s[i] - 0.42, 0.06));
          for (let i = 0; i < H; i++) {
            v3r[i] = W[i] ? valO[i] : 0;
          }
          const beta4 = cl(T.b4[0] + ((T.b4[1] - T.b4[0]) * (pct(R3) / 100 - 0.04)) / 0.12, T.b4[0], T.b4[1]);
          let needB =
            bm * beta4 * combos(mul(v3r, W)); /* bm: Anpassung, bis 4-Bet-Bluffs etwa EV 0 haben (Version 109) */
          for (const i of ord) {
            if (needB <= 0) break;
            if (!W[i] || v3r[i] >= 0.95 || excl4.has(i)) continue;
            const free = 1 - v3r[i];
            let f = free * (callO[i] > 0.6 ? 0.6 : 1);
            const c = NC(i) * f * W[i];
            if (c > needB) f *= needB / c;
            v3r[i] += f;
            needB -= NC(i) * f * W[i];
          }
          for (let i = 0; i < H; i++) v3c[i] = W[i] ? Math.min(callO[i], 1 - v3r[i]) : 0;
          repair([v3r, v3c], W);
          /* 3-Bettor gegen 4-Bet: Fold/Call/5-Bet-Jam nach EV; Eröffner gegen Jam nach Pot Odds; iteriert */
          const F4 = mul(W, v3r),
            eqF4 = eqv(F4),
            spr4 = (S - fb) / (2 * fb + D);
          const kRole4 = kIP ? 'ip' : 'oop';
          let C5 = new Float32Array(H).fill(0.5);
          const aJ = new Float64Array(H),
            aC = new Float64Array(H),
            a5 = new Float64Array(H);
          let wsum = 0;
          for (let it = 1; it <= T.it; it++) {
            const fold = share(F4, C5).map(x => 1 - x),
              eqC5 = eqv(mul(F4, C5));
            const sj = new Float32Array(H),
              sc = new Float32Array(H);
            for (let i = 0; i < H; i++) {
              if (!R3[i]) continue;
              const evJ = fold[i] * (fb + tb + D) + (1 - fold[i]) * (eqC5[i] * potJ - (S - tb));
              const evC =
                (eqF4[i] * R(i, kRole4, spr4, 'c') - (kRole4 === 'oop' ? T.m4oop : T.m4ip)) * (2 * fb + D) - (fb - tb);
              const m = Math.max(0, evJ, evC),
                eF = Math.exp(-m / T.tau4),
                eJ = Math.exp((evJ - m) / T.tau4),
                eC = Math.exp((evC - m) / T.tau4),
                z = eF + eJ + eC; /* tau4: knappe Hände gemischt statt Kippen zwischen Nachbarn */
              sj[i] = eJ / z;
              sc[i] = eC / z;
            }
            const w = it * it;
            wsum += w;
            for (let i = 0; i < H; i++) {
              aJ[i] += w * sj[i];
              aC[i] += w * sc[i];
            }
            const Jr = mul(
                R3,
                Float32Array.from(aJ, v => v / wsum)
              ),
              eqJ = eqv(Jr),
              needO = (S - fb) / potJ,
              c5 = eqJ.map((e, i) =>
                Math.max(sm(e - needO, 0.02), S <= 100 ? valO[i] : valO[i] > 0.5 ? sm(e - needO + 0.05, 0.02) : 0)
              ); /* tief: nur starke Value-4-Bets callen knappe All-ins */
            for (let i = 0; i < H; i++) a5[i] += w * c5[i];
            C5 = Float32Array.from(a5, v => v / wsum);
          }
          v4r = Float32Array.from(aJ, v => v / wsum);
          v4c = Float32Array.from(aC, v => v / wsum);
          v5c = C5;
          for (let i = 0; i < H; i++) {
            if (!R3[i]) {
              v4r[i] = 0;
              v4c[i] = 0;
            }
            if (!F4[i]) v5c[i] = 0;
          }
          if (S > 100)
            repair([v5c], F4); /* tief liegen viele Hände knapp an der Grenze: Dominanz (KK ≥ JJ) erzwingen */
          repair([v4r, v4c], R3);
        }
        for (let i = 0; i < H; i++)
          if (!W[i]) {
            v3r[i] = 0;
            v3c[i] = 0;
          }
        if (j4) for (let i = 0; i < H; i++) if (!R3[i]) v4c[i] = 0;
        return {v3r, v3c, v4r, v4c, v5c, valO, R3, eqR3};
      };

      /* --- EV-Prüfung: Bluffs, die nach EV schlechter sind als Call oder Fold, fliegen raus (Charts selbstkonsistent) --- */
      const spr3 = (S - tb) / (2 * tb + D),
        spr4 = (S - fb) / (2 * fb + D),
        r3role = kIP ? 'ip' : 'oop',
        ro = kIP ? 'oop' : 'ip',
        m4k = r3role === 'oop' ? T.m4oop : T.m4ip;
      const needM = (k === N - 1 ? 0 : T.sq * behind) + (k === N - 2 ? T.sbm : 0);
      const ev4 = d => {
        /* Eröffner: EV 4-Bet minus bestes aus Call/Fold */
        const {R3, eqR3} = d,
          sJ = share(R3, d.v4r),
          sC = share(R3, d.v4c),
          eC = eqv(mul(R3, d.v4c)),
          eJ = eqv(mul(R3, d.v4r)),
          m3 = ro === 'oop' ? T.m3oop : T.m3ip;
        return Float32Array.from({length: H}, (_, i) => {
          const r =
            (1 - sJ[i] - sC[i]) * (tb + D) +
            sC[i] * (eC[i] * R(i, ro, spr4, 'a') * (2 * fb + D) - fb) +
            sJ[i] * Math.max(-fb, eJ[i] * potJ0 - S);
          const c = (eqR3[i] * R(i, ro, spr3, 1) - m3) * (2 * tb + D) - tb;
          return r - Math.max(-os, c);
        });
      };
      const ev3k = d => {
        /* 3-Bettor: EV 3-Bet minus bestes aus Call/Fold */
        const s4 = share(W, d.v3r),
          sC = share(W, d.v3c),
          eC = eqv(mul(W, d.v3c)),
          F4 = mul(W, d.v3r),
          eF = eqv(F4);
        const s5 = j4 ? null : share(F4, d.v5c),
          e5 = j4 ? null : eqv(mul(F4, d.v5c));
        return Float32Array.from({length: H}, (_, i) => {
          const cont = j4
            ? Math.max(-tb, eF[i] * potJ0 - S)
            : Math.max(
                -tb,
                (eF[i] * R(i, r3role, spr4, 'c') - m4k) * (2 * fb + D) - fb,
                (1 - s5[i]) * (fb + D) + s5[i] * (e5[i] * potJ0 - S)
              );
          const r =
            (1 - s4[i] - sC[i]) * (os + D) + sC[i] * (eC[i] * R(i, r3role, spr3, 1) * (2 * tb + D) - tb) + s4[i] * cont;
          const c = (eqW[i] * R(i, role, spr1) - needM) * (2 * os + D) - os;
          return r - Math.max(-posted(k), c);
        });
      };
      const potJ0 = 2 * S + D,
        TOL = T.evtol;
      /* 4-Bet-Bluffs ins Gleichgewicht: bringen sie im Schnitt mehr als TOL (der 3-Bettor foldet zu oft), kommen Bluffs dazu,
       verlieren sie mehr als TOL, fallen welche weg; der 3-Bettor antwortet jedes Mal neu (Version 109) */
      let BM = 1;
      const solveDown = (r3, isBl) => {
        let excl = new Set(),
          d = down(r3, isBl, excl, BM),
          ord = BL4;
        if (!j4) {
          {
            const g0 = ev4(d);
            ord = BL4.slice().sort((a, b) => g0[b] - g0[a]);
            d = down(r3, isBl, excl, BM, ord);
          } /* Bluffs mit dem besten EV zuerst */
          /* Bisektion auf BM: Mittel-EV der Bluffs gegen 0 (die Antwort des 3-Bettors ist steil, einfache Schritte pendeln) */
          const avgOf = d => {
            const g = ev4(d);
            let sw = 0,
              sn = 0;
            for (const i of BL4)
              if (W[i] && d.v3r[i] > 0.01 && !(d.valO && d.valO[i] > 0.5)) {
                const c = W[i] * NC(i) * d.v3r[i];
                sw += c * g[i];
                sn += c;
              }
            return sn > 0 ? sw / sn : 0;
          };
          let lo = 0.5,
            hi = T.bmMax,
            a = avgOf(d),
            bB = BM,
            bD = d,
            bA = Math.abs(a);
          for (let q = 0; q < 7 && Math.abs(a) > TOL / 2; q++) {
            if (a > 0) {
              lo = BM;
              if (BM >= T.bmMax) break;
            } else {
              hi = BM;
              if (BM <= 0.5) break;
            }
            BM = (lo + hi) / 2;
            d = down(r3, isBl, excl, BM, ord);
            a = avgOf(d);
            if (Math.abs(a) < bA) {
              bA = Math.abs(a);
              bB = BM;
              bD = d;
            }
          }
          BM = bB;
          d = bD;
          const g = ev4(d);
          let ch = false;
          for (const i of BL4)
            if (W[i] && d.v3r[i] > 0.01 && !(d.valO && d.valO[i] > 0.5) && g[i] < -TOL) {
              excl.add(i);
              ch = true;
            }
          if (ch) d = down(r3, isBl, excl, BM, ord);
        }
        return d;
      };
      /* Begrenzte EV-Anpassung (gedämpft): Value- und Call-Hände dürfen Richtung 3-Bet wandern, wenn der 3-Bet nach EV besser ist
       als Call/Fold; Bluffs werden nur weniger; die 3-Bet-Range wächst höchstens um T.evCap gegenüber den Regel-Ranges. */
      const bl0 = Float32Array.from(isBl),
        cap = combos(r3) * (1 + T.evCap);
      const strong = topBy(vS, one, T.evMerge * a3 * Wp * 1326, 0.15),
        elig = Float32Array.from({length: H}, (_, i) =>
          val[i] > 0.05 || (call[i] > 0.5 && strong[i] > 0.5) ? 1 : 0
        ); /* nur starke Calls dürfen zum 3-Bet werden */
      let dd = solveDown(r3, isBl);
      for (let it = 0; it < T.evIt; it++) {
        const g = ev3k(dd),
          al = 0.5 / (1 + 0.4 * it),
          nr = Float32Array.from(r3);
        for (let i = 0; i < H; i++) {
          if (bl0[i] > 0 && !elig[i]) {
            nr[i] = Math.min(
              r3[i],
              (1 - al) * r3[i] + al * (r3[i] - bl0[i] + bl0[i] * Math.max(T.blFloor, cl((g[i] + 2 * TOL) / TOL)))
            );
          } else if (elig[i]) {
            const tgt = sm(g[i], T.evW);
            nr[i] = (1 - al) * r3[i] + al * tgt;
          }
        }
        /* Deckel: Zuwachs nach EV-Vorteil verteilen */
        let tot = combos(nr);
        if (tot > cap) {
          const up = [...Array(H).keys()].filter(i => nr[i] > r3[i]).sort((x, y) => g[x] - g[y]);
          for (const i of up) {
            if (tot <= cap) break;
            const ex = (nr[i] - r3[i]) * NC(i),
              cut = Math.min(ex, tot - cap);
            nr[i] -= cut / NC(i);
            tot -= cut;
          }
        }
        let ch = 0;
        for (let i = 0; i < H; i++) {
          ch += Math.abs(nr[i] - r3[i]) * NC(i);
          r3[i] = nr[i];
        }
        for (let i = 0; i < H; i++) {
          isBl[i] = Math.max(0, Math.min(bl0[i], r3[i] - Math.min(r3[i], val[i])));
          c3[i] = cl(Math.min(call[i], 1 - r3[i]));
        }
        dd = solveDown(r3, isBl);
        if (ch < 2) break;
      }
      for (let i = 0; i < H; i++) {
        if (r3[i] < 0.08) r3[i] = 0;
        if (r3[i] > 0.92) r3[i] = 1;
        isBl[i] = Math.max(0, Math.min(bl0[i], r3[i] - Math.min(r3[i], val[i])));
        c3[i] = cl(Math.min(call[i], 1 - r3[i]));
      }
      repair([r3, c3]);
      for (let i = 0; i < H; i++) isBl[i] = Math.max(0, Math.min(bl0[i], r3[i] - Math.min(r3[i], val[i])));
      dd = solveDown(r3, isBl);
      const {v3r, v3c, v4r, v4c, v5c} = dd;
      res.pair[o + '-' + k] = {
        jam4: j4,
        open: {r: r3, c: c3},
        v3: {r: v3r, c: v3c},
        v4: j4 ? {r: new Float32Array(H), c: v4c} : {r: v4r, c: v4c},
        v5: {c: v5c},
        val,
        isBl
      };
    }
  return res;
}
module.exports = {build, pct, nm, NC, H, parseRange, eqv, F, R};
if (require.main === module) {
  const N = +process.argv[2] || 9,
    S = +process.argv[3] || 100,
    r = build(N, S);
  const show = (a, lim = 80) =>
    [...a]
      .map((v, i) => [v, i])
      .filter(x => x[0] > 0.05)
      .sort((x, y) => y[0] - x[0])
      .slice(0, lim)
      .map(([v, i]) => nm(i) + (v < 0.95 ? ':' + v.toFixed(2) : ''))
      .join(' ');
  const P = ['UTG', 'UTG1', 'UTG2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'].slice(9 - N);
  console.log('RFI', r.rfi.map((x, p) => P[p] + ' ' + pct(x).toFixed(1)).join(' | '));
  const sh = (o, k) => {
    const p = r.pair[o + '-' + k],
      W = r.rfi[o];
    console.log(
      `\n${P[k]} vs ${P[o]}: 3b ${pct(p.open.r).toFixed(1)} call ${pct(p.open.c).toFixed(1)}\n  3B: ${show(p.open.r)}\n  C: ${show(p.open.c)}`
    );
    const cont = pct(mul(W, p.v3.r)) + pct(mul(W, p.v3.c));
    console.log(
      `  ${P[o]} vs 3bet${p.jam4 ? ' (4b=Jam)' : ''}: 4b ${((pct(mul(W, p.v3.r)) / pct(W)) * 100).toFixed(0)}% call ${((pct(mul(W, p.v3.c)) / pct(W)) * 100).toFixed(0)}% fold ${(100 - (cont / pct(W)) * 100).toFixed(0)}%\n    4B: ${show(p.v3.r)}\n    C: ${show(p.v3.c, 40)}`
    );
    if (p.jam4) console.log(`  ${P[k]} callt Jam: ${show(p.v4.c, 30)}`);
    else
      console.log(
        `  ${P[k]} vs 4bet: jam ${show(p.v4.r, 20)}\n    call ${show(p.v4.c, 30)}\n  ${P[o]} callt 5bet: ${show(p.v5.c, 20)}`
      );
  };
  const args = process.argv.slice(4);
  if (args.length)
    for (const a of args) {
      const [o, k] = a.split('-').map(Number);
      sh(o, k);
    }
  else {
    sh(0, N - 3);
    sh(N - 3, N - 1);
    sh(N - 4, N - 3);
    sh(N - 2, N - 1);
    sh(0, N - 1);
    sh(N - 3, N - 2);
  }
}
