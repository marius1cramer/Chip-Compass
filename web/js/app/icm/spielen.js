/* ---------- „Spielen“ als Turnier (Version 127): ganze Hand an einem Turniertisch ----------
   Preflop spielen alle nach den ICM-Strategien, deine Züge werden damit bewertet. Ab dem Flop übernimmt postflop(), seit Version 133 mit ICM-Werten (icmUtil).
   Auf eine Eröffnung antwortet wie in der Rechnung ein Spieler; sobald jemand All-in ist, können auch weitere dahinter mitgehen (mitgehen.js),
   sie rechnen dabei wie alle mit dem Wert ihrer Chips in Preisgeld. */
async function icmPlay(keep) {
  neueHand();
  playId++;
  histReset('p');
  handG = null;
  const I = ICMS(),
    L = SET.L.s,
    nk = keep ? keep.n : 0;
  let X = keep && nk % 12 && ICMD.sc[keep.X.id] ? keep.X : null, /* Tisch weg = eigenes Turnier geändert */
    h,
    d,
    hands,
    o,
    ai,
    S;
  /* „Nur ab dem Flop spielen“: preflop zieht der Computer deine Aktion nach ihrer Häufigkeit, ohne Bewertung. Endet die Hand vor dem Flop, wird still neu ausgeteilt. */
  let AUTO = !!L.flop && nk < 300,
    first = null;
  const samp = (key, acts, p) => icmSample(X, hands, key, acts, p);
  for (let t = 0; t < 900; t++) {
    if (t % 60 === 0 && (t || !X)) X = icmLoad(icmPick());
    const seats = [...Array(X.n).keys()].filter(p => I.hs.includes(icmRole(X, p)));
    if (!seats.length) continue;
    h = seats[rnd(seats.length)];
    d = deck();
    hands = X.d.st.map((_, p) => [d[p * 2], d[p * 2 + 1]]);
    o = h;
    ai = -1;
    for (let p = 0; p < h; p++) {
      const O = X.tr.opens[p],
        q = samp('A' + p, ['F', ...O.acts.map(y => y.a)], p);
      if (q !== 'F') {
        o = p;
        ai = O.acts.findIndex(y => y.a === q);
        break;
      }
    }
    if (o === h) {
      if (h === X.n - 1) {
        S = null;
        continue;
      }
      S = {t: 'rfi', key: 'A' + h, o: h, k: -1, acts: ['F', ...X.tr.opens[h].acts.map(y => y.a)]};
    } else {
      const a = X.tr.opens[o].acts[ai];
      S = {t: 'open', key: 'B' + o + a.a + h, o, k: h, a, x: a.k[h], acts: a.k[h].acts};
    }
    if (AUTO) {
      first = samp(S.key, S.acts, h);
      if (first === 'F') continue;
      break;
    }
    if (!L.close || L.all) break;
    const c = cls(hands[h]),
      u = icmWerte(X, S).map(v => v[c]).sort((x, y) => y - x);
    if ((u[0] - u[1]) / icmBB(X.tr, h) <= 0.45 || Math.max(...X.str[S.key].map(v => v[c])) <= 0.95) break;
  }
  if (!S) {
    P.info.textContent = 'Für diese Auswahl habe ich keine passende Hand gefunden. Wähle mehr Situationen oder Stacks.';
    P.acts.innerHTML = '';
    P.table.innerHTML = '';
    P.chart.innerHTML = '';
    $('#p-pay').innerHTML = '';
    return;
  }
  const {n, tr, str} = X,
    PS = TABLES[n],
    st = X.d.st,
    stk = st.map((s, p) => (p === n - 1 ? s - 1 : s)),
    hero = hands[h],
    idx = cls(hero),
    inv = st.map((_, p) => (p === n - 2 ? 0.5 : p === n - 1 ? 1 : 0)),
    HH = {vp: 0, pr: 0, sf: 0};
  const T = atN(n, () => newTable(h, stk));
  T.pot = 2.5;
  T.icm = icmHead(X, h);
  T.rk = st.map((_, p) => X.rank(p));
  T.seats[h].cards = hero;
  P.log.innerHTML = '';
  P.fb.className = 'fb';
  P.fb.innerHTML = '';
  P.chart.innerHTML = '';
  if (!AUTO) $('#p-pay').innerHTML = icmPay(X);
  const draw = () => {
      if (!AUTO) renderTable(P.table, T);
    },
    say = t => {
      if (!AUTO) P.info.textContent = t;
    },
    zz = ms => (AUTO ? Promise.resolve() : sleep(ms)),
    bb = x => fmt(x) + ' bb',
    fold = p => {
      T.seats[p].folded = true;
    },
    others = v => {
      for (let p = 0; p < n; p++) if (p !== h && p !== v) fold(p);
    };
  const put = (p, to) => {
    inv[p] = to;
    T.seats[p].bet = to;
    T.seats[p].stack = stk[p] - to;
    T.pot = 1 + inv.reduce((a, b) => a + b, 0);
    if (p !== h && T.seats[p].cards === null) T.seats[p].cards = 'back';
  };
  const rec = (g, title, html, log) => {
    markDec('p', g);
    P.fb.className = 'fb ' + g;
    P.fb.innerHTML = `<strong>${title}</strong>${html}`;
    plog(log, g, true);
  };
  let vil = -1;
  const lg = icmLogRec('spielen', X, h, hands, d.slice(2 * n, 2 * n + 5)),
    lgS = () => {
      lg.txt = [...P.log.children].map(z => z.textContent);
      lg.add();
      icmLogSave();
    };
  const finish = async (net0, msg, reveal, W) => {
    if (AUTO) {
      const id = playId;
      setTimeout(() => {
        if (id === playId && icmPOn()) icmPlay({X, n: nk + 1});
      }, 0);
      return;
    }
    const net =
      Math.round((net0 - (h === n - 1 ? 1 : 0)) * 100) / 100; /* die Ante des Big Blinds gehört zum Ergebnis */
    if (reveal) for (const x of [].concat(reveal)) T.seats[x.p].cards = x.h;
    draw();
    /* Wert deines Stacks in Preisgeld vor und nach der Hand */
    const f = st.map((s, p) => s - inv[p] - (p === n - 1 ? 1 : 0)),
      get = vil >= 0 ? vil : n - 1;
    f[h] = st[h] + net;
    f[get] = 0;
    f[get] = st.reduce((a, b) => a + b, 0) - f.reduce((a, b) => a + b, 0);
    /* mehrere Gegner: W = Gewinne je Platz */
    if (W) for (let p = 0; p < n; p++) f[p] = Math.round((st[p] - inv[p] - (p === n - 1 ? 1 : 0) + W[p]) * 1e4) / 1e4;
    const out = f[h] < 0.01,
      raus = f.filter((x, p) => p !== h && x < 0.01 && (!out || st[p] < st[h])).length /* scheiden vor dir aus */,
      v1 = X.tr.V(f.map(s => (s < 0.01 ? 0 : s)))[h],
      won = !out && X.d.left - raus === 1,
      sat = X.d.ph === 'sat',
      tk = x => pct(x / X.pay[0]),
      tx = sat
        ? out
          ? ' Du bist raus, ohne Ticket.'
          : X.d.left - raus <= X.pay.length
            ? ' Alle Tickets sind vergeben: Du hast deins!'
            : ` Dein Ticket ist jetzt zu ${tk(v1)} sicher (vorher ${tk(X.tr.V0[h])}).`
        : won
          ? ` Du gewinnst das Turnier: ${icmX(X.pay[0])} Buy-in.`
          : out
            ? ` Du bist raus auf Platz ${X.d.left - raus}${v1 > 0 ? `: ${icmX(v1)} Buy-in` : ', ohne Preis'}.`
            : ` Dein Stack ist jetzt ${icmX(v1)} Buy-in wert (vorher ${icmX(X.tr.V0[h])}).`;
    lg.end = {net, msg, vil, sd: !!reveal, inv: icmR4(inv), fin: icmR4(f), v1: icmR4(v1), out};
    hbOf('t').h++;
    ST.th = (ST.th || 0) + 1;
    ST.tbb = (ST.tbb || 0) + net;
    save();
    stats();
    atN(n, () => logHandRow('t', PS[h], st[h], net, Object.assign({sd: reveal ? 1 : 0, h: clsName(idx), sc: X.id}, HH)));
    say(`${msg} Ergebnis: ${signed(net)} bb.${tx}`);
    plog(`${msg} (${signed(net)} bb)${tx}`);
    lgS();
    handArchive(shortHand(hero), PS[h], net);
    await ask(P.acts, [{k: 'next', label: 'Nächste Hand'}]);
    playHand();
  };
  const go = async e => {
    if (AUTO) return finish(0, '');
    HH.sf = 1;
    put(h, e);
    put(vil, e);
    T.icmSit = null;
    draw();
    return runout(T, d, h, vil, hands, finish, draw, say, e);
  };
  /* Spieler hinter dir bei All-ins. Wert der Chips wie überall im Turnier: Preisgeld (ICM), je Ausgang nur einmal gerechnet */
  const wertICM = q => {
    const M = new Map();
    return (I, W) => {
      const f = st.map((s, p) => Math.max(0, s - I[p] - (p === n - 1 ? 1 : 0) + W[p])),
        k = f.map(x => x.toFixed(2)).join();
      let v = M.get(k);
      if (v === undefined) M.set(k, (v = tr.V(f.map(x => (x < 0.01 ? 0 : x)))[q]));
      return v;
    };
  };
  const {goViele, mitgeher, evViele, kette} = mitspieler({
    T, d, hands, inv, stk, hi: h, put, fold, plog, finish, draw, zu2: (_, e) => go(e), nm: PS, nap: zz, nie: () => AUTO, tot: 1, wert: wertICM
  });
  const showdown3 = act => {
    HH.sf = 1;
    T.icmSit = null;
    return goViele(act);
  };
  /* Mehrere sind All-in: Call oder Fold, EV gegen alle in Preisgeld, umgerechnet in bb */
  const decideViele = async (geg, L) => {
    const zu = Math.min(stk[h], Math.max(...L.map(q => inv[q]))),
      B = icmBB(tr, h),
      ev = evViele(geg).map(x => x / B),
      t = `${L.map(q => PS[q]).join(' und ')} ${L.length > 1 ? 'sind' : 'ist'} All-in oder gehen mit.`;
    T.icmSit = null;
    say(t);
    draw();
    P.chart.innerHTML = '';
    const c = await ask(P.acts, [
        {k: 'fold', a: 'fold', label: 'Fold'},
        {k: 'call', a: 'call', label: 'Call', sub: bb(zu)}
      ]),
      e = ev[idx],
      loss = Math.max(0, c.a === 'call' ? -e : e),
      q = loss <= LOSSQ[0] ? (loss ? 1 : 0) : loss <= LOSSQ[1] ? 2 : loss <= LOSSQ[2] ? 3 : 4,
      g = q <= 1 ? 'best' : q === 2 ? 'ok' : 'bad',
      sp = {r: ZERO, c: ev.map(x => (x > 0 ? 1 : 0))};
    stAdd('t', 0, g, loss, null);
    save();
    stats();
    P.chart.innerHTML = `<div class="icmsol"><p class="sub solwo">${PS[h]} · Gegen mehrere All-ins</p><div class="grid">${chartHTML(sp, idx, 'Raise')}</div></div>`;
    rec(
      g,
      QN[q],
      `<p class="lbl"><b>EV-Verlust: ${dec2(loss)} bb</b> mit ICM</p><p class="lbl">EV gegenüber Fold: Call ${sign2(e)} bb</p>` +
        `<p>Gerechnet gegen alle, die All-in sind oder mitgehen (simuliert, Näherung).</p>`,
      `Du mit ${clsName(idx)}: ${c.label}${c.sub ? ' ' + c.sub : ''}`
    );
    return c.a === 'call' ? zu : 0;
  };
  const myPlay = playId,
    showOpp = (cs, bd, s) => {
      if (myPlay === playId) P.chart.innerHTML = icmOppPost(X, vil, cs, bd, s);
    };
  const post = (e, hR, vR, agg, pt) => {
    HH.sf = 1;
    T.icmSit = null;
    if (AUTO) {
      AUTO = false;
      lg.auto = true;
      $('#p-pay').innerHTML = icmPay(X);
      draw();
      plog('Ab hier spielst du.');
    }
    const icm = icmFlopSetup(X, T, lg, {h, v: vil, eff: e, stk, inv});
    return postflop({
      icm,
      T,
      d,
      hi: h,
      v: vil,
      hands,
      inv,
      hR: icmRange(hR),
      vR: icmRange(vR),
      agg,
      pt,
      finish,
      draw,
      say,
      eff: e,
      stk,
      n,
      mode: 't',
      record: rec,
      onPresent: (cs, bd, s) => {
        if (I.vor)
          showOpp(
            cs.map(z => [z.a, z.b, z.w]),
            bd,
            s
          );
      },
      onRange: showOpp,
      trace: x => {
        icmTrace(lg, x);
        setTimeout(lgS, 0);
      }
    });
  };
  const win = () => {
      fold(vil);
      return finish(T.pot - inv[h], `${PS[vil]} foldet. Du gewinnst den Pot.`);
    },
    lost = () => finish(-inv[h], 'Du foldest.');
  const decide = async (S, txt) => {
    if (AUTO) {
      const q = first || samp(S.key, S.acts, h);
      first = null;
      if (q !== 'F') {
        if (!(q === 'C' && S.a && S.a.a === 'L')) HH.vp = 1;
        if ('RTQIJ'.includes(q)) HH.pr = 1;
        plog(
          `Du mit ${clsName(idx)}: ${S.a && S.a.a === 'L' && q !== 'J' ? (q === 'C' ? 'Check' : 'Raise') : ICM_NM[q]} (automatisch).`
        );
      }
      return q;
    }
    const nd = icmNode(X, S, h, T),
      show = c => {
        P.chart.innerHTML = icmSolHTML(nd, idx, PS[h], c) + icmOppHTML(X, S, h === S.o ? S.k : S.o);
      };
    T.icmSit = nd.sit;
    say(txt);
    draw();
    P.chart.innerHTML = '';
    if (I.vor) show();
    const c = await ask(P.acts, nd.opts),
      r = nd.judge(idx, c);
    lg.dec.push(icmLogPre(S, nd, c, r, T, idx));
    setTimeout(lgS, 0);
    if (c.q !== 'F' && c.label !== 'Check') HH.vp = 1;
    if ('RTQIJ'.includes(c.q)) HH.pr = 1;
    atN(n, () => logPre(S.t, PS[h], idx, c.a, r.q, r.fr, r.close, nd.eff, 't', r.loss, !L.close || L.all, icmPlus(X, S, h, r)));
    stAdd('t', 0, r.g, r.loss, null);
    save();
    stats();
    show(c);
    rec(
      r.g,
      r.html.slice(8, r.html.indexOf('</strong>')),
      r.html.slice(r.html.indexOf('</strong>') + 9),
      `Du mit ${clsName(idx)}: ${c.label}${c.sub ? ' ' + c.sub : ''}`
    );
    return c.q;
  };
  if (S.t === 'rfi') {
    for (let p = 0; p < h; p++) fold(p);
    if (h) plog('Alle vor dir folden.');
    const q = await decide(S, h === 0 ? 'Du bist als Erster dran.' : 'Alle vor dir folden.');
    if (q === 'F') return lost();
    const a = tr.opens[h].acts.find(y => y.a === q),
      A = icmEigen(X, h, a);
    put(h, a.jam ? stk[h] : a.os);
    T.icmSit = null;
    draw();
    await zz(450);
    let r = 'F';
    for (let k = h + 1; k < n; k++) {
      r = samp('B' + h + q + k, a.k[k].acts, k);
      if (r === 'F' && q === 'L') r = 'C';
      if (r !== 'F') {
        vil = k;
        break;
      }
      fold(k);
    }
    if (vil < 0) return finish(T.pot - inv[h], 'Alle folden. Du gewinnst Blinds und Ante.');
    for (let p = 0; p < vil; p++) if (p !== h) fold(p);
    if (r !== 'J' && !a.jam) others(vil);
    const x = a.k[vil],
      key = h + q + vil,
      B = str['B' + key],
      ve = PS[vil];
    if (r === 'C') {
      put(vil, a.jam ? x.eff : a.os);
      plog(`${ve} ${q === 'L' ? 'checkt' : 'callt'}.`);
      if (a.jam) {
        const L = mitgeher(vil + 1, [{p: h, r: A, z: stk[h]}, {p: vil, r: B[1], z: x.eff}]);
        return L.length ? showdown3([h, vil, ...L]) : go(x.eff);
      }
      draw();
      await zz(450);
      return post(x.eff, A, B[1], q === 'L' ? 'none' : 'hero', 'srp');
    }
    if (r === 'T') {
      put(vil, x.tb);
      const t = `${ve} ${q === 'L' ? 'raist' : '3-bettet'} auf ${bb(x.tb)}.`;
      plog(t);
      const c = await decide({t: '3bet', key: 'T' + key, o: h, k: vil, a, x, acts: ['F', 'C', 'J']}, t);
      if (c === 'F') return lost();
      if (c === 'C') {
        put(h, x.tb);
        return post(x.eff, icmMul(A, str['T' + key][1]), B[x.acts.indexOf('T')], 'vill', q === 'L' ? 'srp' : '3b');
      }
      if (c === 'Q') {
        /* kleine 4-Bet: der Gegner foldet, callt oder geht All-in */
        const v4 = X.vier[key],
          m = cls(hands[vil]),
          y = Math.random();
        put(h, v4.z);
        T.icmSit = null;
        draw();
        await zz(450);
        if (y < v4.R.k[0][m]) return win();
        if (y < v4.R.k[0][m] + v4.R.k[1][m]) {
          put(vil, v4.z);
          plog(`${ve} callt.`);
          return post(x.eff, icmMul(A, X.zusR['T' + key + 'Q']), icmMul(B[x.acts.indexOf('T')], v4.R.k[1]), 'hero', '4b');
        }
        put(vil, stk[vil]);
        const t2 = `${ve} geht mit ${bb(stk[vil])} All-in.`;
        plog(t2);
        return (await decide({t: '3bet', key: 'W' + key, o: h, k: vil, a, x, acts: ['F', 'C']}, t2)) === 'F' ? lost() : go(x.eff);
      }
      put(h, stk[h]);
      T.icmSit = null;
      draw();
      await zz(450);
      if (samp('D' + key, ['F', 'C'], vil) === 'F') return win();
      plog(`${ve} callt.`);
      return go(x.eff);
    }
    put(vil, stk[vil]);
    const t = `${ve} geht mit ${bb(stk[vil])} All-in.`;
    plog(t);
    const geg = [
        {p: vil, r: B[x.acts.indexOf('J')], z: stk[vil]},
        {p: h, r: A, z: Math.min(stk[h], stk[vil]), mit: str['J' + key][1]}
      ],
      L = mitgeher(vil + 1, geg);
    if (L.length) {
      const zu = await decideViele(geg, [vil, ...L]);
      if (!zu) return lost();
      put(h, zu);
      return showdown3([h, vil, ...L]);
    }
    return (await decide({t: '3bet', key: 'J' + key, o: h, k: vil, a, x, acts: ['F', 'C']}, t)) === 'F'
      ? lost()
      : go(x.eff);
  }
  const {a, x} = S,
    key = o + a.a + h,
    A = str['A' + o][ai + 1],
    ve = PS[o];
  vil = o;
  for (let p = 0; p < h; p++) if (p !== o) fold(p);
  put(o, a.jam ? stk[o] : a.os);
  const t0 = a.jam
    ? `${ve} geht mit ${bb(stk[o])} All-in`
    : a.a === 'L'
      ? `${ve} limpt`
      : `${ve} raist auf ${bb(a.os)}`;
  plog(t0 + '.');
  const q = await decide(S, `${t0}${h - o > 1 ? ', dazwischen folden alle' : ''}.`);
  if (q === 'F') return lost();
  if (a.jam) {
    /* gegen ein All-in: Strategien der Spieler dahinter aus icmIso, wo es sie gibt, sonst rechnet jeder selbst */
    const iso = X.iso[key],
      w = iso && iso.w[q],
      z = w ? w.z : x.eff,
      R = iso && (w ? w.R : iso.C),
      zu = Math.max(z, a.os) /* so viel kostet es die Spieler dahinter */,
      meine = w ? R.t : str[S.key][1],
      geg = [{p: o, r: A, z: a.os}, {p: h, r: meine, z}];
    put(h, z);
    T.icmSit = null;
    draw();
    await zz(450);
    let K = {dabei: []};
    if (R)
      K = kette(
        R.m.map((y, i) => {
          const m = h + 1 + i;
          return {q: m, C: y.C, J: stk[m] > zu ? y.J : null, k: y.c, zC: Math.min(zu, stk[m]), e: stk[m]};
        }),
        geg
      );
    else K.dabei = mitgeher(h + 1, geg);
    if (K.g2) {
      const c = await decideViele(K.g2, K.dabei);
      if (!c) return lost();
      put(h, c);
    }
    return K.dabei.length ? showdown3([h, o, ...K.dabei]) : go(x.eff);
  }
  const B = icmAntwR(X, key, x, q);
  if (q === 'C') {
    others(o);
    put(h, a.os);
    return post(x.eff, B, A, a.a === 'L' ? 'none' : 'vill', 'srp');
  }
  T.icmSit = null;
  if (q !== 'J') others(o);
  if (q === 'J') {
    put(h, stk[h]);
    draw();
    await zz(450);
    const geg = [
        {p: h, r: B, z: stk[h]},
        {p: o, r: A, z: Math.min(stk[h], stk[o]), mit: str['J' + key][1]}
      ],
      L = mitgeher(h + 1, geg);
    if (L.length) {
      const f = mitEV(o, hands[o], geg.filter(y => y.p !== o), stk, [...inv, 1], 1500, wertICM(o));
      if (f > 0) {
        put(o, Math.min(stk[o], Math.max(stk[h], ...L.map(y => inv[y]))));
        plog(`${ve} callt.`);
        return showdown3([h, o, ...L]);
      }
      fold(o);
      plog(`${ve} foldet.`);
      return showdown3([h, ...L]);
    }
    if (samp('J' + key, ['F', 'C'], o) === 'F') return win();
    plog(`${ve} callt.`);
    return go(x.eff);
  }
  put(h, x.tb);
  draw();
  await zz(450);
  const r = samp('T' + key, ['F', 'C', 'J'], o);
  if (r === 'F') return win();
  if (r === 'C') {
    put(o, x.tb);
    plog(`${ve} callt.`);
    return post(x.eff, B, icmMul(A, str['T' + key][1]), 'hero', a.a === 'L' ? 'srp' : '3b');
  }
  put(o, stk[o]);
  const t = `${ve} geht mit ${bb(stk[o])} All-in.`;
  plog(t);
  return (await decide({t: '4bet', key: 'D' + key, o, k: h, a, x, acts: ['F', 'C']}, t)) === 'F' ? lost() : go(x.eff);
}
/* Auswahl Cash Game / Turnier und Turnier-Einstellungen, in Drill (d) und Spielen (p) gleich und gemeinsam; Spots gibt es nur im Drill */
const ICM_CH = {
  ph: [
    'Phase des Turniers',
    [
      ['ft', 'Final Table'],
      ['itm', 'Im Geld (höchstens 50 übrig)', 'Im Geld'],
      ['bub', 'Bubble'],
      ['pbub', 'Pre-Bubble (noch 10 % bis zum Geld)', 'Pre-Bubble'],
      ['sat', 'Satellite (5 bis 25 Tickets)', 'Satellite']
    ]
  ],
  fn: [
    'Spieler am Final Table',
    [
      ['9', '9'],
      ['8', '8 und 7'],
      ['6', '6 und 5'],
      ['4', '4 und 3'],
      ['2', 'Heads-up (2)', 'Heads-up']
    ]
  ],
  pv: [
    'Preisverteilung',
    [] /* füllt icmPreisChips */
  ],
  st: [
    'Welche Street möchtest du üben?',
    [
      ['pre', 'Preflop'],
      ['0', 'Flop'],
      ['1', 'Turn'],
      ['2', 'River']
    ]
  ],
  t: [
    'Preflop-Spots',
    [
      ['rfi', 'Open'],
      ['open', 'Gegen Open'],
      ['3bet', 'Gegen 3-Bet'],
      ['4bet', 'Gegen 4-Bet']
    ]
  ],
  hp: ['Deine Position', [['', 'Alle'], ...TABLES[9].map(p => [p, p])]],
  vp: ['Dein Gegner', [['', 'Alle'], ...TABLES[9].map(p => [p, p])]],
  hs: [
    'Dein Stack am Tisch',
    [
      ['b', 'Big Stack'],
      ['m', 'Mittlerer Stack'],
      ['s', 'Short Stack']
    ]
  ]
};
/* Preisverteilungen: deine eigenen Turniere zuerst. Neu aufbauen, wenn eins dazukommt oder wegfällt */
function icmPreisChips() {
  const f = p => [p.k, `${p.nm} (${p.sub})`, p.nm];
  ICM_CH.pv[1] = [
    ...ICMD.pays.filter(p => p.eigen).map(f),
    ['zz', 'Zufällig (bei jedem Spot anders)', 'Zufällige Preise'],
    ...ICMD.pays.filter(p => !p.eigen).map(f)
  ];
  const I = ICMS();
  document.querySelectorAll('[data-ik=pv]').forEach(z => {
    z.innerHTML = ICM_CH.pv[1]
      .map(y => `<button class="chip" data-v="${y[0]}" aria-pressed="${I.pv.includes(y[0])}">${y[1]}</button>`)
      .join('');
  });
}
icmPreisChips();
for (const m of ['d', 'p'])
  $('#' + m + '-icmsel').innerHTML =
    '<h3 class="sec">Turnier-Situation</h3>' +
    (m === 'd' ? ['st', 't', 'hp', 'vp', 'ph', 'fn', 'pv', 'hs'] : ['ph', 'fn', 'pv', 'hs'])
      .map(
        k =>
          `<div data-ib="${k}"><p class="lbl">${ICM_CH[k][0]}</p><div class="chips" data-ik="${k}" role="group" aria-label="${ICM_CH[k][0]}">${ICM_CH[k][1].map(y => `<button class="chip" data-v="${y[0]}">${y[1]}</button>`).join('')}</div>${k === 'pv' ? '<button class="linkbtn" data-ovl="t-set">Eigenes Turnier mit deinen Preisen anlegen</button>' : ''}</div>`
      )
      .join('') +
    (m === 'p'
      ? '<label class="chk"><input type="checkbox" data-ivor> Chart und Range schon vor deiner Entscheidung zeigen (sonst erst danach)</label><label class="chk"><input type="checkbox" data-iflop> Nur ab dem Flop spielen: Preflop spielt der Computer für dich, du beginnst immer am Flop</label>'
      : '') +
    `<label class="chk"><input type="checkbox" data-iall> ${ALLE_TXT}</label>` +
    `<label class="chk"><input type="checkbox" data-iclose> Nur knappe Hände ${m === 'd' ? 'abfragen (Preflop)' : 'austeilen'}</label>` +
    `<details class="note"><summary>So wird mit ICM gerechnet</summary><p>Jeder Stack wird in Preisgeld umgerechnet (ICM nach Malmuth-Harville), nicht in Chips. Die Preisverteilungen sind echte Auszahlungsschlüssel und Ergebnislisten von Turnieren, umgerechnet in Buy-ins: ${ICMD.pays
      .filter(p => !p.eigen)
      .map(p => p.src)
      .join(' · ')}. Bei „Zufällig“ hat jede Situation eine eigene, gewürfelte Struktur nach demselben Muster. Im Satellite sind alle Tickets gleich viel wert: Es zählt nur, ob du eins bekommst, und 1 bb steht dort für den Durchschnittswert eines Big Blinds im Turnier. Pre-Bubble heißt: Bis zum Geld müssen noch 10 % aller gestarteten Spieler ausscheiden (bei 300 Spielern also 30). Die Stacks sind typische Beispiele und fertig vorgerechnet. Der Big Blind zahlt 1 bb Ante.</p>` +
    `<p>Alle All-ins sind genau gerechnet. Was ein Call vor dem Flop wert ist, stammt aus rund 1.300 Flop-Lösungen des Solvers in Turnier-Pots, auch mit ICM-Druck ab dem Flop; für deinen Spot ist das eine Näherung. Vereinfacht: In der Bewertung antwortet auf eine Eröffnung höchstens ein Spieler; Spieler dahinter zählen als Risiko. Gegen ein All-in kennt die Lösung nur Fold und Call; für dein eigenes All-in oder einen Raise wird extra gerechnet, wer dahinter noch mitgeht (Näherung). In der gespielten Hand können bei einem All-in auch mehrere Spieler mitgehen, mit Side Pots. Eine 4-Bet ist immer All-in. Verluste stehen in bb: 1 bb ist so viel wert wie ein Big Blind mehr in deinem Stack. Preflop gilt: bis 0,1 bb Guter Zug, bis 0,35 bb Ungenauigkeit, bis 1 bb Fehler, darüber Patzer.</p>` +
    (m === 'd'
      ? '<p>Nach der Entscheidung kommt der nächste Spot. Ganze Turnierhände spielst du im Tab „ICM“.</p>'
      : '<p>Auch ab dem Flop rechnet der Solver mit ICM: Jedes mögliche Ende der Hand zählt für dich und deinen Gegner in Preisgeld, nicht in Chips. Beide spielen danach. Mit Grafikkarte rechnet er dabei genauer als im Cash Game: am Flop bis 0,4 %, am Turn bis 0,2 % und am River bis 0,1 % vom Pot an die Lösung heran, mit mehr Bet-Größen und längerer Rechenzeit.</p>') +
    '</details>' +
    '<details class="note" open><summary>Prüfprotokoll</summary><p>Jede Turnierhand aus „ICM“ und Drill wird mit Stacks, Karten, ICM-Werten, Bewertung und Ergebnis mitgeschrieben (die letzten 300). Mit der Datei lässt sich die Rechnung nachprüfen.</p>' +
    '<div class="chips"><button class="chip" data-icmlog="save">Protokoll speichern (<span data-icmlogn>0 Hände</span>)</button><button class="chip" data-icmlog="clear">Leeren</button></div></details>';
