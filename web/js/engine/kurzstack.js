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
/* ---------- Gegen einen Open-All-in, während hinter dir noch Spieler sitzen (Version 168) ----------
   o geht mit os bb All-in. h kann folden, callen, raisen (isz) oder All-in gehen, danach darf jeder Spieler m dahinter der Reihe nach folden,
   mitgehen (C) oder, wenn h noch Chips hat, über h All-in gehen (J); h antwortet darauf mit Call oder Fold. Alle Züge von h werden zusammen gelöst
   (fiktives Spiel), damit SB und BB auf jeden Einsatz mit den passenden Händen reagieren. Jeder Zug hat dadurch seinen eigenen EV.
   Vereinfacht: Höchstens ein Spieler dahinter geht mit, danach wird bis zum River gecheckt; die Range von o ist seine Push-Range.
   stk = Stacks aller Spieler vor den Blinds, isz = Größe des Raises (0 = kein Raise). EV gegenüber Fold in bb. */
const JAM_NC = Array.from({length: 169}, (_, i) => (i % 14 ? (((i / 13) | 0) < i % 13 ? 4 : 12) : 6)),
  JAM_T = 100,
  JAM_W = 3e-4; /* Reste darunter zählen nicht als Teil einer Range */
const _jam = new Map(),
  /* Züge, die nur wenige Hundertstel bb auseinanderliegen, werden gemischt; so kommt die Rechnung schneller zur Ruhe */
  weich = d => Math.exp(d / 0.04);
