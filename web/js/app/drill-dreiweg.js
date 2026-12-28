/* ================= 3-Wege-Drill: Open, Call, Big Blind callt; nach dem Flop löst der 3-Wege-Solver im Programm =================
   Eine Rechnung je Spot (ab dem Flop, mit Turn und River). Gegner spielen ihre Hand nach der Solver-Strategie,
   deine Entscheidung auf der gewählten Street wird nach EV bewertet. */
const ORD3 = p => (p - (N - 2) + N) % N; /* Reihenfolge nach dem Flop: SB, BB, UTG … BTN */
async function api3(path, body) {
  const r = await fetch('/api/' + path, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body)
  });
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  return d;
}
function spot3(e0, pf, sel, vf = -1) {
  if (N < 3) return null;
  const e = Math.max(60, e0);
  for (let t = 0; t < (vf >= 0 ? 1500 : 40); t++) {
    let o, c;
    if (vf >= 0) {
      o = rnd(N - 2);
      c = o + 1 + rnd(N - 2 - o);
    } else if (pf === N - 1 || (pf < 0 && Math.random() < 1 / 3)) {
      o = rnd(N - 2);
      c = o + 1 + rnd(N - 2 - o);
    } else if (pf === N - 2) {
      if (N < 4) return null;
      o = rnd(N - 3);
      c = N - 2;
    } else if (pf >= 0) {
      if (Math.random() < 0.5 && pf < N - 3) {
        o = pf;
        c = o + 1 + rnd(N - 2 - o);
      } else {
        if (pf === 0) {
          o = 0;
          c = 1 + rnd(N - 2);
        } else {
          o = rnd(pf);
          c = pf;
        }
      }
    } else {
      o = rnd(N - 2);
      c = o + 1 + rnd(N - 2 - o);
    }
    const b = N - 1,
      trio = [o, c, b];
    const h = pf >= 0 ? pf : trio[rnd(3)];
    if (!trio.includes(h) || (vf >= 0 && (h === vf || !trio.includes(vf)))) continue;
    const R = {};
    R[o] = at(e, () => baseRfi(o)).r;
    R[c] = at(e, () => baseOpen(c, o)).c;
    R[b] = at(e, () => baseOpen(b, o)).c;
    if (!trio.every(p => R[p] && R[p].some(x => x > 0.02))) continue;
    const os = at(e, () => openSize(o));
    const used = new Uint8Array(52),
      flop = genFlop(sel, used);
    if (!flop) continue;
    flop.forEach(x => (used[x] = 1));
    const hands = {};
    let ok = true;
    for (const p of trio) {
      const hh = pickCombo(R[p], used);
      if (!hh) {
        ok = false;
        break;
      }
      hands[p] = hh;
      used[hh[0]] = used[hh[1]] = 1;
    }
    if (!ok) continue;
    const deck = [];
    while (deck.length < 2) {
      const x = rnd(52);
      if (!used[x]) {
        used[x] = 1;
        deck.push(x);
      }
    }
    const sp = trio.slice().sort((x, y) => ORD3(x) - ORD3(y));
    const dead = new Uint8Array(52);
    flop.forEach(x => (dead[x] = 1));
    const H = sp.map(p => {
      const L = combosOf(R[p], dead);
      let mx = 0;
      for (const x of L) if (x.w > mx) mx = x.w;
      const out = L.filter(x => x.w >= mx * 0.01);
      const [a, bb] = [Math.min(...hands[p]), Math.max(...hands[p])];
      if (!out.some(x => x.a === a && x.b === bb)) out.push({a, b: bb, w: mx * 0.05});
      return out.map(x => [x.a, x.b, Math.round(x.w * 1e4) / 1e4]);
    });
    const pot = 3 * os + (trio.includes(N - 2) ? 0 : 0.5);
    return {e, o, c, b, h, trio, sp, os, flop, deck, hands, H, pot, stack: e - os};
  }
  return null;
}
/* Lösung abwarten (meist schon vorausgerechnet). Ergebnis: die Lösung, 'retry' bei einem Fehler, 'abort' wenn der Drill weitergegangen ist */
async function wait3(my, id) {
  Dv.acts.style.setProperty('--n', 1);
  for (;;) {
    let r;
    try {
      const x = await fetch(`/api/result?id=${id}&mode=now&wait=1500`);
      r = await x.json();
    } catch (e) {
      r = {error: 'Verbindung'};
    }
    if (my !== drillId) return 'abort';
    if (r.error) {
      Dv.acts.innerHTML = `<p class="lbl" style="margin:0">3-Wege-Solver: ${r.error}</p>`;
      return 'retry';
    }
    if (r.done) return r;
    Dv.acts.innerHTML = `<p class="lbl" style="margin:0;align-self:center">Solver rechnet den 3-Wege-Spot … ${r.it ? `Iteration ${r.it}` : 'Baum wird aufgebaut'}</p>`;
  }
}
/* Aktion nach ihrer Häufigkeit ziehen; noFold: Fold auslassen */
function pickK(strat, acts, noFold) {
  const w = strat.map((x, kk) => (noFold && acts[kk].a === 'fold' && acts.length > 1 ? 0 : x));
  let tot = w.reduce((a, b) => a + b, 0);
  if (tot <= 0) {
    w.fill(1);
    tot = w.length;
  }
  let x = Math.random() * tot,
    k = 0;
  for (; k < w.length - 1; k++) {
    x -= w[k];
    if (x <= 0) break;
  }
  return k;
}
/* flache Liste a, b, Gewicht, a, b, Gewicht … in Dreiergruppen */
function triples(f) {
  const o = [];
  for (let i = 0; i + 2 < f.length; i += 3) o.push([f[i] | 0, f[i + 1] | 0, f[i + 2]]);
  return o;
}
/* Ranges der Gegner an deiner Entscheidung anzeigen; hs: dein Platz in sp */
function ranges3(my, id, sp, hs, Z, stN) {
  const pth = Z.path.slice(),
    bd = Z.board.slice();
  api3('node3', {id, path: pth, ranges: true})
    .then(r => {
      if (my !== drillId || !r.ranges) return;
      Dv.chart.innerHTML = sp
        .map((p, j) =>
          j === hs || (r.active != null && !((r.active >> j) & 1))
            ? ''
            : oppRangeHTML(POS[p], triples(r.ranges[j]), bd, `An deiner Entscheidung am ${stN}, laut 3-Wege-Solver.`)
        )
        .join('');
    })
    .catch(() => {});
}
/* Ergebnis der zu Ende gespielten Hand; der Rest vom Board kommt dazu, beim Showdown werden die Karten gezeigt */
function result3({h, trio, os, stack, deck, hands}, T, Z) {
  let net = -os - (stack - T.seats[h].stack);
  const act = trio.filter(p => !T.seats[p].folded);
  let msg;
  if (act.length === 1) {
    if (act[0] === h) net += T.pot;
    msg = act[0] === h ? 'Die anderen folden, du gewinnst den Pot.' : `${POS[act[0]]} gewinnt den Pot.`;
  } else {
    const board = Z.board.slice();
    while (board.length < 5) board.push(deck[Z.di++]);
    T.board = board;
    const sc = act.map(p => evalHand([...hands[p], ...board])),
      best = Math.max(...sc),
      win = act.filter((p, i) => sc[i] === best);
    act.forEach(p => {
      if (p !== h) T.seats[p].cards = hands[p];
    });
    if (win.includes(h)) net += T.pot / win.length;
    msg = `Showdown: ${win.map(p => (p === h ? 'du' : POS[p])).join(' und ')} ${win.length > 1 ? 'teilen' : 'gewinnt'} mit ${catName(best)}.`;
  }
  return {msg, net: Math.round(net * 100) / 100, act};
}
async function drill3(my, street, e0, opt, seedOff) {
  const dry = !!opt.dry,
    F = opt.filters,
    sel = F ? F.sel : texSel(),
    pf = F ? F.pf : +$('#d-pos').value,
    vf = F ? (F.vf ?? -1) : drillVf();
  const S = spot3(e0, pf, sel, vf);
  seedOff();
  if (!S) return 'retry';
  /* höchstens 1 vorausgerechneter 3-Wege-Spot (jede Lösung braucht 2–4 GB Arbeitsspeicher) */
  if (dry && PREF.q.some(x => x.pt === 'mw')) return 'full';
  const body = {board: S.flop, pot: S.pot, stack: S.stack, H: S.H};
  let job;
  try {
    job = await api3('solve3', dry ? {...body, prefetch: true} : body);
  } catch (e) {
    return dry ? 'none' : 'retry';
  }
  if (opt.meta) opt.meta.pt = 'mw';
  if (dry) return 'prefetch';
  if (my !== drillId) return 'abort';
  const env = drillEnv(my),
    {h, trio, sp, os, flop, deck, hands} = S,
    hs = sp.indexOf(h),
    full = SET.L.d.full,
    NM = STREETS;
  const hh = hands[h];
  drillMeta = {hand: shortHand(hh), pos: POS[h], post: true};
  drillG = null;
  /* Tisch nach dem Preflop */
  const stk = POS.map(() => S.e),
    T = newTable(h, stk);
  T.seats.forEach((s, p) => {
    s.bet = 0;
    if (!trio.includes(p)) s.folded = true;
    else s.stack = S.e - os;
  });
  T.seats[h].cards = hh;
  trio.forEach(p => {
    if (p !== h) T.seats[p].cards = 'back';
  });
  T.pot = S.pot;
  T.board = flop.slice();
  const who = p => (p === h ? 'Du' : POS[p]),
    verb = (p, du, er) => (p === h ? du : er);
  const pre = `${who(S.o)} ${verb(S.o, 'raist', 'raist')} auf ${fmt(os)} bb, ${who(S.c)} ${verb(S.c, 'callst', 'callt')}, ${who(S.b)} ${verb(S.b, 'callst', 'callt')}.`;
  const intro = `3-Wege-Pot. Du bist am ${POS[h]}, ${fmt(S.e)} bb. ${pre}`;
  Dv.info.textContent = intro;
  renderTable(Dv.table, T);
  histNote('d', pre);
  const sol = await wait3(my, job.id);
  if (typeof sol === 'string') return sol;
  S.expl = sol.expl;
  const node = (path, hand, ev) => api3('node3', {id: job.id, path, hand: hand || null, ev: !!ev});
  /* Zustand der Hand ab dem Flop */
  const Z = {};
  const reset = () => {
    Object.assign(Z, {path: [], bet: [0, 0, 0], board: flop.slice(), st: 0, di: 0, maxBet: 0, log: []});
    T.board = flop.slice();
    T.pot = S.pot;
    trio.forEach(p => {
      const s = T.seats[p];
      s.folded = false;
      s.bet = 0;
      s.stack = S.stack;
      if (p !== h) s.cards = 'back';
    });
  };
  const show = () => {
    Dv.info.textContent = [intro, ...Z.log.slice(-4)].join(' ');
  };
  const doCard = (c, render) => {
    Z.board.push(c);
    Z.path.push(-1 - c);
    Z.st++;
    Z.bet.fill(0);
    Z.maxBet = 0;
    T.board = Z.board.slice();
    trio.forEach(p => (T.seats[p].bet = 0));
    const t = `${NM[Z.st]}: ${cardTxt(c)}.`;
    Z.log.push(t);
    if (render) {
      histNote('d', t);
      show();
      renderTable(Dv.table, T);
    }
  };
  const doAct = (pi, k, acts, render) => {
    const p = sp[pi],
      a = acts[k],
      s = T.seats[p];
    Z.path.push(k);
    let t = '';
    if (a.a === 'fold') {
      s.folded = true;
      t = `${who(p)} ${verb(p, 'foldest', 'foldet')}.`;
    } else if (a.a === 'check') t = `${who(p)} ${verb(p, 'checkst', 'checkt')}.`;
    else if (a.a === 'call') {
      const add = Math.min(Z.maxBet - Z.bet[pi], s.stack);
      Z.bet[pi] += add;
      s.stack -= add;
      T.pot += add;
      t = `${who(p)} ${verb(p, 'callst', 'callt')} ${fmt(Math.round(add * 10) / 10)} bb.`;
    } else {
      const to = a.a === 'bet' ? Z.bet[pi] + a.amt : a.to,
        add = to - Z.bet[pi];
      Z.bet[pi] = to;
      s.stack -= add;
      T.pot += add;
      Z.maxBet = to;
      t =
        s.stack <= 1e-6
          ? `${who(p)} ${verb(p, 'gehst', 'geht')} All-in.`
          : a.a === 'bet'
            ? `${who(p)} ${verb(p, 'setzt', 'setzt')} ${fmt(Math.round(add * 10) / 10)} bb.`
            : `${who(p)} ${verb(p, 'raist', 'raist')} auf ${fmt(Math.round(to * 10) / 10)} bb.`;
    }
    s.bet = Z.bet[pi];
    t = `${NM[Z.st]}: ${t}`;
    Z.log.push(t);
    if (render) {
      histNote('d', t);
      show();
      renderTable(Dv.table, T);
    }
  };
  const optOf = (a, p) => {
    const left = T.seats[p].stack,
      bt = Z.bet[sp.indexOf(p)];
    if (a.a === 'fold') return {a: 'fold', label: 'Fold'};
    if (a.a === 'check') return {a: 'check', label: 'Check'};
    if (a.a === 'call')
      return {a: 'call', label: 'Call', sub: fmt(Math.round(Math.min(Z.maxBet - bt, left) * 10) / 10) + ' bb'};
    if (a.a === 'bet')
      return {
        a: 'bet',
        amt: a.amt,
        label: a.amt >= left - 1e-6 ? 'All-in' : `Bet ${fmt(Math.round(a.amt * 10) / 10)} bb`,
        sub: pct(a.amt / T.pot) + ' Pot'
      };
    return {
      a: 'raise',
      to: a.to,
      label: a.to - bt >= left - 1e-6 ? 'All-in' : 'Raise',
      sub: `auf ${fmt(Math.round(a.to * 10) / 10)} bb`
    };
  };
  /* 1. Linie ziehen (unsichtbar), bis du auf der gewählten Street vor einer lehrreichen Entscheidung stehst */
  let steps = null,
    first = null;
  for (let tries = 0; tries < 30 && !steps; tries++) {
    if (my !== drillId) return 'abort';
    reset();
    const rec = [];
    for (let guard = 0; guard < 100; guard++) {
      const info = await node(Z.path);
      if (info.type === 'chance') {
        const c = deck[Z.di++];
        rec.push({c});
        doCard(c, false);
        continue;
      }
      if (info.type !== 'player') break;
      const pi = info.player,
        p = sp[pi];
      if (pi === hs && Z.st === street) {
        const q = await node(Z.path, hands[p], true),
          opts = info.acts.map(a => optOf(a, p)),
          res = {freq: q.strat, ev: q.ev, expl: S.expl};
        const mx = Math.max(...res.ev),
          mn = Math.min(...res.ev),
          nBad = opts.filter((x, kk) => solverQ(res, opts, kk, Z.st, T.pot, false) >= 3).length;
        if (tries < 29 && (nBad === 0 || (SET.skipEq > 0 && mx - mn <= (SET.skipEq / 100) * STREETM[Z.st] * T.pot)))
          break;
        steps = rec;
        first = {info, opts, res};
        break;
      }
      if (Z.st > street) break;
      const q = await node(Z.path, hands[p], false),
        k = pickK(q.strat, info.acts, Z.st < street || pi !== hs);
      rec.push({pi, k, acts: info.acts});
      doAct(pi, k, info.acts, false);
    }
  }
  if (my !== drillId) return 'abort';
  if (!steps) return 'retry';
  /* 2. Linie sichtbar nachspielen */
  reset();
  histReset('d');
  Dv.info.textContent = intro;
  renderTable(Dv.table, T);
  for (const x of steps) {
    if (x.c != null) doCard(x.c, true);
    else doAct(x.pi, x.k, x.acts, true);
  }
  setTimeout(prefetchFill, 100);
  /* 3. deine Entscheidung(en) */
  let cur = first;
  for (let guard = 0; guard < 100; guard++) {
    const {info, opts, res} = cur,
      pi = info.player;
    const o = await ask(Dv.acts, opts);
    if (my !== drillId) return 'abort';
    const k = opts.indexOf(o),
      pot0 = T.pot;
    const f = solverGrade(res, opts, o, 0, Z.st, pot0, hands[h], false);
    hvLoesung(res.freq, res.ev);
    logPost({
      s: Z.st,
      pt: 'mw',
      ip: pi === 2 ? 1 : 0,
      ag: h === S.o ? 1 : 0,
      fb: Z.maxBet > Z.bet[pi] ? 1 : 0,
      tx: texOf(flop),
      hs: (evalHand([...hands[h], ...Z.board]) / M) | 0,
      sp: S.stack / pot0 < 2 ? 0 : S.stack / pot0 < 6 ? 1 : 2,
      k: grp(S.e),
      m: 'd',
      q: f.q,
      kd: f.q > 0 && f.t !== 'Beste Aktion' ? f.t : '',
      l: f.loss,
      lp: f.loss / pot0,
      a: actBucket(o, pot0),
      ...postPlus(hands[h], POS[h], S.e, opts, res)
    });
    stAdd('d', Z.st + 1, f.g, f.loss, f.loss / pot0);
    ST.den++;
    ST.del += f.loss;
    ST.dpn++;
    ST.dpl += f.loss / pot0;
    ST.dr = (ST.dr || []).concat(f.loss / pot0).slice(-20);
    env.record(f.g, f.tt || f.t, f.html);
    ranges3(my, job.id, sp, hs, Z, NM[Z.st]);
    doAct(pi, k, info.acts, true);
    if (!full) return {r: 'done', label: `${shortHand(hh)} am ${POS[h]}, 3-Wege ${NM[street]}`};
    /* zu Ende spielen: Gegner nach Solver-Strategie, du entscheidest weiter */
    cur = null;
    for (let g2 = 0; g2 < 100 && !cur; g2++) {
      const nf = await node(Z.path);
      if (my !== drillId) return 'abort';
      if (nf.type === 'chance') {
        await env.nap(500);
        doCard(deck[Z.di++], true);
        continue;
      }
      if (nf.type !== 'player') break;
      const pj = nf.player,
        p = sp[pj];
      if (pj === hs) {
        const q2 = await node(Z.path, hands[p], true);
        const opts2 = nf.acts.map(a => optOf(a, p));
        cur = {info: nf, opts: opts2, res: {freq: q2.strat, ev: q2.ev, expl: S.expl}};
        break;
      }
      const q2 = await node(Z.path, hands[p], false);
      await env.nap(700);
      doAct(pj, pickK(q2.strat, nf.acts, false), nf.acts, true);
    }
    if (!cur) break;
  }
  const {msg, net, act} = result3(S, T, Z);
  renderTable(Dv.table, T);
  countHand(POS[h], clsName(cls(hh)), S.e, net, 'd', {sf: 1, sd: act.length > 1 && act.includes(h) ? 1 : 0});
  Dv.info.textContent = `${msg} Ergebnis: ${signed(net)} bb.`;
  await env.end();
  return 'end';
}
