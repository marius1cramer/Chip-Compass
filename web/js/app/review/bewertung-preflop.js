/* ---------- Preflop-Bewertung mit den Charts ---------- */
function rvGradePre(H, S, d) {
  try {
    return rvGradePre0(H, S, d);
  } catch (e) {
    return {na: 'Dieser Spot ist nicht in den Charts.'};
  }
}
function rvGradePre0(H, S, d) {
  const {P, Nr, hi, start} = S,
    hp = H.hero,
    hc = cls(H.hc),
    hn = clsName(hc),
    a = H.a[d.k],
    ty = a[2],
    amt = a[3] / H.bb,
    ai = !!a[4];
  const before = S.pre.slice(
      0,
      S.pre.findIndex(x => x === a)
    ),
    posOf = i => P.pos[i];
  const raises = before.filter(x => x[2] === 'r'),
    mine = before.filter(x => x[1] === hp);
  const stk = start,
    E1 = p => {
      let m = 0;
      for (let q = p + 1; q < Nr; q++) m = Math.max(m, stk[q]);
      return Math.min(stk[p], m);
    };
  const firstR = before.findIndex(x => x[2] === 'r'),
    limps = before.filter((x, i) => x[2] === 'c' && (firstR < 0 || i < firstR)).length;
  const callsAfter = firstR < 0 ? 0 : before.filter((x, i) => i > firstR && x[2] === 'c' && x[1] !== hp).length;
  const no = why => ({na: why});
  if (S.P.hu) return no('Heads-up-Spots sind nicht in den Charts.');
  let sp,
    ext = {},
    act,
    rl = 'Raise',
    ty2,
    e;
  const R = x => x[3] / H.bb;
  if (!mine.length && !raises.length) {
    if (limps) return no('Vor dir wurde gelimpt: Limp-Pots sind nicht in den Charts.');
    if (hi === Nr - 1) return null; /* Big Blind ohne Raise: Check, keine Entscheidung */
    e = E1(hi);
    const short = e < PF;
    sp = at(e, () => spRfi(hi, false));
    ty2 = 'rfi';
    rl = short ? 'All-in' : 'Raise';
    ext = {
      S: e,
      sbLimp: hi === Nr - 2,
      pushOK: !short && e < 40 && at(e, () => solvePush(hi).push).r[hc] >= 0.5,
      ...mixExt(e, hi, hc)
    };
    act = ty === 'f' ? 'fold' : ty === 'c' ? 'limp' : ty === 'r' ? (short ? 'raise' : ai ? 'allin' : 'raise') : null;
  } else if (!mine.length && raises.length === 1) {
    if (limps) return no('Vor dem Raise wurde gelimpt: dieser Spot ist nicht in den Charts.');
    if (callsAfter) return no('Vor dir hat schon jemand gecallt (Multiway): dieser Spot ist nicht in den Charts.');
    const v = posOf(raises[0][1]),
      os = R(raises[0]),
      e1 = E1(v);
    e = Math.min(stk[hi], stk[v]);
    ext = {S: e};
    ty2 = 'open';
    if (e1 < PF || (raises[0][4] && e < 40)) {
      /* dein echter Raise, wenn du danach noch Chips hast */
      const klein = ty === 'r' && !ai ? r1(amt) : 0;
      sp = gegenJam(v, hi, stk, klein);
      rl = klein && sp.k ? 'Raise' : 'All-in';
      ext.jam = sp.weiter;
      ext.commit = !sp.k;
      /* hinten hat niemand mehr als der All-in: Raise und Call sind dasselbe */
      act = ty === 'f' ? 'fold' : ty === 'c' || (ty === 'r' && !sp.ev.raise) ? 'call' : ty === 'r' ? (ai && sp.k ? 'allin' : 'raise') : null;
    } else if (raises[0][4]) return no('Open-Shove mit tiefem Stack: nicht in den Charts.');
    else if (e < 40) {
      rl = 'All-in';
      act = ty === 'f' ? 'fold' : ty === 'c' ? 'call' : ty === 'r' ? (ai || amt >= e * 0.8 ? 'raise' : 'raise3') : null;
      /* deine echte 3-Bet-Größe, sonst die übliche */
      sp = at(e, () => offenKurz(v, hi, os, act === 'raise3' ? r1(amt) : klein3(hi, os, e)));
    } else {
      sp = at(e, () => vsOpenSpot(hi, v));
      rl = '3-Bet';
      act = ty === 'f' ? 'fold' : ty === 'c' ? 'call' : ty === 'r' ? (ai ? 'allin' : 'raise') : null;
    }
  } else if (mine.length === 1 && mine[0][2] === 'r' && raises.length === 2 && raises[0][1] === hp) {
    const v = posOf(raises[1][1]),
      os = R(raises[0]);
    e = Math.min(stk[hi], stk[v]);
    ext = {S: e};
    ty2 = '3bet';
    if (before.some((x, i) => i > before.indexOf(raises[0]) && x[2] === 'c'))
      return no('Nach deinem Raise wurde gecallt (Multiway): nicht in den Charts.');
    if (raises[1][4] && e < 40) {
      sp = at(e, () => solveReshove(hi, v, os).call);
      rl = 'All-in';
      act = ty === 'f' ? 'fold' : 'call';
    } else if (e >= 40) {
      sp = at(e, () => vs3betSpot(hi, v));
      rl = '4-Bet';
      act = ty === 'f' ? 'fold' : ty === 'c' ? 'call' : ty === 'r' ? (ai ? 'allin' : 'raise') : null;
    } else return no('3-Bet bei weniger als 40 bb ohne All-in: nicht in den Charts.');
  } else if (
    mine.length === 1 &&
    mine[0][2] === 'r' &&
    raises.length === 3 &&
    raises[1][1] === hp &&
    raises[0][1] !== hp &&
    raises[2][1] === raises[0][1]
  ) {
    const v = posOf(raises[2][1]);
    e = Math.min(stk[hi], stk[v]);
    ext = {S: e};
    ty2 = '4bet';
    if (e < 40) return no('4-Bet bei weniger als 40 bb: nicht in den Charts.');
    sp = at(e, () => vs4Spot(hi, v));
    rl = 'All-in';
    act = ty === 'f' ? 'fold' : ty === 'c' ? 'call' : 'raise';
  } else if (
    mine.length === 2 &&
    raises.length === 4 &&
    raises[0][1] === hp &&
    raises[2][1] === hp &&
    raises[3][1] === raises[1][1]
  ) {
    const v = posOf(raises[3][1]);
    e = Math.min(stk[hi], stk[v]);
    ext = {S: e};
    ty2 = '4bet';
    if (e < 40) return no('Bei weniger als 40 bb nicht in den Charts.');
    sp = at(e, () => vs5Spot(hi, v));
    rl = 'Raise';
    act = ty === 'f' ? 'fold' : 'call';
  } else return no('Diese Preflop-Linie (Limps, mehrere Raises oder Calls) ist nicht in den Charts.');
  if (!sp || !act) return no('Diese Aktion lässt sich nicht zuordnen.');
  const res = gradeMine(sp, hc, act, ext),
    {g, q, fr} = res;
  const html =
    `<p>Lösung für ${hn} am ${POS[hi]}, effektiv ${fmt(r1(e))} bb (Charts ohne Antes):</p>` +
    mixHTML(fr, rl, sp.kl) +
    evLine(res, rl) +
    extraNote(act, q, ext) +
    `<p style="margin-top:12px">Chart für diesen Spot:</p>${chartKeySp(zeigSpot(sp, res, ext), rl, at(e, () => chartWeg(ty2, hi, raises.length ? posOf(raises[0][1]) : -1)))}<div class="grid"${bwCash({sp, act, ext, rl, h: hi, opts: [{a: 'fold', label: 'Fold'}, ...(ty2 !== 'rfi' ? [{a: 'call', label: 'Call'}] : []), ...(sp.kl ? [{a: sp.kl, label: klName(rl, sp.kl)}] : []), ...(sp.r.some(y => y > 0) ? [{a: 'raise', label: rl}] : [])]})}>${chartHTML(zeigSpot(sp, res, ext), hc, rl)}</div>${bwHinweis}`;
  return {
    g,
    q,
    t: QN[q],
    html,
    loss: res.loss,
    st: 0,
    log: {ty: ty2, pos: POS[hi], hc, act, q, fr, close: !!closeSet(sp)[hc], e, loss: res.loss}
  };
}
