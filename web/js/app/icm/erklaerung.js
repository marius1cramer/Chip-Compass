/* ---------- „Warum?“ (Version 139): erklärt nach jeder Turnier-Entscheidung, warum die Lösung so spielt ----------
   Alle Zahlen kommen aus der Lösung selbst: dieselbe Entscheidung in Chips statt Preisgeld (der Gegner spielt weiter mit ICM),
   nötige und vorhandene Equity, Folds des Gegners und der Wert des Stacks nach Gewinn und Niederlage. */
const whyBox = p => {
  const a = p.filter(Boolean);
  return a.length ? `<div class="why"><b>Warum?</b><ul>${a.map(x => `<li>${x}</li>`).join('')}</ul></div>` : '';
};
const why1 = x => dec2(Math.abs(x)).replace(/^0,00$/, '0,01') + ' bb';
/* Aktion der Lösung: die häufigste; liegt eine andere im EV klar vorn (noch ungenaue Rechnung), dann die */
function whyBest(e, f) {
  const top = a => a.reduce((m, x, i) => (x > a[m] ? i : m), 0),
    b = top(f),
    t = top(e);
  return e[t] - e[b] > 0.1 ? t : b;
}
/* Vergleich mit Chips. L = Namen der Optionen, e/c = EV mit ICM/in Chips (bb), b = Aktion der Lösung,
   sat = Satellite: dort ist 1 bb der Durchschnittswert im Turnier, Abstände in Chips und mit ICM sind nicht vergleichbar */
function whyCompare(L, e, c, b, sat) {
  const top = a => a.reduce((m, x, i) => (x > a[m] ? i : m), 0),
    k = top(c),
    dc = c[k] - c[b],
    di = e[b] - e[k];
  if (dc > 0.1) {
    if (di > 0.1)
      return `In Chips wäre <b>${L[k]}</b> besser als ${L[b]} (um ${why1(dc)}). Mit ICM dreht sich das um: ${L[k]} ist ${why1(di)} schlechter, deshalb <b>${L[b]}</b>.`;
    return `In Chips läge <b>${L[k]}</b> ${why1(dc)} vor ${L[b]}. Mit ICM bleibt davon nichts übrig, beide sind etwa gleich gut.`;
  }
  const o = e.map((x, i) => [x, i]).filter(x => x[1] !== b);
  if (!o.length) return '';
  const s = o.sort((x, y) => y[0] - x[0])[0][1],
    me = e[b] - e[s],
    mc = c[b] - c[s];
  let t = `<b>${L[b]}</b> ist auch in Chips richtig.`;
  if (sat) t += me < 0.1 ? ` Mit ICM ist ${L[s]} fast genauso gut.` : ` Mit ICM ist ${L[s]} ${why1(me)} schlechter.`;
  else if (me < 0.1) t += ` Mit ICM ist ${L[s]} fast genauso gut.`;
  else if (mc - me > 0.3) t += ` Der Vorsprung vor ${L[s]} schrumpft mit ICM aber von ${why1(mc)} auf ${why1(me)}.`;
  else if (me - mc > 0.3)
    t += ` Mit ICM ist der Abstand zu ${L[s]} noch größer: ${why1(me)} statt ${mc > 0.05 ? why1(mc) : 'fast 0 bb'}.`;
  else
    t += ` ICM ändert hier wenig: ${L[s]} ist ${why1(me)} schlechter, in Chips ${mc > 0.005 ? why1(mc) : 'fast gleich gut'}.`;
  return t;
}
/* Wert eines Stacks: Vielfaches vom Buy-in, im Satellite Chance auf das Ticket */
const whyVal = (v, ticket) => (ticket ? `${pct(v / ticket)} Ticket-Chance` : `${icmX(v)} Buy-in`);
const whyStakes = (now, win, lose, ticket, what) =>
  `${what}: gewonnen ist dein Stack ${whyVal(win, ticket)} wert, verloren ${whyVal(lose, ticket)}, bei Fold ${whyVal(now, ticket)}.`;

