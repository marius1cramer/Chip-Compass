/* ---------- Drill „GTO + Population-Exploits“: Gegner spielen wie die typische Spielerpopulation ----------
   Recherchierte Abweichungen (Online-Cash, Micro/Small Stakes), im Modell:
   1. 3-Bets value-lastig: 3-Bet-Bluffs (Hände unter 50 % Equity gegen die Open-Range) nur halb so oft.
   2. Blinds verteidigen zu wenig gegen Steals (CO, BTN, SB): SB foldet zusätzlich 20 %, BB 12 % seiner schwächsten Weiterspiel-Kombos.
   3./4. Gegen 3-Bets wird seltener ge-4-bettet (4-Bet-Ratio 1–2): QQ+ und AK immer, alle anderen 4-Bet-Hände nur halb so oft;
      der Rest callt (ab 33 % Equity gegen die 3-Bet-Range) oder foldet.
   Postflop (Solver, popAdjust in core/solver.cpp): große River-Bets und River-Raises kaum mit Bluffs, Check-Raises value-lastig,
   Turn wird zu oft aufgegeben, Turn-Overbets selten Bluffs. Gewertet wird nach der besten Antwort auf dieses Gegnerspiel. */
const PREM = new Uint8Array(169);
[0, 14, 28, 1, 13].forEach(i => (PREM[i] = 1)); /* AA KK QQ AKs AKo */
const nCombo = i => {
  const a = (i / 13) | 0,
    b = i % 13;
  return a === b ? 6 : a < b ? 4 : 12;
};
let POPX = false;
const _pop = new Map();
function pp(o, k) {
  return POPX ? popPair(o, k) : prePair(o, k);
}
/* nimmt „share“ der Weiterspiel-Kombos (Raise + Call) weg, von den schwächsten Händen (nach eq) aufwärts; keep schützt Hände */
function cutWeak(r, c, eq, share, keep) {
  let tot = 0;
  for (let i = 0; i < 169; i++) tot += (r[i] + c[i]) * nCombo(i);
  let need = share * tot;
  const idx = [...Array(169).keys()].filter(i => r[i] + c[i] > 0 && !(keep && keep[i])).sort((x, y) => eq[x] - eq[y]);
  for (const i of idx) {
    if (need <= 0) break;
    const w = (r[i] + c[i]) * nCombo(i),
      f = Math.min(1, need / w);
    r[i] *= 1 - f;
    c[i] *= 1 - f;
    need -= w * f;
  }
}
function popPair(o, k) {
  const key = N + '|' + preGet().d + '|' + o + '-' + k;
  let y = _pop.get(key);
  if (y) return y;
  const x = prePair(o, k),
    eW = eqVs(rfi(o)),
    e3 = eqVs(x.open.r);
  const or = Float32Array.from(x.open.r),
    oc = Float32Array.from(x.open.c);
  for (let i = 0; i < 169; i++) if (or[i] > 0 && eW[i] < 0.5 && !PREM[i]) or[i] *= 0.5;
  if (k >= N - 2 && o >= N - 4 && o < k) cutWeak(or, oc, eW, k === N - 2 ? 0.2 : 0.12, PREM);
  const vr = Float32Array.from(x.v3.r),
    vc = Float32Array.from(x.v3.c);
  if (!x.j4)
    for (let i = 0; i < 169; i++)
      if (vr[i] > 0 && !PREM[i]) {
        const m = vr[i] * 0.5;
        vr[i] -= m;
        if (e3[i] >= 0.33) vc[i] = Math.min(1, vc[i] + m);
      }
  y = {
    j4: x.j4,
    open: Object.assign({}, x.open, {r: or, c: oc}),
    v3: Object.assign({}, x.v3, {r: vr, c: vc}),
    v4: x.v4,
    v5: x.v5,
    jc: x.jc
  };
  _pop.set(key, y);
  return y;
}
function evNodePop(nd) {
  POPX = true;
  try {
    return evNode(nd);
  } finally {
    POPX = false;
  }
}
/* Lösung gegen die Population. Das EV-Modell weicht schon gegen GTO-Gegner etwas von den Charts ab; damit nur die
   Population zählt, gilt: Wert einer Aktion = −(Verlust laut GTO-Bewertung, 0 für Aktionen des Charts)
   + (EV gegen die Population − EV gegen GTO). Aktionen bis 0,15 bb unter der besten zählen mit, unter ihnen bleiben
   die GTO-Häufigkeiten; die Lösung weicht also nur ab, wo der Exploit wirklich etwas bringt. */
