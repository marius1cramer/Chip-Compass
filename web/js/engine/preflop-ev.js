/* ---------- Preflop-EV: was eine Entscheidung kostet (in bb) ----------
   Dieselben Annahmen wie die Charts (werkzeuge/charts/modell.js): Equity gegen die Range des Gegners mit Card Removal, Realisierung je
   Handtyp, Position und Stacktiefe, die Gegner spielen nach den Charts. Ab 40 bb über den Spielbaum
   (Open → 3-Bet → 4-Bet → All-in), darunter direkt aus den Push/Fold- und Reshove-Lösungen. */
const HF = Array.from({length: 169}, (_, i) => {
  const a = (i / 13) | 0,
    b = i % 13,
    pair = a === b,
    su = a < b,
    hi = 12 - Math.min(a, b),
    lo = 12 - Math.max(a, b);
  return {pair, su, off: !pair && !su, hi, lo, gap: hi - lo - 1};
});
/* Gemessene Equity-Realisierung je Handklasse (Solver-Kalibrierung, tools/calib):
   srp = Single-Raised-Pot (100 bb, SPR ~16; srp40: 40 bb, SPR ~7), p3 = 3-Bet-Pot (SPR ~4–6), p4 = 4-Bet-Pot (SPR ~0,85 / ~1,9 / ~3,8–4,85; geglättet nach Handgruppen), ip/oop = Position */
function eqrMeas(i, role, spr, p3) {
  const pick = k => {
    const t = EQR_T[k];
    if (!t || t.eqr[i] == null || !(t.w[i] > 0)) return null;
    return [t.eqr[i], t.w[i]];
  };
  const ip = role === 'ip';
  if (p3) {
    /* 3-/4-Bet-Pots: Messpunkte nach SPR (50-bb-4-Bet ~0,85, 100-bb-4-Bet ~1,7–2,2, 3-Bet ~4,5), dazwischen linear.
             p3='c': Caller im 4-Bet-Pot, p3='a': 4-Bettor; sonst gemischte Tabellen */
    const r4 = p3 === 'c' || p3 === 'a',
      r = r4 ? 'p4' + p3 : 'p4',
      sd = ip ? '_ip' : '_oop',
      an = ks =>
        ks
          .map(k => {
            const v = pick(k);
            return v && [EQR_T[k].spr || 4.5, v];
          })
          .filter(Boolean)
          .sort((x, y) => x[0] - y[0]);
    let A = r4
      ? an([r + sd + '_lo', r + sd, r + sd + '_hi'])
      : an([
          r + sd + '_lo',
          r + sd,
          'p3' + sd
        ]); /* 4-Bet-Pots: nur 4-Bet-Messungen (50/100/200 bb), 3-Bet-Pot nur als Ersatz */
    if (!A.length && r4) A = an(['p3' + sd]);
    if (!A.length) return null;
    const s0 = A[0][0],
      v0 = A[0][1][0];
    if (spr <= s0)
      return [
        v0 > 1 ? 1 + ((v0 - 1) * spr) / s0 : 1 - (1 - v0) * Math.min(1, spr / 0.85),
        A[0][1][1]
      ]; /* Mehrwert schrumpft mit dem SPR, der Abschlag erst unter 0,85 */
    for (let j = 0; j + 1 < A.length; j++)
      if (spr <= A[j + 1][0]) {
        const [sa, va] = A[j],
          [sb, vb] = A[j + 1],
          t = (spr - sa) / (sb - sa);
        return [va[0] + (vb[0] - va[0]) * t, Math.min(va[1], vb[1])];
      }
    return A[A.length - 1][1];
  }
  const hi = pick(ip ? 'srp_ip' : 'srp_oop'),
    lo = pick(ip ? 'srp40_ip' : 'srp40_oop');
  let a = null;
  const t = Math.max(0, Math.min(1, (spr - 6.8) / (16 - 6.8)));
  if (hi && lo) a = [lo[0] + (hi[0] - lo[0]) * t, Math.min(hi[1], lo[1])];
  else a = hi || lo;
  if (a && role === 'sb') a = [a[0] - 0.04, a[1]];
  return a;
}
function realz(i, role, spr, p3) {
  const h = realzHeur(i, role, spr, p3),
    m = eqrMeas(i, role, spr, p3),
    dp = deepR(i, spr, p3);
  if (!m) return h + dp;
  const K = 3;
  return (m[1] * Math.max(0.3, Math.min(1.35, m[0])) + K * h) / (m[1] + K) + dp;
}
/* Tiefe Stacks (über 100 bb), wie deepR in werkzeuge/charts/modell.js: mehr Implied Odds für kleine Paare und Suited Connectors,
   Offsuit-Hände öfter dominiert. Erst über dem SPR, den es bei 100 bb gibt (Single-Raised-Pot ~18, 3-Bet-Pot ~6). */
function deepR(i, spr, p3) {
  const f = HF[i],
    d = Math.max(0, Math.min(1, p3 ? (Math.min(spr, 12) - 6) / 6 : (Math.min(spr, 40) - 18) / 22));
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
function realzHeur(i, role, spr, p3) {
  const f = HF[i];
  let r = role === 'ip' ? 0.98 : role === 'sb' ? 0.74 : 0.8;
  if (p3 && !f.pair) {
    if (f.lo <= 8 && f.gap >= 2) r -= 0.08;
    else if (f.lo <= 8) r -= 0.03;
    if (f.off) r -= 0.03;
  }
  if (f.pair) r += (role === 'ip' ? 0.02 : 0.04) + (f.hi <= 6 ? 0.012 * Math.min(spr, 13) - 0.06 : 0);
  else {
    if (f.su) r += 0.07;
    if (f.off) r -= 0.03;
    r += f.gap === 0 ? 0.04 : f.gap === 1 ? 0.02 : f.gap === 2 ? 0 : -0.04;
    if (f.off && f.gap >= 2) r -= 0.05;
    if (f.off && f.hi <= 9) r -= 0.05;
    if (f.hi >= 11) r += 0.02;
    if (f.su && f.hi === 12) r += 0.02;
  }
  const k = p3
    ? Math.max(0.55, Math.min(1, 0.55 + (0.45 * Math.min(Math.max(spr, 4.5), 13)) / 13)) * Math.min(1, spr / 0.85)
    : Math.max(0.75, Math.min(1, 0.75 + (0.25 * Math.min(spr, 13)) / 13));
  return 1 - (1 - r) * k;
}
function eqVs(r) {
  tables();
  const e = new Float32Array(169);
  for (let i = 0; i < 169; i++) e[i] = eqOne(i, r);
  return e;
}
