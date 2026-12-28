/* ---------- Turnier-Drill ab dem Flop (Version 136) ----------
   Austeilen: wie in icmPlay spielen alle preflop nach den ICM-Strategien, bis ein Pot zu zweit den Flop erreicht. Streets vor der gewählten
   spielt der Computer. Ein vorausgerechneter Spot besteht aus Karten (deal) und Startwert (seed); damit läuft er genauso noch einmal ab,
   und das Programm hat die Lösung schon. */
/* Aktion von p an diesem Punkt nach ihrer Häufigkeit ziehen */
function icmSample(X, hands, key, acts, p) {
  const s = X.str[key],
    c = cls(hands[p]);
  let r = Math.random();
  for (let j = 0; j < acts.length; j++) {
    r -= s[j][c];
    if (r < 0) return acts[j];
  }
  return acts[acts.length - 1];
}
const icmMul = (a, b) => a.map((y, i) => y * b[i]);
/* Range für den Flop; ist sie praktisch leer, zählen alle Hände */
const icmRange = w => {
  let s = 0;
  for (let i = 0; i < 169; i++) s += w[i] * _pc169[i];
  return s > 1 ? Float32Array.from(w) : new Float32Array(169).fill(1);
};
/* ICM-Werte für den Pot zu zweit h gegen v ab dem Flop; setzt T.icmU und die Angaben im Protokoll lg */
function icmFlopSetup(X, T, lg, {h, v, eff, stk, inv}) {
  const rs = stk.map((s, p) => s - inv[p]),
    tot = 2 * (eff - inv[h]) + T.pot,
    xh = stk[h] - eff,
    xv = stk[v] - eff,
    icm = [icmUtil(X, rs, h, v, xh, xv, tot), icmUtil(X, rs, v, h, xv, xh, tot)];
  T.icmU = {
    sc: X.id,
    u: icm[0],
    tot,
    s: me => me.stack - xh,
    info: {bb: icmBB(X.tr, h), left: X.d.left, ticket: X.d.ph === 'sat' ? X.pay[0] : 0}
  };
  lg.pf = {
    eff: icmR4(eff),
    inv: icmR4(inv),
    tot: icmR4(tot),
    u: [0, 32, 64, 96, 128].map(i => icm[0][i] - icm[0][0]).map(icmR4)
  };
  return icm;
}
/* Entscheidung ab dem Flop ins Protokoll, Zahlen gerundet */
function icmTrace(lg, x) {
  for (const k of ['pot', 'stk', 'bet', 'f', 'ev', 'eq', 'req', 'loss', 'spread']) x[k] = icmR4(x[k]);
  lg.dec.push(x);
}
/* Wie oft das Paar zum Flop kommt, wenn alle anderen folden (ungefähr: ohne die Antwort auf eine 3-Bet) */
function icmFlopRate(X, z) {
  const o = Math.min(...z),
    k = Math.max(...z),
    O = X.tr.opens[o],
    avg = s => s.reduce((a, y, i) => a + y * _pc169[i], 0) / 1326;
  let r = 0;
  if (O)
    O.acts.forEach((a, j) => {
      const x = !a.jam && a.k[k];
      if (x) x.acts.forEach((q, i) => (r += q === 'C' || q === 'T' ? avg(X.str['A' + o][j + 1]) * avg(X.str['B' + o + a.a + k][i]) : 0));
    });
  return r;
}
function icmDeal(I = ICMS()) {
  const mul = icmMul;
  let X = null,
    pairs = [];
  for (let t = 0; t < 12000; t++) {
    if (t % 300 === 0) {
      const id = icmPick(n => icmPairs(I, n, 'post').length, I);
      if (!id) return null;
      X = icmLoad(id);
      pairs = icmPairs(I, X.n, 'post').filter(z => I.hs.includes(icmRole(X, z[0])));
      /* bestimmter Gegner: Tische überspringen, an denen dieses Paar fast nie zum Flop kommt; zuletzt zählen alle */
      if (I.vp.length && t < 9000) {
        pairs = pairs.filter(z => icmFlopRate(X, z) > 0.002);
        if (!pairs.length) {
          t += 299;
          continue;
        }
      }
    }
    const {n, tr, str} = X,
      st = X.d.st,
      two = I.vp.length ? pairs[rnd(pairs.length)] : null /* bestimmter Gegner: alle anderen folden */,
      seats = two ? [two[0]] : [...new Set(pairs.map(z => z[0]))],
      out = p => two && !two.includes(p);
    if (!pairs.length) continue;
    const d = deck(),
      hands = st.map((_, p) => [d[p * 2], d[p * 2 + 1]]),
      h = seats[rnd(seats.length)],
      PS = TABLES[n];
    const samp = (key, acts, p) => icmSample(X, hands, key, acts, p);
    let o = -1,
      a = null;
    for (let p = 0; p < n - 1; p++) {
      const O = tr.opens[p];
      if (!O || out(p)) continue;
      const q = samp('A' + p, ['F', ...O.acts.map(y => y.a)], p);
      if (q !== 'F') {
        o = p;
        a = O.acts.find(y => y.a === q);
        break;
      }
    }
    if (o < 0 || a.jam || o > h) continue;
    let k = -1,
      r = 'F';
    for (let p = o + 1; p < n; p++) {
      if (!a.k[p] || out(p)) continue;
      r = samp('B' + o + a.a + p, a.k[p].acts, p);
      if (r === 'F' && a.a === 'L' && p === n - 1) r = 'C';
      if (r !== 'F') {
        k = p;
        break;
      }
    }
    if (k < 0 || r === 'J' || (h !== o && h !== k)) continue;
    const x = a.k[k],
      key = o + a.a + k,
      ai = 1 + tr.opens[o].acts.indexOf(a),
      A = str['A' + o][ai],
      B = str['B' + key][x.acts.indexOf(r)],
      limp = a.a === 'L',
      nm = p => (p === h ? 'Du' : PS[p]),
      vb = (p, du, er) => (p === h ? du : er);
    const seq = [
      {
        p: o,
        to: a.os,
        text:
          `${nm(o)} ${limp ? vb(o, 'limpst', 'limpt') : vb(o, 'raist', 'raist')} ${limp ? '' : `auf ${fmt(a.os)} bb`}`.trim() +
          '.'
      }
    ];
    let to = a.os,
      oR = A,
      kR = B,
      agg = limp ? -1 : o,
      pt = 'srp';
    if (r === 'C')
      seq.push({
        p: k,
        to,
        text: `${nm(k)} ${limp && k === n - 1 ? vb(k, 'checkst', 'checkt') : vb(k, 'callst', 'callt')}.`
      });
    else {
      if (samp('T' + key, ['F', 'C', 'J'], o) !== 'C') continue;
      to = x.tb;
      oR = mul(A, str['T' + key][1]);
      agg = k;
      pt = limp ? 'srp' : '3b';
      seq.push(
        {p: k, to, text: `${nm(k)} ${limp ? 'raist' : vb(k, '3-bettest', '3-bettet')} auf ${fmt(to)} bb.`},
        {p: o, to, text: `${nm(o)} ${vb(o, 'callst', 'callt')}.`}
      );
    }
    if (x.eff - to < 1) continue;
    return {
      id: X.id,
      h,
      v: h === o ? k : o,
      d,
      hands,
      to,
      eff: x.eff,
      hR: Array.from(h === o ? oR : kR),
      vR: Array.from(h === o ? kR : oR),
      agg: agg < 0 ? 'none' : agg === h ? 'hero' : 'vill',
      pt,
      lp: limp,
      seq
    };
  }
  return null;
}
/* x: Turnier-Flops {alle: Lösung für alle Hände, probe: nur bis zur Entscheidung, meta: bekommt Anfrage und Rechnung} */
async function icmDrillPost(my, street, D, seed, dry, x = {}) {
  const X = icmLoad(D.id),
    {n} = X,
    {h, v, d, hands, to, eff} = D,
    PS = TABLES[n],
    st = X.d.st,
    stk = st.map((s, p) => (p === n - 1 ? s - 1 : s)),
    blind = p => (p === n - 2 ? 0.5 : p === n - 1 ? 1 : 0),
    inv = st.map((_, p) => (p === h || p === v ? to : blind(p))),
    hero = hands[h],
    full = !dry && !!ICMS().full,
    env = full ? drillEnv(my) : null;
  const T = atN(n, () => newTable(h, stk)),
    rk = st.map((_, p) => X.rank(p));
  T.icm = icmHead(X, h);
  T.rk = rk;
  T.seats[h].cards = hero;
  const draw = () => {
    if (!dry) atN(n, () => renderTable(Dv.table, T));
  };
  if (!dry) {
    histReset('d');
    drillG = null;
    drillMeta = {hand: shortHand(hero), pos: PS[h], post: true};
    $('#d-pay').innerHTML = icmPay(X);
    Dv.fb.className = 'fb';
    Dv.fb.innerHTML = '';
    Dv.chart.innerHTML = '';
    T.pot = 2.5;
    Dv.info.textContent = `Neue Hand, du bist am ${PS[h]}. Ante 1 bb, vom Big Blind bezahlt.`;
    draw();
    const cur = st.map((_, p) => blind(p));
    D.seq.forEach((z, i) => {
      for (let p = 0; p < n; p++)
        if (p !== h && p !== v && (p < z.p || i === D.seq.length - 1)) T.seats[p].folded = true;
      cur[z.p] = z.to;
      T.seats[z.p].bet = z.to;
      T.seats[z.p].stack = stk[z.p] - z.to;
      if (z.p === v) T.seats[v].cards = 'back';
      T.pot = 1 + cur.reduce((a, b) => a + b, 0);
      Dv.info.textContent = z.text;
      draw();
    });
  }
  T.seats.forEach((z, p) => {
    z.bet = 0;
    if (p !== h && p !== v) z.folded = true;
    z.stack = stk[p] - inv[p];
  });
  T.seats[v].cards = 'back';
  T.pot = 1 + inv.reduce((a, b) => a + b, 0);
  const hist = D.seq.map(z => z.text),
    lg = icmLogRec('drill', X, h, hands, d.slice(2 * n, 2 * n + 5));
  lg.auto = true;
  lg.vil = v;
  const icm = icmFlopSetup(X, T, lg, {h, v, eff, stk, inv}),
    base = {
      icm,
      T,
      d,
      hi: h,
      v,
      hands,
      inv,
      hR: icmRange(D.hR),
      vR: icmRange(D.vR),
      agg: D.agg,
      pt: D.pt,
      eff,
      stk,
      n,
      mode: 'i',
      ...x,
      drill: {street, full},
      /* „Hand zu Ende spielen“: Turn und River rechnet der Solver, während du spielst */
      finish: async (net0, msg, reveal) => {
        if (!full) return 'abort';
        if (reveal) T.seats[reveal.p].cards = reveal.h;
        draw();
        Dv.info.textContent = `${msg} Ergebnis: ${signed(Math.round((net0 - (h === n - 1 ? 1 : 0)) * 100) / 100)} bb.`;
        return env.end();
      },
      onDecision: () => {
        Math.random = RANDOM0;
      }
    };
  Math.random = seededRandom(seed >>> 0);
  try {
    if (dry) return await postflop({...base, ...dryCtx()});
    return await postflop({
      ...base,
      ...liveCtx(my, street, hist, D.seq.length),
      draw,
      onPresent: () => setTimeout(icmPrefill, 100),
      onRange: (cs, bd, s) => {
        if (my === drillId) Dv.chart.innerHTML = icmOppPost(X, v, cs, bd, s);
      },
      trace: z => {
        icmTrace(lg, z);
        lg.txt = hist.slice();
        lg.add();
        setTimeout(icmLogSave, 0);
      },
      /* zählt in der Turnier-Statistik (postflop), nicht bei den Cash-Game-Drills */
      record: (g, title, html) => {
        drillG = gWorse(drillG, g);
        markDec('d', g);
        save();
        stats();
        drillShow(g, title, html);
      }
    });
  } finally {
    Math.random = RANDOM0;
  }
}
/* Die nächsten Spots vorausrechnen (nur im Programm mit Solver); andere Auswahl = neue Warteschlange */
const ICMP_Q = {q: [], key: '', busy: false},
  ICMP_N = 6,
  icmPKey = () =>
    JSON.stringify([
      ICMS().st,
      ICMS().ph,
      ICMS().pv,
      ICMS().hs,
      ICMS().fn,
      ICMS().hp,
      ICMS().vp,
      SET.solverQ || 'normal',
      SET.solverT || 1,
      SET.skipEq
    ]);
