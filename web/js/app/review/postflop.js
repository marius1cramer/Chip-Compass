/* ---------- Postflop: Ranges aus der Preflop-Linie, Entscheidungen heads-up für den Solver vorbereiten ---------- */
function rvPostCtx(H, S) {
  try {
    return rvPostCtx0(H, S);
  } catch (e) {
    return {list: [], na: 'Preflop-Linie nicht in den Charts: nach dem Flop nicht bewertet.'};
  }
}
/* Range eines Spielers aus der Preflop-Linie. Charts, wo es sie gibt; sonst Näherungen (Limp, Iso-Raise, Cold-Call). */
const RV_PREM = (() => {
  const x = new Float32Array(169);
  for (let i = 0; i < 169; i++) {
    const a = (i / 13) | 0,
      b = i % 13;
    if ((a === b && a <= 4) || (a === 0 && b <= 3) || (a === 1 && b === 2) || (b === 0 && a <= 2)) x[i] = 1;
  }
  return x;
})(); /* 99+, AJs+, KQs, AQo+ */
function rvLimp(Nr) {
  const btn = baseRfi(Nr - 3).r,
    x = new Float32Array(169);
  for (let i = 0; i < 169; i++) x[i] = (0.15 + 0.85 * btn[i]) * (RV_PREM[i] ? 0.3 : 1);
  return x;
}
function rvRange(H, S, i) {
  const {P, Nr, start} = S,
    pre = S.pre,
    p = P.pos[i],
    stk = start,
    raises = pre.filter(a => a[2] === 'r'),
    nR = raises.length;
  const pos = j => P.pos[j],
    eD = q => Math.max(40, Math.min(100, Math.min(stk[p], stk[q])));
  const E1 = x => {
    let m = 0;
    for (let q = x + 1; q < Nr; q++) m = Math.max(m, stk[q]);
    return Math.min(stk[x], m);
  };
  const strong = f => {
    const x = new Float32Array(169);
    for (let k = 0; k < 169; k++) x[k] = f(k) ? 1 : 0;
    return x;
  };
  const tight = () => strong(k => RV_PREM[k] > 0);
  const firstR = pre.findIndex(a => a[2] === 'r');
  try {
    if (!nR) return p === Nr - 1 ? Float32Array.from({length: 169}, (_, k) => (RV_PREM[k] ? 0.3 : 1)) : rvLimp(Nr);
    const last = raises[nR - 1][1];
    if (i === last) {
      if (nR === 1) {
        const lim = pre.slice(0, firstR).some(a => a[2] === 'c');
        return lim ? at(Math.max(40, E1(p)), () => baseRfi(p)).r : at(E1(p), () => baseRfi(p)).r;
      }
      const o = pos(raises[0][1]);
      if (nR === 2) return o < p ? at(eD(raises[0][1]), () => vsOpenSpot(p, o)).r : tight();
      if (nR === 3) {
        const t = pos(raises[1][1]);
        return p < t && raises[0][1] === i ? at(eD(raises[1][1]), () => vs3betSpot(p, t)).r : tight();
      }
      return tight();
    }
    /* hat den letzten Raise gecallt (oder vorher gelimpt und dann gecallt) */
    const r = pos(last);
    if (nR === 1) return p > r ? at(eD(last), () => baseOpen(p, r)).c : rvLimp(Nr);
    if (nR === 2) {
      const o = raises[0][1];
      if (o === i && p < r) return at(eD(last), () => vs3betSpot(p, r)).c;
      return tight();
    }
    if (nR === 3) {
      const t = raises[1][1];
      if (t === i) {
        const o = pos(raises[0][1]);
        return o < p ? at(eD(raises[0][1]), () => vs4Spot(p, o)).c : tight();
      }
      return tight();
    }
    return tight();
  } catch (e) {
    return tight();
  }
}
function rvPostCtx0(H, S) {
  const {P} = S,
    hp = H.hero,
    bb = H.bb;
  const fi = H.a.findIndex(a => a[2] === 'st' && a[0] === 1);
  if (fi < 0) return {list: []};
  const folded = new Set();
  H.a.slice(0, fi).forEach(a => {
    if (a[2] === 'f') folded.add(a[1]);
  });
  const alive = H.pl.map((_, i) => i).filter(i => !folded.has(i));
  if (!alive.includes(hp)) return {list: []};
  if (S.P.hu) return {list: [], na: 'Heads-up-Tisch: nach dem Flop nicht bewertet.'};
  if (alive.length > 3)
    return {list: [], na: `Flop mit ${alive.length} Spielern: ab 4 Spielern wird nicht bewertet (nur gezeigt).`};
  const fs = S.snaps.find(s => s.T.board.length === 3);
  if (!fs) return {list: []};
  const raises = S.pre.filter(a => a[2] === 'r'),
    agg = raises.length ? raises[raises.length - 1][1] : -1;
  const pt =
    alive.length > 2 ? 'mw' : !raises.length ? 'limp' : raises.length === 1 ? 'srp' : raises.length === 2 ? '3b' : '4b';
  const R = {};
  for (const i of alive) {
    let r = rvRange(H, S, i);
    if (!r || !r.some(x => x > 0)) return {list: [], na: 'Keine Range für diesen Spot.'};
    R[i] = Float32Array.from(r);
  }
  const hc = cls(H.hc);
  if (!(R[hp][hc] > 0)) R[hp][hc] = 0.3;
  const act = new Set(alive),
    stack = {},
    bet = {},
    C = {};
  alive.forEach(i => {
    stack[i] = fs.T.seats[P.pos[i]].stack;
    bet[i] = 0;
  });
  let pot = fs.T.pot,
    st = -1,
    raisesN = 0,
    checks = 0,
    board = [],
    acted = new Set();
  const list = [];
  for (let k = fi; k < H.a.length; k++) {
    const a = H.a[k],
      [s0, pi, ty, amt0] = a,
      amt = amt0 / bb;
    if (ty === 'st') {
      st = s0 - 1;
      board = H.bd.slice(0, s0 === 1 ? 3 : s0 === 2 ? 4 : 5);
      act.forEach(i => (bet[i] = 0));
      raisesN = 0;
      checks = 0;
      acted = new Set();
      const dead = new Uint8Array(52);
      board.forEach(c => (dead[c] = 1));
      for (const i of act) C[i] = C[i] ? C[i].filter(x => !dead[x.a] && !dead[x.b]) : combosOf(R[i], dead);
      continue;
    }
    if (ty === 'ret') {
      if (bet[pi] != null) {
        bet[pi] -= amt;
        stack[pi] += amt;
      }
      pot -= amt;
      continue;
    }
    if (!act.has(pi) || st < 0) continue;
    let maxB = 0;
    act.forEach(i => (maxB = Math.max(maxB, bet[i])));
    const toCall = Math.max(0, maxB - bet[pi]);
    if (pi === hp) {
      const cp = {};
      act.forEach(i => (cp[i] = C[i].map(x => ({a: x.a, b: x.b, w: x.w}))));
      list.push({
        k,
        st,
        board: board.slice(),
        pot,
        act: [...act],
        bet: {...bet},
        stack: {...stack},
        raises: raisesN,
        checks,
        acted: [...acted],
        toCall,
        C: cp,
        ty,
        amt,
        ai: !!a[4],
        agg: agg === hp,
        pt,
        maxB
      });
    }
    /* Range des Handelnden einengen (gleiche Faustregel wie im Drill; gegen mehrere Gegner gegen deren gemeinsame Range) */
    const O = [];
    act.forEach(j => {
      if (j !== pi) O.push(...C[j]);
    });
    const X = C[pi],
      str = strengths(X, O, board);
    const cc = {toCall, pot, street: st, agg: agg === pi, canRaise: raisesN < 2 && stack[pi] > toCall};
    const key =
      toCall > 0
        ? ty === 'f'
          ? 'fold'
          : ty === 'c'
            ? 'call'
            : 'raise'
        : ty === 'x'
          ? 'check'
          : amt / pot <= 0.5
            ? 'betS'
            : 'betB';
    for (let n = 0; n < X.length; n++) {
      const pol = policy(str[n], cc);
      if (pol[key] != null) X[n].w *= Math.max(0.03, pol[key]);
    }
    let add = 0;
    if (ty === 'x') checks++;
    else if (ty === 'c') add = Math.min(toCall, stack[pi]);
    else if (ty === 'b') add = amt;
    else if (ty === 'r') {
      add = amt - bet[pi];
      raisesN++;
    } else if (ty === 'f') act.delete(pi);
    bet[pi] += add;
    stack[pi] -= add;
    pot += add;
    acted.add(pi);
    if ((pi === hp && ty === 'f') || act.size < 2) break;
  }
  return {list};
}