/* Wer hat von dreien die beste Hand? Aus den Equitys zu zweit: Anteil des ersten; ab = erster gegen zweiten, ac, bc */
const drei1 = (ab, ac, bc) => {
  const x = ab * ac,
    s = x + (1 - ab) * bc + (1 - ac) * (1 - bc);
  return s > 1e-9 ? x / s : 1 / 3;
};
/* Gewinn eines Spielers mit Einsatz a gegen b und c (dead = tote Chips im Hauptpot): e3 = Anteil zu dritt, eb/ec = zu zweit gegen b bzw. c */
function dreiPot(a, b, c, dead, e3, eb, ec) {
  const m = Math.min(a, b, c),
    zb = Math.min(a, b) - m,
    zc = Math.min(a, c) - m;
  /* über dem Hauptpot spielen höchstens zwei weiter, der Rest geht zurück */
  return e3 * (3 * m + dead) - m + zb * (2 * eb - 1) + zc * (2 * ec - 1);
}
function gegenJam(o, h, stk, isz = 0) {
  const st = stk.map((x, p) => (p === o || p >= h ? Math.round(x * 100) / 100 : 0)),
    os = Math.min(st[o], Math.max(...stk.slice(o + 1))),
    key = ['gj', N, o, h, os, isz, ...st.slice(h)].join('|');
  let O = _jam.get(key);
  if (O) return O;
  tables();
  const S = st[h],
    hinten = [];
  for (let q = h + 1; q < N; q++) if (st[q] > 0) hinten.push(q);
  const tief = Math.max(0, ...hinten.map(q => st[q])),
    P = at(os, () => solvePush(o).push).r,
    V = () => new Float64Array(169),
    /* Equity jeder Hand gegen eine Range: [Anteil der Range an allen Händen des Gegners, Equity] */
    ge = v => {
      const M = V(),
        E = V();
      for (let i = 0; i < 169; i++) {
        const w = v[i];
        if (w < JAM_W) continue;
        for (let j = 0, b = i; j < 169; j++, b += 169) {
          const x = WM[b] * w;
          M[j] += x;
          E[j] += x * EQ[b];
        }
      }
      for (let j = 0; j < 169; j++) {
        E[j] = M[j] > 1e-9 ? E[j] / M[j] / 255 : 0.5;
        M[j] /= 1225;
      }
      return [M, E];
    },
    [M0, e0] = ge(P),
    /* o hält oft selbst hohe Karten, dann haben die Spieler dahinter seltener welche */
    frei = V(),
    /* mittlere Equity der Range v gegen o */
    gegenO = v => {
      let a = 0,
        b = 0;
      for (let i = 0; i < 169; i++) {
        const w = v[i] * JAM_NC[i] * M0[i];
        a += w * e0[i];
        b += w;
      }
      return b > 1e-12 ? a / b : 0.5;
    },
    zug = [{a: 'call', z: Math.min(os, S)}],
    mo = M0.reduce((a, x, i) => a + (x * JAM_NC[i]) / 1326, 0);
  for (let i = 0; i < 169; i++) frei[i] = mo > 1e-12 ? M0[i] / mo : 1;
  if (S > os && tief > os) {
    if (isz > os && isz < Math.min(S, tief)) zug.push({a: 'raise', z: isz});
    zug.push({a: 'allin', z: Math.min(S, tief)});
  }
  const po = posted(o),
    ph = posted(h),
    /* Anfang: Call-Range ohne Spieler dahinter */
    start = Float64Array.from(at(os, () => solvePush(o)).call[h === N - 2 ? 1 : h === N - 1 ? 2 : 0].c);
  for (const x of zug) {
    const c = Math.min(os, x.z);
    x.zu2 = i => e0[i] * (2 * c + 1.5 - po - ph) - c + ph;
    x.t = start.map(y => y / zug.length);
    x.u = V();
    x.m = hinten.map(q => ({
      q,
      pq: posted(q),
      zC: Math.min(Math.max(os, x.z), st[q]),
      /* All-in über h: nur wenn h und q beide mehr haben, als schon zu zahlen ist */
      e: x.a !== 'allin' && st[q] > Math.max(os, x.z) + 0.01 && S > x.z + 0.01 ? Math.min(S, st[q]) : 0,
      C: V(),
      J: V(),
      k: V().fill(0.5)
    }));
  }
  for (let it = 0; it <= JAM_T; it++) {
    const g = 3 / (it + 3),
      ende = it === JAM_T;
    for (const x of zug) {
      /* auch ein Einsatz, den h nie wählt, braucht eine Range: die Hände, die damit am wenigsten verlieren */
      const T = x.t.map((y, i) => y + (it ? 0.02 * Math.exp(Math.min(0, x.u[i] - x.best[i]) / 0.15) : 0)),
        [Mt, et] = ge(T),
        ko = gegenO(T),
        none = V().fill(1);
      x.u.fill(0);
      x.weiter = 1;
      for (const y of x.m) {
        const dead = 1.5 - po - ph - y.pq,
          [Mc, ec] = ge(y.C.map((v, i) => v * frei[i])),
          co = gegenO(y.C),
          J = y.e ? ge(y.J.map((v, i) => v * frei[i])) : null,
          jo = J ? gegenO(y.J) : 0,
          kr = J ? T.map((v, i) => v * y.k[i]) : null,
          best = J ? V() : null;
        let fr = 0;
        for (let i = 0; i < 169; i++) {
          let v = Mc[i] * (dreiPot(x.z, os, y.zC, dead, drei1(e0[i], ec[i], 1 - co), e0[i], ec[i]) + ph),
            j = 0;
          if (J) {
            const c = dreiPot(y.e, os, y.e, dead, drei1(e0[i], J[1][i], 1 - jo), e0[i], J[1][i]),
              f = -x.z;
            best[i] = 1 / (1 + weich(f - c));
            v += J[0][i] * (y.k[i] * c + (1 - y.k[i]) * f + ph);
            j = J[0][i];
          }
          x.u[i] += none[i] * v;
          none[i] *= Math.max(0, 1 - Mc[i] - j);
          fr += (JAM_NC[i] / 1326) * frei[i] * (y.C[i] + y.J[i]);
        }
        x.weiter *= 1 - fr;
        if (ende) continue;
        const [Mk, ek] = J ? ge(kr) : [],
          koK = J ? gegenO(kr) : 0;
        for (let j = 0; j < 169; j++) {
          /* Sicht von q: Fold = 0 */
          const mit = dreiPot(y.zC, x.z, os, dead, drei1(et[j], e0[j], ko), et[j], e0[j]) + y.pq;
          let drueber = -1e9;
          if (J) {
            const p = Mt[j] > 1e-12 ? Math.min(1, Mk[j] / Mt[j]) : 0,
              c = dreiPot(y.e, y.e, os, dead, drei1(ek[j], e0[j], koK), ek[j], e0[j]),
              f = e0[j] * (2 * os + x.z + dead) - os;
            drueber = p * c + (1 - p) * f + y.pq;
          }
          const hoch = Math.max(0, mit, drueber),
            wF = weich(-hoch),
            wC = weich(mit - hoch),
            wJ = weich(drueber - hoch),
            w = wF + wC + wJ;
          y.C[j] += g * (wC / w - y.C[j]);
          y.J[j] += g * (wJ / w - y.J[j]);
          if (J) y.k[j] += g * (best[j] - y.k[j]);
        }
      }
      for (let i = 0; i < 169; i++) x.u[i] += none[i] * x.zu2(i);
    }
    const B = V();
    for (let i = 0; i < 169; i++) B[i] = Math.max(0, ...zug.map(x => x.u[i]));
    for (const x of zug) x.best = B;
    if (ende) break;
    for (let i = 0; i < 169; i++) {
      const w = zug.reduce((s, x) => s + weich(x.u[i] - B[i]), weich(-B[i]));
      for (const x of zug) x.t[i] += g * (weich(x.u[i] - B[i]) / w - x.t[i]);
    }
  }
  /* Züge, die messbar schlechter sind als der beste (Reste aus den ersten Runden), fallen weg; Fold zählt mit */
  const F = new Map(zug.map(x => [x.a, new Float32Array(169)])),
    ev = {fold: new Float32Array(169)},
    B = zug[0].best;
  for (let i = 0; i < 169; i++) {
    const t = zug.map(x => (x.u[i] > B[i] - 0.03 ? x.t[i] : 0)),
      f = B[i] < 0.03 ? Math.max(0, 1 - zug.reduce((s, x) => s + x.t[i], 0)) : 0,
      s = t.reduce((a, b) => a + b, f);
    zug.forEach((x, k) => (F.get(x.a)[i] = s > 1e-6 ? t[k] / s : B[i] > 0 && x.u[i] === B[i] ? 1 : 0));
  }
  for (const x of zug) {
    snap(F.get(x.a));
    ev[x.a] = Float32Array.from(x.u);
  }
  const c = F.get('call'),
    A = F.get('allin'),
    R = F.get('raise');
  /* weiter = Anteil, zu dem nach diesem Zug hinten noch jemand mitgeht */
  O = {r: ZERO, c, ev: {fold: ev.fold, call: ev.call}, weiter: Object.fromEntries(zug.map(x => [x.a, 1 - x.weiter])), hinten, zug};
  if (A && !R) Object.assign(O, {r: A, ev: {...O.ev, raise: ev.allin}, weiter: {call: O.weiter.call, raise: O.weiter.allin}});
  if (R) Object.assign(O, {r: R.map((y, i) => Math.min(1, y + A[i])), k: A, kl: 'allin', ev});
  if (_jam.size > 400) _jam.clear();
  _jam.set(key, O);
  return O;
}
/* 20 bis 30 bb: p raist, q geht All-in, p callt oder foldet */
function solveReshove(p, q, os0) {
  const os = os0 || openSize(p),
    key = 'r|' + N + '|' + STACK + '|' + p + '|' + q + '|' + os + '|' + OPENZ;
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
    ? gegenJam(o, h, Array(N).fill(STACK))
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
