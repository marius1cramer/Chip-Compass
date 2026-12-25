/* ---------- Kurze Stacks: Equity-Tabelle (Hand gegen Hand, Monte Carlo) und kleiner Gleichgewichts-Solver ---------- */
let EQ = null,
  WM = null;
function tables() {
  if (EQ) return;
  const b = atob(EQ_B64);
  EQ = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) EQ[i] = b.charCodeAt(i);
  WM = new Uint8Array(28561);
  const all = [];
  for (let a = 0; a < 52; a++) for (let c = a + 1; c < 52; c++) all.push([a, c, cls([a, c])]);
  for (let i = 0; i < 169; i++) {
    const x = (i / 13) | 0,
      y = i % 13,
      c1 = x <= y ? (12 - x) * 4 : (12 - y) * 4,
      c2 = x === y ? c1 + 1 : x < y ? (12 - y) * 4 : (12 - x) * 4 + 1;
    for (const [a, c, k] of all) if (a !== c1 && a !== c2 && c !== c1 && c !== c2) WM[i * 169 + k]++;
  }
}
const posted = q => (q === N - 2 ? 0.5 : q === N - 1 ? 1 : 0);
const snap = a => {
  for (let i = 0; i < 169; i++) a[i] = a[i] < 0.06 ? 0 : a[i] > 0.94 ? 1 : Math.round(a[i] * 20) / 20;
  return a;
};
const _pc = new Map();
/* Equity der Hand j gegen die Range r (169 Gewichte), mit Blockern */
function eqOne(j, r) {
  const b = j * 169;
  let num = 0,
    den = 0;
  for (let i = 0; i < 169; i++) {
    const w = WM[b + i] * r[i];
    if (w > 0) {
      num += w * EQ[b + i];
      den += w;
    }
  }
  return den ? num / den / 255 : 0.5;
}
/* Push-or-Fold: Position p geht All-in, jeder dahinter callt oder foldet (höchstens ein Caller) */
function solvePush(p) {
  const key = N + '|' + STACK + '|' + p;
  let o = _pc.get(key);
  if (o) return o;
  tables();
  const S = STACK,
    pp = posted(p),
    PQ = [0, 0.5, 1],
    cnt = [0, 0, 0];
  for (let q = p + 1; q < N; q++) cnt[q === N - 2 ? 1 : q === N - 1 ? 2 : 0]++;
  const P = new Float32Array(169).fill(0.5),
    C = PQ.map(() => new Float32Array(169).fill(0.2)),
    nP = new Float32Array(169),
    nC = PQ.map(() => new Float32Array(169));
  /* EV von Hand i als Push gegen die Call-Ranges C der Spieler dahinter */
  const pushEV = i => {
    const b = i * 169;
    let ev = 0,
      none = 1;
    for (let k = 0; k < 3; k++) {
      if (!cnt[k]) continue;
      const pq = PQ[k];
      let c = 0,
        e = 0;
      for (let j = 0; j < 169; j++) {
        const w = WM[b + j] * C[k][j];
        if (w > 0) {
          c += w;
          const x = EQ[b + j] / 255;
          e += w * (x * (S + 1.5 - pq) - (1 - x) * (S - pp));
        }
      }
      c /= 1225;
      e /= 1225;
      for (let n = 0; n < cnt[k]; n++) {
        ev += none * e;
        none *= 1 - c;
      }
    }
    return ev + none * 1.5;
  };
  /* EV von Hand j als Call gegen die Push-Range P */
  const callEV = (j, pq) => {
    const e = eqOne(j, P);
    return e * (S + 1.5 - pp) - (1 - e) * (S - pq);
  };
  for (let t = 0; t < 120; t++) {
    const a = 2 / (t + 2);
    for (let k = 0; k < 3; k++) {
      if (!cnt[k]) continue;
      const pq = PQ[k];
      for (let j = 0; j < 169; j++) {
        nC[k][j] = callEV(j, pq) > 0 ? 1 : 0;
      }
    }
    for (let i = 0; i < 169; i++) {
      nP[i] = pushEV(i) > 0 ? 1 : 0;
    }
    for (let i = 0; i < 169; i++) {
      P[i] += a * (nP[i] - P[i]);
      for (let k = 0; k < 3; k++) C[k][i] += a * (nC[k][i] - C[k][i]);
    }
  }
  /* EV relativ zum Fold (in bb) mit den Endstrategien, für die Bewertung */
  const evP = new Float32Array(169),
    evK = PQ.map(() => new Float32Array(169));
  for (let k = 0; k < 3; k++) {
    if (!cnt[k]) continue;
    const pq = PQ[k];
    for (let j = 0; j < 169; j++) {
      evK[k][j] = callEV(j, pq);
    }
  }
  for (let i = 0; i < 169; i++) {
    evP[i] = pushEV(i);
  }
  const Z = new Float32Array(169);
  o = {
    push: {r: snap(P), c: ZERO, ev: {fold: Z, raise: evP, allin: evP}},
    call: C.map((c, k) => ({r: ZERO, c: snap(c), ev: {fold: Z, call: evK[k]}}))
  };
  _pc.set(key, o);
  return o;
}
/* 20 bis 30 bb: p raist, q geht All-in, p callt oder foldet */
function solveReshove(p, q, os0) {
  const os = os0 || openSize(p),
    key = 'r|' + N + '|' + STACK + '|' + p + '|' + q + '|' + os;
  let o = _pc.get(key);
  if (o) return o;
  tables();
  const S = STACK,
    O = rfi(p),
    pp = posted(p),
    pq = posted(q),
    dead = 1.5 - pp - pq;
  /* Call bewerten statt pauschalem Aufschlag: Anteil am Pot nach dem Call mit der Equity gegen die Open-Range,
     gekürzt um das, was man ohne Position bzw. ohne Initiative nicht realisiert */
  const real = q === N - 2 ? 0.6 : q === N - 1 && p !== N - 2 ? 0.68 : 0.82,
    P2 = 2 * os + dead,
    evC = new Float32Array(169);
  /* spielbare Hände (suited, Paare, verbunden) realisieren mehr Equity als unverbundene Offsuit-Hände */
  const play = j => {
    const a = (j / 13) | 0,
      b = j % 13;
    if (a === b) return 0.04;
    const gap = Math.abs(a - b) - 1;
    return a < b ? 0.06 - (gap >= 3 ? 0.04 : 0) : gap >= 3 ? -0.12 : gap >= 1 ? -0.05 : 0;
  };
  for (let j = 0; j < 169; j++) {
    const b = j * 169;
    let tot = 0,
      e = 0;
    for (let i = 0; i < 169; i++) {
      const w = WM[b + i] * O[i];
      if (w > 0) {
        tot += w;
        e += (w * EQ[b + i]) / 255;
      }
    }
    evC[j] = tot ? (real + play(j)) * (e / tot) * P2 - os + pq : -1;
  }
  const evS = new Float32Array(169);
  const R = new Float32Array(169).fill(0.2),
    K = new Float32Array(169).fill(0.5),
    nR = new Float32Array(169),
    nK = new Float32Array(169);
  for (let t = 0; t < 160; t++) {
    const a = 2 / (t + 2);
    for (let j = 0; j < 169; j++) {
      const b = j * 169;
      let tot = 0,
        cw = 0,
        e = 0;
      for (let i = 0; i < 169; i++) {
        const w = WM[b + i] * O[i];
        if (w > 0) {
          tot += w;
          const k = w * K[i];
          cw += k;
          const x = EQ[b + i] / 255;
          e += k * (x * (S + pq + dead) - (1 - x) * (S - pq));
        }
      }
      evS[j] = tot ? ((tot - cw) * (os + 1.5 - pp) + e) / tot : -99;
      nR[j] = evS[j] > Math.max(0, evC[j]) ? 1 : 0;
    }
    for (let i = 0; i < 169; i++) {
      const e = eqOne(i, R);
      nK[i] = e * (S + os + dead) - (1 - e) * (S - os) > 0 ? 1 : 0;
    }
    for (let i = 0; i < 169; i++) {
      R[i] += a * (nR[i] - R[i]);
      K[i] += a * (nK[i] - K[i]);
    }
  }
  snap(R);
  snap(K);
  /* Call, wo er besser ist als Fold und als All-in; liegen All-in und Call fast gleichauf, wird gemischt */
  const c = new Float32Array(169);
  for (let i = 0; i < 169; i++) {
    if (evC[i] <= 0) continue;
    if (evC[i] >= evS[i] + 0.15) {
      c[i] = 1 - R[i];
    } else if (Math.abs(evC[i] - evS[i]) < 0.15) {
      R[i] = 0.5;
      c[i] = 0.5;
    }
  }
  /* EV relativ zum Fold: Reshove/Call für den Spieler dahinter, Call gegen den Reshove für den Eröffner */
  const evK = new Float32Array(169),
    Z = new Float32Array(169);
  for (let i = 0; i < 169; i++) {
    const e = eqOne(i, R);
    evK[i] = e * (S + os + dead) - (1 - e) * (S - os);
  }
  o = {
    open: {r: R, c, ev: {fold: Z, call: evC, raise: Float32Array.from(evS), allin: Float32Array.from(evS)}},
    call: {r: ZERO, c: K.map((x, i) => (O[i] > 0 ? x : 0)), ev: {fold: Z, call: evK}}
  };
  _pc.set(key, o);
  return o;
}
const baseRfi = p => (STACK < PF ? solvePush(p).push : rfiSpot(p));
const baseOpen = (h, o) =>
  STACK < PF
    ? solvePush(o).call[h === N - 2 ? 1 : h === N - 1 ? 2 : 0]
    : STACK < 40
      ? solveReshove(o, h).open
      : vsOpenSpot(h, o);
const base3 = (h, v) => (STACK < 40 ? solveReshove(h, v).call : vs3betSpot(h, v));
const spRfi = p => baseRfi(p);
const RL = t =>
  STACK >= 40
    ? {rfi: 'Raise', open: '3-Bet', '3bet': '4-Bet', cold: '4-Bet'}[t]
    : STACK >= PF && t === 'rfi'
      ? 'Raise'
      : 'All-in';
const TL = t =>
  STACK >= 40
    ? {rfi: 'Open-Raise', open: 'Gegen Open', '3bet': 'Gegen 3-Bet', cold: 'Open + 3-Bet vor dir'}[t]
    : STACK >= PF
      ? {rfi: 'Open-Raise', open: 'Gegen Open', '3bet': 'Gegen All-in'}[t]
      : {rfi: 'Open All-in', open: 'Gegen All-in'}[t];