/* Optionen wie im Drill, dazu deine tatsächliche Größe */
function rvOpts(c) {
  const {pot, toCall} = c,
    [hs, vs] = c.stack,
    [hb, vb] = c.bet,
    cap = hb + hs;
  const opts =
    toCall <= 0
      ? [
          {k: 'call', a: 'check', label: 'Check'},
          ...betSteps(c.st, pot, hs, 0.5).map(b => betOption(b.amt, hs, b.label))
        ]
      : [
          {k: 'fold', a: 'fold', label: 'Fold'},
          {k: 'call', a: 'call', label: 'Call', sub: fmt(Math.min(toCall, hs)) + ' bb'},
          ...(vs > 0 ? raiseSteps(vb, cap, pot + toCall, c.raises, 0.5).map(to => raiseOption(to, cap)) : [])
        ];
  /* deine Aktion */
  let ci = -1;
  if (c.ty === 'f') ci = opts.findIndex(o => o.a === 'fold');
  else if (c.ty === 'x') ci = opts.findIndex(o => o.a === 'check');
  else if (c.ty === 'c') ci = opts.findIndex(o => o.a === 'call');
  else if (c.ty === 'b' || c.ty === 'r') {
    const isB = c.ty === 'b' && toCall <= 0,
      val = isB ? c.amt : c.ty === 'b' ? hb + c.amt : c.amt,
      key = isB ? 'amt' : 'to',
      tol = Math.max(0.25, val * 0.06);
    ci = opts.findIndex(o => o.a === (isB ? 'bet' : 'raise') && Math.abs(o[key] - val) <= tol);
    if (ci < 0) {
      const o = {k: 'raise', a: isB ? 'bet' : 'raise'};
      o[key] = val;
      const allin = val >= (isB ? hs : hb + hs) - 0.01;
      o.label = allin ? 'All-in' : isB ? 'Bet ' + fmt(r1(val)) : 'Raise';
      o.sub = isB ? (allin ? fmt(r1(val)) + ' bb' : pct(val / pot) + ' Pot') : 'auf ' + fmt(r1(val)) + ' bb';
      o.mine = true;
      opts.push(o);
      const fx = opts.filter(x => x.a !== o.a),
        gx = opts.filter(x => x.a === o.a).sort((x, y) => x[key] - y[key]);
      opts.length = 0;
      opts.push(...fx, ...gx);
      ci = opts.indexOf(o);
    }
  }
  return {opts, ci};
}

