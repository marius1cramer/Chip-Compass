/* Dominanz- und Positions-Regeln für Preflop-Charts.
   pairs(): Liste [besser, schlechter] von Handindizes; eine schlechtere Hand darf nicht öfter gespielt werden. */
const RK = 'AKQJT98765432';
const H = 169,
  NC = i => {
    const a = (i / 13) | 0,
      b = i % 13;
    return a === b ? 6 : a < b ? 4 : 12;
  };
const id = (hi, lo, t) => {
  const i = 12 - hi,
    j = 12 - lo;
  return t === 'p' ? i * 13 + i : t === 's' ? i * 13 + j : j * 13 + i;
}; /* hi/lo: 12=A..0=2 */
const nm = i => {
  const a = (i / 13) | 0,
    b = i % 13;
  return a === b ? RK[a] + RK[a] : a < b ? RK[a] + RK[b] + 's' : RK[b] + RK[a] + 'o';
};
function pairs() {
  const P = [];
  for (let v = 1; v <= 12; v++) P.push([id(v, v, 'p'), id(v - 1, v - 1, 'p')]); /* höheres Paar */
  for (const t of ['s', 'o'])
    for (let hi = 1; hi <= 12; hi++)
      for (let lo = 1; lo < hi; lo++) {
        /* höherer Kicker (Wheel-Asse A5–A2 und K5–K2 bilden eine eigene Gruppe) */
        const zone = l => (hi >= 11 && l <= 3 ? 0 : 1);
        if (zone(lo) === zone(lo - 1)) P.push([id(hi, lo, t), id(hi, lo - 1, t)]);
        /* höhere obere Karte bei gleichem Kicker, nur Broadways und Ass gegen König: AJo ≥ KJo, KTo ≥ QTo, A9s ≥ K9s
       (bei kleinen Karten zählt Verbundenheit mehr: 53s ist besser als 63s) */
        if (hi < 12 && ((hi >= 10 && lo >= 8) || (hi === 11 && lo >= 4))) P.push([id(hi + 1, lo, t), id(hi, lo, t)]);
      }
  for (let hi = 1; hi <= 12; hi++)
    for (let lo = 0; lo < hi; lo++) P.push([id(hi, lo, 's'), id(hi, lo, 'o')]); /* suited ≥ offsuit */
  /* Suited Connectors/1-Gapper: beide Karten höher bei gleicher Lücke (T9s ≥ 98s), ohne Asse */
  for (let g = 1; g <= 2; g++)
    for (let hi = 11; hi >= g + 1; hi--) {
      const lo = hi - g;
      if (lo - 1 >= 0) P.push([id(hi, lo, 's'), id(hi - 1, lo - 1, 's')]);
    }
  return P.filter(([a, b]) => a !== b);
}
const PAIRS = pairs();
/* Hände, die überhaupt in der vorherigen Range sind (auch selten gespielt), werden verglichen: bedingte Häufigkeiten müssen monoton sein */
const MK = 0.01;
/* Verstöße in einer Häufigkeitsliste p (0..1); mask: nur Hände mit mask>0.5 vergleichen */
function violations(p, mask, tol = 0.15) {
  const out = [];
  for (const [a, b] of PAIRS) {
    if (mask && (mask[a] <= MK || mask[b] <= MK)) continue;
    if (p[b] - p[a] > tol) out.push([nm(a), nm(b), p[a], p[b]]);
  }
  return out;
}
/* Reparatur: Paare angleichen, Kombos bleiben erhalten; acts = Liste von Aktions-Arrays (z. B. [raise, call]) */
function repair(acts, mask, tol = 0.02, passes = 60) {
  const play = i => acts.reduce((s, a) => s + a[i], 0);
  for (let it = 0; it < passes; it++) {
    let ch = 0;
    for (const [a, b] of PAIRS) {
      if (mask && (mask[a] <= MK || mask[b] <= MK)) continue;
      const pa = play(a),
        pb = play(b);
      if (pb - pa <= tol) continue;
      const t = (NC(a) * pa + NC(b) * pb) / (NC(a) + NC(b));
      /* a bekommt den Zuwachs im Aktionsmix von b, b wird anteilig gekürzt */
      const inc = t - pa;
      for (const ac of acts) ac[a] += inc * (ac[b] / pb);
      const k = t / pb;
      for (const ac of acts) ac[b] *= k;
      ch++;
    }
    if (!ch) break;
  }
  return acts;
}
module.exports = {PAIRS, violations, repair, nm};
