/* ---------- Ablauf ab dem Flop: heads-up bis zum Showdown ---------- */
async function postflop(ctx) {
  const {T, d, hi, v, hands, finish, draw, say} = ctx,
    hero = hands[hi],
    vh = hands[v],
    N = T.seats.length,
    POS = TABLES[N];
  const plog = ctx.plog || plogMain,
    pid = playId,
    dead = () => (ctx.alive ? !ctx.alive() : playId !== pid);
  const nap = ctx.alive
    ? ms =>
        new Promise(r =>
          setTimeout(
            () => {
              if (ctx.alive()) r();
            },
            window.__fast ? 0 : ms
          )
        )
    : sleep;
  const heroIP = N === 2 ? hi === 0 : (hi + 2) % N > (v + 2) % N; /* Heads-up: der SB ist der Dealer */
  /* Pot-Art für den Situations-Chip: Open-Raise-, 3-Bet-, 4-Bet- oder Limp-Pot und wer preflop zuletzt erhöht hat */
  T.pt = ctx.pt || 'srp';
  T.pagg = ctx.agg === 'hero' ? hi : ctx.agg === 'vill' ? v : -1;
  /* Aggressor der Vor-Street (für C-Bet-Werte): am Flop der Preflop-Aggressor, danach wer auf der letzten Street zuletzt gesetzt/erhöht hat */
  let prevAgg = ctx.agg === 'hero' ? 'h' : ctx.agg === 'vill' ? 'v' : '',
    curAgg = '';
  /* Drill „GTO + Population-Exploits“ (nur mit dem nativen Solver): Gegner spielt wie die Population, bewertet wird die beste Antwort */
  const POPM = !!(SET.L.d.pop && (ctx.drill || ctx.mode === 'd') && !ctx.icm && window.ptNative);
  const eff = ctx.eff,
    stk = ctx.stk;
  const board = [];
  const vR = Float32Array.from(ctx.vR);
  if (!(vR[cls(vh)] > 0)) vR[cls(vh)] = 0.3;
  let hR = ctx.hR;
  if (!hR.some(w => w > 0)) hR = rfi(Math.min(hi, N - 2));
  const NAMES = ['Flop', 'Turn', 'River'],
    va = Math.min(vh[0], vh[1]),
    vb_ = Math.max(vh[0], vh[1]);
  /* Stand der Hand: Reststacks, Ranges beider Spieler (Kombos mit Gewicht), nächste Karte */
  let hs = eff - ctx.inv[hi],
    vs = hs,
    vC = null,
    hC = null,
    dp = 2 * N;
  /* Stand der laufenden Street (round setzt ihn zurück): Einsätze, Zahl der Raises und Checks, wer am Zug ist */
  let st = 0,
    hb = 0,
    vb = 0,
    raises = 0,
    checks = 0,
    actor = 'h',
    made = '',
    str = null,
    sv = 0.5;

  const halt = () => new Promise(() => {}); /* Hand wurde verlassen: dieser Ablauf bleibt für immer stehen */
  const isDrill = () => !!ctx.drill || ctx.mode === 'd',
    drillSpot = () => !!ctx.drill && !ctx.drill.live /* der Drill-Spot selbst, noch nicht das Weiterspielen */,
    log = t => plog(`${NAMES[st]}: ${t}`);
  const sync = () => {
    T.seats[hi].stack = stk[hi] - (eff - hs);
    T.seats[v].stack = stk[v] - (eff - vs);
  };
  /* Einsatz dieser Street auf „to“ erhöhen */
  const heroPays = to => {
    const add = to - hb;
    hs -= add;
    T.pot += add;
    hb = to;
  };
  const villPays = to => {
    const add = to - vb;
    vs -= add;
    T.pot += add;
    vb = to;
  };
  /* Aktion nach den Häufigkeiten einer Faustregel ziehen */
  const draw1 = pol => {
    let x = Math.random(),
      act = null;
    for (const k in pol) {
      act = k;
      if (x < pol[k]) break;
      x -= pol[k];
    }
    return act;
  };
  /* Check: beendet die Street, wenn beide gecheckt haben */
  const checked = next => {
    checks++;
    actor = next;
    return checks === 2 ? 'next' : null;
  };

  /* Eine Street spielen. Ergebnis: 'next', 'hfold', 'vfold', im Drill auch 'done', 'skip', 'abort', 'prefetch' */
  async function round(street) {
    st = street;
    str = strengths(vC, hC, board);
    const vi = vC.findIndex(x => x.a === va && x.b === vb_);
    sv = vi >= 0 ? str[vi] : 0.5;
    hb = vb = raises = checks = 0;
    actor = heroIP ? 'v' : 'h';
    curAgg = '';
    made = catName(evalHand([...hero, ...board]));
    for (;;) {
      sync();
      T.seats[hi].bet = hb;
      T.seats[v].bet = vb;
      draw();
      /* Drill: bis zum gewählten Spot ohne jedes await, sonst könnte ein anderer Ablauf den festen Zufall des Spots verbrauchen */
      let end = actor === 'v' ? villTurn() : ctx.drill && st < ctx.drill.street ? heroByPolicy() : heroTurn();
      if (end instanceof Promise) end = await end;
      if (end) return end;
    }
  }

  /* Drill: Streets vor der gewählten spielt der Computer auch für dich */
  function heroByPolicy() {
    const toCall = vb - hb,
      cc = {
        toCall: Math.max(0, toCall),
        pot: T.pot,
        street: st,
        agg: ctx.agg === 'hero',
        canRaise: raises < 2 && hs > toCall && vs > 0
      },
      act = draw1(policy(heroEquity(hero, vC, board, 250), cc));
    if (act === 'fold') return 'abort';
    if (SET.solver) {
      const sH = strengths(hC, vC, board);
      for (let i = 0; i < hC.length; i++) hC[i].w *= Math.max(0.03, policy(sH[i], cc)[act]);
    }
    if (act === 'call') {
      heroPays(vb);
      log('Du callst.');
      return 'next';
    }
    if (act === 'check') {
      log('Du checkst.');
      return checked('v');
    }
    curAgg = 'h';
    if (act === 'raise') {
      heroPays(Math.min(roundBet(vb * 2.5, 1), hb + hs));
      raises++;
      log(`Du raist auf ${fmt(hb)} bb.`);
    } else {
      heroPays(Math.min(hs, roundBet(T.pot * (act === 'betS' ? 0.33 : 0.75), 1)));
      log(`Du setzt ${fmt(hb)} bb.`);
    }
    actor = 'v';
    return null;
  }

  function heroOptions(toCall) {
    if (toCall <= 0) {
      say(`${NAMES[st]}: Du hast ${made}.${checks ? ` ${POS[v]} checkt.` : ''}`);
      return [
        {k: 'call', a: 'check', label: 'Check'},
        ...betSteps(st, T.pot, hs).map(b => betOption(b.amt, hs, b.min ? 'Min-Bet' : b.label))
      ];
    }
    say(`${NAMES[st]}: Du hast ${made}. ${POS[v]} ${hb > 0 ? 'raist auf' : 'setzt'} ${fmt(vb)} bb.`);
    const cap = hb + hs;
    return [
      {k: 'fold', a: 'fold', label: 'Fold'},
      {k: 'call', a: 'call', label: 'Call', sub: fmt(toCall) + ' bb'},
      ...(vs > 0 ? raiseSteps(vb, cap, T.pot + toCall, raises).map(to => raiseOption(to, cap)) : [])
    ];
  }

  /* Ist der Spot lehrreich? Wartet auf die Lösung und meldet why = 'spread' (alle Optionen fast gleich gut) oder
     'all' (alles richtig); dann ist auto die häufigste Aktion. Sonst bleibt auto leer. */
  async function checkSpot(job, sq, AC) {
    const {opts} = sq,
      out = {job, auto: null, why: '', spread: 0};
    AC.style.setProperty('--n', 1);
    AC.innerHTML = '<p class="lbl" style="margin:0;align-self:center">Solver prüft den Spot …</p>';
    const settled = j => j.settle().catch(() => null);
    /* nativ: erst die fertige Lösung prüfen, sonst streuen die EVs noch und Spots, in denen alles richtig ist, rutschen durch.
       Im Spielen-Modus höchstens 1,5 s warten, danach ohne Überspringen weiter. */
    let r0;
    if (!job.native || !job.settle) r0 = await job.ready(window.__fast ? 0 : 500);
    else if (drillSpot()) r0 = await settled(job);
    else r0 = await Promise.race([settled(job), new Promise(r => setTimeout(() => r(null), window.__fast ? 0 : 1500))]);
    if (!r0 && drillSpot() && !ctx.dry && !dead() && job.native) {
      const j2 = startSolve({...sq, prefetch: false});
      if (j2) {
        out.job = j2;
        if (ctx.meta) ctx.meta.job = j2;
        r0 = await settled(j2);
      }
    }
    if (dead()) {
      out.job.stop();
      await halt();
    }
    if (!r0) return out;
    const mx = Math.max(...r0.ev),
      mn = Math.min(...r0.ev);
    out.spread = mx - mn;
    /* lehrreich ist ein Spot nur, wenn mindestens eine Option ein echter Fehler ist (Fehler oder Patzer);
       reine Ungenauigkeiten zwischen fast gleichwertigen Optionen zählen nicht */
    const cb = heroIP && ctx.agg === 'hero',
      nBad = opts.filter((x, k) => solverQ(r0, opts, k, st, T.pot, cb) >= 3).length;
    /* Drill: ein einzelner Ausreißer (z. B. nur der Overbet/All-in ist falsch) macht einen Spot nicht lehrreich.
       Ab 4 Optionen zählt deshalb der Abstand ohne die schlechteste Option, und „nur eine Option falsch“ gilt als „alles richtig“. */
    const many = ctx.drill && opts.length >= 4,
      spreadD = many ? mx - [...r0.ev].sort((x, y) => x - y)[1] : out.spread;
    if (SET.skipEq > 0 && spreadD <= (SET.skipEq / 100) * STREETM[st] * T.pot) out.why = 'spread';
    else if ((nBad === 0 || (many && nBad <= 1)) && (ctx.drill || SET.skipEq > 0)) out.why = 'all';
    if (out.why) {
      let bf = 0;
      r0.freq.forEach((x, k) => {
        if (x > r0.freq[bf]) bf = k;
      });
      out.auto = opts[bf];
    }
    return out;
  }

  /* Eintrag für das Prüfprotokoll (Turnier) */
  function trace(sq, o, extra) {
    if (!ctx.trace) return;
    ctx.trace({
      s: NAMES[st],
      board: board.slice(),
      pot: sq.pot,
      stk: [hs, vs],
      bet: [hb, vb],
      ip: heroIP,
      opts: sq.opts.map(x => x.label + (x.sub ? ' ' + x.sub : '')),
      ch: sq.opts.indexOf(o),
      ...extra
    });
  }

  /* Alle Optionen gleich gut: die Aktion o wird für dich gespielt, ohne Bewertung */
  async function playAuto(sq, {job, auto: o, why, spread}) {
    try {
      await job.finish(sq.opts.indexOf(o));
    } catch (e) {}
    if (dead()) await halt();
    const lab = o.a === 'raise' ? (o.label === 'All-in' ? 'All-in' : 'Raise auf ' + fmt(o.to) + ' bb') : o.label;
    const fbEl = ctx.fb || P.fb;
    fbEl.className = 'fb';
    fbEl.innerHTML = `<strong>Automatisch gespielt</strong><p>${NAMES[st]}: ${lab}. ${why === 'all' ? 'Jede Option wäre hier mindestens ein guter Zug' : `Alle Optionen liegen nur ${fmt(Math.round((spread / sq.pot) * 1000) / 10)} % des Pots auseinander`}, hier kannst du nichts falsch machen.</p>`;
    log(`Du spielst automatisch ${lab} (alle Optionen fast gleich).`);
    trace(sq, o, {auto: why, spread});
    if (ctx.drill) ctx.drill.live = true;
    await nap(900);
  }

  /* Lösung für deine Entscheidung holen; ging sie verloren (z. B. Neustart des Programms), einmal neu rechnen statt Faustregel */
  async function solutionFor(job, sq, o) {
    const fbEl = ctx.fb || P.fb,
      ci = sq.opts.indexOf(o),
      busy = () => {
        fbEl.className = 'fb';
        fbEl.innerHTML = '<p>Solver rechnet …</p>';
      };
    let res = null;
    if (!job.done) busy();
    try {
      res = await job.finish(ci);
    } catch (e) {}
    if (!res && !dead()) {
      busy();
      const j2 = startSolve({...sq, prefetch: false});
      if (j2) {
        try {
          res = await j2.finish(ci);
        } catch (e) {}
      }
    }
    if (dead()) await halt();
    return res;
  }

  /* Deine Entscheidung bewerten, anzeigen und in die Statistik schreiben */
  async function gradeDecision(job, sq, o, toCall, eq) {
    const {opts, pot: pot0} = sq,
      call = Math.min(toCall, hs),
      cbet = heroIP && ctx.agg === 'hero',
      req = ctx.icm && toCall > 0 ? callReq(call, pot0, hs, ctx.icm[0], hs + vs + pot0) : null,
      frac = o.a === 'bet' ? o.amt / pot0 : 0,
      rule = gradePost(o.a, eq, Math.max(0, toCall), pot0, st, heroIP, frac, ctx.agg === 'hero', req),
      res = job ? await solutionFor(job, sq, o) : null;
    if (res && ctx.icm) {
      const w = {pot: pot0, hs, vs, hb, toCall, eq, st, U: ctx.icm[0], hero, board: sq.board, info: T.icmU.info};
      res.icm = {why: (lab, ci) => icmWhyPost(res, opts, lab, ci, w)};
    }
    const f = res ? solverGrade(res, opts, o, eq, st, pot0, hero, cbet) : rule;
    if (f.q === undefined) f.q = f.g === 'best' ? 0 : f.g === 'ok' ? 2 : 3;
    trace(sq, o, {
      f: res && Array.from(res.freq),
      ev: res && Array.from(res.ev),
      eq,
      req,
      loss: f.loss,
      q: f.q,
      t: f.t
    });
    const lossPot = f.loss !== undefined ? f.loss / pot0 : undefined;
    logPost({
      s: st,
      n: T.seats.length,
      pt: ctx.pt || 'srp',
      ip: heroIP ? 1 : 0,
      ag: ctx.agg === 'hero' ? 1 : 0,
      la: prevAgg === 'h' ? 1 : prevAgg === 'v' ? 0 : -1,
      fb: toCall > 0 ? 1 : 0,
      tx: texOf(board),
      hs: (evalHand([...hero, ...board]) / M) | 0,
      sp: hs / pot0 < 2 ? 0 : hs / pot0 < 6 ? 1 : 2,
      k: grp(ctx.eff),
      m: ctx.mode || (ctx.drill ? 'd' : 's'),
      q: f.q,
      kd: f.q > 0 && f.t !== 'Beste Aktion' ? f.t : '',
      l: f.loss,
      lp: lossPot,
      a: actBucket(o, pot0)
    });
    const icmMode = ctx.mode === 't' || ctx.mode === 'i';
    stAdd(icmMode ? ctx.mode : isDrill() ? 'd' : 'p', st + 1, f.g, f.loss, lossPot !== undefined ? lossPot : null);
    if (f.loss !== undefined && !icmMode) {
      if (isDrill()) {
        ST.den++;
        ST.del += f.loss;
        ST.dpn++;
        ST.dpl += lossPot;
        ST.dr = (ST.dr || []).concat(lossPot).slice(-20);
      } else {
        ST.en++;
        ST.el += f.loss;
        ST.pn++;
        ST.pl += lossPot;
        ST.pr = (ST.pr || []).concat(lossPot).slice(-20);
      }
      save();
      stats();
    }
    (ctx.record || record)(
      f.g,
      f.tt || f.t,
      f.html || `<p>${f.d}</p>`,
      `${NAMES[st]}, du: ${o.label}${o.a === 'call' || o.a === 'raise' ? ' ' + o.sub : ''}`
    );
    if (ctx.onRange && vC)
      ctx.onRange(
        vC.map(x => [x.a, x.b, x.w]),
        board.slice(),
        st
      );
  }

  async function heroTurn() {
    const toCall = vb - hb,
      opts = heroOptions(toCall),
      AC = ctx.acts || P.acts,
      sq = {
        board: board.slice(),
        street: st,
        pot: T.pot,
        stack: [hs, vs],
        bet: [hb, vb],
        raises,
        heroIP,
        checked: checks > 0,
        opts,
        hC,
        vC,
        hero,
        icm: ctx.icm,
        prefetch: !!ctx.dry,
        pop: POPM ? 'h' : undefined
      };
    let spot = {job: SET.solver ? startSolve(sq) : null, auto: null};
    if (ctx.meta) ctx.meta.job = spot.job;
    if (ctx.onDecision) ctx.onDecision(); /* fester Zufall endet hier (Drill-Vorausrechnung) */
    /* Überspringen prüfen: nur beim Drill-Spot selbst (meist schon vorausgerechnet) und im Spielen-Modus.
       Beim Weiterspielen einer Drill-Hand erscheinen die Knöpfe sofort; der Solver rechnet, während du nachdenkst. */
    if (spot.job && opts.length > 1 && (drillSpot() || (!ctx.drill && SET.skipEq > 0)))
      spot = await checkSpot(spot.job, sq, AC);
    if (spot.auto && drillSpot()) {
      spot.job.stop();
      return 'skip';
    }
    if (ctx.dry)
      return 'prefetch'; /* Probelauf: Spot ist bis zur Entscheidung vorbereitet, die Lösung liegt im Programm bereit */
    let o = spot.auto;
    if (o) await playAuto(sq, spot);
    else {
      if (ctx.onPresent) ctx.onPresent(vC, board.slice(), st);
      o = await ask(AC, opts);
      await gradeDecision(spot.job, sq, o, toCall, heroEquity(hero, vC, board));
      if (ctx.drill) {
        if (!ctx.drill.full) return 'done';
        ctx.drill.live = true;
      }
    }
    if (o.a === 'fold') return 'hfold';
    if (o.a === 'check') return checked('v');
    if (o.a === 'call') {
      heroPays(vb);
      return 'next';
    }
    curAgg = 'h';
    if (o.a === 'raise') raises++;
    heroPays(o.a === 'bet' ? o.amt : o.to);
    actor = 'v';
    return null;
  }

  /* Gegner hat dieselben Optionen wie du: Bets nach betSizes, All-in, Raises 2,5×, 4× und All-in */
  function villOptions(toCall) {
    if (toCall > 0)
      return [
        {a: 'fold'},
        {a: 'call'},
        ...(hs > 0 && vs > toCall ? raiseSteps(hb, vb + vs, T.pot + toCall, raises).map(to => ({a: 'raise', to})) : [])
      ];
    return [{a: 'check'}, ...(hs > 0 ? betSteps(st, T.pot, vs).map(b => ({a: 'bet', amt: b.amt})) : [])];
  }
  /* Gegner entscheidet mit dem Solver: dieselbe Rechnung aus seiner Sicht, Aktion nach der Lösung für seine Hand */
  async function villBySolver(toCall) {
    const opts = villOptions(toCall),
      vq = {
        board: board.slice(),
        street: st,
        pot: T.pot,
        stack: [vs, hs],
        bet: [vb, hb],
        raises,
        heroIP: !heroIP,
        checked: checks > 0,
        opts,
        hC: vC,
        vC: hC,
        hero: vh,
        cap: [110, 110, 200],
        minIt: [25, 20, 60],
        budgetMs: NVBUDGET[st],
        icm: ctx.icm && [ctx.icm[1], ctx.icm[0]],
        prefetch: !!ctx.dry,
        pop: POPM ? 'v' : undefined
      },
      ready = j => holdRnd(j.ready(0)).catch(() => null);
    let job = opts.length > 1 ? startSolve(vq) : null;
    if (!job) return null;
    let r0 = await ready(job);
    if (!r0 && !ctx.dry && !dead() && job.native) {
      const j2 = startSolve(vq);
      if (j2) {
        job = j2;
        r0 = await ready(job);
      }
    }
    if (dead()) {
      job.stop();
      await halt();
    }
    let pick = null;
    if (r0 && r0.freq && r0.freq.length === opts.length) {
      let x = Math.random(),
        k = 0;
      for (; k < r0.freq.length - 1; k++) {
        if (x < r0.freq[k]) break;
        x -= r0.freq[k];
      }
      pick = opts[k];
      try {
        await holdRnd(job.finish(k));
      } catch (e) {}
    }
    if (dead()) await halt();
    return pick;
  }
  /* Gegner nach Faustregel (ohne Solver und auf den Streets vor dem Drill-Spot) */
  function villByPolicy(toCall) {
    const c = {toCall, pot: T.pot, street: st, agg: ctx.agg === 'vill', canRaise: raises < 2 && vs > toCall && hs > 0},
      act = draw1(policy(sv, c));
    for (let i = 0; i < vC.length; i++) vC[i].w *= Math.max(0.03, policy(str[i], c)[act]);
    if (act === 'raise') return {a: 'raise', to: Math.min(roundBet(hb * 2.5, 1), vb + vs)};
    if (act === 'betS' || act === 'betB')
      return {a: 'bet', amt: Math.min(vs, roundBet(T.pot * (act === 'betS' ? 0.33 : 0.75), 1))};
    return {a: act};
  }
  function villTurn() {
    const toCall = hb - vb,
      t0 = performance.now();
    return drillSpot() ? villActs(villByPolicy(toCall)) : villLive(toCall, t0);
  }
  async function villLive(toCall, t0) {
    const o = (SET.solver && (await villBySolver(toCall))) || villByPolicy(toCall),
      w = 650 - (performance.now() - t0);
    if (w > 0) await holdRnd(nap(w));
    return villActs(o);
  }
  function villActs(o) {
    if (o.a === 'fold') return 'vfold';
    if (o.a === 'call') {
      villPays(hb);
      log(`${POS[v]} callt.`);
      return 'next';
    }
    if (o.a === 'check') {
      log(`${POS[v]} checkt.`);
      return checked('h');
    }
    curAgg = 'v';
    const raise = o.a === 'raise';
    if (raise) raises++;
    villPays(raise ? o.to : o.amt);
    log(`${POS[v]} ${vs <= 1e-9 ? 'geht All-in mit' : raise ? 'raist auf' : 'setzt'} ${fmt(vb)} bb.`);
    actor = 'h';
    return null;
  }

  for (let street = 0; street < 3; street++) {
    const n = street === 0 ? 3 : 1;
    for (let k = 0; k < n; k++) board.push(d[dp++]);
    T.board = board.slice();
    T.seats.forEach(s => (s.bet = 0));
    sync();
    if (!ctx.dry)
      histNote(
        ctx.acts === Dv.acts ? 'd' : 'p',
        `${NAMES[street]}: ${(street === 0 ? board : board.slice(-1)).map(cardTxt).join(' ')}`
      );
    const used = new Uint8Array(52);
    board.forEach(c => (used[c] = 1));
    if (!vC) {
      vC = combosOf(vR, used);
      hC = combosOf(hR, used);
    } else {
      vC = vC.filter(x => !used[x.a] && !used[x.b]);
      hC = hC.filter(x => !used[x.a] && !used[x.b]);
    }
    if (ctx.drill && !ctx.drill.live && hs <= 0) return 'abort';
    if (hs > 0) {
      const r = await round(street);
      prevAgg = curAgg;
      if (r === 'prefetch') return 'prefetch';
      if (ctx.drill && !ctx.drill.live) {
        if (r === 'done') return 'done';
        if (r !== 'next') return 'abort';
      }
      T.seats.forEach(s => (s.bet = 0));
      sync();
      if (r === 'hfold') return finish(-(eff - hs), 'Du foldest.');
      if (r === 'vfold') {
        T.seats[v].folded = true;
        return finish(T.pot - (eff - hs), `${POS[v]} foldet. Du gewinnst den Pot.`);
      }
    } else {
      T.seats[v].cards = vh;
      draw();
      await nap(600);
    }
  }
  return showdown(T, hi, v, hands, eff - hs, finish);
}