/* Dieselben Preflop-Werte in Chips, je Situation einmal gerechnet */
function icmChips(X) {
  if (!X.chips) {
    const tr = icmTree({...X.tr.sc, chips: true}),
      val = {};
    for (const z of X.zus)
      if (z.key[0] === 'A') icmZusatzAst(tr, z.o, z.q);
      else if (z.q !== 'Q') {
        const x = tr.opens[z.o].acts.find(y => y.a === z.a).k[z.k];
        if (z.q === 'T') x.bauT(X.tr.opens[z.o].acts.find(y => y.a === z.a).k[z.k].tb);
        x.acts.push(z.q);
      }
    icmPass(
      tr,
      k => X.str[k],
      (k, acts, u, den) => {
        val[k] = u.map(v => (den ? v.map((y, i) => (den[i] > 1e-12 ? y / den[i] : 0)) : Float64Array.from(v)));
      }
    );
    /* kleine 4-Bets: dieselben Strategien, in Chips bewertet */
    const vier = {};
    for (const z of X.zus)
      if (z.q === 'Q') {
        const key = z.key.slice(1),
          x = tr.opens[z.o].acts.find(y => y.a === z.a).k[z.k];
        vier[key] = icmZusatzVier(tr, x, z.o, z.k, X.vier[key].z, X.str['B' + key][x.acts.indexOf('T')], X.vier[key].R);
      }
    icmVierWerte(
      vier,
      k => val[k],
      (k, u) => (val[k] = u)
    );
    /* Raise und All-in gegen ein All-in: ebenfalls dieselben Strategien */
    const iso = {};
    for (const key in X.iso) {
      const y = X.iso[key],
        z = X.zus.find(q => q.key === 'B' + key),
        A = tr.opens[z.o].acts.find(q => q.a === z.a),
        r = icmEigen(X, z.o, X.tr.opens[z.o].acts.find(q => q.a === z.a)),
        c = icmIso(tr, z.o, A, z.k, r, A.os, null, null, y.C).u;
      iso[key] = {w: {}};
      for (const q in y.w)
        iso[key].w[q] = {j: y.w[q].j, d: icmIso(tr, z.o, A, z.k, r, y.w[q].z, null, null, y.w[q].R).u.map((v, i) => v - c[i])};
    }
    icmIsoWerte(iso, k => val[k]);
    X.chips = {tr, val};
  }
  return X.chips;
}
/* Hand i gegen Range r: [Gewicht, Gewicht × Equity], blockierte Karten berücksichtigt */
function whyVs(i, r) {
  let m = 0,
    e = 0;
  for (let j = 0; j < 169; j++) {
    m += ICM_WF[i * 169 + j] * r[j];
    e += ICM_WE[i * 169 + j] * r[j];
  }
  return [m, e];
}
/* Was passiert nach deinem Raise oder All-in q: {fold, eq}; eq nur beim All-in, gegen die Hände, die callen */
function whyReply(X, S, q, i) {
  const {str, n} = X;
  if (S.t === 'rfi') {
    let none = 1,
      m = 0,
      e = 0;
    for (let k = S.o + 1; k < n; k++) {
      const B = str['B' + S.o + q + k],
        [go] = whyVs(
          i,
          B[0].map(x => 1 - x)
        );
      if (q === 'J') {
        const [a, b] = whyVs(i, B[1]);
        m += none * a;
        e += none * b;
      }
      none *= Math.max(0, 1 - go);
    }
    return {fold: none, eq: m > 1e-6 ? e / m : null};
  }
  const r = icmVillRange(X, S),
    key = S.key.slice(1),
    s = q === 'Q' ? X.vier[key].R.k : str[(S.t === 'open' ? q : 'D') + key],
    [all] = whyVs(i, r),
    [f] = whyVs(i, icmMul(r, s[0]));
  if (!(all > 1e-9)) return null;
  const [m, e] = q === 'J' ? whyVs(i, icmMul(r, s[1])) : [0, 0];
  return {fold: f / all, eq: m > 1e-6 ? e / m : null};
}
/* Preflop. opts: Knöpfe, e: EV je Aktion, f: angezeigte Häufigkeit je Aktion, ch: gewählter Knopf, vil: Gegner (rfi: der größte Stack hinter dir) */
function icmWhyPre({X, S, h, idx, opts, e, f, ch, vil, allin, chipReq}) {
  const {tr, d, n} = X,
    PS = TABLES[n],
    C = icmChips(X),
    u = X.val[S.key].u,
    uc = C.val[S.key],
    hu = d.left === 2,
    base = opts[0].qi,
    ticket = d.ph === 'sat' ? X.pay[0] : 0,
    hand = clsName(idx),
    L = opts.map(o => o.label),
    b = whyBest(
      opts.map(o => (o.zus ? -1e9 : e[o.qi])),
      opts.map(o => f[o.qi])
    ),
    out = [];
  out.push(
    hu
      ? 'Zu zweit ist ICM dasselbe wie Chips: Beide haben den zweiten Preis sicher, es geht nur noch um den Unterschied zum ersten.'
      : whyCompare(
          L,
          opts.map(o => e[o.qi] - e[base]),
          opts.map(o => uc[o.qi][idx] - uc[base][idx]),
          b,
          !!ticket
        )
  );
  const chip = x => (hu ? '' : ` (in Chips ${pct(x)})`),
    opp = S.t === 'rfi' ? null : icmVillRange(X, S),
    [m, em] = opp ? whyVs(idx, opp) : [0, 0],
    eq = m > 1e-9 ? em / m : null,
    x = S.x,
    vf = u[0][idx];
  if (allin && S.t !== 'rfi') {
    /* Call oder Fold gegen ein All-in */
    const w = h === S.o ? x.AO[h] : x.AK[h],
      l = h === S.o ? x.AK[h] : x.AO[h],
      nd = (vf - l) / (w - l),
      ev = e[S.acts.indexOf('C')];
    out.push(whyStakes(vf, w, l, ticket, 'Beim Call'));
    out.push(
      `Dafür brauchst du <b>${pct(nd)}</b> Equity${chip(chipReq)}. ${hand} hat gegen seine Range <b>${eq == null ? '–' : pct(eq)}</b>.` +
        (eq > nd && ev < 0 && x.nb && S.t === 'open'
          ? ' Dazu kommt das Risiko, dass hinter dir noch jemand mitgeht.'
          : '')
    );
  } else if (S.t !== 'rfi' && !(S.a && S.a.a === 'L' && S.t === 'open')) {
    /* Call mit Spiel ab dem Flop: nötiger und geschätzter Anteil am Pot */
    const need = (T, v0) => {
        const y = T.opens[S.o].acts.find(z => z.a === S.a.a).k[S.k],
          F = S.t === 'open' ? y.C : y.T,
          a = h === S.o ? F.a[h] : F.a[h] + F.b[h],
          g = h === S.o ? F.b[h] : -F.b[h];
        return (v0 - a) / g;
      },
      qc = S.acts.indexOf('C'),
      sq = S.t === 'open' && x.nb ? x.sq : 0 /* Risiko dahinter herausrechnen, dann steht im EV der Anteil am Pot */,
      mine = need(tr, (u[qc][idx] - (sq ? sq * x.wC : 0)) / (1 - sq)),
      nd = need(tr, vf),
      nc = need(C.tr, uc[0][idx]);
    if (eq != null && nd > 0 && nd < 1.5)
      out.push(
        `Für den Call musst du im Schnitt <b>${pct(nd)}</b> vom Pot gewinnen${chip(nc)}. ${hand} schafft geschätzt <b>${pct(Math.max(0, Math.min(1, mine)))}</b>, bei ${pct(eq)} Equity gegen seine Range.` +
          (mine > nd && S.t === 'open' && x.nb && e[S.acts.indexOf('C')] < 0
            ? ' Der Call lohnt sich trotzdem nicht, weil hinter dir noch jemand raisen kann.'
            : '')
      );
  }
  /* dein Raise oder All-in: gewählt, sonst die Lösung, sonst die beste Alternative */
  const agg = o => 'RTQIJ'.includes(o.q),
    alt = opts.filter(o => agg(o) && !o.zus).sort((y, z) => e[z.qi] - e[y.qi])[0],
    A = agg(ch) ? ch : agg(opts[b]) ? opts[b] : alt;
  if (S.t === 'open' && S.a.jam) {
    /* Raise oder All-in gegen das All-in: Was machen die Spieler hinter dir? */
    const y = X.iso[S.key.slice(1)],
      z = y && (y.w[ch.q] || y.w.J);
    if (z)
      out.push(
        `<b>${y.w[ch.q] ? ch.label : 'All-in'}</b>: Hinter dir ${x.nb > 1 ? 'folden alle' : 'foldet ' + PS[n - 1]} zu ${pct(z.fold)}, bei einem Call zu ${pct(y.fold)}. Dann geht es nur gegen ${PS[S.o]}.`
      );
  } else if (A) {
    const r = whyReply(X, S, A.q, idx),
      who = S.t === 'rfi' ? (n - 1 - h > 1 ? 'Alle hinter dir folden' : `${PS[vil]} foldet`) : `${PS[vil]} foldet`;
    /* So oft müssten sie folden, damit der Einsatz so viel wert ist wie ein Fold: aus dem EV der Aktion und dem Wert, wenn alle folden */
    const needF = (T, U) => {
      const y = T.opens[S.o].acts.find(z => z.a === (S.t === 'rfi' ? A.q : S.a.a)),
        z = y.k[S.k],
        won = (S.t === 'rfi' ? y.steal : S.t === 'open' ? z.KW : z.OT)[h],
        v0 = U[0][idx],
        cv = (U[A.qi][idx] - r.fold * won) / (1 - r.fold); /* Wert, wenn jemand weiterspielt */
      return cv >= v0 ? 0 : won > v0 ? (v0 - cv) / (won - cv) : 1;
    };
    let nf = '';
    if (r && r.fold < 0.98 && opts[0].q === 'F') {
      const a = needF(tr, u),
        k = needF(C.tr, uc);
      nf =
        a > 0
          ? `, nötig wären ${pct(a)}${hu ? '' : k > 0 ? chip(k) : ' (in Chips keine Folds)'}`
          : '. Das lohnt sich sogar, wenn keiner foldet';
    }
    if (r)
      out.push(
        `<b>${A.label}</b>: ${who} zu ${pct(r.fold)}${nf}.` +
          (r.eq != null ? ` Wirst du gecallt, hast du ${pct(r.eq)} Equity.` : '')
      );
  }
  if (!hu && !allin) {
    const bf = icmBF(tr, h, vil),
      big = !(bf > 0) || bf > 30,
      sh = X.all.filter(y => y < d.st[h]).length;
    out.push(
      `Ein verlorenes All-in gegen ${PS[vil]} (${fmt(d.st[vil])} bb) kostet dich <b>${big ? 'über 30' : fmt(bf)}-mal</b> so viel, wie ein gewonnenes bringt.` +
        (big || bf >= 1.3
          ? sh
            ? ` ${sh} von ${d.left - 1} Gegnern ${sh === 1 ? 'hat' : 'haben'} weniger Chips als du: Scheidet jemand vor dir aus, steigt der Wert deines Stacks auch ohne Risiko.`
            : ''
          : ' Der ICM-Druck ist also klein.')
    );
  }
  return whyBox(out);
}
/* Ab dem Flop. res: Lösung (evC, fold, eqC; im Browser-Solver cont statt eqC), w: Lage vor der Entscheidung */
function icmWhyPost(res, opts, lab, ci, w) {
  const {pot, hs, vs, hb, toCall, eq, st, U, hero, board, info} = w,
    tot = hs + vs + pot,
    b = whyBest(res.ev, res.freq),
    hu = info.left === 2,
    L = opts.map(lab),
    at = y => icmAt(U, y, tot),
    out = [];
  if (hu)
    out.push(
      'Zu zweit ist ICM dasselbe wie Chips: Es geht nur noch um den Unterschied zwischen erstem und zweitem Preis.'
    );
  else if (res.evC) out.push(whyCompare(L, res.ev, res.evC, b, !!info.ticket));
  const chip = x => (hu ? '' : ` (in Chips ${pct(x)})`);
  if (toCall > 0) {
    const c = Math.min(toCall, hs);
    out.push(
      `Für den Call brauchst du <b>${pct(callReq(c, pot, hs, U, tot))}</b> Equity${chip(c / (pot + c))}${st < 2 && hs > c && vs > 0 ? ', ohne weitere Einsätze' : ''}. Du hast gegen seine Range etwa <b>${pct(eq)}</b>.`
    );
  }
  const agg = k => opts[k].a === 'bet' || opts[k].a === 'raise',
    cost = k => (opts[k].a === 'bet' ? opts[k].amt : opts[k].to - hb),
    alt = opts
      .map((_, k) => k)
      .filter(agg)
      .sort((x, y) => res.ev[y] - res.ev[x])[0],
    k = agg(ci) ? ci : agg(b) ? b : alt;
  if (k !== undefined && res.fold && res.fold[k] != null) {
    const x = cost(k),
      F = res.fold[k],
      l = at(hs - x),
      nd = (at(hs) - l) / Math.max(1e-9, at(hs + pot) - l),
      q = res.eqC
        ? res.eqC[k]
        : res.cont && res.cont[k].some(y => y.w > 0)
          ? heroEquity(hero, res.cont[k], board)
          : null;
    out.push(
      `<b>${L[k]}</b>: Er foldet zu <b>${pct(F)}</b>. Ein reiner Bluff braucht ${pct(nd)} Folds${chip(x / (pot + x))}.` +
        (q != null && F < 0.995
          ? ` Spielt er weiter, hast du ${pct(q)} Equity${q >= 0.5 ? ' und liegst vorn' : ''}.`
          : '') +
        (F > nd && !agg(b) && b !== k ? ` Das ist besser als aufzugeben, aber ${L[b]} bringt noch mehr.` : '')
    );
  }
  if (!hu)
    out.push(
      `Wenn alle Chips reingehen: gewonnen ist dein Stack ${whyVal(at(tot) * info.bb, info.ticket)} wert, verloren ${whyVal(at(0) * info.bb, info.ticket)}, jetzt ${whyVal(at(hs) * info.bb, info.ticket)}.`
    );
  return whyBox(out);
}
