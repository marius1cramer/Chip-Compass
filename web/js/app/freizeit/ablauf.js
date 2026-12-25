/* ---------- Spielzustand und Ablauf (für echte Hände und Simulation gleich) ---------- */
function fzNew(N_, stk, hero, profs) {
  const S = {
    N: N_,
    hero,
    board: [],
    street: 0,
    pot: 0,
    maxBet: 1,
    lastRaise: 1,
    nRaise: 0,
    raises: 0,
    limpers: 0,
    callers: 0,
    pfa: -1,
    seats: [],
    needs: [],
    log: [],
    over: false,
    cur: -1
  };
  for (let p = 0; p < N_; p++) {
    const b = p === N_ - 2 ? 0.5 : p === N_ - 1 ? 1 : 0;
    S.seats.push({stack: stk[p] - b, bet: b, inv: b, folded: false, prof: profs[p], hand: null, hist: []});
    S.needs.push(true);
  }
  return S;
}
const fzActive = S => S.seats.reduce((n, s) => n + (s.folded ? 0 : 1), 0);
const fzCanAct = (S, p) => !S.seats[p].folded && S.seats[p].stack > 1e-9;
function fzOrder(S) {
  const o = [];
  if (S.street === 0) for (let p = 0; p < S.N; p++) o.push(p);
  else {
    o.push(S.N - 2, S.N - 1);
    for (let p = 0; p < S.N - 2; p++) o.push(p);
  }
  return o;
}
function fzPotNow(S) {
  let t = 0;
  for (const s of S.seats) t += s.inv;
  return t;
}
/* nächster Spieler am Zug oder -1 (Setzrunde vorbei) */
function fzNext(S) {
  if (fzActive(S) <= 1) return -1;
  const o = fzOrder(S),
    start = S.cur < 0 ? -1 : o.indexOf(S.cur);
  for (let k = 1; k <= o.length; k++) {
    const p = o[(start + k + o.length) % o.length];
    if (S.needs[p] && fzCanAct(S, p)) return p;
  }
  return -1;
}
function fzCtx(S, p) {
  const s = S.seats[p],
    toCall = Math.max(0, S.maxBet - s.bet);
  if (S.street === 0)
    return {
      N: S.N,
      p,
      toCall: Math.min(toCall, s.stack),
      nRaise: S.nRaise,
      limpers: S.limpers,
      callers: S.callers,
      stack: s.stack,
      bet: s.bet,
      maxBet: S.maxBet
    };
  let nOpp = 0;
  S.seats.forEach((x, q) => {
    if (q !== p && !x.folded) nOpp++;
  });
  return {
    toCall: Math.min(toCall, s.stack),
    pot: fzPotNow(S),
    stack: s.stack,
    bet: s.bet,
    maxBet: S.maxBet,
    nOpp,
    pfa: S.pfa === p,
    street: S.street,
    raises: S.raises
  };
}
function fzDist(S, p, hand) {
  const s = S.seats[p],
    c = fzCtx(S, p),
    reg = s.prof !== 'fish';
  if (S.street === 0) return (reg ? fzPreReg : fzPreFish)(cls(hand), c);
  return (reg ? fzPostReg : fzPostFish)(fzTier(hand, S.board), c);
}
/* Aktion bereinigen: Check statt Fold ohne Einsatz, Raise nur wenn möglich */
function fzLegal(S, p, a) {
  const s = S.seats[p],
    toCall = Math.max(0, S.maxBet - s.bet);
  if ((a.a === 'fold' || a.a === 'call') && toCall <= 1e-9) return {a: 'check'};
  if (a.a === 'check' && toCall > 1e-9) return {a: 'fold'};
  if (a.a === 'bet' && toCall > 1e-9) a = {a: 'raise', to: a.to};
  if (a.a === 'raise' || a.a === 'bet') {
    const tot = s.stack + s.bet;
    let to = Math.min(tot, a.to);
    const minTo = S.maxBet + Math.max(S.lastRaise, 1);
    if (to < minTo) to = Math.min(tot, minTo);
    if (to <= S.maxBet + 1e-9) return toCall > 1e-9 ? {a: 'call'} : {a: 'check'};
    return {a: S.maxBet > 1e-9 ? 'raise' : 'bet', to};
  }
  return a;
}
function fzPick(dist, rng) {
  let tot = 0;
  for (const x of dist) tot += x.w;
  let u = rng() * tot;
  for (const x of dist) {
    if (u < x.w) return x;
    u -= x.w;
  }
  return dist[dist.length - 1];
}
function fzApply(S, p, a) {
  const s = S.seats[p];
  a = fzLegal(S, p, a);
  S.cur = p;
  S.needs[p] = false;
  const put = x => {
    x = Math.min(x, s.stack);
    s.stack -= x;
    s.bet += x;
    s.inv += x;
  };
  if (a.a === 'fold') s.folded = true;
  else if (a.a === 'call') {
    const was = S.maxBet;
    put(S.maxBet - s.bet);
    if (S.street === 0) {
      if (S.nRaise === 0 && was <= 1) S.limpers++;
      else S.callers++;
    }
  } else if (a.a === 'bet' || a.a === 'raise') {
    const inc = a.to - S.maxBet;
    put(a.to - s.bet);
    if (s.bet > S.maxBet) {
      if (inc >= S.lastRaise) S.lastRaise = inc;
      S.maxBet = s.bet;
      S.raises++;
      if (S.street === 0) {
        S.nRaise++;
        S.callers = 0;
        S.pfa = p;
      }
      S.seats.forEach((x, q) => {
        if (q !== p && !x.folded && x.stack > 1e-9) S.needs[q] = true;
      });
    }
  }
  return a;
}
function fzEndStreet(S) {
  for (const s of S.seats) s.bet = 0;
  S.maxBet = 0;
  S.lastRaise = 1;
  S.raises = 0;
  S.cur = -1;
  S.street++;
  S.seats.forEach((s, q) => {
    S.needs[q] = !s.folded && s.stack > 1e-9;
  });
}
/* reicht die Setzrunde nicht mehr (höchstens ein Spieler kann noch handeln), läuft das Board durch */
function fzRunsOut(S) {
  let n = 0;
  S.seats.forEach(s => {
    if (!s.folded && s.stack > 1e-9) n++;
  });
  return n <= 1;
}
/* Pot verteilen (mit Side-Pots); Rückgabe: Gewinn je Spieler */
function fzAward(S) {
  const won = new Array(S.N).fill(0),
    alive = S.seats.map((s, q) => (!s.folded ? q : -1)).filter(q => q >= 0);
  if (alive.length === 1) {
    won[alive[0]] = fzPotNow(S);
    return won;
  }
  const val = S.seats.map(s => (s.folded ? -1 : evalHand([s.hand[0], s.hand[1], ...S.board])));
  const levels = [...new Set(S.seats.map(s => s.inv))].sort((a, b) => a - b);
  let prev = 0;
  for (const L of levels) {
    if (L <= prev) continue;
    let amt = 0;
    for (const s of S.seats) amt += Math.max(0, Math.min(s.inv, L) - prev);
    const elig = alive.filter(q => S.seats[q].inv >= L - 1e-9);
    prev = L;
    if (!elig.length || amt <= 0) continue;
    const best = Math.max(...elig.map(q => val[q])),
      w = elig.filter(q => val[q] === best);
    for (const q of w) won[q] += amt / w.length;
  }
  return won;
}
