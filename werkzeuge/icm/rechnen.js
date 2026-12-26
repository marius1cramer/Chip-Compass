/* Rechnet ICM-Situationen vor. Aufruf: node werkzeuge/icm/rechnen.js <Teil> <Teile> [Durchgänge] [nur diese, z. B. f3,sa30]
   Mehrere Teile laufen gleichzeitig und schreiben icm/teil<N>.json; danach: node werkzeuge/icm/uebernehmen.js
   Situationen, die schon in web/data/icm-situationen.json stehen, behalten ihre Stacks und Auszahlungen von dort (maßgeblich),
   auch wenn sie hier heute anders gemischt würden. */
const fs = require('fs'),
  path = require('path'),
  E = require('./laden.js'),
  {readData, encode} = require('../app.js');
/* Preisverteilungen in Vielfachen vom Buy-in, pays in web/data/icm-situationen.json: p=[[Plätze, Preis], …], Quelle in src */
const PAYS = readData('icm-situationen').pays,
  payOf = c => {
    const a = [];
    for (const [n, v] of (c.pv || PAYS.find(x => x.k === c.pk)).p) for (let i = 0; i < n; i++) a.push(v);
    return a;
  };
let sd = 20261224;
const rnd = () => {
  sd |= 0;
  sd = (sd + 0x6d2b79f5) | 0;
  let t = Math.imul(sd ^ (sd >>> 15), 1 | sd);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const shuffle = a => {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = (rnd() * (i + 1)) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const SC = [];
/* Tisch mischen: pk = Preisverteilung, ph = Phase, left = Spieler übrig, avg = Durchschnitt des Felds in bb */
function add(pk, ph, left, avg, table) {
  const st = shuffle(table),
    m = left - table.length;
  let f = Array.from({length: m}, () => Math.exp(0.6 * gauss()));
  if (m) {
    const want = Math.max(m * 8, avg * left - table.reduce((a, b) => a + b, 0)),
      z = want / f.reduce((a, b) => a + b, 0);
    f = f.map(x => Math.max(3, Math.round(x * z)));
  }
  SC.push({id: pk + SC.filter(c => c.pk === pk).length, pk, ph, left, n: table.length, st, field: f});
}
const F9 = [
    [62, 45, 38, 33, 28, 23, 18, 13, 9],
    [85, 40, 32, 27, 24, 20, 17, 14, 11],
    [36, 30, 27, 24, 21, 19, 16, 14, 11],
    [55, 50, 44, 36, 30, 25, 21, 15, 7]
  ],
  F8 = [60, 46, 38, 30, 25, 20, 14, 9],
  F7 = [70, 48, 36, 28, 22, 14, 10],
  F6 = [72, 45, 33, 26, 18, 11],
  G9 = [
    [60, 44, 36, 31, 27, 22, 17, 12, 8],
    [48, 40, 34, 29, 25, 20, 16, 13, 9],
    [75, 46, 37, 30, 25, 21, 16, 12, 8],
    [56, 42, 35, 29, 24, 20, 15, 11, 7],
    [80, 38, 31, 27, 23, 19, 16, 12, 9],
    [58, 44, 35, 29, 24, 19, 14, 10, 7]
  ];
/* Final Table mit 8 bis 2 Spielern */
const FS = {
  8: [
    [60, 46, 38, 30, 25, 20, 14, 9],
    [78, 41, 35, 29, 23, 17, 12, 8],
    [44, 38, 34, 30, 27, 23, 19, 13]
  ],
  7: [
    [70, 48, 36, 28, 22, 14, 10],
    [52, 43, 37, 31, 25, 19, 13],
    [88, 34, 29, 24, 20, 15, 8]
  ],
  6: [
    [72, 45, 33, 26, 18, 11],
    [50, 42, 36, 30, 22, 14],
    [90, 36, 27, 20, 15, 9]
  ],
  5: [
    [68, 46, 30, 20, 11],
    [48, 40, 33, 26, 16],
    [92, 30, 22, 15, 9],
    [60, 52, 24, 14, 8]
  ],
  4: [
    [70, 42, 24, 14],
    [50, 38, 30, 20],
    [86, 28, 18, 10],
    [44, 36, 32, 12]
  ],
  3: [
    [64, 36, 17],
    [45, 33, 24],
    [80, 20, 12],
    [38, 34, 9]
  ],
  2: [
    [62, 38],
    [45, 35],
    [70, 16],
    [28, 24],
    [55, 18],
    [34, 20],
    [80, 50],
    [24, 16]
  ]
};
/* je Verteilung: 3 × Final Table, 2 × im Geld (höchstens 50 übrig), 2 × Bubble */
PAYS.forEach((P, i) => {
  sd = [...P.k].reduce((a, c) => a * 31 + c.charCodeAt(0), 20261224) | 0;
  const n = P.p.reduce((a, x) => a + x[0], 0),
    sum = a => a.reduce((x, y) => x + y, 0),
    ft = a => add(P.k, 'ft', a.length, sum(a) / a.length, a),
    big = Math.min(50, n);
  ft(F9[i % 4]);
  ft(F9[(i + 1) % 4]);
  ft([F8, F7, F6][i % 3]);
  const l1 = n < 16 ? Math.min(11, n - 1) : Math.round(big * [0.9, 0.72, 0.56][i % 3]),
    l2 = n < 16 ? 10 : n < 30 ? 14 : [27, 18, 12][i % 3];
  add(P.k, 'itm', l1, 28 + (i % 3), G9[i % 6]);
  add(P.k, 'itm', l2, 30, G9[(i + 2) % 6]);
  add(P.k, 'bub', n + 1, 28, G9[(i + 3) % 6]);
  add(P.k, 'bub', n + (n < 30 ? 1 : [2, 3, 5][i % 3]), 26 + (i % 3), G9[(i + 5) % 6]);
  const k0 = [8, 7, 6][i % 3];
  for (const k of [8, 7, 6, 5, 4, 3, 2]) if (k !== k0) ft(FS[k][(i + (k > 5 ? 1 : 0)) % FS[k].length]);
});
/* Zufällige Auszahlungen (Version 134), jede Situation mit eigener Struktur: Feldgröße, Anteil der bezahlten Plätze, Mindestpreis und Steilheit
   gewürfelt, Plätze ab 10 in Gruppen wie üblich; Summe = Preispool nach Gebühr */
function rndPay() {
  const N = Math.round(45 * Math.pow(20, rnd())),
    paid0 = Math.max(6, Math.round(N * (0.1 + 0.08 * rnd()))),
    pool = N * (0.86 + 0.08 * rnd()),
    G = [];
  let c = 0;
  while (c < paid0) {
    const g = c < 9 ? 1 : c < 27 ? 3 : c < 72 ? 9 : 18;
    G.push(Math.min(g, Math.max(1, c < 9 ? 1 : g)));
    c += G[G.length - 1];
  }
  const a = 0.55 + 0.75 * rnd(),
    avg = pool / c,
    min = Math.min(avg * 0.6, 1.5 + 0.9 * rnd()),
    w = [];
  let r = 0;
  for (const g of G) {
    let s = 0;
    for (let i = 0; i < g; i++) s += Math.pow(++r, -a) - Math.pow(c, -a);
    w.push(s / g);
  }
  const z = (pool - c * min) / w.reduce((x, y, i) => x + y * G[i], 0),
    rd = v => (v >= 20 ? Math.round(v * 2) / 2 : v >= 5 ? Math.round(v * 10) / 10 : Math.round(v * 20) / 20);
  const p = G.map((g, i) => [g, rd(min + z * w[i])]);
  return {
    nm: `Zufällig, ${N} Spieler`,
    sub: `${c} bezahlt`,
    src: 'Zufällig erzeugt, nach dem Muster echter Turniere',
    p,
    ent: N,
    paid: c
  };
}
const mark = (k, o) => {
    const x = SC[SC.length - 1];
    x.id = k;
    Object.assign(x, o);
  },
  pick = a => a[(rnd() * a.length) | 0],
  jit = t => t.map(x => Math.max(4, Math.round(x * (0.75 + 0.5 * rnd())))),
  sm = a => a.reduce((x, y) => x + y, 0);
sd = 13420261;
{
  const T9 = [...F9, ...G9],
    by = {9: T9, 8: [F8, ...FS[8]], 7: FS[7], 6: FS[6], 5: FS[5], 4: FS[4], 3: FS[3], 2: FS[2]};
  for (let i = 0; i < 72; i++) {
    const P = rndPay(),
      ph = i % 4 < 2 ? 'ft' : i % 4 === 2 ? 'itm' : 'bub';
    let left, t;
    if (ph === 'ft') {
      left = [9, 8, 7, 6, 5, 4, 3, 2, 9][(i >> 1) % 9];
      t = jit(pick(by[left]));
    } else {
      t = jit(pick(G9));
      left =
        ph === 'bub'
          ? P.paid + 1 + ((rnd() * Math.min(4, P.paid / 6)) | 0)
          : 10 + ((rnd() * Math.max(0, Math.min(50, P.paid) - 9)) | 0);
    }
    if (ph !== 'ft' && left < 10) left = 10;
    const phr = ph === 'itm' && left > P.paid ? 'bub' : ph;
    add('zz', phr, left, ph === 'ft' ? sm(t) / t.length : 24 + rnd() * 8, t);
    mark('zz' + i, {pv: P});
  }
  /* Satellites: 5 bis 25 Tickets, alle gleich viel wert, kurz vor dem Ende */
  const SF = [
    [48, 34, 27, 21, 17, 13, 10, 7, 4],
    [60, 30, 22, 18, 15, 12, 9, 6, 3],
    [36, 28, 25, 20, 18, 14, 11, 8, 5],
    [42, 40, 24, 16, 14, 12, 8, 6, 5]
  ];
  for (let i = 0; i < 42; i++) {
    const T = 5 + (i % 21),
      left = T + [1, 2, 1, 3, 1, 5, 2][(i + ((i / 21) | 0)) % 7],
      n = Math.min(9, left),
      v = pick([5, 6, 8, 10, 11, 15, 20]),
      t = jit(pick(SF))
        .slice(9 - n)
        .map((x, j) => (j === 0 && n < 9 ? x * 2 : x)),
      N = Math.round((T * v) / 0.9);
    add('sa', 'sat', left, 19 + rnd() * 6, t);
    mark('sa' + i, {
      pv: {
        nm: 'Satellite',
        sub: `${T} Tickets, je ${v}x Buy-in`,
        src: 'Alle Tickets sind gleich viel wert',
        p: [[T, v]],
        ent: N,
        paid: T
      }
    });
  }
}
/* Pre-Bubble (Version 140): bis zum Geld müssen noch 10 % aller gestarteten Spieler ausscheiden. Zwei Tische je Preisverteilung,
   dazu 24 gewürfelte Auszahlungen ab 100 Spielern (darunter wäre es fast schon die Bubble) */
sd = 20261225;
{
  const T9 = [...F9, ...G9],
    pre = (k, ent, paid, t) => {
      add(k, 'pbub', paid + Math.round(ent * 0.1), 26 + rnd() * 10, t);
      SC[SC.length - 1].ent = ent;
    };
  PAYS.forEach((P, i) => {
    const ent = +P.nm.match(/([\d.]+) Spieler/)[1].replace('.', ''),
      paid = P.p.reduce((a, x) => a + x[0], 0);
    for (const j of [0, 5]) pre(P.k, ent, paid, jit(T9[(i + j) % T9.length]));
  });
  for (let i = 0; i < 24; i++) {
    let P = rndPay();
    while (P.ent < 100) P = rndPay();
    pre('zz', P.ent, P.paid, jit(pick(T9)));
    mark('zz' + (72 + i), {pv: P});
  }
}
/* Anteil der Hände (Eröffnen und Antwort auf Raise/Limp), bei denen die Lösung noch über 0,05 bb verschenkt */
function offen(tr, s) {
  let n = 0,
    x = 0;
  E.icmPass(
    tr,
    k => s[k].s,
    (k, acts, u, den) => {
      if (!/^(A|B\d+[RL])/.test(k)) return;
      const bb = E.icmBB(tr, +k.match(/(\d+)$/)[1]);
      for (let i = 0; i < 169; i++) {
        let m = -1e9,
          e = 0;
        for (let a = 0; a < acts.length; a++) {
          m = Math.max(m, u[a][i]);
          e += s[k].s[a][i] * u[a][i];
        }
        n++;
        if ((m - e) / (den ? den[i] : 1) / bb > 0.05) x++;
      }
    }
  );
  return x / n;
}
const OLD = readData('icm-situationen').sc;
/* Tische sind gleichmäßig besetzt: Bei 10 Spielern übrig sitzen 5 und 5, nicht 9 und 1. Überzählige Plätze wandern ins Feld. */
function tische(c) {
  const t = Math.ceil(c.left / 9),
    lo = Math.floor(c.left / t),
    hi = Math.ceil(c.left / t);
  if (c.st.length <= hi) return c;
  let h = 7;
  for (const z of c.id) h = (h * 31 + z.charCodeAt(0)) >>> 0;
  sd = h;
  const n = rnd() < (c.left % t) / t ? hi : lo,
    weg = new Set(shuffle(c.st.map((_, i) => i)).slice(n));
  return {...c, st: c.st.filter((_, i) => !weg.has(i)), field: [...c.field, ...c.st.filter((_, i) => weg.has(i))], n};
}
SC.forEach((c, i) => (SC[i] = tische(c)));
for (const c of SC) {
  const x = OLD[c.id];
  if (x) Object.assign(c, {pk: x.pk, ph: x.ph, left: x.left, st: x.st, n: x.st.length, field: x.field}, x.ent && {ent: x.ent}, x.pv && {pv: x.pv});
}
for (const id in OLD) if (!SC.some(c => c.id === id)) SC.push({id, n: OLD[id].st.length, ...OLD[id], s: undefined});
const enc = a => encode(a);
if (require.main === module) {
  const part = +process.argv[2] || 0,
    parts = +process.argv[3] || 1,
    it = +process.argv[4] || 2500,
    out = {sc: {}};
  const only = process.argv[5];
  SC.filter(c => !only || only === '=' + c.id || only.split(',').includes(c.pk) || only.split(',').includes(c.id)).forEach((c, nr) => {
    if (nr % parts !== part) return;
    const id = c.id;
    const t0 = Date.now();
    const tr = E.icmTree(Object.assign({pays: payOf(c)}, c)),
      nc = E.ICM_NCf(),
      bb = E.icmBB(tr, 0),
      o = {pk: c.pk, ph: c.ph, left: c.left, st: c.st, field: c.field, ...(c.ent ? {ent: c.ent} : {}), ...(c.pv ? {pv: c.pv} : {}), s: {}};
    /* manche Situationen pendeln und brauchen mehr Durchgänge */
    let n = it,
      s = E.icmSolve(tr, n);
    while (n < 20000 && offen(tr, s) > 0.01) s = E.icmSolve(tr, (n = Math.min(20000, n * 3)));
    let g = {},
      w = {};
    E.icmPass(
      tr,
      k => s[k].s,
      (k, acts, u, den, own) => {
        for (let i = 0; i < 169; i++) {
          let m = -1e9,
            e = 0;
          for (let a = 0; a < acts.length; a++) {
            m = Math.max(m, u[a][i]);
            e += s[k].s[a][i] * u[a][i];
          }
          const x = nc[i] * (own ? own[i] : 1);
          g[k[0]] = (g[k[0]] || 0) + x * (m - e);
          w[k[0]] = (w[k[0]] || 0) + x * (den ? den[i] : 1);
        }
      }
    );
    /* letzte Aktion ergibt sich aus der Summe: nur die übrigen speichern (Fold weglassen) */
    for (const k in s) o.s[k] = s[k].s.slice(1).map(enc).join(',');
    out.sc[id] = o;
    console.log(
      id,
      c.pk,
      c.ph,
      c.left,
      'n' + c.n,
      ((Date.now() - t0) / 1000).toFixed(0) + 's',
      'bb=' + bb.toFixed(3),
      n + ' Durchgänge, offen ' + (offen(tr, s) * 100).toFixed(2) + ' %',
      'Abstand zum Gleichgewicht in bb:',
      Object.keys(g)
        .map(k => k + ' ' + (g[k] / w[k] / bb).toFixed(4))
        .join(' ')
    );
  });
  fs.writeFileSync(process.env.ICM_AUS || path.join(__dirname, `teil${part}.json`), JSON.stringify(out)); // ICM_AUS: eigener Zielname, siehe pc-rechnen
}
module.exports = {SC, PAYS, payOf, tische};
