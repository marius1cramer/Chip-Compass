/* ---------- Oberfläche des Freizeit-Tischs ---------- */
const FV = {};
function fzEls() {
  if (FV.table) return;
  for (const k of ['table', 'acts', 'info', 'sit', 'fb', 'log', 'stats']) FV[k] = $('#f-' + k);
}
function fzT(S, reveal) {
  return {
    hero: S.hero,
    board: S.board,
    pot: fzPotNow(S),
    seats: S.seats.map((s, p) => ({
      folded: s.folded,
      bet: s.bet,
      stack: s.stack,
      cards: p === S.hero ? s.hand : s.folded ? null : reveal ? s.hand : 'back'
    }))
  };
}
function fzDraw(S, reveal) {
  renderTable(FV.table, fzT(S, reveal));
}
function fzLog(t, hero) {
  FV.log.insertAdjacentHTML('beforeend', `<li class="${hero ? 'h' : ''}"><span>${t}</span></li>`);
}
const fzBB = x => fmt(x) + ' bb';
function fzActTxt(S, p, a) {
  const who = p === S.hero ? 'Du' : POS[p];
  return a.a === 'fold'
    ? `${who} foldet.`
    : a.a === 'check'
      ? `${who} checkt.`
      : a.a === 'call'
        ? S.street === 0 && S.nRaise === 0
          ? `${who} limpt.`
          : `${who} callt.`
        : a.a === 'bet'
          ? `${who} setzt ${fzBB(a.to)}.`
          : S.seats[p].stack <= 1e-9
            ? `${who} geht All-in (${fzBB(a.to)}).`
            : `${who} erhöht auf ${fzBB(a.to)}.`;
}
function fzSit(S) {
  const me = S.seats[S.hero],
    toCall = Math.max(0, Math.min(S.maxBet - me.bet, me.stack)),
    pot = fzPotNow(S);
  const opp = S.seats.map((s, q) => (q !== S.hero && !s.folded ? s : null)).filter(Boolean);
  const NM = ['Preflop', 'Flop', 'Turn', 'River'][S.street];
  let h = `<span class="sc pos">Du: ${POS[S.hero]}</span><span class="sc">${NM} · Pot ${fzBB(pot)}</span>`;
  if (S.street === 0 && S.nRaise === 0 && S.limpers) h += `<span class="sc vs">${S.limpers} Limper vor dir</span>`;
  h += `<span class="sc">${opp.length} Gegner im Pot</span>`;
  if (toCall > 0)
    h += `<span class="sc">Call ${fzBB(toCall)} <small>braucht ${pct(toCall / (pot + toCall))} Equity</small></span>`;
  FV.sit.innerHTML = h;
  FV.sit.hidden = false;
}
function fzOptions(S) {
  const p = S.hero,
    s = S.seats[p],
    toCall = Math.max(0, S.maxBet - s.bet),
    tot = s.stack + s.bet,
    pot = fzPotNow(S),
    o = [];
  const add = (k, label, act, sub) => {
    if (act.to !== undefined) {
      act.to = Math.min(tot, fzR(act.to));
      if (act.to >= tot - 1e-9) {
        if (o.some(x => x.allin)) return;
        o.push({k: 'raise allin', label: 'All-in', sub: fzBB(tot), act: {a: act.a, to: tot}, allin: true});
        return;
      }
      if (o.some(x => x.act.to === act.to)) return;
    }
    o.push({k, label, sub, act});
  };
  if (S.street === 0) {
    if (toCall <= 1e-9) {
      add('call', 'Check', {a: 'check'});
      add('raise', 'Raise', {a: 'raise', to: 4 + S.limpers}, null);
    } else {
      add('fold', 'Fold', {a: 'fold'});
      if (S.nRaise === 0) {
        /* als Erster kein Limp, außer im Small Blind; hinter Limpern bleibt der Call */
        if (S.limpers || p === S.N - 2)
          add('call', S.limpers ? 'Mitlimpen' : 'Komplettieren', {a: 'call'}, 'Call ' + fzBB(Math.min(toCall, s.stack)));
        add('raise', S.limpers ? 'Iso-Raise' : 'Raise', {
          a: 'raise',
          to: S.limpers ? 4 + S.limpers : p === S.N - 2 ? 3 : 2.5
        });
      } else {
        add('call', 'Call', {a: 'call'}, fzBB(Math.min(toCall, s.stack)));
        if (S.nRaise === 1) add('raise', '3-Bet', {a: 'raise', to: S.maxBet * 3 + S.callers * S.maxBet});
        else add('raise', 'Raise', {a: 'raise', to: S.maxBet * 2.3});
      }
    }
    add('raise allin', 'All-in', {a: 'raise', to: tot});
    for (const x of o) if (x.act.to !== undefined && !x.sub) x.sub = fzBB(x.act.to);
  } else if (toCall <= 1e-9) {
    add('call', 'Check', {a: 'check'});
    for (const [f, l] of [
      [1 / 3, '⅓ Pot'],
      [2 / 3, '⅔ Pot'],
      [1, 'Pot']
    ])
      add('raise', 'Bet ' + l, {a: 'bet', to: Math.max(1, pot * f)}, fzBB(Math.min(tot, fzR(Math.max(1, pot * f)))));
    if (tot <= pot * 2.5) add('raise allin', 'All-in', {a: 'bet', to: tot});
  } else {
    add('fold', 'Fold', {a: 'fold'});
    add('call', 'Call', {a: 'call'}, fzBB(Math.min(toCall, s.stack)));
    if (s.stack > toCall && S.raises < 4) {
      add('raise', 'Raise', {a: 'raise', to: S.maxBet * 2.5 + (pot - S.maxBet) * 0.5}, null);
      add('raise allin', 'All-in', {a: 'raise', to: tot});
    }
    for (const x of o) if (x.act.to !== undefined && !x.sub) x.sub = fzBB(x.act.to);
  }
  return o;
}
function fzFeedback(S, E, G, opts, ci, pot0) {
  const lab = x => x.label + (x.sub && x.k !== 'fold' && x.label !== 'Check' ? ' ' + x.sub : '');
  const mx = Math.max(...E.ev),
    mn = Math.min(...E.ev),
    f2 = sign2;
  let h = `<p>Gegen diese Gegner, simuliert bis zum Ende der Hand (${E.cnt} Durchläufe):</p>`;
  opts.forEach((x, k) => {
    h += `<div class="sr${k === ci ? ' me' : ''}"><b>${lab(x)}</b><span class="bar"><i style="width:${mx > mn ? Math.round(((E.ev[k] - mn) / (mx - mn)) * 100) : 100}%"></i></span><span>EV ${f2(E.ev[k])}</span></div>`;
  });
  h += `<p class="lbl" style="margin-top:6px"><b>EV-Verlust: ${dec2(G.loss)} bb</b>${G.loss > 0.005 ? ' gegenüber der besten Option' : ''}${G.noise > 0.05 && ci !== G.bi ? ` (Messunsicherheit etwa ±${G.noise.toFixed(2).replace('.', ',')} bb, wird abgezogen)` : ''}</p>`;
  h += `<p class="lbl">Deine Equity gegen die wahrscheinlichen Hände ${E.nOpp === 1 ? 'des Gegners' : `der ${E.nOpp} Gegner`}: etwa ${pct(E.eq)}.</p>`;
  const fe = k => (opts[k].act.a === 'bet' || opts[k].act.a === 'raise' ? E.fold[k] : null);
  const parts = [];
  for (const k of new Set([ci, G.bi])) {
    const f = fe(k);
    if (f != null) parts.push(`bei ${lab(opts[k])} in etwa ${pct(f)} der Fälle`);
  }
  if (parts.length) h += `<p class="lbl">Alle Gegner folden sofort: ${parts.join(', ')}.</p>`;
  if (S.street === 0 && S.nRaise === 0 && S.limpers)
    h += `<p class="lbl">Wer limpt, callt Raises oft. Iso-Raises lohnen sich vor allem mit Händen, die gegen eine breite Range vorne liegen.</p>`;
  else if (S.street > 0 && E.nOpp >= 2)
    h += `<p class="lbl">Multiway: Bluffs funktionieren seltener, starke Hände bekommen mehr Calls.</p>`;
  return h;
}
async function fzHeroTurn(S, my) {
  const s = S.seats[S.hero],
    opts = fzOptions(S),
    pot0 = fzPotNow(S),
    st = S.street;
  fzSit(S);
  const evP = opts.length > 1 ? fzEvaluate(S, opts, s.hand, st === 0 ? 1400 : 1000) : null;
  const o = await ask(FV.acts, opts);
  if (my !== FZ.id) return null;
  const ci = opts.indexOf(o);
  FV.sit.hidden = true;
  fzLog(fzActTxt(S, S.hero, fzLegal(S, S.hero, {...o.act})), true);
  if (evP) {
    FV.fb.className = 'fb';
    FV.fb.innerHTML = '<p>Simulation läuft …</p>';
    const E = await evP;
    if (my !== FZ.id) return null;
    const G = fzGrade(E, opts, ci, st, pot0);
    let kind = 'Beste Option';
    if (ci !== G.bi) {
      const c = o.act.a,
        b = opts[G.bi].act.a;
      kind =
        c === b || (c === 'bet' && b === 'raise') || (c === 'raise' && b === 'bet')
          ? o.act.to > opts[G.bi].act.to
            ? 'Zu groß'
            : 'Zu klein'
          : c === 'fold'
            ? 'Zu tight gefoldet'
            : c === 'check'
              ? 'Bet verpasst'
              : c === 'call'
                ? b === 'fold'
                  ? 'Zu loose gecallt'
                  : st === 0 && S.nRaise === 0
                    ? 'Limp statt Raise'
                    : 'Call statt Raise'
                : b === 'fold'
                  ? 'Raise statt Fold'
                  : b === 'check'
                    ? 'Bet statt Check'
                    : 'Raise statt Call';
    }
    const title = ci === G.bi || G.q <= 1 ? QN[G.q] : QN[G.q] + ': ' + kind;
    FV.fb.className = 'fb ' + G.g;
    FV.fb.innerHTML = `<strong>${title}</strong>` + fzFeedback(S, E, G, opts, ci, pot0);
    stAdd('f', st, G.g, G.lossEff, st > 0 ? G.lossEff / pot0 : null);
    const hn = clsName(cls(s.hand)),
      aBest = opts[G.bi].act.a;
    if (st === 0) {
      const am = x =>
        x.allin
          ? 'allin'
          : x.act.a === 'call'
            ? S.nRaise === 0
              ? 'limp'
              : 'call'
            : x.act.a === 'check'
              ? 'call'
              : x.act.a;
      pushLog({
        s: 'p',
        t: 'fz',
        p: POS[S.hero],
        k: grp(s.stack + s.bet),
        c: 0,
        n: S.N,
        m: 'f',
        q: G.q,
        d: -1,
        h: hn,
        a: am(o),
        b: aBest === 'raise' || aBest === 'bet' ? 'raise' : aBest === 'fold' ? 'fold' : 'call',
        l: Math.round(G.lossEff * 100) / 100
      });
    } else
      pushLog({
        s: st - 1,
        n: S.N,
        pt: 'fz',
        ip: 0,
        ag: S.pfa === S.hero ? 1 : 0,
        fb: o.act.a === 'fold' || o.act.a === 'call' || (o.act.a === 'raise' && S.maxBet > 0) ? 1 : 0,
        tx: texOf(S.board),
        hs: (evalHand([...s.hand, ...S.board]) / M) | 0,
        sp: s.stack / pot0 < 2 ? 0 : s.stack / pot0 < 6 ? 1 : 2,
        k: grp(s.stack + s.bet),
        m: 'f',
        q: G.q,
        kd: G.q > 0 && ci !== G.bi ? kind : '',
        l: Math.round(G.lossEff * 100) / 100,
        lp: Math.round((G.lossEff / pot0) * 10000) / 10000,
        a: actBucket(o.act.a === 'bet' ? {a: 'bet', amt: o.act.to} : {a: o.act.a}, pot0)
      });
    if (window.ptLog)
      ptLog('decision', {
        street: ['preflop', 'flop', 'turn', 'river'][st],
        kind: 'freizeit',
        position: POS[S.hero],
        hand: hn,
        action: o.label,
        grade: QN[G.q],
        ev_loss_bb: Math.round(G.lossEff * 100) / 100
      });
    save();
    stats();
  }
  return o.act;
}
async function fzHand() {
  fzEls();
  const my = ++FZ.id;
  const L = SET.L.s,
    FS = SET.fz || (SET.fz = {fish: 0.5, pos: -1});
  const heroS = L.rand ? heroStack(L) : L.stack,
    stk = POS.map(() => (L.rand ? oppStack(heroS, 30) : L.stack));
  const hero = FS.pos >= 0 && FS.pos < N ? FS.pos : rnd(N);
  if (L.rand) stk[hero] = Math.max(10, heroS);
  const others = [...Array(N).keys()].filter(p => p !== hero);
  for (let i = others.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [others[i], others[j]] = [others[j], others[i]];
  }
  const nf = Math.round(others.length * FS.fish),
    profs = new Array(N).fill('reg');
  others.slice(0, nf).forEach(p => (profs[p] = 'fish'));
  profs[hero] = 'hero';
  const S = fzNew(N, stk, hero, profs),
    d = deck();
  S.seats.forEach(s => {
    s.hand = [d.pop(), d.pop()];
  });
  const start = stk[hero];
  FV.log.innerHTML = '';
  FV.fb.className = 'fb';
  FV.fb.innerHTML = '';
  FV.acts.innerHTML = '';
  FV.info.textContent = `Neue Hand. Du sitzt am ${POS[hero]}.`;
  fzDraw(S);
  let heroFold = false;
  for (let guard = 0; guard < 500; guard++) {
    const p = fzNext(S);
    if (p >= 0) {
      if (p === S.hero) {
        const a = await fzHeroTurn(S, my);
        if (!a || my !== FZ.id) return;
        fzApply(S, p, a);
        fzDraw(S);
        if (S.seats[p].folded) {
          heroFold = true;
          break;
        }
        continue;
      }
      await fzSleep(380);
      if (my !== FZ.id) return;
      const s = S.seats[p],
        a = fzLegal(S, p, fzPick(fzDist(S, p, s.hand), Math.random));
      s.hist.push({st: S.street, c: fzCtx(S, p), board: S.board.slice(), a: a.a});
      const txt = fzActTxt(S, p, fzApply(S, p, a));
      fzLog(txt);
      FV.info.textContent = txt;
      fzDraw(S);
      continue;
    }
    if (fzActive(S) <= 1 || S.street === 3) break;
    fzEndStreet(S);
    const need = S.street === 1 ? 3 : 1;
    for (let k = 0; k < need; k++) S.board.push(d.pop());
    const NM = ['', 'Flop', 'Turn', 'River'][S.street];
    fzLog(`${NM}: ${S.board.map(cardTxt).join(' ')}`);
    FV.info.textContent = `${NM} kommt.`;
    await fzSleep(500);
    if (my !== FZ.id) return;
    fzDraw(S);
    if (fzRunsOut(S)) {
      while (S.board.length < 5) {
        await fzSleep(600);
        if (my !== FZ.id) return;
        S.board.push(d.pop());
        fzDraw(S, true);
      }
      S.street = 3;
      S.seats.forEach((x, q) => (S.needs[q] = false));
    }
  }
  let net, msg;
  if (heroFold) {
    net = S.seats[S.hero].stack - start;
    msg = 'Du foldest.';
  } else {
    const won = fzAward(S),
      sd = fzActive(S) > 1;
    net = S.seats[S.hero].stack + won[S.hero] - start;
    fzDraw(S, sd);
    if (sd) {
      const hv = evalHand([...S.seats[S.hero].hand, ...S.board]);
      msg = `Showdown: Du hast ${catName(hv)}. ${won[S.hero] > 0 ? 'Du gewinnst ' + fzBB(won[S.hero]) + '.' : 'Du verlierst.'}`;
      S.seats.forEach((s, q) => {
        if (q !== S.hero && !s.folded)
          fzLog(`${POS[q]} zeigt ${s.hand.map(cardTxt).join('')}: ${catName(evalHand([...s.hand, ...S.board]))}.`);
      });
    } else msg = won[S.hero] > 0 ? 'Alle anderen folden, du gewinnst den Pot.' : 'Du verlierst den Pot.';
  }
  ST.fh = (ST.fh || 0) + 1;
  ST.fbb = (ST.fbb || 0) + net;
  hbOf('f').h++;
  save();
  stats();
  logHandRow('f', POS[S.hero], start, net);
  FV.info.textContent = `${msg} Ergebnis: ${signed(Math.round(net * 10) / 10)} bb.`;
  fzLog(`${msg} (${signed(Math.round(net * 10) / 10)} bb)`, true);
  FV.sit.hidden = true;
  await ask(FV.acts, [{k: 'next', label: 'Nächste Hand'}]);
  if (my !== FZ.id) return;
  fzHand();
}
function fzUI() {
  fzEls();
  const FS = SET.fz || (SET.fz = {fish: 0.5, pos: -1});
  $('#f-fish').value = String(FS.fish);
  $('#f-pos').innerHTML =
    '<option value="-1">Zufällig</option>' +
    POS.map((x, i) => `<option value="${i}"${FS.pos === i ? ' selected' : ''}>${x}</option>`).join('');
  $('#f-loc-sum').textContent =
    `Freizeit-Tisch, ${Math.round(FS.fish * 100)} % Freizeitspieler, ${N} Spieler, ${SET.L.s.rand ? 'zufällige Stacks' : SET.L.s.stack + ' bb'}`;
}
function fzStats() {
  const el = $('#f-stats');
  if (!el) return;
  el.className = 'stats hud';
  el.innerHTML =
    `<div><b>${ST.fh || 0}</b><span>Hände</span></div><div><b>${signed(Math.round((ST.fbb || 0) * 10) / 10)} bb</b><span>Bilanz</span></div>` +
    hudTable('f');
}
