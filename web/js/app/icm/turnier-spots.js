/* ---------- Eigenes Turnier: Preise lesen und typische Situationen zusammenstellen (Version 144) ----------
   Ohne Oberfläche: Die App und die Batch-Datei (werkzeuge/pc-rechnen/turnier.js) benutzen dieselbe Datei.
   Turnier = {id, v: Stand, neu bei jeder Änderung an Preisen, Startern oder Durchschnitt (steht in der Kennung jeder Situation), nm: Name, p: [[Plätze, Preis in Buy-ins], …], ent: Starter, avg: Durchschnitt in bb, umf: Umfang, 1 = normal, 3 = dreimal so viele Situationen …,
   sc: {id: {ph, left, st: Stacks am Tisch von UTG bis BB, field: Stacks an den anderen Tischen, s: Lösung}}} */
/* Typische Chipverteilungen in bb, Durchschnitt um 30; auch werkzeuge/icm/rechnen.js mischt damit */
const TUR_FT = {
    9: [
      [62, 45, 38, 33, 28, 23, 18, 13, 9],
      [85, 40, 32, 27, 24, 20, 17, 14, 11],
      [36, 30, 27, 24, 21, 19, 16, 14, 11],
      [55, 50, 44, 36, 30, 25, 21, 15, 7]
    ],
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
  },
  /* … an einem von mehreren Tischen */
  TUR_TISCH = [
    [60, 44, 36, 31, 27, 22, 17, 12, 8],
    [48, 40, 34, 29, 25, 20, 16, 13, 9],
    [75, 46, 37, 30, 25, 21, 16, 12, 8],
    [56, 42, 35, 29, 24, 20, 15, 11, 7],
    [80, 38, 31, 27, 23, 19, 16, 12, 9],
    [58, 44, 35, 29, 24, 19, 14, 10, 7]
  ];
const turZahl = s => +s.replace(',', '.');
/* Preise aus freiem Text: „100, 40, 20“, je Zeile ein Platz („1. 100x“) oder Bereiche („10-18: 2,5“).
   Ergebnis {p: [[Plätze, Preis], …]} oder {fehler: Satz für den Nutzer} */
function turPreise(text) {
  let t = String(text)
    .replace(/[–—]|\bbis\b/g, '-')
    .replace(/(\d)(st|nd|rd|th)\b/gi, '$1.')
    .replace(/buy-?ins?|platz|plätze|[x×€$]/gi, ' ')
    .trim();
  /* „100,40,20“ ohne Leerzeichen ist eine Aufzählung, „2,5“ hinter einem Platz ein Komma-Preis */
  if (!/[\n;]|,\s/.test(t) && !/^\d+(\s*-\s*\d+)?\s*[.:)]/.test(t) && /\d,\d/.test(t) && !/\d\s+\d/.test(t)) t = t.replace(/,/g, ', ');
  const zeilen = t
      .split(/\n|;|,(?=\s|$)/)
      .map(z => z.trim())
      .filter(Boolean),
    zahl = '\\d+(?:[.,]\\d+)?',
    bereich = new RegExp(`^(\\d+)\\s*(?:-\\s*(\\d+))?\\s*[.:)\\s-]\\s*(${zahl})$`),
    preis = [];
  if (!zeilen.length) return {fehler: 'Gib mindestens einen Preis ein.'};
  const nurZahlen = zeilen.every(z => new RegExp(`^${zahl}$`).test(z));
  if (nurZahlen) preis.push(...zeilen.map(turZahl));
  else if (zeilen.length === 1 && new RegExp(`^${zahl}(\\s+${zahl})+$`).test(zeilen[0]) && !/^1\s+\S+$/.test(zeilen[0]))
    preis.push(...zeilen[0].split(/\s+/).map(turZahl));
  else
    for (const z of zeilen) {
      const m = z.match(bereich);
      if (!m) return {fehler: `„${z.slice(0, 30)}“ verstehe ich nicht. Schreibe zum Beispiel: 100, 40, 20 oder 10-18: 2,5`};
      const a = +m[1],
        b = m[2] ? +m[2] : a;
      if (a !== preis.length + 1 || b < a) return {fehler: `Nach Platz ${preis.length} muss Platz ${preis.length + 1} kommen, nicht ${a}.`};
      if (b > 2000) return {fehler: 'Höchstens 2.000 bezahlte Plätze.'};
      for (let i = a; i <= b; i++) preis.push(turZahl(m[3]));
    }
  if (preis.length > 2000) return {fehler: 'Höchstens 2.000 bezahlte Plätze.'};
  const p = [];
  for (let i = 0; i < preis.length; i++) {
    if (!(preis[i] > 0)) return {fehler: `Platz ${i + 1} braucht einen Preis über 0.`};
    if (i && preis[i] > preis[i - 1]) return {fehler: `Platz ${i + 1} bekommt mehr als Platz ${i}. Fang mit dem 1. Platz an.`};
    if (i && preis[i] === preis[i - 1]) p[p.length - 1][0]++;
    else p.push([1, preis[i]]);
  }
  return {p};
}
const turPlaetze = p => p.reduce((s, x) => s + x[0], 0),
  turListe = p => p.flatMap(([n, v]) => Array(n).fill(v)),
  /* zurück in Text, für das Eingabefeld */
  turText = p => {
    const z = v => String(v).replace('.', ',');
    if (turPlaetze(p) <= 12) return turListe(p).map(z).join(', ');
    let a = 0;
    return p.map(([n, v]) => `${a + 1}${n > 1 ? '-' + (a + n) : ''}: ${z(v)}${((a += n), '')}`).join('\n');
  };