const POPTOL = 0.15;
function popSpot(sp, ext) {
  const t = sp && sp.node && sp.node.t;
  if (!['rfi', 'open', 'v3', 'v4', 'v5'].includes(t)) return null;
  if (ext && ext.S != null && ext.S < 40) return null;
  const eg = evNode(sp.node),
    ep = evNodePop(sp.node),
    r = new Float32Array(169),
    c = new Float32Array(169),
    A = ['fold', 'call', 'raise'].filter(a => a === 'fold' || (eg[a] && ep[a]));
  const ev = {};
  for (const a of A) ev[a] = new Float32Array(169);
  for (let i = 0; i < 169; i++) {
    const g = {raise: sp.r[i], call: sp.c ? sp.c[i] : 0};
    g.fold = Math.max(0, 1 - g.raise - g.call);
    const G = a => (a === 'fold' ? 0 : eg[a][i]),
      P = a => (a === 'fold' ? 0 : ep[a][i]);
    let ref = -1e9;
    for (const a of A) if (g[a] >= 0.05) ref = Math.max(ref, G(a));
    if (ref < -1e8) for (const a of A) ref = Math.max(ref, G(a));
    const E = {};
    for (const a of A) E[a] = -(g[a] >= 0.05 ? 0 : Math.max(0, ref - G(a))) + (P(a) - G(a));
    const f0 = E.fold;
    for (const a of A) {
      E[a] -= f0;
      ev[a][i] = E[a];
    } /* relativ zum Fold wie bei GTO */
    const best = Math.max(...A.map(a => E[a])),
      top = A.filter(a => E[a] >= best - POPTOL);
    let gs = 0;
    for (const a of top) gs += g[a] || 0;
    const w = a => (gs > 0.02 ? (g[a] || 0) / gs : E[a] === best ? 1 : 0);
    let ws = 0;
    for (const a of top) ws += w(a);
    const W = a => (ws > 0 ? w(a) / ws : 0);
    if (top.includes('raise')) r[i] = W('raise');
    if (top.includes('call')) c[i] = W('call');
  }
  /* All-in-EV (nur zur Anzeige) wie bei GTO mitgeben */
  if (eg.allin && ep.allin) {
    ev.allin = new Float32Array(169);
    for (let i = 0; i < 169; i++) ev.allin[i] = ep.allin[i];
  }
  return Object.assign({}, sp, {r, c, ev, popOf: sp});
}
const POPWHY = {
  rfi: 'Spieler hinter dir 3-betten seltener und fast nur mit Value, die Blinds folden zu oft gegen Steals.',
  open: 'Der Eröffner 4-bettet seltener (vor allem mit QQ+ und AK) und callt deine 3-Bet eher: du wirst seltener aus dem Pot ge-4-bettet.',
  v3: '3-Bets der Population sind value-lastig (wenig Bluffs): öfter folden, 4-Bets eher mit Value.',
  v4: '4-Bets der Population sind fast nur Value (QQ+, AK).',
  v5: '5-Bet-All-ins der Population sind fast nur Value.'
};
function popNote(ps, idx, rl) {
  const g = ps.popOf,
    f = Math.max(0, 1 - g.r[idx] - g.c[idx]),
    P = x => Math.round(x * 100) + ' %';
  return `<p class="lbl" style="margin-top:6px"><b>Exploit gegen die Population.</b> ${POPWHY[ps.node.t] || ''} GTO zum Vergleich: ${[g.r[idx] > 0 ? `${rl} ${P(g.r[idx])}` : null, g.c[idx] > 0 ? `Call ${P(g.c[idx])}` : null, f > 0 ? `Fold ${P(f)}` : null].filter(Boolean).join(' · ')}.</p>`;
}
function evNode(nd) {
  const key = (POPX ? 'P|' : '') + N + '|' + nd.d + '|' + nd.t + '|' + nd.o + '|' + (nd.k ?? '');
  let r = _evc.get(key);
  if (r) return r;
  r = at(nd.d, () => {
    const {t, o, k} = nd;
    let n;
    if (t === 'v3') n = ev3(o, k);
    else if (t === 'v5') {
      const g = geo(o, k),
        {x, S, fb, D} = g,
        eJ = eqVs(vmul(x.open.r, x.v4.r));
      n = {fold: vmap(() => -fb), call: vmap(i => eJ[i] * (2 * S + D) - S)};
    } else if (t === 'v4') {
      const g = geo(o, k),
        {x, S, tb, fb, D} = g,
        F4 = vmul(rfi(o), x.v3.r),
        eF = eqVs(F4);
      if (x.j4) {
        const c = vmap(i => eF[i] * (2 * S + D) - S);
        n = {fold: vmap(() => -tb), call: c, raise: c, allin: c};
      } else {
        const rk = g.kIP ? 'ip' : 'oop',
          m4 = rk === 'oop' ? MG.m4oop : 0.02,
          s5 = shareIn(F4, x.v5.c),
          e5 = eqVs(vmul(F4, x.v5.c));
        const jam = vmap(i => (1 - s5[i]) * (fb + D) + s5[i] * (e5[i] * (2 * S + D) - S));
        n = {
          fold: vmap(() => -tb),
          call: vmap(i => (eF[i] * realz(i, rk, g.spr4, 'c') - m4) * (2 * fb + D) - fb),
          raise: jam,
          allin: jam
        };
      }
    } else if (t === 'open') {
      const g = geo(o, k),
        {x, S, os, tb, fb, D} = g,
        W = rfi(o),
        eW = eqVs(W),
        role = g.kIP ? 'ip' : k === N - 2 ? 'sb' : 'oop',
        r3 = g.kIP ? 'ip' : 'oop';
      const need = (k === N - 1 ? 0 : MG.sq * (N - 1 - k)) + (k === N - 2 ? MG.sbm : 0),
        spr1 = (S - os) / (2 * os + D);
      const call = vmap(i => (eW[i] * realz(i, role, spr1) - need) * (2 * os + D) - os);
      const v3r = x.v3.r,
        v3c = x.v3.c,
        s4 = shareIn(W, v3r),
        sC = shareIn(W, v3c),
        eC = eqVs(vmul(W, v3c)),
        F4 = vmul(W, v3r),
        eF = eqVs(F4);
      let cont;
      if (x.j4) cont = vmap(i => Math.max(-tb, eF[i] * (2 * S + D) - S));
      else {
        const s5 = shareIn(F4, x.v5.c),
          e5 = eqVs(vmul(F4, x.v5.c)),
          m4 = r3 === 'oop' ? MG.m4oop : 0.02;
        cont = vmap(i =>
          Math.max(
            -tb,
            (eF[i] * realz(i, r3, g.spr4, 'c') - m4) * (2 * fb + D) - fb,
            (1 - s5[i]) * (fb + D) + s5[i] * (e5[i] * (2 * S + D) - S)
          )
        );
      }
      const raise = vmap(
        i =>
          (1 - s4[i] - sC[i]) * (os + D) +
          sC[i] * (eC[i] * realz(i, r3, g.spr3, 1) * (2 * tb + D) - tb) +
          s4[i] * cont[i]
      );
      const jc = x.jc,
        sA = shareIn(W, jc),
        eA = eqVs(vmul(W, jc)),
        allin = vmap(i => (1 - sA[i]) * (os + D) + sA[i] * (eA[i] * (2 * S + D) - S));
      n = {fold: vmap(() => -posted(k)), call, raise, allin};
    } else {
      /* Open-Raise: Spieler dahinter antworten der Reihe nach nach ihren Charts */
      const p = o,
        os = p === N - 2 ? 3 : 2.5,
        S = STACK,
        alive = new Float32Array(169).fill(1),
        acc = new Float32Array(169);
      for (let q = p + 1; q < N; q++) {
        const x = pp(p, q),
          D = 1.5 - posted(p) - posted(q),
          kIP = q <= N - 3 || (p === N - 2 && q === N - 1),
          spr1 = (S - os) / (2 * os + D);
        const sC = shareIn(ONE, x.open.c),
          sR = shareIn(ONE, x.open.r),
          eC = eqVs(x.open.c),
          b3 = ev3(p, q);
        for (let i = 0; i < 169; i++) {
          const cn = eC[i] * realz(i, kIP ? 'oop' : 'ip', spr1) * (2 * os + D) - os,
            best = Math.max(b3.fold[i], b3.call[i], b3.raise[i]);
          acc[i] += alive[i] * (sC[i] * cn + sR[i] * best);
          alive[i] *= Math.max(0, 1 - sC[i] - sR[i]);
        }
      }
      n = {fold: vmap(() => -posted(p)), raise: vmap(i => acc[i] + alive[i] * (1.5 - posted(p)))};
    }
    /* relativ zum Fold */
    const out = {};
    for (const a in n) {
      const f = n.fold;
      out[a] = vmap(i => n[a][i] - f[i]);
    }
    return out;
  });
  _evc.set(key, r);
  return r;
}
const _evc = new Map();
/* EV-Verlust in bb → Kategorie */
const LOSSQ = [0.1, 0.35, 1];
/* Open-Raise bei 15–39 bb: Spieler dahinter callen oder gehen All-in nach der Reshove-Lösung, du antwortest bestmöglich */
const _rsev = new Map();
/* os0: andere Raise-Größe, für den kleinen Raise unter 15 bb neben dem All-in (raise2) */
function evRfiShort(p, os0) {
  const key = N + '|' + STACK + '|' + p + '|' + (os0 || '');
  let r = _rsev.get(key);
  if (r) return r;
  const S = STACK,
    os = os0 || openSize(p),
    alive = new Float32Array(169).fill(1),
    acc = new Float32Array(169);
  for (let q = p + 1; q < N; q++) {
    const rs = solveReshove(p, q, os),
      D = 1.5 - posted(p) - posted(q),
      kIP = q <= N - 3 || (p === N - 2 && q === N - 1),
      spr = (S - os) / (2 * os + D);
    const sR = shareIn(ONE, rs.open.r),
      sC = shareIn(ONE, rs.open.c),
      eC = eqVs(rs.open.c);
    for (let i = 0; i < 169; i++) {
      const cn = eC[i] * realz(i, kIP ? 'oop' : 'ip', spr) * (2 * os + D) - os,
        jn = Math.max(-os, rs.call.ev.call[i] - os);
      acc[i] += alive[i] * (sC[i] * cn + sR[i] * jn);
      alive[i] *= Math.max(0, 1 - sC[i] - sR[i]);
    }
  }
  const pe = solvePush(p).push.ev.raise;
  r = {
    fold: new Float32Array(169),
    raise: vmap(i => acc[i] + alive[i] * (1.5 - posted(p)) + posted(p)),
    allin: Float32Array.from(pe)
  };
  _rsev.set(key, r);
  return r;
}
/* Gegen einen Raise auf os bei 15 bis 39 bb, mit kleiner 3-Bet auf t3 neben dem All-in (Näherung): kleines Gleichgewicht zwischen dir (h) und dem
   Eröffner o. Du foldest, callst, 3-bettest klein oder gehst All-in; gegen die kleine 3-Bet foldet, callt oder pusht o, gegen das All-in callt oder
   foldet er. Der Wert des Calls kommt aus solveReshove. Rückgabe: sp = Chart (r = alle Raises, k = davon der kleine, ev je Aktion gegenüber Fold),
   f/c/j = Antwort von o auf die kleine 3-Bet, jc = sein Call gegen dein All-in, O = seine Range, R = deine Range mit der kleinen 3-Bet,
   call = EV deines Calls gegen sein All-in danach */