async function icmPrefill() {
  if (kzAn()) return kzFuellen();
  if (!window.ptNative || !SET.solver || !icmOn() || !ICMS().st.some(x => x !== 'pre')) return;
  const Q = ICMP_Q,
    key = icmPKey();
  if (Q.key !== key) {
    Q.q = [];
    Q.key = key;
  }
  if (Q.busy) return;
  Q.busy = true;
  try {
    for (let g = 0; g < 60 && Q.q.length < ICMP_N && icmOn() && SET.solver && Q.key === icmPKey(); g++) {
      const s = ICMS().st.filter(x => x !== 'pre' && !(x === '0' && icmFlopGenug()));
      if (!s.length) break;
      const k = Q.key,
        D = icmDeal(),
        street = +s[rnd(s.length)],
        seed = (RANDOM0() * 2147483647) | 0;
      if (!D) break;
      const r = await icmDrillPost(null, street, D, seed, true);
      if (r === 'prefetch' && ICMD.sc[D.id] && Q.key === k && k === icmPKey()) Q.q.push({street, D, seed});
      await new Promise(z => setTimeout(z, 0));
    }
  } catch (e) {
    icmLogErr(e);
  } finally {
    Q.busy = false;
    if (icmOn() && Q.key !== icmPKey()) setTimeout(icmPrefill, 50);
  }
}
async function icmDrill(my) {
  const sts = ICMS().st,
    sPick = sts[rnd(sts.length)];
  return sPick === 'pre' ? icmDrillPre(my) : icmDrillNextPost(my, sPick);
}
function icmDrillNone(what) {
  Dv.info.textContent = `Für diese Auswahl habe ich keinen passenden Spot gefunden. Wähle mehr Situationen, ${what}, Positionen oder Stacks.`;
  Dv.acts.innerHTML = '';
  Dv.table.innerHTML = '';
  $('#d-pay').innerHTML = '';
}
/* Spot ab dem Flop: vorausgerechneten nehmen oder neu austeilen */
async function icmDrillNextPost(my, sPick) {
  Dv.table.innerHTML = '';
  Dv.info.textContent = 'Nächster Spot wird vorbereitet …';
  Dv.acts.innerHTML = '';
  if (sPick === '0') {
    const r = await icmFlopDrill(my);
    if (r !== 'leer') return r;
  }
  for (let t = 0; t < 80; t++) {
    const Q = ICMP_Q;
    Q.q = Q.q.filter(z => ICMD.sc[z.D.id]); /* eigenes Turnier geändert: Spots an alten Tischen verfallen */
    const i = Q.key === icmPKey() ? Q.q.findIndex(z => String(z.street) === sPick) : -1,
      z = i >= 0 ? Q.q.splice(i, 1)[0] : {street: +sPick, D: icmDeal(), seed: (RANDOM0() * 2147483647) | 0};
    if (!z.D) break;
    const r = await icmDrillPost(my, z.street, z.D, z.seed, false);
    if (my !== drillId) return;
    if (r === 'done') return drillNext(my, `${shortHand(z.D.hands[z.D.h])} am ${drillMeta.pos}, ${STREETS[z.street]}`);
    await new Promise(y => setTimeout(y, 0));
    if (my !== drillId) return;
  }
  icmDrillNone('Streets');
}
/* Spot nach gedämpfter Häufigkeit ziehen, bei „Alle Hände zufällig“ (all) nach der echten */
function icmPickWeighted(c, all) {
  const g = all ? q => q.w : q => Math.sqrt(q.w);
  let z = 0;
  for (const y of c) z += g(y);
  let y = Math.random() * z;
  for (const q of c) {
    y -= g(q);
    if (y <= 0) return q;
  }
  return c[c.length - 1];
}
/* Hand für den Spot (Klasse 0–168, -1 = keine): nur solche, mit denen du bis hierher gekommen wärst; auf Wunsch nur knappe (kleiner Abstand zur zweitbesten Aktion, solange soft);
   all: jede Hand so oft wie beim echten Austeilen, auch klare Folds */