/* Entscheidung ab dem Flop bewerten: heads-up mit dem normalen Solver, zu dritt mit dem 3-Wege-Solver */
async function rvGradePost(H, S, c) {
  const P = S.P,
    Nr = S.Nr,
    hp = H.hero,
    ip = i => (P.pos[i] + 2) % Nr;
  if (c.act.length === 3) return rvGrade3(H, S, c);
  const v = c.act.find(i => i !== hp),
    E = Math.min(c.stack[hp] + c.bet[hp], c.stack[v] + c.bet[v]);
  const hc = {
    ...c,
    stack: [Math.max(0, E - c.bet[hp]), Math.max(0, E - c.bet[v])],
    bet: [c.bet[hp], c.bet[v]],
    heroIP: ip(hp) > ip(v),
    checked: c.checks > 0,
    hC: c.C[hp],
    vC: c.C[v],
    eff: E
  };
  return rvGradeHU(H, hc);
}
async function rvGradeHU(H, c) {
  const {opts, ci} = rvOpts(c);
  if (ci < 0) return {na: 'Aktion ließ sich nicht zuordnen.'};
  const o = opts[ci],
    eq = heroEquity(H.hc, c.vC, c.board);
  const sq = {
    board: c.board,
    street: c.st,
    pot: c.pot,
    stack: c.stack,
    bet: c.bet,
    raises: c.raises,
    heroIP: c.heroIP,
    checked: c.checked,
    opts,
    hC: c.hC,
    vC: c.vC,
    hero: H.hc.slice(),
    prefetch: true
  };
  let f = null,
    keep = null;
  const job = SET.solver ? startSolve(sq) : null;
  if (job) {
    let res = null;
    try {
      res = await job.finish(ci);
    } catch (e) {}
    if (res && res.freq && res.ev) {
      const cb = c.heroIP && c.agg;
      f = solverGrade(res, opts, o, eq, c.st, c.pot, H.hc, cb);
      keep = {
        o: opts.map(x => ({k: x.k, a: x.a, amt: x.amt, to: x.to, label: x.label, sub: x.sub})),
        ci,
        fr: res.freq.map(x => Math.round(x * 1e4) / 1e4),
        ev: res.ev.map(x => Math.round(x * 1e3) / 1e3),
        x: res.expl,
        eq,
        pot: c.pot,
        cb
      };
    }
  }
  if (!f) {
    f = gradePost(o.a, eq, c.toCall, c.pot, c.st, c.heroIP, o.a === 'bet' ? o.amt / c.pot : 0, c.agg);
    if (f.q === undefined) f.q = f.g === 'best' ? 0 : f.g === 'ok' ? 2 : 3;
    f.html = f.html || `<p>${f.d || ''}</p><p class="lbl">Ohne Solver bewertet (Faustregel).</p>`;
  }
  return rvResult(H, c, f, o, keep);
}
function rvResult(H, c, f, o, keep) {
  return {
    g: f.g,
    q: f.q,
    t: f.tt || f.t || QN[f.q],
    html: keep ? null : f.html,
    keep,
    loss: f.loss,
    st: c.st + 1,
    log: {
      s: c.st,
      pt: c.pt,
      ip: c.heroIP ? 1 : 0,
      ag: c.agg ? 1 : 0,
      fb: c.toCall > 0 ? 1 : 0,
      tx: texOf(c.board.slice(0, 3)),
      hs: (evalHand([...H.hc, ...c.board]) / M) | 0,
      sp: (c.stack[0] || 0) / c.pot < 2 ? 0 : (c.stack[0] || 0) / c.pot < 6 ? 1 : 2,
      k: grp(c.eff || 0),
      m: 'r',
      q: f.q,
      kd: f.q > 0 && f.t !== 'Beste Aktion' ? f.t : '',
      l: f.loss,
      lp: f.loss !== undefined ? f.loss / c.pot : undefined,
      a: actBucket(o, c.pot)
    }
  };
}
/* 3-Wege: Startpunkt genau an deiner Entscheidung, deine echte Größe als Option */
async function rvGrade3(H, S, c) {
  if (!window.ptNative || !SET.solver) return {na: '3-Wege-Pots brauchen den Solver im PC-Programm.'};
  const P = S.P,
    Nr = S.Nr,
    hp = H.hero,
    ord = i => (P.pos[i] - (Nr - 2) + Nr) % Nr,
    so = c.act.slice().sort((x, y) => ord(x) - ord(y)),
    me = so.indexOf(hp);
  const E = Math.min(...so.map(i => c.stack[i] + c.bet[i])),
    bets = so.map(i => c.bet[i]),
    stks = bets.map(b => Math.max(0, E - b)),
    maxB = Math.max(...bets),
    toCall = Math.max(0, maxB - bets[me]);
  const myS = stks[me],
    pot0 = c.pot - bets.reduce((x, y) => x + y, 0),
    opts = [],
    near = (x, y) => Math.abs(x - y) <= Math.max(0.25, y * 0.06);
  if (toCall <= 0) {
    opts.push({k: 'call', a: 'check', label: 'Check'});
    for (const f of [0.33, 0.75]) {
      const am = Math.min(myS, roundBet(c.pot * f, 0.5));
      if (am > 0 && !opts.some(o => o.amt && near(o.amt, am)))
        opts.push({
          k: 'raise',
          a: 'bet',
          amt: am,
          label: am >= myS ? 'All-in' : 'Bet ' + fmt(am),
          sub: am >= myS ? fmt(r1(am)) + ' bb' : pct(am / c.pot) + ' Pot'
        });
    }
  } else {
    opts.push(
      {k: 'fold', a: 'fold', label: 'Fold'},
      {k: 'call', a: 'call', label: 'Call', sub: fmt(r1(Math.min(toCall, myS))) + ' bb'}
    );
    const R = Math.min(bets[me] + myS, roundBet(maxB * 3, 0.5));
    if (R > maxB && myS > toCall)
      opts.push({
        k: 'raise',
        a: 'raise',
        to: R,
        label: R >= bets[me] + myS ? 'All-in' : 'Raise',
        sub: 'auf ' + fmt(r1(R)) + ' bb'
      });
  }
  let ci = -1;
  if (c.ty === 'f') ci = opts.findIndex(o => o.a === 'fold');
  else if (c.ty === 'x') ci = opts.findIndex(o => o.a === 'check');
  else if (c.ty === 'c') ci = opts.findIndex(o => o.a === 'call');
  else {
    const isB = toCall <= 0,
      val = isB ? c.amt : c.amt,
      key = isB ? 'amt' : 'to';
    ci = opts.findIndex(o => o.a === (isB ? 'bet' : 'raise') && near(o[key], val));
    if (ci < 0) {
      const o = {k: 'raise', a: isB ? 'bet' : 'raise'};
      o[key] = Math.min(val, isB ? myS : bets[me] + myS);
      const allin = o[key] >= (isB ? myS : bets[me] + myS) - 0.01;
      o.label = allin ? 'All-in' : isB ? 'Bet ' + fmt(r1(o[key])) : 'Raise';
      o.sub = isB ? pct(o[key] / c.pot) + ' Pot' : 'auf ' + fmt(r1(o[key])) + ' bb';
      opts.push(o);
      const sz = x => (x.a === 'bet' ? x.amt : x.a === 'raise' ? x.to : -1);
      opts.sort((x, y) => (sz(x) < 0 && sz(y) < 0 ? 0 : sz(x) - sz(y)));
      ci = opts.indexOf(o);
    }
  }
  if (ci < 0) return {na: 'Aktion ließ sich nicht zuordnen.'};
  const need = so.reduce(
    (m, i, j) => m | (j === me || (stks[j] > 0 && (bets[j] < maxB || !c.acted.includes(i))) ? 1 << j : 0),
    0
  );
  const Hs = so.map(i => {
    let mx = 0;
    for (const x of c.C[i]) mx = Math.max(mx, x.w);
    const L = c.C[i].filter(x => x.w >= mx * 0.01).map(x => [x.a, x.b, Math.round((x.w / mx) * 1e4) / 1e4]);
    if (i === hp) {
      const [a, b] = [Math.min(...H.hc), Math.max(...H.hc)];
      if (!L.some(x => x[0] === a && x[1] === b)) L.push([a, b, 0.05]);
    }
    return L;
  });
  const acts = opts.map(o =>
    o.a === 'bet' ? {a: 'bet', amt: o.amt} : o.a === 'raise' ? {a: 'raise', amt: o.to} : {a: o.a}
  );
  const body = {
    board: c.board,
    pot: pot0,
    stack: E,
    H: Hs,
    root: {bet: bets, stack: stks, toAct: me, active: 7, need, raises: c.raises, acts},
    prefetch: true
  };
  let job, r, n;
  try {
    job = await api3('solve3', body);
    for (;;) {
      const x = await fetch(`/api/result?id=${job.id}&mode=final&wait=600000`);
      r = await x.json();
      if (r.error) throw new Error(r.error);
      if (r.done) break;
    }
    n = await api3('node3', {id: job.id, path: [], hand: H.hc, ev: true});
  } catch (e) {
    return {na: '3-Wege-Solver: ' + e.message};
  }
  const opp = [];
  so.forEach(i => {
    if (i !== hp) opp.push(...c.C[i]);
  });
  const eq = heroEquity(H.hc, opp, c.board),
    res = {freq: n.strat, ev: n.ev, expl: r.expl};
  const cc = {...c, stack: [myS], eff: E, heroIP: me === 2};
  const f = solverGrade(res, opts, opts[ci], eq, c.st, c.pot, H.hc, false);
  const keep = {
    o: opts.map(x => ({k: x.k, a: x.a, amt: x.amt, to: x.to, label: x.label, sub: x.sub})),
    ci,
    fr: n.strat.map(x => Math.round(x * 1e4) / 1e4),
    ev: n.ev.map(x => Math.round(x * 1e3) / 1e3),
    x: r.expl,
    eq,
    pot: c.pot,
    cb: false,
    mw: 1
  };
  return rvResult(H, cc, f, opts[ci], keep);
}
