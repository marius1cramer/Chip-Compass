/* ---------- Spielen ---------- */
const P = {
  table: $('#p-table'),
  info: $('#p-info'),
  acts: $('#p-acts'),
  fb: $('#p-fb'),
  log: $('#p-log'),
  chart: $('#p-chart'),
  pay: $('#p-pay')
};
function plog(t, g, hero) {
  histNote('p', String(t).replace(/^Du mit \S+: /, 'Du: '));
  P.log.insertAdjacentHTML(
    'beforeend',
    `<li class="${hero ? 'h' : ''}"><i class="${g || ''}"></i><span>${t}</span></li>`
  );
}
const plogMain = (...a) => plog(...a);
function record(g, title, html, logText) {
  markDec('p', g);
  ST.pd++;
  ST.pp += PTS[g];
  save();
  stats();
  P.fb.className = 'fb ' + g;
  P.fb.innerHTML = `<strong>${title}</strong>${html}`;
  plog(logText, g, true);
}

/* effektiver Stack: beim Eröffnen gegen den größten Stack dahinter, sonst zwischen den beiden Spielern */
function behindStack(stk, p) {
  let m = 0;
  for (let q = p + 1; q < N; q++) m = Math.max(m, stk[q]);
  return Math.min(stk[p], m);
}
/* So hoch eröffnet p mit diesen Stacks (unter PF bb: All-in) */
function openTo(stk, p) {
  const e = behindStack(stk, p);
  return e < PF ? e : at(e, () => openSize(p));
}
/* env: nur vom Drill gesetzt. Dann läuft die Hand im Drill-Bereich, mit vorgegebenem Szenario (env.force). */
async function playHand(env) {
  if (!env && icmPOn()) return icmPlay();
  const D = !!(env && env.mode === 'd'),
    FC = D ? env.force : null;
  if (!D) {
    playId++;
    histReset('p');
    handG = null;
  }
  const RL0 = D && env.real,
    L = D ? SET.L.d : SET.L.s,
    want = +$(RL0 ? '#d-pos' : '#p-pos').value,
    EL = D ? Dv : P,
    plog = D ? t => histNote('d', t) : plogMain,
    REC = D ? env.record : record;
  /* „Ab dem Flop spielen“ (nur Spielen): Preflop entscheidet der Computer für dich nach Chart (Häufigkeiten), ohne Bewertung.
     Endet die Hand vor dem Flop (du foldest, alle folden, All-in), wird ohne Zählen neu ausgeteilt. Nach 300 Versuchen in Folge
     (z. B. bei sehr kurzen Stacks, wo fast alles All-in geht) spielst du die Hand normal. */
  let AUTO = !D && !!L.flop && autoSkips < 300,
    reached = false,
    firstAuto = null;
  if (!AUTO) autoSkips = 0;
  const zz = D ? env.nap : ms => (AUTO && !reached ? Promise.resolve() : sleep(ms));
  const base = FC ? FC.stk : POS.map(() => (L.rand ? STACKS_R[rnd(STACKS_R.length)] : L.stack)),
    heroS = L.rand ? heroStack(L) : L.stack;
  let stk = base;
  const E1 = p => behindStack(stk, p),
    oSize = p => openTo(stk, p);
  /* Antwort von q auf die Eröffnung von p */
  const resp = (q, p) => {
    const e = Math.min(stk[p], stk[q]),
      os = oSize(p);
    if (E1(p) < PF) return {kind: 'call', e, sp: at(e, () => solvePush(p).call[q === N - 2 ? 1 : q === N - 1 ? 2 : 0])};
    if (e < 40) return {kind: 'resh', e, sp: at(e, () => solveReshove(p, q, os).open)};
    return {kind: 'deep', e, sp: at(e, () => vsOpenSpot(q, p))};
  };
  let d,
    hi,
    hands,
    opener,
    tries = 0;
  for (;;) {
    if (FC) {
      d = FC.d;
      hi = FC.hi;
      hands = FC.hands;
      opener = FC.opener;
      break;
    }
    d = deck();
    hi = want >= 0 && want < N ? want : rnd(N);
    stk = base.slice();
    stk[hi] = heroS;
    hands = POS.map((_, p) => [d[p * 2], d[p * 2 + 1]]);
    opener = -1;
    for (let p = 0; p < hi; p++)
      if (Math.random() < at(E1(p), () => baseRfi(p)).r[cls(hands[p])]) {
        opener = p;
        break;
      }
    if (opener < 0 && hi === N - 1) continue;
    if (AUTO) {
      const sp0 = opener < 0 ? at(E1(hi), () => spRfi(hi)) : resp(hi, opener).sp,
        c0 = cls(hands[hi]),
        x = Math.random();
      firstAuto = x < sp0.r[c0] ? 'raise' : x < sp0.r[c0] + (sp0.c ? sp0.c[c0] : 0) ? 'call' : null;
      if (!firstAuto && tries++ < 2000) continue;
      break;
    }
    if (
      L.close &&
      !RL0 &&
      tries++ < 600 &&
      !closeSet(opener < 0 ? at(E1(hi), () => spRfi(hi)) : resp(hi, opener).sp)[cls(hands[hi])]
    )
      continue;
    break;
  }
  const T = newTable(hi, stk),
    inv = blindInv(),
    hero = hands[hi],
    hc = cls(hero),
    hn = clsName(hc);
  T.seats[hi].cards = hero;
  const HH = {vp: 0, pr: 0, sf: 0};
  if (RL0) {
    drillMeta = {hand: hn.replace(/o$/, ''), pos: POS[hi], post: false, real: true};
    Dv.chart.innerHTML = '';
  } /* für die HUD-Werte: freiwillig gespielt, preflop geraist, Flop gesehen */
  const hhAct = a => {
    if (a && a !== 'fold' && a !== 'check') HH.vp = 1;
    if (a === 'raise' || a === 'allin' || a === 'raise3') HH.pr = 1;
  };
  if (!D) P.log.innerHTML = '';
  EL.fb.className = 'fb';
  EL.fb.innerHTML = '';
  let pref = '';
  const draw = () => renderTable(EL.table, T);
  const say = t => {
    EL.info.textContent = pref + t;
  };
  const fold = p => {
    T.seats[p].folded = true;
  };
  /* Hat der Gegner weniger Chips als du, ist dein "All-in" nur ein Raise auf seinen Stack */
  const AIo = (e, v, o) =>
    stk[hi] > e + 0.01 ? Object.assign(o, {label: 'Raise ' + bb(e), sub: POS[v] + ' ist dann All-in'}) : o;
  const AL = (e, v) => (stk[hi] > e + 0.01 ? `Raise auf ${fmt(e)} bb (${POS[v]} All-in)` : 'All-in');
  const put = (p, to) => {
    inv[p] = to;
    T.seats[p].bet = to;
    T.seats[p].stack = stk[p] - to;
    T.pot = inv.reduce((a, b) => a + b, 0);
  };
  let eNow = 0;
  const pre = async (sp, opts, rl, ty, ext) => {
    if (rl === 'Iso') rl = 'Raise';
    if (FC && FC.auto.length) {
      const a = FC.auto.shift();
      hhAct(a);
      pref = `Du hast am ${POS[hi]} ${rl === '3-Bet' ? 'ge-3-bettet' : 'geraist'}. `;
      draw();
      histNote('d', `Du ${rl === '3-Bet' ? '3-bettest' : 'raist'} am ${POS[hi]}.`);
      return a;
    }
    if (AUTO) {
      /* Aktion nach Chart-Häufigkeit; die erste Entscheidung wurde schon beim Austeilen gezogen */
      let k = firstAuto;
      firstAuto = null;
      if (!k) {
        const r = sp.r[hc],
          c = sp.c ? sp.c[hc] : 0,
          x = Math.random();
        k = x < r ? 'raise' : x < r + c ? 'call' : 'fold';
      }
      const o =
        k === 'raise'
          ? opts.find(x => x.a === 'raise') || opts.find(x => x.a === 'allin') || opts.find(x => x.a === 'raise3')
          : k === 'call'
            ? opts.find(x => x.a === 'call') || opts.find(x => x.a === 'limp')
            : null;
      if (!o) return 'fold';
      hhAct(o.a);
      draw();
      const t = `Du ${o.a === 'call' || o.a === 'limp' ? 'callst' : o.label === 'All-in' ? 'gehst All-in' : 'raist'} am ${POS[hi]} (automatisch nach Chart).`;
      pref = t + ' ';
      plog(t);
      return o.a;
    }
    draw();
    const o = await ask(EL.acts, opts);
    hhAct(o.a);
    ext = Object.assign({S: eNow, D: !!D}, ext);
    const res = gradeMine(sp, hc, o.a, ext),
      {g, fr, q} = res;
    logPre(ty, POS[hi], hc, o.a, q, fr, !!closeSet(sp)[hc], eNow, D ? 'd' : 's', res.loss);
    stAdd(D ? 'd' : 'p', 0, g, res.loss, null);
    if (res.loss != null) {
      if (D) {
        ST.dfn = (ST.dfn || 0) + 1;
        ST.dfl = (ST.dfl || 0) + res.loss;
      } else {
        ST.fn = (ST.fn || 0) + 1;
        ST.fl = (ST.fl || 0) + res.loss;
      }
      save();
      stats();
    }
    REC(
      g,
      QN[q],
      `<p>Lösung für ${hn} am ${POS[hi]}${L.rand ? `, effektiv ${fmt(eNow)} bb` : ''}:</p>` +
        mixHTML(fr, rl) +
        evLine(res, rl) +
        (res.popSp ? popNote(res.popSp, hc, rl) : '') +
        extraNote(o.a, q, ext) +
        (g === 'bad' || D
          ? `<p style="margin-top:12px">${res.popSp ? 'Exploit-Chart gegen die Population' : 'Chart'} für diesen Spot:</p><div class="key">${(res.popSp || sp).r.some(x => x > 0) ? `<span style="--c:var(--raise)">${rl}</span>` : ''}${(res.popSp || sp).c.some(x => x > 0) ? '<span style="--c:var(--call)">Call</span>' : ''}<span style="--c:var(--fold)">Fold</span></div><div class="grid">${chartHTML(res.popSp || sp, hc, rl)}</div>`
          : ''),
      `Du mit ${hn}: ${o.label}${o.sub ? ' ' + o.sub : ''}`
    );
    return o.a;
  };
  const finish = async (net, msg, reveal) => {
    if (AUTO && !reached) {
      autoSkips++;
      setTimeout(() => playHand(), 0);
      return;
    } /* Hand endete vor dem Flop: neu austeilen */
    if (reveal) T.seats[reveal.p].cards = reveal.h;
    draw();
    countHand(POS[hi], hn, stk[hi], net, D ? 'd' : 's', Object.assign({sd: reveal ? 1 : 0}, HH));
    if (D) {
      pref = '';
      say(`${msg} Ergebnis: ${signed(net)} bb.`);
      return env.end();
    }
    say(`${msg} Ergebnis: ${signed(net)} bb.`);
    plog(`${msg} (${signed(net)} bb)`);
    handArchive(shortHand(hero), POS[hi], net);
    await ask(P.acts, [{k: 'next', label: 'Nächste Hand'}]);
    playHand();
  };
  const F = {k: 'fold', a: 'fold', label: 'Fold'},
    bb = x => fmt(x) + ' bb';
  const go = (v, e) => {
    HH.sf = 1;
    put(hi, e);
    put(v, e);
    return runout(T, d, hi, v, hands, finish, draw, say, e, zz);
  };
  const post = (v, e, hR, vR, agg, pt) => {
    pref = '';
    HH.sf = 1;
    if (AUTO && !reached) {
      reached = true;
      autoSkips = 0;
      plog('Ab hier spielst du.');
    }
    /* realistischer Preflop-Drill: am Flop ist der Spot zu Ende (außer „Hand zu Ende spielen“ ist an) */
    if (RL0 && !L.full) {
      draw();
      say(`Preflop vorbei: du und ${POS[v]} seht den Flop.`);
      histNote('d', `Flop mit ${POS[v]}.`);
      return env.end();
    }
    return postflop(
      Object.assign({T, d, hi, v, hands, inv, hR, vR, agg, pt, finish, draw, say, eff: e, stk}, D ? env.ctx : null)
    );
  };
  const win = v => {
    fold(v);
    return finish(T.pot - inv[hi], `${POS[v]} foldet. Du gewinnst den Pot.`);
  };
  const lost = () => finish(-inv[hi], 'Du foldest.');
  /* zeigt deinen Einsatz und wartet kurz auf die Antwort des Gegners */
  const heroPuts = to => {
    put(hi, to);
    draw();
    return zz(450);
  };
  /* Antwort auf deinen All-in: v callt mit Häufigkeit f, sonst foldet er */
  const allinOr = (v, e, f) => {
    if (Math.random() < f) {
      plog(`${POS[v]} callt.`);
      return go(v, e);
    }
    return win(v);
  };
  const foldBehind = p => {
    for (let q = p + 1; q < N; q++) fold(q);
  };
  const says = t => {
    say(t);
    plog(t);
  };

  /* Limp, vereinfacht: alle folden, der Big Blind checkt, dann geht es zum Flop */
  const heroLimps = async e1 => {
    put(hi, 1);
    for (let q = 0; q < N - 1; q++) if (q !== hi) fold(q);
    const v = N - 1,
      e = Math.min(stk[hi], stk[v]);
    T.seats[v].cards = 'back';
    eNow = e;
    plog(`${POS[v]} checkt.`);
    draw();
    await zz(450);
    return post(v, e, at(e1, () => baseRfi(hi)).r, new Float32Array(169).fill(1), 'none', 'srp');
  };
  /* Open-Shove: jeder dahinter callt mit seiner Call-Range gegen einen Push dieser Größe */
  const heroOpenShoves = async () => {
    await heroPuts(stk[hi]);
    let v = -1;
    for (let q = hi + 1; q < N; q++) {
      const eq = Math.min(stk[hi], stk[q]),
        cr = at(eq, () => solvePush(hi).call[q === N - 2 ? 1 : q === N - 1 ? 2 : 0]).c;
      if (Math.random() < cr[cls(hands[q])]) {
        v = q;
        break;
      }
      fold(q);
    }
    if (v < 0) return finish(T.pot - inv[hi], 'Alle folden. Du gewinnst die Blinds.');
    foldBehind(v);
    const e = Math.min(stk[hi], stk[v]);
    T.seats[v].cards = 'back';
    plog(`${POS[v]} callt.`);
    eNow = e;
    return go(v, e);
  };
  /* Wer hinter dir antwortet auf deine Eröffnung? v = -1: alle folden. Im Drill ist der Antwortende vorgegeben (FC.resp). */
  const answerToOpen = () => {
    let v = -1,
      act = '',
      r;
    for (let q = hi + 1; q < N; q++) {
      if (FC && FC.resp !== undefined) {
        if (q < FC.resp) {
          fold(q);
          continue;
        }
        r = resp(q, hi);
        v = q;
        act = 'raise';
        break;
      }
      r = resp(q, hi);
      const c = cls(hands[q]),
        x = Math.random();
      if (x < r.sp.r[c]) {
        v = q;
        act = 'raise';
        break;
      }
      if (x < r.sp.r[c] + r.sp.c[c]) {
        v = q;
        act = 'call';
        break;
      }
      fold(q);
    }
    return {v, act, r};
  };
  /* Gegner v 3-bettet deine Eröffnung (tiefe Stacks) */
  const heroVs3bet = async ({v, e, r, c}) => {
    const tb = Math.min(e, v >= N - 2 ? 10 : 7.5),
      fb = Math.min(e, tb >= 10 ? 23 : 18),
      b3 = at(e, () => vs3betSpot(hi, v)),
      v4 = at(e, () => vs4Spot(v, hi)),
      jc = at(e, () => jamCall(hi, v));
    put(v, tb);
    says(`${POS[v]} 3-bettet auf ${bb(tb)}.`);
    const o3 = [
      F,
      {k: 'call', a: 'call', label: 'Call', sub: bb(tb)},
      {k: 'raise', a: 'raise', label: '4-Bet', sub: bb(fb)}
    ];
    if (e > fb) o3.push(AIo(e, v, {k: 'raise allin', a: 'allin', label: 'All-in', sub: bb(e)}));
    const b = await pre(b3, o3, '4-Bet', '3bet');
    if (b === 'fold') return lost();
    if (b === 'allin') {
      await heroPuts(e);
      return allinOr(v, e, jc[c]);
    }
    if (b === 'call') {
      put(hi, tb);
      return post(v, e, b3.c, r.sp.r, 'vill', '3b');
    }
    await heroPuts(fb);
    const x = Math.random();
    if (x < v4.r[c]) {
      put(v, e);
      says(`${POS[v]} geht All-in.`);
      const ev = await pre(
        at(e, () => vs5Spot(hi, v)),
        [F, {k: 'call', a: 'call', label: 'Call', sub: 'All-in'}],
        'Raise',
        '4bet'
      );
      return ev === 'fold' ? lost() : go(v, e);
    }
    if (x < v4.r[c] + v4.c[c]) {
      put(v, fb);
      plog(`${POS[v]} callt die 4-Bet.`);
      return post(
        v,
        e,
        b3.r,
        r.sp.r.map((w, i) => w * v4.c[i]),
        'hero',
        '4b'
      );
    }
    return win(v);
  };
  /* Alle vor dir haben gefoldet */
  const heroFirstIn = async () => {
    for (let p = 0; p < hi; p++) fold(p);
    const e1 = E1(hi),
      short = e1 < PF,
      os = oSize(hi),
      myOpen = at(e1, () => spRfi(hi));
    eNow = e1;
    say(hi === 0 ? 'Du bist als Erster dran.' : 'Alle vor dir folden.');
    if (hi > 0) plog('Alle vor dir folden.');
    const ext = {
      sbLimp: hi === N - 2,
      pushOK: !short && e1 < 40 && at(e1, () => solvePush(hi).push).r[hc] >= 0.5,
      pushA: !short && e1 >= PF && e1 < PUSHMIX ? at(e1, () => rfiMix(hi)).a[hc] : null
    };
    const oo = [
      F,
      {k: 'call', a: 'limp', label: 'Limp', sub: 'Call ' + bb(hi === N - 2 ? 0.5 : 1)},
      {k: 'raise' + (short ? ' allin' : ''), a: 'raise', label: short ? 'All-in' : 'Raise', sub: bb(os)}
    ];
    if (!short) oo.push({k: 'raise allin', a: 'allin', label: 'All-in', sub: bb(stk[hi])});
    const a = await pre(myOpen, oo, short ? 'All-in' : 'Raise', 'rfi', ext);
    if (a === 'fold') return lost();
    if (a === 'limp') return heroLimps(e1);
    if (a === 'allin') return heroOpenShoves();
    await heroPuts(os);
    const {v, act, r} = answerToOpen();
    if (v < 0) return finish(T.pot - inv[hi], 'Alle folden. Du gewinnst die Blinds.');
    foldBehind(v);
    T.seats[v].cards = 'back';
    const e = r.e,
      c = cls(hands[v]),
      baseO = at(e1, () => baseRfi(hi)).r;
    eNow = e;
    if (short) {
      plog(`${POS[v]} callt.`);
      return go(v, e);
    }
    if (act === 'call') {
      put(v, os);
      plog(`${POS[v]} callt.`);
      return post(v, e, baseO, r.sp.c, 'hero', 'srp');
    }
    if (r.kind === 'resh') {
      put(v, e);
      says(`${POS[v]} geht mit ${bb(e)} All-in.`);
      const b = await pre(
        at(e, () => solveReshove(hi, v, os).call),
        [F, {k: 'call', a: 'call', label: 'Call', sub: bb(e)}],
        'All-in',
        '3bet'
      );
      return b === 'fold' ? lost() : go(v, e);
    }
    return heroVs3bet({v, e, r, c});
  };
  /* Du gegen einen Open-All-in. Ein eigener All-in isoliert gegen die Spieler dahinter (vereinfacht: sie folden danach, wie nach einem Call) */
  const heroVsShove = async ({v, e, os, sp}) => {
    const live = [];
    for (let q = hi + 1; q < N; q++) if (stk[q] > 0) live.push(q);
    const iso = stk[hi] > os && live.length > 0,
      isz = isoSize(os, stk[hi]),
      /* können die Spieler dahinter höchstens den Raise bezahlen, ist All-in dasselbe wie der Raise: nur All-in anbieten */
      commit = iso && (isoCommit(os, stk[hi]) || Math.max(...live.map(q => stk[q])) <= isz);
    const big = iso && !commit && isoBigOK(os, stk[hi]),
      spI = iso ? isoSpot(sp, !commit && !big) : sp,
      oo = [F, {k: 'call', a: 'call', label: 'Call', sub: bb(e)}];
    if (iso && commit) oo.push({k: 'raise allin', a: 'raise', label: 'All-in', sub: bb(stk[hi])});
    if (iso && !commit)
      oo.push(
        {k: 'raise', a: 'raise', label: 'Raise', sub: bb(isz)},
        {k: 'raise allin', a: 'allin', label: 'All-in', sub: bb(stk[hi])}
      );
    const a = await pre(spI, oo, iso ? (commit ? 'All-in' : 'Iso') : 'All-in', 'open', {
      iso,
      commit,
      isoBig: big ? isz : 0
    });
    if (a === 'fold') return lost();
    if (a === 'raise' || a === 'allin') {
      await heroPuts(a === 'allin' || commit ? stk[hi] : isz);
      for (const q of live) plog(`${POS[q]} foldet.`);
    }
    foldBehind(hi);
    return go(v, e);
  };
  /* Kleine 3-Bet bei kurzen Stacks, vereinfacht: der Eröffner geht mit seinen Händen gegen einen All-in selbst All-in, sonst foldet er */
  const heroSmall3bet = async ({v, e, os, c}, t3) => {
    await heroPuts(t3);
    const cr = s3Cont(hi, v, os, t3, e);
    if (Math.random() >= cr[c]) return win(v);
    put(v, e);
    say(`${POS[v]} geht mit ${bb(e)} All-in.`);
    plog(`${POS[v]} geht All-in.`);
    const used = new Uint8Array(52);
    hands[hi].forEach(x => (used[x] = 1));
    const eqv = heroEquity(hands[hi], combosOf(cr, used), [], 1500),
      toC = e - t3,
      need = toC / (T.pot + toC),
      fc = new Float32Array(169);
    /* Chart für alle Hände: Equity jeder Hand gegen die All-in-Range (mit Blockern), deine Hand genau gerechnet */
    const eqAll = eqVs(cr),
      evC = new Float32Array(169);
    for (let k = 0; k < 169; k++) {
      const q = k === hc ? eqv : eqAll[k];
      fc[k] = q >= need + 0.03 ? 1 : q >= need - 0.03 ? 0.5 : 0;
      evC[k] = q * (T.pot + toC) - toC;
    }
    const b = await pre(
      {r: new Float32Array(169), c: fc, ev: {fold: new Float32Array(169), call: evC}},
      [F, {k: 'call', a: 'call', label: 'Call', sub: bb(toC)}],
      'All-in',
      '4bet'
    );
    return b === 'fold' ? lost() : go(v, e);
  };
  /* Du gegen eine Eröffnung bei kurzen Stacks (All-in oder Fold ist Standard) */
  const heroVsOpenShort = async ({v, e, os, c, r, sp, vO}) => {
    const opts = [F, {k: 'call', a: 'call', label: 'Call', sub: bb(Math.min(os, e))}];
    const t3 = Math.round(os * (hi >= N - 2 ? 3.5 : 3) * 2) / 2,
      s3eq = stk[hi] > e + 0.01 && t3 < e - 0.5 && stk.some((x, q) => q > hi && x > e),
      s3ok = e > os && (t3 < e * 0.4 || s3eq);
    if (s3ok) opts.push({k: 'raise', a: 'raise3', label: '3-Bet', sub: bb(t3)});
    if (e > os) opts.push(AIo(e, v, {k: 'raise allin', a: 'raise', label: 'All-in', sub: bb(e)}));
    const a = await pre(sp, opts, AL(e, v), 'open', {
      r3: s3ok ? {h: hi, v, os, t3, S: e} : null,
      small3: s3ok && !s3eq ? Math.max(r.sp.r[hc], at(e, () => vsOpenSpot(hi, v)).r[hc]) : null,
      s3eq: s3ok && s3eq
    });
    if (a === 'fold') return lost();
    foldBehind(hi);
    if (a === 'raise3') return heroSmall3bet({v, e, os, c}, t3);
    if (a === 'call') {
      put(hi, Math.min(os, e));
      return post(v, e, r.sp.c, vO, 'vill', 'srp');
    }
    await heroPuts(e);
    return allinOr(v, e, at(e, () => solveReshove(v, hi, os).call).c[c]);
  };
  /* Der Eröffner 4-bettet deine 3-Bet */
  const heroVs4bet = async ({v, e, c, tb, bO, v4h, s3}) => {
    const fb = Math.min(e, tb >= 10 ? 23 : 18);
    put(v, fb);
    says(`${POS[v]} 4-bettet auf ${bb(fb)}.`);
    const b = await pre(
      v4h,
      [
        F,
        {k: 'call', a: 'call', label: 'Call', sub: bb(fb)},
        AIo(e, v, {k: 'raise', a: 'raise', label: 'All-in', sub: bb(e)})
      ],
      AL(e, v),
      '4bet'
    );
    if (b === 'fold') return lost();
    if (b === 'call') {
      put(hi, fb);
      return post(
        v,
        e,
        bO.r.map((w, i) => w * (v4h.callEq ? v4h.r : v4h.c)[i]),
        s3.r,
        'vill',
        '4b'
      );
    }
    await heroPuts(e);
    return allinOr(v, e, at(e, () => jamCall4(v, hi))[c]);
  };
  /* Du gegen eine Eröffnung bei tiefen Stacks */
  const heroVsOpenDeep = async ({v, e, os, c, sp, vO}) => {
    const tb = Math.min(e, hi >= N - 2 ? 10 : 7.5),
      bO = at(e, () => vsOpenSpot(hi, v)),
      jc = at(e, () => jamCall(v, hi)),
      v4h = at(e, () => vs4Spot(hi, v));
    const oo = [
      F,
      {k: 'call', a: 'call', label: 'Call', sub: bb(os)},
      {k: 'raise', a: 'raise', label: '3-Bet', sub: bb(tb)}
    ];
    if (e > tb) oo.push(AIo(e, v, {k: 'raise allin', a: 'allin', label: 'All-in', sub: bb(e)}));
    const a = await pre(sp, oo, '3-Bet', 'open');
    if (a === 'fold') return lost();
    foldBehind(hi);
    if (a === 'allin') {
      await heroPuts(e);
      return allinOr(v, e, jc[c]);
    }
    if (a === 'call') {
      put(hi, os);
      return post(v, e, bO.c, vO, 'vill', 'srp');
    }
    await heroPuts(tb);
    const s3 = at(e, () => vs3betSpot(v, hi)),
      x = FC && FC.v4 ? -1 : Math.random();
    if (x < s3.r[c]) return heroVs4bet({v, e, c, tb, bO, v4h, s3});
    if (x < s3.r[c] + s3.c[c]) {
      put(v, tb);
      plog(`${POS[v]} callt die 3-Bet.`);
      return post(v, e, bO.r, s3.c, 'hero', '3b');
    }
    return win(v);
  };
  /* Ein Gegner hat vor dir eröffnet */
  const heroVsOpen = () => {
    const v = opener;
    for (let p = 0; p < hi; p++) if (p !== v) fold(p);
    const e1 = E1(v),
      short = e1 < PF,
      os = oSize(v),
      r = resp(hi, v),
      e = r.e,
      c = cls(hands[v]),
      sp = r.sp,
      vO = at(e1, () => baseRfi(v)).r;
    eNow = e;
    put(v, os);
    T.seats[v].cards = 'back';
    const t0 = short ? `${POS[v]} geht mit ${bb(os)} All-in` : `${POS[v]} raist auf ${bb(os)}`;
    say(`${t0}${hi - v > 1 ? ', dazwischen folden alle' : ''}.`);
    plog(t0 + '.');
    const S = {v, e, os, c, r, sp, vO};
    return short ? heroVsShove(S) : r.kind === 'resh' ? heroVsOpenShort(S) : heroVsOpenDeep(S);
  };

  return opener < 0 ? heroFirstIn() : heroVsOpen();
}

async function runout(T, d, hi, v, hands, finish, draw, say, e, nap) {
  let dp = 2 * T.seats.length;
  T.seats[v].cards = hands[v];
  T.seats.forEach(s => (s.bet = 0));
  while (T.board.length < 5) {
    T.board.push(d[dp++]);
    if (T.board.length >= 3) {
      draw();
      await (nap || sleep)(550);
    }
  }
  return showdown(T, hi, v, hands, e, finish);
}
function showdown(T, hi, v, hands, invested, finish) {
  const h = evalHand([...hands[hi], ...T.board]),
    o = evalHand([...hands[v], ...T.board]);
  const txt = `Showdown: Du hast ${catName(h)}, ${TABLES[T.seats.length][v]} hat ${catName(o)}.`;
  const net = h > o ? T.pot - invested : h === o ? T.pot / 2 - invested : -invested;
  return finish(net, txt + (h > o ? ' Du gewinnst.' : h === o ? ' Split Pot.' : ' Du verlierst.'), {p: v, h: hands[v]});
}
