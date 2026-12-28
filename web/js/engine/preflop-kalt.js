/* ---------- Kalt gegen Open + 3-Bet: o eröffnet, t 3-bettet, hero (dahinter) foldet, callt kalt oder 4-bettet kalt ----------
   Für drei Spieler gibt es keine gerechneten Preflop-Charts. Näherung über den Erwartungswert je Hand:
   Ranges aus den Charts (Open-Range von o, 3-Bet-Range von t, ihre Antworten auf eine 4-Bet), Equity aus der Equity-Tabelle
   mit Card Removal (Blocker), Equity-Realisierung wie im übrigen Modell. Knapp gleichwertige Optionen werden gemischt. */
const _cold = new Map();
function coldSpot(h, o, t) {
  const key = [N, STACK, h, o, t, OPENZ].join('|');
  if (_cold.has(key)) return _cold.get(key);
  const e = STACK,
    os = openSize(o),
    tb = threeBetSize(t, o);
  let cb = Math.min(e, Math.round(tb * 2.4 * 2) / 2);
  const jam = cb >= 0.45 * e;
  if (jam) cb = e;
  const sbP = N - 2,
    bbP = N - 1,
    hb = h === sbP ? 0.5 : h === bbP ? 1 : 0;
  const D0 = ([o, t, h].includes(sbP) ? 0 : 0.5) + ([o, t, h].includes(bbP) ? 0 : 1);
  const P0 = os + tb + D0 + hb; /* Pot, wenn hero dran ist */
  const Ro = baseRfi(o).r,
    Rt = vsOpenSpot(t, o).r,
    o3 = vs3betSpot(o, t),
    t4 = vs4Spot(t, o);
  const pr = p => (p >= N - 2 ? p - (N - 2) : p + 2),
    ipT = pr(h) > pr(t),
    ipBoth = ipT && pr(h) > pr(o);
  /* Eröffner, der vor 3-Bet und 4-Bet steht, spielt nur noch seine stärksten Hände weiter (All-in) */
  const eqOT = eqVs(Rt),
    Oc = vmap(i => o3.r[i] * (eqOT[i] >= 0.6 ? 1 : 0));
  const pO4 = shareIn(Ro, o3.r),
    pOc = shareIn(Ro, o3.c),
    pO5 = shareIn(Ro, Oc);
  const eqT = eqVs(Rt),
    eqOcall = eqVs(vmul(Ro, o3.c)),
    eqO5 = eqVs(vmul(Ro, Oc));
  const potHU = os + 2 * tb + D0,
    potMW = 3 * tb + D0,
    callAmt = tb - hb,
    inv = cb - hb,
    pot4 = 2 * cb + os + D0,
    potJ = 2 * e + os + D0;
  const mix3 = (xs, tau) => {
    const mx = Math.max(...xs),
      w = xs.map(x => Math.exp((x - mx) / tau)),
      sw = w.reduce((a, b) => a + b, 0);
    return w.map(x => x / sw);
  };
  /* Startpunkt für t: seine Antwort auf eine normale 4-Bet aus den Charts */
  let tJ = new Float32Array(jam ? vmap(i => Math.min(1, t4.r[i] + t4.c[i])) : t4.r),
    tC = new Float32Array(jam ? ZERO : t4.c);
  const Hr = new Float32Array(169),
    Hc = new Float32Array(169),
    EVc = new Float32Array(169),
    EVr = new Float32Array(169);
  const IT = 40;
  for (let it = 1; it <= IT; it++) {
    /* 1) hero: beste Antwort auf die (gemittelte) Strategie von t */
    const pTJ = shareIn(Rt, tJ),
      pTC = shareIn(Rt, tC),
      eqTJ = eqVs(vmul(Rt, tJ)),
      eqTC = eqVs(vmul(Rt, tC));
    for (let i = 0; i < 169; i++) {
      const R2 = realz(i, ipT ? 'ip' : h === sbP ? 'sb' : 'oop', (e - tb) / potHU, true),
        R3 = realz(i, ipBoth ? 'ip' : 'oop', (e - tb) / potMW, true) * 0.9;
      const pf = Math.max(0, 1 - pO4[i] - pOc[i]);
      const ec =
        pO4[i] * -callAmt +
        pf * (R2 * eqT[i] * potHU - callAmt) +
        pOc[i] * (R3 * eqT[i] * eqOcall[i] * potMW - callAmt);
      const callJam = (eq, pot) => Math.max(eq * pot - (e - hb), -inv);
      const vO = callJam(eqO5[i], 2 * e + tb + D0);
      const live = 1 - pO5[i],
        pTj = pTJ[i] * live,
        pTc = pTC[i] * live,
        pAll = Math.max(0, live * (1 - pTJ[i] - pTC[i]));
      const vTJ = jam ? eqTJ[i] * potJ - (e - hb) : callJam(eqTJ[i], potJ);
      const R4 = realz(i, ipT ? 'ip' : 'oop', (e - cb) / pot4, 'a');
      const er = pO5[i] * vO + pTj * vTJ + pTc * (R4 * eqTC[i] * pot4 - inv) + pAll * P0;
      EVc[i] = ec;
      EVr[i] = er;
      const [, wc, wr] = mix3([0, ec, er], 0.2);
      Hr[i] += (wr - Hr[i]) / it;
      Hc[i] += (wc - Hc[i]) / it;
    }
    /* 2) t: beste Antwort auf heros (gemittelte) 4-Bet-Range */
    const H4 = Hr;
    let s4 = 0;
    for (let i = 0; i < 169; i++) s4 += H4[i];
    if (s4 < 1e-6) continue;
    const eqVsH = eqVs(H4),
      eqJ = eqVs(vmul(Rt, tJ));
    const heroCalls = vmap(i => (H4[i] > 0 ? (jam || eqJ[i] * potJ - (e - hb) > -inv ? 1 : 0) : 0));
    const fe = vmap(j => 1 - shareIn(H4, heroCalls)[j]);
    const eqVsHC = eqVs(vmul(H4, heroCalls));
    const tPos = ipT ? 'oop' : 'ip';
    for (let j = 0; j < 169; j++) {
      if (Rt[j] <= 0) continue;
      const Rt4 = realz(j, tPos, (e - cb) / pot4, 'c');
      const evC = jam ? -1e9 : Rt4 * eqVsH[j] * pot4 - (cb - tb);
      const evJ = jam
        ? eqVsH[j] * potJ - (e - tb)
        : fe[j] * (os + tb + D0 + cb) + (1 - fe[j]) * (eqVsHC[j] * potJ - (e - tb));
      const [, wc, wj] = mix3([0, evC, evJ], 0.05);
      tJ[j] += (wj - tJ[j]) / (it + 1);
      tC[j] += (wc - tC[j]) / (it + 1);
    }
  }
  const r = new Float32Array(169),
    c = new Float32Array(169);
  for (let i = 0; i < 169; i++) {
    let wr = Hr[i] < 0.05 ? 0 : Hr[i],
      wc = Hc[i] < 0.05 ? 0 : Hc[i],
      wf = Math.max(0, 1 - Hr[i] - Hc[i]);
    if (wf < 0.05) wf = 0;
    const sm = wr + wc + wf || 1;
    r[i] = wr / sm;
    c[i] = wc / sm;
  }
  const out = {r, c, ev: {c: EVc, r: EVr}, cb, jam, node: {t: 'cold', o, k: t, h}};
  _cold.set(key, out);
  return out;
}
function shareIn(r, sub) {
  tables();
  const e = new Float32Array(169);
  for (let i = 0; i < 169; i++) {
    let s = 0,
      w = 0;
    const b = i * 169;
    for (let j = 0; j < 169; j++) {
      const q = WM[b + j] * r[j];
      if (q) {
        w += q;
        s += q * sub[j];
      }
    }
    e[i] = w > 0 ? s / w : 0;
  }
  return e;
}
const vmul = (a, b) => {
  const o = new Float32Array(169);
  for (let i = 0; i < 169; i++) o[i] = a[i] * b[i];
  return o;
};
const vmap = f => {
  const o = new Float32Array(169);
  for (let i = 0; i < 169; i++) o[i] = f(i);
  return o;
};
const MG = {sq: 0.022, sbm: 0.05, m3oop: 0.05, m3ip: 0.015, m4oop: 0.04};
function geo(o, k) {
  const S = STACK,
    x = pp(o, k),
    os = o === N - 2 ? 3 : 2.5,
    tb = Math.min(S, k >= N - 2 ? 10 : 7.5);
  let fb = Math.min(S, tb >= 10 ? 23 : 18);
  if (x.j4) fb = S;
  return {
    x,
    S,
    os,
    tb,
    fb,
    D: 1.5 - posted(o) - posted(k),
    kIP: k <= N - 3 || (o === N - 2 && k === N - 1),
    spr3: (S - tb) / (2 * tb + 1.5 - posted(o) - posted(k)),
    spr4: (S - fb) / (2 * fb + 1.5 - posted(o) - posted(k))
  };
}
/* Eröffner o gegen 3-Bet von k: Nettoergebnis jeder Aktion */
function ev3(o, k) {
  const g = geo(o, k),
    {x, S, os, tb, fb, D} = g,
    R3 = x.open.r,
    e3 = eqVs(R3),
    ro = g.kIP ? 'oop' : 'ip',
    m3 = ro === 'oop' ? MG.m3oop : MG.m3ip;
  const call = vmap(i => (e3[i] * realz(i, ro, g.spr3, 1) - m3) * (2 * tb + D) - tb);
  let raise, allin;
  if (x.j4) {
    const kc = x.v4.r,
      sh = shareIn(R3, kc),
      eJ = eqVs(vmul(R3, kc));
    raise = vmap(i => (1 - sh[i]) * (tb + D) + sh[i] * (eJ[i] * (2 * S + D) - S));
    allin = raise;
  } else {
    const r4 = x.v4.r,
      c4 = x.v4.c,
      sJ = shareIn(R3, r4),
      sC = shareIn(R3, c4),
      eC = eqVs(vmul(R3, c4)),
      eJ = eqVs(vmul(R3, r4));
    raise = vmap(
      i =>
        (1 - sJ[i] - sC[i]) * (tb + D) +
        sC[i] * (eC[i] * realz(i, ro, g.spr4, 'a') * (2 * fb + D) - fb) +
        sJ[i] * Math.max(-fb, eJ[i] * (2 * S + D) - S)
    );
    const kc = vmap(i => Math.min(1, r4[i] + c4[i])),
      sA = shareIn(R3, kc),
      eA = eqVs(vmul(R3, kc));
    allin = vmap(i => (1 - sA[i]) * (tb + D) + sA[i] * (eA[i] * (2 * S + D) - S));
  }
  return {fold: vmap(() => -os), call, raise, allin};
}