function icmPickHand(X, S, h, close, soft, all) {
  const own =
    S.t === '3bet'
      ? icmEigen(X, S.o, S.a)
      : S.t === '4bet'
        ? X.str['B' + S.key.slice(1)][S.x.acts.indexOf('T')]
        : null;
  const W0 = icmWerte(X, S),
    s = X.str[S.key],
    bb = icmBB(X.tr, h),
    W = new Float64Array(169);
  let sum = 0;
  for (let i = 0; i < 169; i++) {
    let w = _pc169[i] * (own ? own[i] : 1);
    if (!(w > 0)) continue;
    const u = W0.map(v => v[i]).sort((x, y) => y - x),
      mix = Math.max(...s.map(v => v[i]));
    if (close && !all ? (u[0] - u[1]) / bb > 0.45 && mix > 0.95 && soft : false) continue;
    if (!close && !all && s[0][i] > 0.99) w *= 0.25;
    sum += W[i] = w;
  }
  if (!(sum > 0)) return -1;
  let r = Math.random() * sum;
  let idx = -1;
  for (let i = 0; i < 169; i++)
    if (W[i] > 0) {
      idx = i;
      r -= W[i];
      if (r <= 0) break;
    }
  return idx;
}
/* Preflop-Spot wählen: Situation, Entscheidung und Hand. null = nichts gefunden */
function icmPickSpot() {
  const I = ICMS(),
    L = SET.L.d;
  let X = null,
    S = null,
    h = 0,
    idx = 0,
    hand = null;
  const sel = I.hp.length || I.vp.length;
  for (let tr = 0; tr < (sel ? 24 : 10) && !hand; tr++) {
    const id = icmPick(n => icmPairs(I, n, I.t).length);
    if (!id) return null;
    X = icmLoad(id);
    const pairs = icmPairs(I, X.n, I.t),
      fits = y =>
        pairs.some(
          ([a, b]) => a === y.h && (y.t === 'rfi' ? !I.vp.length || y.h === X.n - 2 : b === (y.h === y.o ? y.k : y.o))
        );
    const by = {};
    for (let p = 0; p < X.n; p++)
      if (I.hs.includes(icmRole(X, p)))
        for (const z of icmSpots(X, p, I.t)) {
          const y = Object.assign(z, {h: p});
          if (fits(y)) (by[y.t] = by[y.t] || []).push(y);
        }
    for (let m = 0; m < 12 && !hand; m++) {
      const ts = Object.keys(by);
      if (!ts.length) break;
      const c = by[ts[rnd(ts.length)]];
      S = icmPickWeighted(c, L.all);
      h = S.h;
      idx = icmPickHand(X, S, h, L.close, tr < 8, L.all);
      if (idx < 0) continue;
      hand = pickCombo(
        Array.from({length: 169}, (_, i) => (i === idx ? 1 : 0)),
        new Uint8Array(52)
      );
    }
  }
  return hand && {X, S, h, idx, hand};
}
/* Aktionen vor deiner Entscheidung am Tisch zeigen; gibt den Tisch und den Text zur Lage zurück */
function icmShowSpot({X, S, h, hand}, vil) {
  const {n, d} = X,
    PS = TABLES[n],
    {o, k, a, x} = S,
    st = d.st;
  /* Tisch: Blinds und Ante (1 bb vom Big Blind), dann die Aktionen vor dir */
  const T = atN(n, () => newTable(h, st));
  T.seats[n - 1].stack -= 1;
  T.pot = 2.5;
  T.icm = icmHead(X, h);
  T.rk = st.map((_, p) => X.rank(p));
  const draw = txt => {
    Dv.info.textContent = txt;
    atN(n, () => renderTable(Dv.table, T));
  };
  const put = (p, to) => {
      const z = T.seats[p];
      T.pot += to - z.bet;
      z.stack -= to - z.bet;
      z.bet = to;
      if (p !== h) z.cards = 'back';
    },
    cap = (p, to) => Math.min(to, st[p] - (p === n - 1 ? 1 : 0));
  const foldTo = (p0, p1) => {
      for (let p = p0; p < p1; p++) if (p !== h && p !== vil) T.seats[p].folded = true;
    },
    who = p => (p === h ? 'Du' : PS[p]),
    vb = (p, du, er) => (p === h ? du : er);
  T.seats[h].cards = hand;
  T.icmSit = `<span class="sc pos">Du: ${PS[h]}</span>`;
  draw(`Neue Hand, du bist am ${PS[h]}. Ante 1 bb, vom Big Blind bezahlt.`);
  let desc = h === 0 ? 'Du bist als Erster dran.' : 'Alle vor dir folden.';
  foldTo(0, o);
  if (S.t !== 'rfi') {
    const to = a.jam ? cap(o, 1e9) : a.os;
    put(o, to);
    desc = a.jam
      ? `${who(o)} ${vb(o, 'gehst', 'geht')} mit ${fmt(to)} bb All-in.`
      : a.a === 'L'
        ? `${who(o)} ${vb(o, 'limpst', 'limpt')}.`
        : `${who(o)} ${vb(o, 'raist', 'raist')} auf ${fmt(to)} bb.`;
    if (S.t !== 'open') draw(desc);
    foldTo(o + 1, k);
    if (S.t === '3bet') {
      foldTo(k + 1, n);
      const jam = S.key[0] === 'J',
        t2 = jam ? cap(k, 1e9) : x.tb;
      put(k, t2);
      desc += jam ? ` ${PS[k]} geht mit ${fmt(t2)} bb All-in.` : ` ${PS[k]} 3-bettet auf ${fmt(t2)} bb.`;
    }
    if (S.t === '4bet') {
      foldTo(k + 1, n);
      put(k, x.tb);
      draw(`Du 3-bettest auf ${fmt(x.tb)} bb.`);
      const t3 = cap(o, 1e9);
      put(o, t3);
      desc += ` Du 3-bettest auf ${fmt(x.tb)} bb, ${PS[o]} geht mit ${fmt(t3)} bb All-in.`;
    }
  }
  return {T, desc, draw};
}
/* Mit diesen Händen spielt der Gegner so */
function icmVillRange(X, {o, a, x, t, key}) {
  const {tr, str} = X;
  const open = str['A' + o][1 + tr.opens[o].acts.indexOf(a)];
  if (t === 'open') return open;
  if (key[0] === 'W') return X.vier[key.slice(1)].rj;
  if (t === '3bet') return str['B' + key.slice(1)][x.acts.indexOf(key[0])];
  return icmMul(open, str['T' + key.slice(1)][2]);
}
/* Angaben für die Statistik: Gegner, Limp-Pot, Preisgeld je bb, Situation */
const icmPlus = (X, S, h, r) => ({
  v: S.t === 'rfi' ? '' : TABLES[X.n][h === S.o ? S.k : S.o],
  li: S.t === 'open' && S.a.a === 'L',
  u: +r.dbg.bb.toPrecision(5),
  sc: X.id
});
async function icmDrillPre(my, vor) {
  const spot = vor || icmPickSpot();
  if (!spot) return icmDrillNone('Spots');
  const {X, S, h, idx, hand} = spot,
    {n, d} = X,
    PS = TABLES[n],
    vil = h === S.o ? S.k : S.o,
    st = d.st;
  $('#d-pay').innerHTML = icmPay(X);
  drillMeta = {hand: clsName(idx).replace(/o$/, ''), pos: PS[h], post: false};
  const {T, desc, draw} = icmShowSpot(spot, vil);
  const nd = icmNode(X, S, h, T);
  T.icmSit = nd.sit;
  Dv.fb.className = 'fb';
  Dv.fb.innerHTML = '';
  Dv.chart.innerHTML = '';
  draw(desc);
  const c = await ask(Dv.acts, nd.opts);
  if (my !== drillId) return;
  const {g, q, loss, fr, close, html, dbg} = nd.judge(idx, c);
  {
    const lg = icmLogRec(
      'drill',
      X,
      h,
      st.map((_, p) => (p === h ? hand : null)),
      null
    );
    lg.txt = [desc];
    lg.dec.push(icmLogPre(S, nd, c, {dbg, loss, q}, T, idx));
    lg.add();
    icmLogSave();
  }
  drillG = gWorse(drillG, g);
  markDec('d', g);
  atN(n, () => logPre(S.t, PS[h], idx, c.a, q, fr, close, nd.eff, 'i', loss, SET.L.d.all, icmPlus(X, S, h, {dbg})));
  stAdd('i', 0, g, loss, null);
  save();
  stats();
  Dv.fb.className = 'fb ' + g;
  Dv.fb.innerHTML = html + kzNach();
  const [, titel, text] = html.match(/^<strong>(.*?)<\/strong>([\s\S]*)$/) || [0, QN[q], html];
  setTimeout(() => trBild(g, titel, text + kzNach()), 0);
  Dv.chart.innerHTML = icmSolHTML(nd, idx, PS[h], c) + icmOppHTML(X, S, vil);
  return drillNext(my, `${clsName(idx)} am ${PS[h]}, ${c.label}`);
}
