/* ---------- Gegnermodelle: Verteilung über Aktionen ----------
   Preflop-Kontext c: {p,toCall,nRaise,limpers,callers,stack,bet,maxBet}
   Rückgabe: Liste {a:'fold'|'check'|'call'|'raise', to?, w} */
function fzRaiseTo(c, to) {
  const tot = c.stack + c.bet;
  return to >= tot * 0.45 ? tot : Math.min(tot, fzR(to));
}
function fzPreFish(i, c) {
  const r = fzRank()[i],
    o = [];
  if (c.nRaise === 0) {
    if (c.toCall === 0) {
      if (r < 0.03) o.push({a: 'raise', to: fzRaiseTo(c, 4 + c.limpers), w: 0.5}, {a: 'check', w: 0.5});
      else o.push({a: 'check', w: 1});
      return o;
    }
    const lim = c.p === c.N - 2 ? 0.65 : 0.5; /* etwa die Hälfte aller Hände wird gelimpt */
    if (r < 0.035) o.push({a: 'raise', to: fzRaiseTo(c, 3 + c.limpers), w: 0.5}, {a: 'call', w: 0.5});
    else if (r < lim) o.push({a: 'call', w: 1});
    else o.push({a: 'fold', w: 1});
    return o;
  }
  /* Anteil des Stacks, den der Call kostet: große Einsätze callen auch Freizeitspieler nur mit guten Händen */
  const fr = c.toCall / (c.stack + c.bet),
    big = fr > 0.2,
    huge = fr > 0.5;
  if (c.nRaise === 1) {
    let th = 0.28 + (c.toCall <= 3 ? 0.08 : 0) + 0.03 * c.callers;
    if (huge) th = 0.06;
    else if (big) th *= 0.5;
    if (r < 0.025 && !huge)
      o.push({a: 'raise', to: fzRaiseTo(c, c.maxBet * 3 + c.callers * c.maxBet), w: 0.6}, {a: 'call', w: 0.4});
    else if (r < th) o.push({a: 'call', w: 1});
    else o.push({a: 'fold', w: 1});
    return o;
  }
  if (r < 0.015) o.push({a: 'raise', to: c.stack + c.bet, w: 1});
  else if (r < (huge ? 0.04 : big ? 0.06 : 0.1)) o.push({a: 'call', w: 1});
  else o.push({a: 'fold', w: 1});
  return o;
}
function fzPreReg(i, c) {
  const r = fzRank()[i],
    o = [],
    late = c.p >= c.N - 4 && c.p < c.N - 2 ? 1 : 0;
  if (c.nRaise === 0) {
    if (c.toCall === 0) {
      if (r < 0.07) o.push({a: 'raise', to: fzRaiseTo(c, 5 + c.limpers), w: 0.85}, {a: 'check', w: 0.15});
      else o.push({a: 'check', w: 1});
      return o;
    }
    if (c.limpers === 0) {
      const f = at(Math.max(40, Math.min(200, c.stack + c.bet)), () => rfi(Math.min(c.p, c.N - 2))[i]);
      if (f > 0.01) o.push({a: 'raise', to: fzRaiseTo(c, c.p === c.N - 2 ? 3 : 2.5), w: f});
      if (f < 0.99) o.push({a: 'fold', w: 1 - f});
      return o;
    }
    const iso = 0.08 + 0.04 * late,
      lim = HF[i].su || HF[i].pair ? 0.2 : 0.12;
    if (r < iso) o.push({a: 'raise', to: fzRaiseTo(c, 4 + c.limpers + (late ? 0 : 1)), w: 1});
    else if (r < lim || (c.p === c.N - 2 && r < 0.3)) o.push({a: 'call', w: 1});
    else o.push({a: 'fold', w: 1});
    return o;
  }
  const fr = c.toCall / (c.stack + c.bet),
    big = fr > 0.25,
    huge = fr > 0.5;
  if (c.nRaise === 1) {
    const th = huge
      ? 0.03
      : (0.11 + 0.01 * c.callers + 0.02 * late + (c.p === c.N - 1 && c.toCall <= 3 ? 0.08 : 0)) * (big ? 0.5 : 1);
    if (r < 0.035 && !huge)
      o.push({a: 'raise', to: fzRaiseTo(c, c.maxBet * (late ? 3 : 3.5) + c.callers * c.maxBet), w: 1});
    else if (r < th) o.push({a: 'call', w: 1});
    else o.push({a: 'fold', w: 1});
    return o;
  }
  /* gegen 3-Bet und mehr: etwa die Hälfte der eigenen Open-Range spielt weiter */
  if (r < (huge ? 0.02 : 0.03))
    o.push({a: 'raise', to: c.stack + c.bet, w: huge ? 1 : 0.5}, ...(huge ? [] : [{a: 'call', w: 0.5}]));
  else if (r < (huge ? 0.03 : big ? 0.05 : 0.08)) o.push({a: 'call', w: 1});
  else o.push({a: 'fold', w: 1});
  return o;
}
/* Postflop-Kontext c: {toCall,pot,stack,bet,maxBet,nOpp,pfa,street,raises} (street 1 Flop … 3 River) */
function fzBetAmt(c, frac) {
  return Math.min(c.stack, Math.max(1, fzR(c.pot * frac)));
}
function fzRaiseAmt(c) {
  const tot = c.stack + c.bet,
    to = fzR(c.maxBet * 3 + (c.pot - c.maxBet) * 0.3);
  return to >= tot * 0.6 ? tot : to;
}
function fzPostFish({t, d}, c) {
  const o = [],
    riv = c.street === 3;
  if (c.toCall === 0) {
    const pb = t >= 4 ? 0.45 : t === 3 ? 0.3 : t === 2 ? 0.12 : d === 2 && !riv ? 0.12 : 0.04;
    o.push({a: 'check', w: 1 - pb}, {a: 'bet', to: fzBetAmt(c, t >= 4 ? 0.6 : 0.4), w: pb});
    return o;
  }
  const f = c.toCall / c.pot;
  let call =
    t >= 3
      ? f > 1.2
        ? 0.75
        : 0.95
      : t === 2
        ? f <= 0.8
          ? 0.9
          : 0.6
        : t === 1
          ? (f <= 0.5 ? 0.75 : 0.45) * (riv ? 0.8 : 1)
          : d === 2 && !riv
            ? 0.85
            : d === 1 && !riv
              ? f <= 0.5
                ? 0.6
                : 0.3
              : f <= 0.33
                ? 0.2
                : 0.08;
  let rs = 0;
  if (t === 4 && c.raises < 3 && c.stack > c.toCall) rs = c.raises >= 2 ? 0.5 : 0.25;
  call = Math.min(call, 1 - rs);
  if (rs) o.push({a: 'raise', to: c.raises >= 2 ? c.stack + c.bet : fzRaiseAmt(c), w: rs});
  o.push({a: 'call', w: call}, {a: 'fold', w: Math.max(0, 1 - rs - call)});
  return o;
}
function fzPostReg({t, d}, c) {
  const o = [],
    riv = c.street === 3,
    multi = c.nOpp >= 2;
  if (c.toCall === 0) {
    let pb;
    if (c.pfa)
      pb =
        t >= 3
          ? 0.85
          : t === 2
            ? multi
              ? 0.3
              : 0.55
            : d === 2 && !riv
              ? multi
                ? 0.4
                : 0.6
              : d === 1 && !riv
                ? multi
                  ? 0
                  : 0.3
                : multi
                  ? 0.05
                  : riv
                    ? 0.15
                    : 0.35;
    else pb = t >= 4 ? 0.7 : t === 3 ? 0.45 : d === 2 && !riv ? 0.25 : 0.05;
    const fr = t >= 3 ? (multi ? 0.66 : 0.6) : c.street === 1 && !multi ? 0.33 : 0.5;
    o.push({a: 'check', w: 1 - pb}, {a: 'bet', to: fzBetAmt(c, fr), w: pb});
    return o;
  }
  const f = c.toCall / c.pot,
    re = c.raises >= 2,
    can = c.raises < 3 && c.stack > c.toCall;
  let call,
    rs = 0;
  if (re) {
    call = t === 4 ? 0.4 : t === 3 && f <= 0.6 ? 0.8 : d === 2 && !riv && f <= 0.4 ? 0.5 : 0;
    if (t === 4 && can) rs = 0.6;
  } else {
    call =
      t === 4
        ? 0.45
        : t === 3
          ? f <= 1
            ? 0.9
            : 0.6
          : t === 2
            ? (f <= 0.6 ? (multi ? 0.55 : 0.8) : 0.35) * (riv ? 0.85 : 1)
            : t === 1
              ? f <= 0.4 && !multi
                ? 0.45
                : 0.1
              : d === 2 && !riv
                ? f <= 0.9
                  ? 0.8
                  : 0.4
                : d === 1 && !riv
                  ? f <= 0.4
                    ? 0.5
                    : 0.15
                  : 0.03;
    if (can) rs = t === 4 ? 0.55 : t === 3 && f <= 0.5 ? 0.1 : d === 2 && !riv ? 0.12 : 0;
  }
  call = Math.min(call, 1 - rs);
  if (rs) o.push({a: 'raise', to: re ? c.stack + c.bet : fzRaiseAmt(c), w: rs});
  o.push({a: 'call', w: call}, {a: 'fold', w: Math.max(0, 1 - rs - call)});
  return o;
}
