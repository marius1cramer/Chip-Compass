/* ---------- Spieler hinter dir bei All-ins (Version 169) ----------
   Gemeinsam für Cash Game und Turnier: beliebig viele Mitgeher, Side Pots, EV gegen mehrere All-ins aus simulierten Händen. */

/* Gewinne je Platz: inv = Einsätze aller (auch der Gefoldeten), act = wer noch dabei ist, rang = Handstärke je Platz */
function sidePots(inv, act, rang) {
  const W = inv.map(() => 0);
  let vor = 0;
  for (const l of [...new Set(act.map(p => inv[p]))].sort((a, b) => a - b)) {
    const pot = inv.reduce((s, x) => s + Math.max(0, Math.min(x, l) - vor), 0),
      I = act.filter(p => inv[p] > l - 1e-6),
      mx = Math.max(...I.map(p => rang[p])),
      G = I.filter(p => rang[p] === mx);
    for (const p of G) W[p] += pot / G.length;
    vor = l;
  }
  return W;
}
/* Beispielkarten der Handklasse i */
const klassenHand = i => {
  const x = (i / 13) | 0,
    y = i % 13;
  return [(12 - Math.min(x, y)) * 4, (12 - Math.max(x, y)) * 4 + (x < y ? 0 : 1)];
};
/* Was bringt es q, gegen All-ins mitzugehen (Fold = 0)? Aus n simulierten Händen. geg: [{p, r, z, mit}] = Platz, Range, Einsatz und,
   wenn er noch dran ist, wie oft er mit jeder Hand mitgeht (sonst bleibt sein bisheriger Einsatz inv[p] im Pot).
   wert(I, W) = Wert für q nach der Hand bei Einsätzen I und Gewinnen W, ohne ihn zählen Chips in bb. */
function mitEV(q, hand, geg, stk, inv, n = 1500, wert) {
  const z = Math.min(stk[q], Math.max(...geg.filter(g => !g.mit).map(g => g.z)));
  let su = 0,
    c = 0;
  const G = geg.map(g => {
    const k = [];
    let s = 0;
    for (let a = 1; a < 52; a++)
      for (let b = 0; b < a; b++) {
        const w = g.r[cls([a, b])];
        if (w > 0 && !hand.includes(a) && !hand.includes(b)) k.push([a, b, (s += w)]);
      }
    return {...g, k, s};
  });
  if (G.some(g => !(g.s > 0))) return 0;
  for (let t = 0; t < n * 5 && c < n; t++) {
    const u = new Set(hand),
      I = inv.slice(),
      act = [],
      R = {},
      H = {[q]: hand};
    let ok = true;
    for (const g of G) {
      const x = Math.random() * g.s;
      let a = 0,
        b = g.k.length - 1;
      while (a < b) {
        const m = (a + b) >> 1;
        if (g.k[m][2] > x) b = m;
        else a = m + 1;
      }
      const [k1, k2] = g.k[a];
      if (u.has(k1) || u.has(k2)) {
        ok = false;
        break;
      }
      u.add(k1).add(k2);
      if (g.mit && Math.random() >= g.mit[cls([k1, k2])]) continue;
      I[g.p] = g.z;
      act.push(g.p);
      H[g.p] = [k1, k2];
    }
    if (!ok) continue;
    const B = [];
    while (B.length < 5) {
      const k = rnd(52);
      if (!u.has(k)) {
        u.add(k);
        B.push(k);
      }
    }
    for (const p of [q, ...act]) R[p] = evalHand([...H[p], ...B]);
    const J = I.slice();
    J[q] = z;
    const W = sidePots(J, [q, ...act], R);
    su += wert ? wert(J, W) - wert(I, sidePots(I, act, R)) : W[q] - z + inv[q];
    c++;
  }
  return c ? su / c : 0;
}
/* Hände, mit denen q gegen diese All-ins mitgeht: alle mit positivem EV */
const mitRange = (q, geg, stk, inv, wert) =>
  Float32Array.from({length: 169}, (_, i) => (mitEV(q, klassenHand(i), geg, stk, inv, 200, wert) > 0 ? 1 : 0));

/* Ablauf am Tisch. K: T Tisch, d Karten, hands, inv, stk, hi dein Platz, put/fold/plog/finish/draw/nap wie im Aufrufer, nm Namen der Plätze,
   zu2(v, e) = Ablauf zu zweit, nie() = niemand geht mit, tot = tote Chips außer den Blinds (Ante), wert(q) = Wertfunktion für mitEV */