const _k3 = new Map();
function kleinDrei(o, h, os, t3) {
  const S = STACK,
    key = [N, S, o, h, os, t3, OPENZ].join('|');
  let r = _k3.get(key);
  if (r) return r;
  const O = rfi(o),
    ph = posted(h),
    D = 1.5 - posted(o) - ph,
    kIP = h <= N - 3 || (o === N - 2 && h === N - 1),
    spr = (S - t3) / (2 * t3 + D),
    evC = solveReshove(o, h, os).open.ev.call,
    neu = x => new Float32Array(169).fill(x),
    X = [0.1, 0.1, 0.4, 0.4].map(neu),
    A = [0.5, 0.2, 0.3].map(neu),
    H = neu(0.5),
    K = neu(0.5),
    eqTeil = (R, T) => eqVs(vmap(i => R[i] * T[i] + 1e-7)),
    wert = () => {
      const [, c, j] = A,
        sC = shareIn(O, c),
        sJ = shareIn(O, j),
        sK = shareIn(O, K),
        eC = eqTeil(O, c),
        eJ = eqTeil(O, j),
        eK = eqTeil(O, K),
        call = vmap(i => eJ[i] * (2 * S + D) - S + t3);
      return {
        call,
        allin: vmap(i => (1 - sK[i]) * (os + D) + sK[i] * (eK[i] * (2 * S + D) - S) + ph),
        klein: vmap(
          i =>
            (1 - sC[i] - sJ[i]) * (os + D) +
            sC[i] * (eC[i] * realz(i, kIP ? 'ip' : 'oop', spr, 1) * (2 * t3 + D) - t3) +
            sJ[i] * (Math.max(0, call[i]) - t3) +
            ph
        )
      };
    };
  for (let t = 0; t < 100; t++) {
    const g = 2 / (t + 3),
      w = wert(),
      R = vmap(i => X[0][i] + 1e-5),
      sH = shareIn(R, H),
      eR = eqVs(R),
      eH = eqVs(vmul(R, H)),
      eA = eqVs(vmap(i => X[1][i] + 1e-5));
    for (let i = 0; i < 169; i++) {
      const v = [w.klein[i], w.allin[i], evC[i], 0],
        m = v.indexOf(Math.max(...v)),
        u = [
          -os,
          eR[i] * realz(i, kIP ? 'oop' : 'ip', spr, 1) * (2 * t3 + D) - t3,
          (1 - sH[i]) * (t3 + D) + sH[i] * (eH[i] * (2 * S + D) - S)
        ],
        n = u.indexOf(Math.max(...u));
      for (let y = 0; y < 4; y++) X[y][i] += g * ((y === m ? 1 : 0) - X[y][i]);
      for (let y = 0; y < 3; y++) A[y][i] += g * ((y === n ? 1 : 0) - A[y][i]);
      H[i] += g * ((w.call[i] > 0 ? 1 : 0) - H[i]);
      K[i] += g * ((eA[i] * (2 * S + D) - S > -os ? 1 : 0) - K[i]);
    }
  }
  const w = wert();
  /* Chart: Reste aus den ersten Durchgängen weg (Aktionen, die klar schlechter sind als die beste), dann auf 5 % gerundet, der Rest geht an die
     häufigste Aktion */
  const k = neu(0),
    rr = neu(0),
    c = neu(0);
  for (let i = 0; i < 169; i++) {
    const v = [w.klein[i], w.allin[i], evC[i], 0],
      b = Math.max(...v) - LOSSQ[0],
      p = X.map((x, y) => (v[y] < b ? 0 : x[i])),
      sum = p.reduce((x, y) => x + y, 0),
      q = p.map(x => (sum > 0 && x / sum >= 0.06 ? Math.round((x / sum) * 20) / 20 : 0)),
      m = sum > 0 ? p.indexOf(Math.max(...p)) : v.indexOf(Math.max(...v));
    q[m] += 1 - q.reduce((x, y) => x + y, 0);
    k[i] = q[0];
    rr[i] = Math.min(1, q[0] + q[1]);
    c[i] = q[2];
  }
  r = {
    sp: {r: rr, k, kl: 'raise3', c, ev: {fold: ZERO, call: evC, raise: w.allin, allin: w.allin, raise3: w.klein}},
    f: A[0],
    c: A[1],
    j: A[2],
    jc: K,
    O,
    R: k.some(x => x > 0) ? vmap(i => k[i] + 1e-4) : ONE,
    call: w.call
  };
  _k3.set(key, r);
  return r;
}
/* Chart gegen einen Raise bei 15 bis 39 bb; t3 = 0: keine kleine 3-Bet möglich, dann nur All-in, Call oder Fold */
const offenKurz = (o, h, os, t3) => (t3 ? kleinDrei(o, h, os, t3).sp : solveReshove(o, h, os).open);
/* Chart gegen eine 4-Bet mit der kleinen 5-Bet auf z: ihr Anteil kommt aus fuenfBet, der Rest der Hand folgt dem Chart ohne sie (basis) */
const _s5 = new Map();
function fuenfSpot(o, k, z) {
  const key = [N, STACK, o, k, z].join('|');
  let sp = _s5.get(key);
  if (sp) return sp;
  const f = fuenfBet(o, k, z, STACK),
    x = prePair(o, k),
    b = x.v4,
    p = snap(vmap(i => (x.open.r[i] > 0 ? f.P[i] : 0)));
  sp = {
    r: vmap(i => p[i] + (1 - p[i]) * b.r[i]),
    k: p,
    kl: 'raise5',
    c: vmap(i => (1 - p[i]) * b.c[i]),
    ev: Object.assign({}, evNode(b.node), {raise5: f.ev}),
    node: b.node,
    contEq: b.contEq,
    basis: b
  };
  _s5.set(key, sp);
  return sp;
}
/* Kleine 5-Bet auf z beim effektiven Stack S (Näherung, die Charts spielen gegen eine 4-Bet nur All-in, Call oder Fold): kleines Gleichgewicht
   wie bei icmZusatzOpen. Du spielst sie mit den Händen, für die sie besser wäre als die beste andere Aktion; der 4-Bettor o foldet, callt oder geht
   All-in, je nachdem was gegen diese Range am meisten bringt. Rückgabe: ev = Wert je Hand gegenüber Fold, f/c/j = Antwort von o je Hand,
   F4 = 4-Bet-Range, R = deine Range, P = Anteil der 5-Bet je Hand, call = EV gegen das All-in */
