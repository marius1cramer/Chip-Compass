/* ---------- Simulation einer Option ---------- */
function fzRng(seed) {
  return seededRandom(seed >>> 0);
}
/* spielt die Hand ab Zustand S bis zum Ende; alle Spieler handeln nach ihrem Modell, du selbst solide.
   Rückgabe: Gewinn (Chips) für den Helden ab jetzt, und ob ohne Showdown gewonnen wurde */
function fzPlayout(S, rest, rng) {
  let guard = 0;
  for (;;) {
    if (guard++ > 400) break;
    const p = fzNext(S);
    if (p >= 0) {
      const s = S.seats[p],
        prof = p === S.hero ? 'reg' : s.prof,
        save = s.prof;
      s.prof = prof;
      const a = fzPick(fzDist(S, p, s.hand), rng);
      s.prof = save;
      fzApply(S, p, a);
      continue;
    }
    if (fzActive(S) <= 1 || S.street === 3) {
      break;
    }
    fzEndStreet(S);
    const need = S.street === 1 ? 3 : 1;
    for (let k = 0; k < need; k++) S.board.push(rest.pop());
    if (fzRunsOut(S)) {
      while (S.board.length < 5) S.board.push(rest.pop());
      S.street = 3;
      S.seats.forEach((x, q) => (S.needs[q] = false));
    }
  }
  const won = fzAward(S);
  return {won: won[S.hero], sd: fzActive(S) > 1};
}
function fzClone(S) {
  return {...S, board: S.board.slice(), needs: S.needs.slice(), seats: S.seats.map(s => ({...s}))};
}

/* Gegnerhände schätzen: Kandidaten ziehen und mit der Wahrscheinlichkeit gewichten, mit der das Modell
   genau die beobachteten Aktionen gespielt hätte (Importance Sampling) */
function fzRangeSample(S, q, dead, rng, K) {
  const s = S.seats[q],
    cand = [],
    w = [];
  let tot = 0;
  for (let k = 0; k < K; k++) {
    let a,
      b,
      t = 0;
    do {
      a = (rng() * 52) | 0;
      b = (rng() * 52) | 0;
      t++;
    } while ((a === b || dead[a] || dead[b]) && t < 50);
    if (a === b || dead[a] || dead[b]) continue;
    const h = [a, b];
    let x = 1;
    for (const e of s.hist) {
      if (e.board.some(c => c === a || c === b)) {
        x = 0;
        break;
      }
      const dist =
        e.st === 0
          ? (s.prof !== 'fish' ? fzPreReg : fzPreFish)(cls(h), e.c)
          : (s.prof !== 'fish' ? fzPostReg : fzPostFish)(fzTier(h, e.board), e.c);
      const same = d =>
        d.a === e.a ||
        (d.a === 'bet' && e.a === 'raise') ||
        (d.a === 'raise' && e.a === 'bet') ||
        (d.a === 'fold' && e.a === 'check' && e.c.toCall <= 1e-9);
      let pa = 0,
        tw = 0;
      for (const d of dist) {
        tw += d.w;
        if (same(d)) pa += d.w;
      }
      x *= Math.max(0.002, pa / (tw || 1));
    }
    cand.push(h);
    w.push(x);
    tot += x;
  }
  return {cand, w, tot};
}
function fzDrawFrom(R, rng, used) {
  for (let t = 0; t < 30; t++) {
    let u = rng() * R.tot,
      i = 0;
    for (; i < R.w.length - 1; i++) {
      if (u < R.w[i]) break;
      u -= R.w[i];
    }
    const h = R.cand[i];
    if (h && !used[h[0]] && !used[h[1]]) return h;
  }
  return null;
}