function mitspieler(K) {
  const {T, d, hands, inv, stk, hi, put, fold, plog, finish, draw, nm} = K,
    n = nm.length,
    bb = x => fmt(Math.round(x * 100) / 100) + ' bb',
    /* die Ante steht als eigener Einsatz hinter den Plätzen */
    alle = () => (K.tot ? [...inv, K.tot] : inv),
    ev = (q, hand, geg, m) => mitEV(q, hand, geg, stk, alle(), m, K.wert && K.wert(q));
  /* Alle Einsätze stehen: Board aufdecken, Pot und Side Pots verteilen. act = Plätze mit dir */
  const goViele = async act => {
    if (act.length === 2) return K.zu2(act.find(p => p !== hi), Math.min(...act.map(p => inv[p])));
    /* was niemand bezahlt hat, geht vor dem Showdown zurück */
    const top = act.reduce((a, p) => (inv[p] > inv[a] ? p : a)),
      zu = Math.max(...act.filter(p => p !== top).map(p => inv[p]));
    if (inv[top] > zu) put(top, zu);
    for (const p of act) T.seats[p].cards = hands[p];
    T.seats.forEach(s => (s.bet = 0));
    for (let k = 2 * n; T.board.length < 5; k++) {
      T.board.push(d[k]);
      if (T.board.length >= 3) {
        draw();
        await K.nap(550);
      }
    }
    const R = {};
    for (const p of act) R[p] = evalHand([...hands[p], ...T.board]);
    const W = sidePots(alle(), act, R),
      vorn = act.filter(p => W[p] > 0.005).sort((a, b) => W[b] - W[a]);
    return finish(
      W[hi] - inv[hi],
      `Showdown zu ${['dritt', 'viert', 'fünft', 'sechst', 'siebt', 'acht', 'neunt'][act.length - 3]}: ` +
        vorn.map(p => `${bb(W[p])} für ${p === hi ? 'dich' : nm[p]} (${catName(R[p])})`).join(', ') +
        '.',
      act.filter(p => p !== hi).map(p => ({p, h: hands[p]})),
      W
    );
  };
  /* Die Spieler ab Platz q gegen All-ins: Jeder rechnet, ob sich ein Call gegen alle lohnt, die schon dabei sind. geg wie in mitEV, wird ergänzt */
  const mitgeher = (q, geg) => {
    const L = [];
    for (; q < n; q++) {
      if (T.seats[q].folded || geg.some(g => g.p === q)) continue;
      if (K.nie() || !(stk[q] > inv[q]) || ev(q, hands[q], geg) <= 0) {
        fold(q);
        continue;
      }
      const z = Math.min(stk[q], Math.max(...geg.filter(g => !g.mit).map(g => g.z))),
        r = mitRange(q, geg, stk, alle(), K.wert && K.wert(q));
      put(q, z);
      T.seats[q].cards = 'back';
      plog(`${nm[q]} geht mit ${bb(z)} mit.`);
      geg.push({p: q, r, z});
      L.push(q);
    }
    return L;
  };
  /* Deine Entscheidung, wenn mehrere All-in sind: EV jeder Hand gegen alle, deine eigene Hand genauer */
  const evViele = geg => {
    const g = geg.filter(x => x.p !== hi),
      hc = cls(hands[hi]);
    return Float32Array.from({length: 169}, (_, i) => (i === hc ? ev(hi, hands[hi], g, 12000) : ev(hi, klassenHand(i), g, 300)));
  };
  /* Nach deinem Zug gegen ein All-in: m = Strategien der Spieler dahinter [{q, C, J, k, zC, e}] aus gegenJam bzw. icmIso (C geht mit, J geht über
     dich All-in, k = wie oft du dann callst), geg = [All-in, du]. Rückgabe: dabei = wer mitgeht, g2 = Lage, wenn du auf ein All-in antworten musst */
  const kette = (m, geg) => {
    for (const y of m) {
      const c = cls(hands[y.q]),
        w = Math.random(),
        pJ = y.J ? y.J[c] : 0;
      if (K.nie() || w >= y.C[c] + pJ) {
        fold(y.q);
        continue;
      }
      T.seats[y.q].cards = 'back';
      if (w < y.C[c]) {
        put(y.q, y.zC);
        plog(`${nm[y.q]} geht mit ${bb(y.zC)} mit.`);
        geg.push({p: y.q, r: y.C, z: y.zC});
        return {dabei: [y.q, ...mitgeher(y.q + 1, geg)]};
      }
      put(y.q, y.e);
      plog(`${nm[y.q]} geht mit ${bb(y.e)} All-in.`);
      const g2 = [geg[0], {p: hi, r: geg[1].r, z: Math.min(stk[hi], y.e), mit: y.k}, {p: y.q, r: y.J, z: y.e}];
      return {dabei: [y.q, ...mitgeher(y.q + 1, g2)], g2};
    }
    return {dabei: []};
  };
  return {goViele, mitgeher, evViele, kette};
}