document.querySelectorAll('[data-icmlog]').forEach(b => {
  b.onclick = e => {
    e.stopPropagation();
    if (b.dataset.icmlog === 'save') return icmLogFile();
    ICMLOG.L = [];
    icmLogSave();
  };
});
icmLogSave();
/* nur Eröffnen gewählt: es gibt noch keinen Gegner */
const icmNoOpp = I => !I.st.some(x => x !== 'pre') && I.t.length === 1 && I.t[0] === 'rfi';
/* Nach einer Änderung an k: Positionen, die nicht mehr vorkommen können, fallen weg */
function icmPosFix(I, k) {
  if (icmNoOpp(I)) I.vp = [];
  for (const z of k === 'vp' ? ['hp', 'vp'] : ['vp', 'hp'])
    if (z !== k) I[z] = I[z].filter(p => icmFits({...I, [z]: [p]}));
}
function icmUI() {
  const I = ICMS(),
    pc = icmPC();
  $('nav a[href="#spielen"]').textContent = pc ? 'ICM' : 'Spielen';
  $('#p-set-h').textContent = pc ? 'ICM einstellen' : 'Spielen einstellen';
  $('.gearbar[data-ovl=p-set] .nurvor').textContent = pc ? 'ICM einstellen ' : 'Spielen einstellen ';
  $('#p-game').style.display = 'none';
  document.querySelectorAll('select.pmode').forEach(b => {
    b.hidden = pc;
  });
  document.querySelectorAll('.dgame:not(#p-game):not(#d-game),#d-game [data-g],#s-hsrc [data-v=t],#s-src [data-v=i],#s-src [data-v=t]').forEach(b => {
    b.style.display = pc ? '' : 'none';
  });
  for (const [m, on, close, all] of [
    ['d', icmOn(), SET.L.d.close, SET.L.d.all],
    ['p', icmPOn(), SET.L.s.close, SET.L.s.all]
  ]) {
    $(m === 'd' ? '#v-drill' : '#v-spielen').classList.toggle('icm', on);
    $('#' + m + '-set').classList.toggle('icmd', on);
    document
      .querySelectorAll('#' + m + '-game [data-g]')
      .forEach(b => b.setAttribute('aria-pressed', (b.dataset.g === 'icm') === on));
    document
      .querySelectorAll(`#${m}-icmsel [data-ik]`)
      .forEach(z =>
        z
          .querySelectorAll('.chip')
          .forEach(b =>
            b.setAttribute(
              'aria-pressed',
              b.dataset.v ? I[z.dataset.ik].includes(b.dataset.v) : !I[z.dataset.ik].length
            )
          )
      );
    const cb = $(`#${m}-icmsel [data-iclose]`),
      ca = $(`#${m}-icmsel [data-iall]`),
      flop = m === 'p' && !!SET.L.s.flop;
    cb.checked = !!close;
    ca.checked = !!all;
    ca.parentNode.style.display = flop ? 'none' : '';
    cb.parentNode.style.display = flop || all ? 'none' : '';
    if (m === 'p') {
      $('#p-icmsel [data-iflop]').checked = flop;
      $('#p-icmsel [data-ivor]').checked = !!I.vor;
    }
    $(`#${m}-icmsel [data-ib=fn]`).style.display = I.ph.includes('ft') ? '' : 'none';
    $(`#${m}-icmsel [data-ib=pv]`).style.display = I.ph.some(x => x !== 'sat') ? '' : 'none';
    if (m === 'd') {
      const pr = I.st.includes('pre');
      $('#d-icmsel [data-ib=t]').style.display = ca.parentNode.style.display = pr ? '' : 'none';
      cb.parentNode.style.display = pr && !all ? '' : 'none';
      $('#d-icmsel [data-ib=vp]').style.display = icmNoOpp(I) ? 'none' : '';
      for (const k of ['hp', 'vp'])
        for (const b of document.querySelectorAll(`#d-icmsel [data-ik=${k}] .chip`))
          b.disabled = !!b.dataset.v && !icmFits({...I, [k]: [b.dataset.v]});
    }
    if (!on) continue;
    const tx = k => {
        if (k === 'hp') return I.hp.length ? 'du ' + I.hp.join('/') : '';
        if (k === 'vp') return I.vp.length ? 'gegen ' + I.vp.join('/') : '';
        const a = ICM_CH[k][1],
          p = a.filter(y => I[k].includes(y[0]));
        return p.length === a.length
          ? ''
          : k === 'pv' && p.length > 1
            ? p.length + ' Preisverteilungen'
            : (k === 'fn' ? 'FT mit ' : '') + p.map(y => y[2] || y[1]).join(', ');
      },
      sum = (m === 'd' ? ['st', 't', 'hp', 'vp', 'ph', 'fn', 'pv', 'hs'] : ['ph', 'fn', 'pv', 'hs'])
        .filter(k =>
          k === 'fn'
            ? I.ph.includes('ft')
            : k === 'pv'
              ? I.ph.some(x => x !== 'sat')
              : k === 't'
                ? I.st.includes('pre')
                : true
        )
        .map(tx)
        .filter(Boolean)
        .join(' · ');
    if (m === 'd') {
      $('#d-sel-sum').textContent = 'Spots: ' + (sum || 'alle Turnier-Spots');
      $('#d-loc-sum').textContent = !I.st.includes('pre') ? '' : all ? 'alle Hände zufällig' : close ? 'nur knappe Hände' : 'alle Hände';
    } else
      $('#p-loc-sum').textContent =
        (sum || 'alle Turnier-Situationen') + (flop ? ' · nur ab dem Flop' : all ? ' · alle Hände zufällig' : close ? ' · nur knappe Hände' : '');
  }
  flopUI();
}
for (const m of ['d', 'p']) {
  const go = () => (m === 'd' ? newDrill() : playHand());
  $('#' + m + '-game').onclick = e => {
    const b = e.target.closest('[data-g]');
    if (!b) return;
    const on = b.dataset.g === 'icm';
    if (m === 'd' && kzAn()) return void trStartKz(on ? 'icm' : 'chip');
    if (on === (m === 'd' ? icmOn() : icmPOn())) return;
    ICMS()[m === 'd' ? 'on' : 'onP'] = on;
    if (!on) $('#' + m + '-pay').innerHTML = '';
    saveSet();
    syncSetUI();
    if (m === 'd') drillUI();
    stats();
    go();
  };
  $('#' + m + '-icmsel').addEventListener('click', e => {
    const b = e.target.closest('.chip');
    if (!b) return;
    if (b.disabled) return;
    const k = b.parentNode.dataset.ik,
      I = ICMS(),
      v = b.dataset.v,
      has = I[k].includes(v);
    const pos = k === 'hp' || k === 'vp'; /* Positionen: keine gewählt = alle */
    if (!pos && has && I[k].length === 1) return;
    I[k] = !v ? [] : has ? I[k].filter(y => y !== v) : I[k].concat(v);
    icmPosFix(I, k);
    saveSet();
    icmUI();
    if (icmOn()) newDrill();
    if (icmPOn() && !pos && k !== 't' && k !== 'st') playHand();
  });
  if (m === 'p') {
    $('#p-icmsel [data-ivor]').onchange = e => {
      ICMS().vor = e.target.checked;
      saveSet();
      go();
    };
    $('#p-icmsel [data-iflop]').onchange = e => {
      SET.L.s.flop = e.target.checked;
      saveSet();
      syncSetUI();
      go();
    };
  }
  for (const [z, k] of [
    ['iclose', 'close'],
    ['iall', 'all']
  ])
    $(`#${m}-icmsel [data-${z}]`).onchange = e => {
      SET.L[m === 'd' ? 'd' : 's'][k] = e.target.checked;
      saveSet();
      syncSetUI();
      go();
    };
}
ICM_W.addEventListener('change', () => {
  const I = ICMS();
  for (const m of ['d', 'p']) $('#' + m + '-pay').innerHTML = '';
  P.chart.innerHTML = '';
  syncSetUI();
  drillUI();
  stats();
  if (I.on) newDrill();
  route();
  playHand();
});
/*ICM-UI-END*/
/*ICM-END*/