/* EV jeder Option per Simulation; gemeinsame Zufallszahlen für alle Optionen (weniger Rauschen) */
async function fzEvaluate(S, opts, hero, budgetMs) {
  const t0 = performance.now(),
    rng = fzRng((Math.random() * 2 ** 31) | 0);
  const dead = new Uint8Array(52);
  hero.forEach(c => (dead[c] = 1));
  S.board.forEach(c => (dead[c] = 1));
  const opp = S.seats.map((s, q) => (q !== S.hero && !s.folded ? q : -1)).filter(q => q >= 0);
  const R = {};
  for (const q of opp) R[q] = fzRangeSample(S, q, dead, rng, 1500);
  const n = opts.length,
    sum = new Float64Array(n),
    sq = new Float64Array(n * n),
    fold = new Float64Array(n),
    sd = new Float64Array(n);
  let cnt = 0,
    eqW = 0,
    eqN = 0;
  const vals = new Float64Array(n);
  const stack0 = S.seats[S.hero].stack;
  while (cnt < 4000) {
    for (let b = 0; b < 40; b++) {
      const used = dead.slice(),
        hands = {};
      let ok = true;
      for (const q of opp) {
        const h = fzDrawFrom(R[q], rng, used);
        if (!h) {
          ok = false;
          break;
        }
        hands[q] = h;
        used[h[0]] = used[h[1]] = 1;
      }
      if (!ok) continue;
      const rest = [];
      for (let c = 0; c < 52; c++) if (!used[c]) rest.push(c);
      for (let i = rest.length - 1; i > 0; i--) {
        const j = (rng() * (i + 1)) | 0;
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      /* Equity gegen alle aktiven Gegner (Board einmal zu Ende) */
      {
        const bd = S.board.concat(rest.slice(rest.length - (5 - S.board.length)));
        const hv = evalHand([hero[0], hero[1], ...bd]),
          ov = opp.map(q => evalHand([hands[q][0], hands[q][1], ...bd])),
          best = ov.length ? Math.max(...ov) : -1;
        if (hv > best) eqW += 1;
        else if (hv === best) eqW += 1 / (ov.filter(v => v === best).length + 1);
        eqN++;
      }
      const seed = (rng() * 2 ** 31) | 0;
      for (let k = 0; k < n; k++) {
        const X = fzClone(S);
        X.seats[S.hero].hand = hero;
        for (const q of opp) X.seats[q].hand = hands[q];
        const r = fzRng(seed),
          dk = rest.slice();
        fzApply(X, S.hero, opts[k].act);
        const st = X.street,
          act0 = fzActive(X);
        const res = fzPlayout(X, dk, r);
        const ev = X.seats[S.hero].stack + res.won - stack0;
        vals[k] = ev;
        sum[k] += ev;
        if (!res.sd && res.won > 0 && X.street === st && act0 > 1) fold[k]++;
        if (res.sd) sd[k]++;
      }
      for (let a = 0; a < n; a++)
        for (let c = 0; c < n; c++) sq[a * n + c] += (vals[a] - vals[c]) * (vals[a] - vals[c]);
      cnt++;
    }
    if (performance.now() - t0 > budgetMs && cnt >= 300) break;
    await new Promise(r => setTimeout(r, 0));
  }
  const ev = [...sum].map(x => x / Math.max(1, cnt));
  /* Standardfehler der Differenz zweier Optionen */
  const se = (a, c) => {
    const m = ev[a] - ev[c],
      v = sq[a * n + c] / Math.max(1, cnt) - m * m;
    return Math.sqrt(Math.max(0, v) / Math.max(1, cnt));
  };
  return {
    ev,
    se,
    cnt,
    fold: [...fold].map(x => x / Math.max(1, cnt)),
    sd: [...sd].map(x => x / Math.max(1, cnt)),
    eq: eqN ? eqW / eqN : 0.5,
    nOpp: opp.length
  };
}

/* Bewertung wie sonst: preflop nach bb, ab dem Flop nach Anteil am Pot. Innerhalb des Simulationsrauschens gilt eine Option als gleich gut. */
function fzGrade(E, opts, ci, st, pot) {
  let bi = 0;
  E.ev.forEach((x, k) => {
    if (x > E.ev[bi]) bi = k;
  });
  const loss = Math.max(0, E.ev[bi] - E.ev[ci]),
    noise = 2 * E.se(bi, ci);
  const lossEff = Math.max(0, loss - noise);
  let q;
  if (ci === bi) q = 0;
  else if (st === 0) q = lossEff <= LOSSQ[0] ? 1 : lossEff <= LOSSQ[1] ? 2 : lossEff <= LOSSQ[2] ? 3 : 4;
  else {
    const lp = lossEff / pot;
    q = lp <= 0.015 ? 1 : lp <= 0.05 ? 2 : lp <= 0.15 ? 3 : 4;
  }
  const g = q <= 1 ? 'best' : q === 2 ? 'ok' : 'bad';
  return {q, g, loss, lossEff, bi, noise};
}