/* Phase nach übrigen und bezahlten Plätzen; sind alle Preise gleich, ist es ein Satellite */
function turPhase(p, left) {
  const paid = turPlaetze(p);
  if (p.length === 1 && paid > 1) return 'sat';
  if (left > paid && paid > 1 && left <= paid + Math.max(2, Math.round(paid * 0.05))) return 'bub';
  return left <= 9 ? 'ft' : left <= paid ? 'itm' : 'pbub';
}
/* Zufall mit festem Startwert: dasselbe Turnier ergibt immer dieselben Situationen */
function turZufall(text) {
  let h = 1779033703;
  for (const z of text) h = Math.imul(h ^ z.charCodeAt(0), 3432918353) | 0;
  const r = () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.mischen = a => {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = (r() * (i + 1)) | 0;
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  return r;
}
/* Stacks an den anderen Tischen: gestreut wie in echten Turnieren, zusammen passend zum Durchschnitt des Felds */
function turFeld(r, m, summe) {
  const f = Array.from({length: m}, () => Math.exp(0.6 * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()))),
    z = Math.max(m * 8, summe) / f.reduce((a, b) => a + b, 0);
  return f.map(x => Math.max(3, Math.round(x * z)));
}
const turSumme = a => a.reduce((x, y) => x + y, 0);
/* Ein selbst eingegebener Tisch: Stacks von UTG bis BB, die übrigen Spieler bekommen Stacks um den Durchschnitt */
const turTisch = (T, left, st) => ({
  ph: turPhase(T.p, left),
  left,
  st,
  field: left > st.length ? turFeld(turZufall(JSON.stringify([left, st])), left - st.length, T.avg * left - turSumme(st)) : [],
  eig: 1
});
/* Alle typischen Situationen des Turniers, vom Final Table bis zur Pre-Bubble. Jede hat ihren eigenen Startwert: Ein größerer Umfang enthält
   den kleineren, schon gerechnete bleiben also gültig */
function turSpots(T) {
  const paid = turPlaetze(T.p),
    z = T.avg / 30,
    sc = {},
    sat = turPhase(T.p, paid + 1) === 'sat';
  const add = (left, i, vorlagen, sitze) => {
    const r = turZufall(JSON.stringify([T.p, T.ent, T.avg, left, i])),
      /* erst die Vorlagen, danach zufällig verändert */
      st = vorlagen[i % vorlagen.length].map(x => Math.max(3, Math.round(x * z * (i < vorlagen.length ? 1 : 0.75 + 0.5 * r())))),
      tisch = r.mischen(st).slice(0, sitze(r)),
      m = left - tisch.length;
    sc[`${left}-${i + 1}`] = {
      ph: turPhase(T.p, left),
      left,
      st: tisch,
      field: m > 0 ? turFeld(r, m, T.avg * left - turSumme(tisch)) : []
    };
  };
  /* ein Tisch */
  for (let k = Math.min(9, T.ent); k >= 2; k--) {
    if (sat && k <= paid) break; /* alle haben ihr Ticket */
    const viele = (k === 9 || k < 4 || k === paid + 1 ? 3 : 2) * T.umf;
    for (let i = 0; i < viele; i++) add(k, i, TUR_FT[k], () => k);
  }
  /* mehrere Tische: alle gleichmäßig besetzt */
  const orte = [
    [paid + 1, 3],
    [paid + 2, 1],
    [paid + Math.round(T.ent * 0.1), 3]
  ];
  if (sat) orte.push([paid + 3, 2], [paid + 5, 2]);
  else orte.push([paid, 2], [Math.round(paid * 0.6), 2], [Math.round(paid * 0.3), 1]);
  const schon = new Set();
  for (const [left, n] of orte) {
    if (left < 10 || left > T.ent || schon.has(left)) continue;
    schon.add(left);
    const t = Math.ceil(left / 9);
    for (let i = 0; i < n * T.umf; i++)
      add(left, i, TUR_TISCH, r => (r() < (left % t) / t ? Math.ceil(left / t) : Math.floor(left / t)));
  }
  return sc;
}
/* Neue Situationen, schon gerechnete mit gleichen Preisen und Stacks bleiben */
function turNeuStellen(T, alt) {
  const k = c => JSON.stringify([c.left, c.st, c.field]),
    da = new Map();
  if (alt && JSON.stringify(alt.p) === JSON.stringify(T.p)) for (const c of Object.values(alt.sc)) if (c.s) da.set(k(c), c.s);
  T.sc = turSpots(T);
  if (alt) for (const [id, c] of Object.entries(alt.sc)) if (c.eig) T.sc[id] = turTisch(T, c.left, c.st);
  for (const c of Object.values(T.sc)) if (da.has(k(c))) c.s = da.get(k(c));
  return T;
}