const _e5 = new Map();
function fuenfBet(o, k, z, S) {
  const key = [N, S, o, k, z].join('|');
  let r = _e5.get(key);
  if (r) return r;
  r = at(S, () => {
    const {x, tb, fb, D, kIP} = geo(o, k),
      F4 = vmul(rfi(o), x.v3.r),
      E = evNode(x.v4.node),
      statt = vmap(i => Math.max(0, E.call[i], E.raise[i])),
      spr = (S - z) / (2 * z + D),
      A = [0.4, 0.3, 0.3].map(y => new Float32Array(169).fill(y)),
      P = Float32Array.from(x.v4.r),
      H = new Float32Array(169).fill(0.5),
      Rng = () => vmap(i => x.open.r[i] * P[i] + 1e-4),
      wert = () => {
        const [, c, j] = A,
          sC = shareIn(F4, c),
          sJ = shareIn(F4, j),
          eC = eqVs(vmap(i => F4[i] * c[i] + 1e-7)),
          eJ = eqVs(vmap(i => F4[i] * j[i] + 1e-7)),
          jam = vmap(i => eJ[i] * (2 * S + D) - S + z);
        return {
          call: jam,
          ev: vmap(
            i =>
              (1 - sC[i] - sJ[i]) * (fb + D) +
              sC[i] * (eC[i] * realz(i, kIP ? 'ip' : 'oop', spr, 'a') * (2 * z + D) - z) +
              sJ[i] * (Math.max(0, jam[i]) - z) +
              tb
          )
        };
      };
    for (let t = 0; t < 120; t++) {
      const g = 2 / (t + 3),
        R = Rng(),
        rc = vmul(R, H),
        sH = shareIn(R, H),
        eR = eqVs(R),
        eH = eqVs(rc),
        w = wert();
      for (let i = 0; i < 169; i++) {
        const v = [
            -fb,
            eR[i] * realz(i, kIP ? 'oop' : 'ip', spr, 'c') * (2 * z + D) - z,
            (1 - sH[i]) * (z + D) + sH[i] * (eH[i] * (2 * S + D) - S)
          ],
          m = v.indexOf(Math.max(...v));
        for (let y = 0; y < 3; y++) A[y][i] += g * ((y === m ? 1 : 0) - A[y][i]);
        H[i] += g * ((w.call[i] > 0 ? 1 : 0) - H[i]);
        P[i] += g * ((w.ev[i] > statt[i] ? 1 : 0) - P[i]);
      }
    }
    return Object.assign({f: A[0], c: A[1], j: A[2], F4, R: Rng(), P}, wert());
  });
  _e5.set(key, r);
  return r;
}
const typeOK = t => (t === 'cold' ? STACK >= 40 : t !== '3bet' || STACK >= PF);
const playedPct = sp => {
  let t = 0;
  for (let i = 0; i < 169; i++) {
    const a = (i / 13) | 0,
      b = i % 13;
    t += (sp.r[i] + sp.c[i]) * (a === b ? 6 : a < b ? 4 : 12);
  }
  return t / 1326;
};

function cls(h) {
  const r1 = h[0] >> 2,
    r2 = h[1] >> 2,
    hi = Math.max(r1, r2),
    lo = Math.min(r1, r2),
    i = 12 - hi,
    j = 12 - lo;
  return hi === lo ? i * 13 + i : (h[0] & 3) === (h[1] & 3) ? i * 13 + j : j * 13 + i;
}
function clsName(idx) {
  const i = (idx / 13) | 0,
    j = idx % 13;
  return i === j ? RANKS[i] + RANKS[i] : i < j ? RANKS[i] + RANKS[j] + 's' : RANKS[j] + RANKS[i] + 'o';
}
function deck() {
  const d = [...Array(52).keys()];
  for (let i = 51; i > 0; i--) {
    const j = rnd(i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

const M = 400000;
function strHigh(m) {
  for (let h = 12; h >= 4; h--) if (((m >> (h - 4)) & 31) === 31) return h;
  return (m & 0x100f) === 0x100f ? 3 : -1;
}
function topK(m, k) {
  let v = 0;
  for (let r = 12; r >= 0 && k > 0; r--)
    if (m & (1 << r)) {
      v = v * 13 + r;
      k--;
    }
  return v;
}
function evalHand(cs) {
  let rm = 0;
  const cnt = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    sm = [0, 0, 0, 0],
    sc = [0, 0, 0, 0];
  for (let n = 0; n < cs.length; n++) {
    const c = cs[n],
      r = c >> 2,
      s = c & 3;
    cnt[r]++;
    rm |= 1 << r;
    sm[s] |= 1 << r;
    sc[s]++;
  }
  let fs = -1;
  for (let s = 0; s < 4; s++) if (sc[s] >= 5) fs = s;
  if (fs >= 0) {
    const sh = strHigh(sm[fs]);
    if (sh >= 0) return 8 * M + sh;
  }
  let q = -1,
    t1 = -1,
    t2 = -1,
    p1 = -1,
    p2 = -1;
  for (let r = 12; r >= 0; r--) {
    const n = cnt[r];
    if (n === 4) q = r;
    else if (n === 3) {
      if (t1 < 0) t1 = r;
      else if (t2 < 0) t2 = r;
    } else if (n === 2) {
      if (p1 < 0) p1 = r;
      else if (p2 < 0) p2 = r;
    }
  }
  if (q >= 0) return 7 * M + q * 13 + topK(rm & ~(1 << q), 1);
  if (t1 >= 0 && (t2 >= 0 || p1 >= 0)) return 6 * M + t1 * 13 + Math.max(t2, p1);
  if (fs >= 0) return 5 * M + topK(sm[fs], 5);
  const sh = strHigh(rm);
  if (sh >= 0) return 4 * M + sh;
  if (t1 >= 0) return 3 * M + t1 * 169 + topK(rm & ~(1 << t1), 2);
  if (p1 >= 0 && p2 >= 0) return 2 * M + p1 * 2197 + p2 * 169 + topK(rm & ~(1 << p1) & ~(1 << p2), 1);
  if (p1 >= 0) return M + p1 * 2197 + topK(rm & ~(1 << p1), 3);
  return topK(rm, 5);
}
const CAT = [
  'High Card',
  'ein Paar',
  'zwei Paare',
  'einen Drilling',
  'eine Straße',
  'einen Flush',
  'ein Full House',
  'einen Vierling',
  'einen Straight Flush'
];
const catName = v => CAT[(v / M) | 0];

function combosOf(w, dead) {
  const out = [];
  for (let a = 0; a < 52; a++) {
    if (dead[a]) continue;
    for (let b = a + 1; b < 52; b++) {
      if (dead[b]) continue;
      const x = w[cls([a, b])];
      if (x > 0) out.push({a, b, w: x});
    }
  }
  return out;
}
function lowerB(arr, x) {
  let lo = 0,
    hi = arr.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (arr[m] < x) lo = m + 1;
    else hi = m;
  }
  return lo;
}
function upperB(arr, x) {
  let lo = 0,
    hi = arr.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (arr[m] <= x) lo = m + 1;
    else hi = m;
  }
  return lo;
}
/* Equity jeder Kombo aus vC gegen die Range hC */
function strengths(vC, hC, board) {
  const n = vC.length,
    acc = new Float64Array(n),
    cn = new Uint16Array(n),
    used = new Uint8Array(52);
  board.forEach(c => (used[c] = 1));
  const rest = [];
  for (let c = 0; c < 52; c++) if (!used[c]) rest.push(c);
  let runs = [];
  if (board.length >= 5) runs = [[]];
  else if (board.length === 4) runs = rest.map(c => [c]);
  else
    for (let k = 0; k < 36; k++) {
      const i = rnd(rest.length);
      let j = rnd(rest.length - 1);
      if (j >= i) j++;
      runs.push([rest[i], rest[j]]);
    }
  for (const run of runs) {
    const full = board.concat(run),
      bl = new Uint8Array(52);
    run.forEach(c => (bl[c] = 1));
    const arr = [];
    for (const h of hC) {
      if (bl[h.a] || bl[h.b]) continue;
      arr.push([evalHand([h.a, h.b, ...full]), h.w]);
    }
    arr.sort((x, y) => x[0] - y[0]);
    const m = arr.length,
      rk = new Float64Array(m),
      pre = new Float64Array(m + 1);
    for (let i = 0; i < m; i++) {
      rk[i] = arr[i][0];
      pre[i + 1] = pre[i] + arr[i][1];
    }
    const tot = pre[m];
    if (tot <= 0) continue;
    for (let i = 0; i < n; i++) {
      const v = vC[i];
      if (bl[v.a] || bl[v.b]) continue;
      const r = evalHand([v.a, v.b, ...full]),
        lo = lowerB(rk, r),
        hi = upperB(rk, r);
      acc[i] += (pre[lo] + 0.5 * (pre[hi] - pre[lo])) / tot;
      cn[i]++;
    }
  }
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = cn[i] ? acc[i] / cn[i] : 0.5;
  return out;
}
function heroEquity(hero, vC, board, iters) {
  iters = iters || 700;
  const list = vC.filter(v => v.a !== hero[0] && v.a !== hero[1] && v.b !== hero[0] && v.b !== hero[1]),
    cum = [];
  let tot = 0;
  for (const v of list) {
    tot += v.w;
    cum.push(tot);
  }
  if (!list.length || tot <= 0) return 0.5;
  let win = 0;
  const used = new Uint8Array(52);
  for (let it = 0; it < iters; it++) {
    const v = list[Math.min(list.length - 1, lowerB(cum, Math.random() * tot))];
    used.fill(0);
    board.forEach(c => (used[c] = 1));
    used[hero[0]] = used[hero[1]] = used[v.a] = used[v.b] = 1;
    const full = board.slice();
    while (full.length < 5) {
      const c = rnd(52);
      if (!used[c]) {
        used[c] = 1;
        full.push(c);
      }
    }
    const h = evalHand([hero[0], hero[1], ...full]),
      o = evalHand([v.a, v.b, ...full]);
    win += h > o ? 1 : h === o ? 0.5 : 0;
  }
  return win / iters;
}
/* Strategie des Gegners nach dem Flop: s = Equity seiner Hand gegen deine Range */
function policy(s, c) {
  if (c.toCall > 0) {
    const req = c.toCall / (c.pot + c.toCall),
      m = s - req - 0.1;
    let pr = 0;
    if (c.canRaise) {
      if (s >= 0.88) pr = 0.45;
      else if (s < 0.3 && c.street < 2) pr = 0.08;
      else if (s < 0.15 && c.street === 2) pr = 0.06;
    }
    const pc = m > 0.08 ? 1 : m > -0.04 ? 0.5 : c.street < 2 && m > -0.12 ? 0.15 : 0;
    return {raise: pr, call: (1 - pr) * pc, fold: (1 - pr) * (1 - pc)};
  }
  let pb, big;
  const cb = c.agg && c.street === 0;
  if (s >= 0.78) {
    pb = 0.85;
    big = 0.6;
  } else if (s >= 0.6) {
    pb = 0.5;
    big = 0.25;
  } else if (s >= 0.4) {
    pb = cb ? 0.35 : 0.12;
    big = 0.1;
  } else {
    pb = c.street === 2 ? 0.2 : cb ? 0.45 : 0.28;
    big = c.street === 2 ? 0.6 : 0.35;
  }
  return {betS: pb * (1 - big), betB: pb * big, check: 1 - pb};
}
function gradeMine(sp, idx, act, ext) {
  if (ext && ext.D && SET.L.d.pop) {
    const ps = popSpot(sp.basis || sp, ext);
    if (ps) {
      const res = gradePre(ps, idx, act, ext);
      res.popSp = ps;
      return res;
    }
  }
  return gradePre(sp, idx, act, ext);
}
function gradePre(sp, idx, act, ext) {
  /* sp.k: Anteil des kleinen Raises (Aktion sp.kl), er steckt in sp.r. Bewertet wird jede Größe für sich */
  const kl = sp.k ? sp.kl : null,
    k = kl ? sp.k[idx] : 0,
    r = sp.r[idx] - k,
    c = sp.c[idx],
    f = Math.max(0, 1 - r - k - c),
    fr = Object.assign({raise: r, call: c, fold: f}, kl ? {[kl]: k} : {}),
    AKT = kl ? ['fold', 'call', 'raise', kl] : ['fold', 'call', 'raise'],
    ce = sp.contEq,
    mx = ce ? Math.max(r + k + c, f) : Math.max(r, k, c, f);
  /* Limp und All-in kommen in den Charts nicht vor (Häufigkeit 0), außer All-in liegt bei diesem Stack in der Push-Range */
  if (act === 'allin' && sp.aiEq) act = 'raise';
  if (act === 'call' && sp.callEq) act = 'raise';
  let x = fr[act];
  if (x === undefined) x = 0;
  /* gegen eine 4-Bet ist nach einem Call kaum noch Stack übrig: Call und All-in sind fast gleich viel wert */
  if (ce && act !== 'fold' && act !== 'limp') x = r + k + c;
  /* 0 Bester Zug, 1 Guter Zug, 2 Ungenauigkeit, 3 Fehler (knappe Hand), 4 Patzer (klare Hand) */
  let q = x >= mx - 1e-6 ? 0 : x >= 0.25 ? 1 : x >= 0.05 ? 2 : closeSet(sp)[idx] ? 3 : 4;
  /* EV-Bewertung: Verlust gegenüber der besten Aktion, die die Lösung spielt (Limp ohne EV-Modell) */
  let loss = null,
    evv = null;
  let evs = sp.ev || (sp.node && !(sp.node.t === 'rfi' && ext && ext.S != null && ext.S < 40) ? evNode(sp.node) : null);
  if (!evs && sp.node && sp.node.t === 'rfi' && ext && ext.S >= PF && ext.S < 40)
    evs = at(ext.S, () => evRfiShort(sp.node.o));
  if (evs && sp.node && sp.node.t === 'rfi' && !evs.allin && !(ext && ext.S < 40)) {
    const d = sp.node.d;
    evs = Object.assign({}, evs, {allin: at(d, () => solvePush(sp.node.o).push.ev.raise)});
  }
  /* unter 15 bb: die Lösung geht nur All-in, der kleine Raise bekommt seinen EV aus demselben Modell wie bei 15 bis 39 bb */
  const e2 = evs && ext && ext.k2 ? at(ext.S, () => evRfiShort(ext.k2.p, ext.k2.os)).raise[idx] : null;
  if (evs && evs[act] && act !== 'limp') {
    const v = a => (evs[a] ? evs[a][idx] : null);
    /* Aktionen, die die Lösung spielt, kosten nichts; sonst zählt der EV-Verlust gegenüber ihrer besten Aktion.
       Call und All-in werden hier getrennt bewertet (keine pauschale Gleichsetzung gegen 4-Bets mehr). */
    const xr = fr[act] === undefined ? 0 : fr[act],
      mxr = Math.max(r, k, c, f);
    let ref = -1e9;
    for (const a of AKT) if (v(a) != null && fr[a] >= 0.05) ref = Math.max(ref, v(a));
    if (ref < -1e8) for (const a of AKT) if (v(a) != null) ref = Math.max(ref, v(a));
    loss = xr >= 0.05 ? 0 : Math.max(0, ref - v(act));
    q = xr >= mxr - 1e-6 ? 0 : loss <= LOSSQ[0] ? 1 : loss <= LOSSQ[1] ? 2 : loss <= LOSSQ[2] ? 3 : 4;
    evv = {};
    for (const a of [...AKT, 'allin']) if (v(a) != null) evv[a] = v(a);
  }
  if (evs && !evv) {
    evv = {};
    for (const a of [...AKT, 'allin']) if (evs[a]) evv[a] = evs[a][idx];
  }
  if (e2 != null) evv.raise2 = e2;
  if (act === 'raise2' && e2 != null) {
    let ref = -1e9;
    for (const a of ['fold', 'raise']) if (fr[a] >= 0.05) ref = Math.max(ref, evs[a][idx]);
    loss = Math.max(0, ref - e2);
    q = loss <= LOSSQ[0] ? 1 : loss <= LOSSQ[1] ? 2 : loss <= LOSSQ[2] ? 3 : 4;
  }
  /* gegen die Population gibt es kein Chart mit kleiner 5-Bet: ihr EV steht daneben */
  const e5 = !kl && evs && ext && ext.k5 ? fuenfBet(ext.k5.o, ext.k5.k, ext.k5.z, ext.S).ev[idx] : null;
  if (e5 != null) evv.raise5 = e5;
  if (act === 'raise5' && e5 != null) {
    let ref = -1e9;
    for (const a of ['fold', 'call', 'raise']) if (evs[a] && fr[a] >= 0.05) ref = Math.max(ref, evs[a][idx]);
    loss = Math.max(0, ref - e5);
    q = loss <= LOSSQ[0] ? 1 : loss <= LOSSQ[1] ? 2 : loss <= LOSSQ[2] ? 3 : 4;
  }
  if (act === 'allin' && ext && ext.pushOK) q = Math.min(q, 1);
  if (act === 'allin' && ext && ext.pushA != null) {
    if (ext.pushA >= 0.5) {
      q = 0;
      loss = 0;
    } else if (ext.pushA > 0.1) q = Math.min(q, 1);
  }
  if (act === 'raise' && ext && ext.pushA >= 0.5 && q > 1 && r > 0) q = 1;
  if (act === 'limp' && ext && ext.sbLimp && f < 0.95) q = Math.min(q, 2);
  /* Widerspruch: das EV-Modell sieht eine Aktion klar vor allem, was das Chart mit dieser Hand spielt (beides Näherungen, siehe evLine) */
  let wid = null;
  if (evv) {
    const sp0 = AKT.filter(a => evv[a] != null && fr[a] >= 0.05),
      b = Object.keys(evv).reduce((x, y) => (evv[y] > evv[x] ? y : x)),
      d = sp0.length ? evv[b] - Math.max(...sp0.map(a => evv[a])) : 0;
    if (d > LOSSQ[1] && !(ext && ext.mix && b === 'allin')) wid = {a: b, d};
  }
  /* fr für Anzeige und Statistik: raise = alle Raises, k = davon der kleine */
  const m = ext && ext.mix,
    alle = m ? Math.min(1, m.r[idx] + m.a[idx]) : r + k;
  if (kl) delete fr[kl];
  Object.assign(fr, {raise: alle, fold: m ? 1 - alle : f}, m ? {k: m.r[idx]} : kl ? {k} : {});
  return {g: q <= 1 ? 'best' : q === 2 ? 'ok' : 'bad', q, fr, loss, evv, wid};
}
