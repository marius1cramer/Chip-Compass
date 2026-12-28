/* ---------- Spots aus deinen Fehlern (Version 166) ----------
   Baut zu den Mustern aus konzepte.js neue Spots und spielt sie im Drill. Ein Fehler ist nur die Vorlage: Sitz, Stack, Gegner und Karten werden
   abgewandelt, dann zählt, was die Lösung zum neuen Spot sagt. Genommen wird er nur, wenn die Lösung eindeutig den gewünschten Zug spielt und der
   verlockende andere Zug wirklich ein Fehler wäre. Läuft als Training: SET.train = {kz: 1, ev, …} (statistik/training.js).
   KZ.q: fertige Spots {art: 'pre'|'ipre'|'post'|'ipost', z: Ziel, k: Merkmale, wie: ähnlichster Fehler, …} */
const KZ = {q: [], akt: null, letzte: [], hand: [], busy: false, lauf: 0, prof: null, pk: ''},
  KZ_VORRAT = 4,
  kzAn = () => !!(SET.train && SET.train.kz);

/* Entscheidungen aus dem Trainer für eine Bewertung, unsichere aussortiert */
function kzRows(ev) {
  const rows = [];
  let weg = 0;
  for (let i = LOG.length - 1; i >= 0 && rows.length < 3000; i--) {
    const r = LOG[i],
      x = r.s === 'h' ? null : stAusLog(r);
    if (!x || x.ev !== ev || x.q == null || !x.gs) continue;
    if (r.eq != null) x.eq = r.eq;
    if (x.q >= 2 && ev === 'chip' && x.st === 0) {
      const p = kzNachpruefen(x, r.a);
      if (p === null) {
        weg++;
        continue;
      }
      if (p < x.q) x.q = p;
    }
    rows.push(x);
  }
  return {rows: rows.reverse(), weg};
}
function kzProfilVon(ev) {
  const pk = [ev, LOG.length, LOG.length && LOG[LOG.length - 1].ts, N].join('|');
  if (KZ.pk !== pk) {
    const {rows, weg} = kzRows(ev);
    KZ.prof = Object.assign(kzProfil(rows), {weg, rows});
    KZ.pk = pk;
  }
  return KZ.prof;
}
/* Sagen Chart und EV-Werte dasselbe? Beide sind getrennte Näherungen; widersprechen sie sich, taugt der Spot weder als Fehler noch zum Üben */
function kzEinig(res, soll) {
  const e = res.evv;
  if (!e) return true;
  const name = {f: ['fold'], c: ['call'], r: ['raise', 'allin']},
    w = k => Math.max(-1e9, ...name[k].map(a => (e[a] == null ? -1e9 : e[a]))),
    best = Math.max(w('f'), w('c'), w('r'));
  return w(soll) < -1e8 || w(soll) >= best - 0.1;
}
/* Gespeicherten Preflop-Fehler mit den heutigen Charts nachrechnen: neue Stufe, null = Lösung widerspricht sich, sonst die alte Stufe */
const KZ_NP = new Map();
function kzNachpruefen(x, a) {
  if (!x.n || x.n < 6 || !TABLES[x.n] || x.e == null || !['rfi', 'open', '3bet', '4bet'].includes(x.t) || (x.t !== 'rfi' && !x.v)) return x.q;
  const id = [x.n, x.t, x.p, x.v, x.e, x.h, a].join('|');
  if (!KZ_NP.has(id)) {
    let q = x.q;
    try {
      q = atN(x.n, () => {
        const h = POS.indexOf(x.p),
          v = x.t === 'rfi' ? -1 : POS.indexOf(x.v),
          S = h >= 0 && preSpot(x.t, h, POS.map(() => x.e), v);
        if (!S) return x.q;
        const i = stIdx(x.h),
          res = gradePre(S.sp, i, a, preSpotExt(S, i));
        return kzEinig(res, kzKlasse(S.sp.r[i], S.sp.c[i])) ? res.q : null;
      });
    } catch (e) {}
    KZ_NP.set(id, q);
  }
  const q = KZ_NP.get(id);
  return q === null ? null : q;
}

/* ---------- Spots bauen ---------- */
const kzWahl = a => a[rnd(a.length)],
  kzStreu = (e, a, b) => Math.round(Math.max(a, Math.min(b, e * Math.exp((Math.random() - 0.5) * 0.6))));
/* Vorlage oder, ohne Fehler dazu, eine beliebige Lage */
function kzPlatz(p, n) {
  const i = p ? TABLES[n].indexOf(p) : -1;
  if (i >= 0) return i;
  const s = p ? kzSitz(p, 9) : null;
  return s == null || s < 0 ? rnd(n) : Math.round(s * (n - 3));
}
const kzRuck = (i, n) => (i >= n - 2 ? (Math.random() < 0.8 ? i : rnd(n)) : Math.max(0, Math.min(n - 1, i + kzWahl([-1, 0, 0, 1]))));
/* Hand aus Gewichten ziehen, -1 = keine */
function kzZieh(W) {
  let s = 0;
  for (const w of W) s += w;
  if (!(s > 0)) return -1;
  let y = Math.random() * s;
  for (let i = 0; i < W.length; i++) if (W[i] > 0 && (y -= W[i]) <= 0) return i;
  return -1;
}
/* Ist der Zug s der Lösung (f, c, r) die gesuchte Seite, und welcher Zug wäre der verlockende Fehler? null = passt nicht */
function kzLockung(id, s) {
  const [t, r] = id.split('|');
  if (t === 'open' || t === 'vr' || t === 'v3' || t === 'pc') return r === '0' ? (s === 'f' ? ['c', 'r'] : null) : s !== 'f' ? ['f'] : null;
  return r === '0' ? (s === 'c' ? ['r'] : null) : s === 'r' ? ['c'] : null;
}
/* Gewicht einer Hand: ähnlich zu den Händen deiner Fehler, aber selten genau derselbe Spot noch einmal */
function kzGewicht(k, E, z) {
  const neu = KZ.hand.includes(k.h) ? 0.15 : 1; /* Abwechslung: nicht dieselbe Starthand alle paar Spots */
  if (!E.length) return {w: neu, wie: null};
  const {nah, wie} = kzNah(k, E),
    gleich = E.some(e => e.x.h === k.h && e.x.p === k.p && e.x.t === k.t && e.x.st === k.st && (e.x.v || '') === (k.v || ''));
  return {w: Math.pow(0.02 + nah, 1.5) * (gleich ? 0.2 : 1) * neu, wie: z.art === 'neu' ? null : wie};
}
/* Angestrebter Verlust des falschen Zugs in bb: anfangs so viel wie bei deinen Fehlern in diesem Muster, mit steigender Sicherheit knapper */
function kzSoll(k) {
  const l = k.E.map(e => e.x.l).filter(y => y != null).sort((a, b) => a - b);
  return (l.length ? Math.max(0.4, l[l.length >> 1]) : 0.7) * (0.5 + Math.min(0.6, k.p));
}
const kzKnapp = (l, soll) => (l == null ? 0.5 : Math.max(0.03, Math.exp(-1.3 * Math.abs(Math.log(Math.max(0.05, l) / soll)))));

function kzPreCash(z, P) {
  const E = P.K[z.von].E,
    x = z.keim,
    ts = KZ_T[kzThema(z.id)].t,
    soll = kzSoll(P.K[z.von]);
  for (let tr = 0; tr < 40; tr++) {
    const t = x && ts.includes(x.t) && Math.random() < 0.75 ? x.t : kzWahl(ts),
      h = x ? kzRuck(kzPlatz(x.p, N), N) : rnd(N),
      v = t === 'rfi' ? -1 : x && x.v ? kzRuck(kzPlatz(x.v, N), N) : rnd(N);
    if (t === 'rfi' ? h > N - 2 : t === '3bet' ? v <= h : v >= h) continue;
    const e = x && x.e ? kzStreu(x.e, t === '4bet' ? 40 : t === '3bet' ? PF : 5, 200) : Math.max(t === '4bet' ? 40 : t === '3bet' ? PF : 5, heroStack(SET.L.d)),
      S = preSpot(t, h, POS.map(() => e), v);
    if (!S) continue;
    const cs = closeSet(S.sp),
      M = {st: 0, t, p: POS[h], v: v >= 0 ? POS[v] : '', n: N, e},
      wie = [],
      W = Array.from({length: 169}, (_, i) => {
        const r = S.sp.r[i],
          c = S.sp.c[i],
          da = S.mask ? S.mask[i] : 1,
          s = kzKlasse(r, c);
        if (da < 0.1 || !kzLockung(z.id, s) || Math.max(r, c, 1 - r - c) < 0.7) return 0;
        const g = kzGewicht({...M, h: clsName(i)}, E, z);
        wie[i] = g.wie;
        return Math.sqrt(_pc169[i]) * da * g.w * (cs[i] ? 1 : 0.2);
      });
    for (let m = 0; m < 8; m++) {
      const i = kzZieh(W);
      if (i < 0) break;
      const s = kzKlasse(S.sp.r[i], S.sp.c[i]),
        ext = preSpotExt(S, i),
        lock = kzLockung(z.id, s),
        U = preSpotOptions(S)
          .opts.map(o => [kzZug(/^raise|allin/.test(o.a) ? 'raise' : o.a), gradeMine(S.sp, i, o.a, ext)]),
        falsch = U.filter(u => lock.includes(u[0]) && u[1].q >= 3),
        ok = U.some(u => u[0] === s && u[1].q === 0) && falsch.length && kzEinig(U[0][1], s),
        l = ok ? Math.min(...falsch.map(u => (u[1].loss == null ? 1 : u[1].loss))) : 0;
      if (ok && Math.random() < kzKnapp(l, soll) + 0.2 * (m > 4)) {
        const hand = pickCombo(Array.from({length: 169}, (_, j) => (j === i ? 1 : 0)), new Uint8Array(52));
        return {art: 'pre', z, S, hand, idx: i, close: !!cs[i], k: {...M, h: clsName(i)}, wie: wie[i]};
      }
      W[i] = 0;
    }
  }
  return null;
}
function kzPreIcm(z, P) {
  const E = P.K[z.von].E,
    x = z.keim,
    ts = KZ_T[kzThema(z.id)].t,
    soll = kzSoll(P.K[z.von]);
  for (let tr = 0; tr < 25; tr++) {
    const t = x && ts.includes(x.t) && Math.random() < 0.75 ? x.t : kzWahl(ts),
      I = {...ICMS(), t: [t], hp: [], vp: []},
      id = icmPick(n => icmPairs(I, n, I.t).length, I);
    if (!id) return null;
    const X = icmLoad(id),
      cand = [];
    for (let p = 0; p < X.n; p++)
      for (const S of icmSpots(X, p, I.t)) {
        if (S.a && S.a.a === 'L') continue;
        const vil = t === 'rfi' ? -1 : p === S.o ? S.k : S.o,
          M = {st: 0, t, p: TABLES[X.n][p], v: vil >= 0 ? TABLES[X.n][vil] : '', n: X.n, e: S.t === 'rfi' ? X.tr.opens[S.o].e1 : S.x.eff};
        cand.push({S: Object.assign(S, {h: p}), M, w: Math.sqrt(S.w) * (x ? 0.02 + kzLageNah(M, x) : 1)});
      }
    const c = cand[kzZieh(cand.map(y => y.w))];
    if (!c) continue;
    const {S, M} = c,
      s = X.str[S.key],
      u0 = X.val[S.key].u,
      /* nur Züge, die die Lösung kennt; ergänzte (icmErweitern) sind Näherungen */
      js = S.acts.map((_, j) => j).filter(j => s[j] && u0[j] && !icmIstZus(X, S.key, S.acts[j])),
      V = js.map(j => u0[j]),
      bb = icmBB(X.tr, S.h),
      acts = js.map(j => S.acts[j]),
      kl = acts.map(a => (a === 'F' ? 'f' : a === 'C' || a === 'L' ? 'c' : 'r')),
      art = q => Float32Array.from({length: 169}, (_, i) => js.reduce((y, j, m) => y + (kl[m] === q ? s[j][i] : 0), 0)),
      cs = closeSet({r: art('r'), c: art('c')}),
      own = t === '3bet' ? icmEigen(X, S.o, S.a) : t === '4bet' ? X.str['B' + S.key.slice(1)][S.x.acts.indexOf('T')] : null,
      wie = [],
      W = Array.from({length: 169}, (_, i) => {
        if (own && own[i] < 0.1) return 0;
        const u = V.map(y => y[i]),
          mx = Math.max(...u),
          b = u.indexOf(mx),
          lock = kzLockung(z.id, kl[b]);
        if (!lock || acts.reduce((y, _, j) => y + (kl[j] === kl[b] ? s[js[j]][i] : 0), 0) < 0.7) return 0;
        const l = Math.min(...u.filter((_, j) => lock.includes(kl[j])).map(y => (mx - y) / bb).filter(y => y > LOSSQ[1]));
        if (!isFinite(l)) return 0;
        const g = kzGewicht({...M, h: clsName(i)}, E, z);
        wie[i] = g.wie;
        return Math.sqrt(_pc169[i]) * (own ? own[i] : 1) * g.w * kzKnapp(l, soll) * (cs[i] ? 1 : 0.2);
      }),
      i = kzZieh(W);
    if (i < 0) continue;
    const hand = pickCombo(Array.from({length: 169}, (_, j) => (j === i ? 1 : 0)), new Uint8Array(52));
    return {art: 'ipre', z, spot: {X, S, h: S.h, idx: i, hand}, k: {...M, h: clsName(i)}, wie: wie[i]};
  }
  return null;
}
/* Ab dem Flop: Spielt die Lösung r eindeutig die gesuchte Seite, und ist der andere Zug ein Fehler? */
function kzPostPasst(id, r, opts, st, pot, cb) {
  const kl = opts.map(o => (o.a === 'fold' ? 'f' : o.a === 'bet' || o.a === 'raise' ? 'r' : 'c')),
    F = {f: 0, c: 0, r: 0},
    schlecht = k => !opts[k].extra && solverQ(r, opts, k, st, pot, cb) >= 3;
  opts.forEach((_, k) => (F[kl[k]] += r.freq[k]));
  const s = Object.keys(F).sort((a, b) => F[b] - F[a])[0];
  if (F[s] < 0.7) return false;
  if (kzThema(id) === 'gr') {
    if (s !== 'r' || opts.some(o => o.a === 'raise')) return false;
    let b = 0;
    r.freq.forEach((f, k) => (b = f > r.freq[b] ? k : b));
    const g = opts[b].amt;
    return id === 'gr|0' ? g <= pot * 0.5 && opts.some((o, k) => o.a === 'bet' && o.amt > g && schlecht(k)) : g > pot * 0.6 && opts.some((o, k) => o.a === 'bet' && o.amt < g && schlecht(k));
  }
  const lock = kzLockung(id, s);
  return !!lock && opts.some((_, k) => lock.includes(kl[k]) && schlecht(k));
}
/* Ab dem Flop in drei Schritten: Lagen austeilen, ohne zu rechnen, und die ähnlichste nehmen; der Solver löst sie einmal für alle Hände;
   daraus die Hand ziehen, die zum Muster passt und deinen Fehlerhänden ähnelt.
   lage() liefert {k: Merkmale, …} oder null, rechne(y) startet die Rechnung und gibt meta {sq, job} zurück */
async function kzPost(z, P, lauf, fertig, lage, rechne) {
  const E = P.K[z.von].E,
    geg = !!KZ_T[kzThema(z.id)].geg,
    /* Jede Rechnung soll einen Spot liefern: Gibt es das Gesuchte dort nicht (zum Beispiel kostet ein ausgelassener Bluff fast nie etwas),
       zählen die andere Seite und deine übrigen Muster aus derselben Lage */
    ziele = [z, ...[z.von, kzAndere(z.von), ...kzListe(P).map(k => k.id)].filter(id => KZ_T[kzThema(id)].post && !!KZ_T[kzThema(id)].geg === geg).map(id => (id === kzAndere(z.von) ? {id, art: 'gegen', von: z.von} : {id, art: P.K[id].E.length ? 'fehler' : 'neu', von: id}))],
    c = fertig;
  for (let k = 0; k < 60 && c.length < 12; k++) {
    if (lauf !== KZ.lauf) return null;
    const y = await lage();
    if (y && y.sq.bet[1] > y.sq.bet[0] === geg) c.push({...y, k: {...y.k, st: y.sq.street + 1, ip: y.sq.heroIP ? 1 : 0, tx: texOf(y.sq.board)}});
    if (k % 10 === 9) await new Promise(r => setTimeout(r, 0));
  }
  for (const y of c) y.w = (0.02 + E.reduce((s, e) => s + e.w * kzLageNah(y.k, e.x), 0)) * (0.7 + 0.6 * Math.random());
  c.sort((a, b) => b.w - a.w);
  for (const y of c.slice(0, 4)) {
    const m = await rechne(y);
    if (!m) continue;
    const {sq, job} = m,
      r = await job.settle().catch(() => null);
    if (lauf !== KZ.lauf) return null;
    if (!r || !r.evA || !(r.expl <= 5) || (sq.bet[1] > sq.bet[0]) !== geg) continue;
    const k0 = {...y.k, st: sq.street + 1, ip: sq.heroIP ? 1 : 0, tx: texOf(sq.board)},
      cb = sq.heroIP && y.agg === 'hero',
      /* lehrreiche Hände in dieser Lage */
      H = job.hands
        .map((h, i) => ({h, x: {freq: r.strat.map(q => q[i]), ev: r.evA.map(q => q[i]), expl: r.expl}}))
        .filter(({h, x}) => !y.tot.includes(h.a) && !y.tot.includes(h.b) && x.ev.every(Number.isFinite) && !spotLangweilig(x, sq.opts, sq.street, sq.pot, cb, true));
    for (const w of ziele) {
      const t = kzThema(w.id),
        E = P.K[w.von].E,
        wie = [],
        W = H.map(({h, x}, i) => {
          if (!kzPostPasst(w.id, x, sq.opts, sq.street, sq.pot, cb)) return 0;
          const g = kzGewicht({...k0, h: clsName(cls([h.a, h.b])), hs: (evalHand([h.a, h.b, ...sq.board]) / M) | 0}, E, w);
          wie[i] = g.wie;
          return h.w * g.w;
        });
      for (let n = 0; n < 40; n++) {
        const i = kzZieh(W);
        if (i < 0) break;
        const hh = [H[i].h.a, H[i].h.b],
          eq = heroEquity(hh, sq.vC, sq.board, 200),
          hs = (evalHand([...hh, ...sq.board]) / M) | 0;
        if (!KZ_SB.includes(t) || KZ_SB[kzStark(eq, hs)] === t) return {...y, z: w, hh, wie: wie[i], k: {...k0, h: clsName(cls(hh)), hs, eq}};
        W[i] = 0;
      }
    }
  }
  return null;
}
const kzStreet = x => (x && x.st && Math.random() < 0.75 ? x.st - 1 : rnd(3));
/* schon gerechnete Flops (flops-rechnen.js, icm/flops.js) kosten keine Rechenzeit: bis zu acht, die der Vorlage ähneln */
async function kzFertige(x, L, merk, ab) {
  if (x && x.st > 1) return [];
  const c = L.map(q => ({q, w: (0.02 + (x ? kzLageNah({...merk(q.m), st: 1}, x) : 1)) * Math.random()})).sort((a, b) => b.w - a.w),
    out = [];
  for (const {q} of c.slice(0, 8)) {
    try {
      const o = await libApi('get', {id: q.id}),
        y = o.gen && o.gen.D && (await ab(q.m, o.gen.D, o.seed));
      if (y) out.push(y);
    } catch (e) {}
  }
  return out;
}
async function kzPostCash(z, P, lauf) {
  const x = z.keim,
    geg = !!KZ_T[kzThema(z.id)].geg,
    merk = D => ({p: POS[D.h], n: N, pt: D.pt, e: D.e}),
    spiel = (y, o) => drillPost(null, y.street, y.D.e, {fest: y.D, seed: y.seed, dry: true, alle: y.alle, linie: y.linie, ...o}),
    um = (y, sq) => ({...y, sq, k: merk(y.D), tot: y.D.vh, agg: potSpot(y.D.pt, y.D.e, y.D.h, y.D.v).agg});
  if (icmFlopKann()) await flopLaden().catch(() => {});
  const da = (await kzFertige(x, FLA.list.filter(q => q.m.n === N && !q.m.pop), m => merk(m), async (m, D, seed) => {
    const y = {art: 'post', street: 0, D, seed, alle: {q: m.q, t: m.t, pop: false}},
      meta = {};
    if ((await spiel(y, {probe: true, meta})) !== 'prefetch') return null;
    return um({...y, linie: meta.linie}, meta.sq);
  })).filter(y => y.sq.bet[1] > y.sq.bet[0] === geg);
  return kzPost(
    z,
    P,
    lauf,
    da,
    async () => {
      const street = kzStreet(x),
        seed = (RANDOM0() * 2147483647) | 0,
        pt = x && ['srp', '3b', '4b'].includes(x.pt) && Math.random() < 0.8 ? x.pt : kzWahl(['srp', 'srp', '3b']),
        sel = {hi: 'any', suit: 'any', struct: 'any'},
        meta = {};
      if (x && x.tx && Math.random() < 0.6) {
        const i = rnd(3);
        sel[['hi', 'suit', 'struct'][i]] = x.tx[i];
      }
      const r = await drillPost(null, street, x && x.e ? kzStreu(x.e, 20, 200) : postStack(SET.L.d), {seed, dry: true, filters: {sel, pf: x && x.p ? kzRuck(kzPlatz(x.p, N), N) : -1, pots: [pt]}, meta, probe: true});
      Math.random = RANDOM0;
      return r === 'prefetch' && meta.sq ? um({art: 'post', street, D: meta.D, seed, linie: meta.linie, alle: {q: SET.solverQ || 'normal', t: SET.solverT || 1, pop: false}}, meta.sq) : null;
    },
    async y => {
      const meta = {},
        r = await spiel(y, {meta});
      Math.random = RANDOM0;
      return r === 'prefetch' && meta.job ? meta : null;
    }
  );
}
async function kzPostIcm(z, P, lauf) {
  const x = z.keim,
    geg = !!KZ_T[kzThema(z.id)].geg,
    probe = async (street, D, seed) => {
      const meta = {};
      if ((await icmDrillPost(null, street, D, seed, true, {alle: true, probe: true, meta})) !== 'prefetch' || !meta.sq) return null;
      const n = icmLoad(D.id).n;
      return {art: 'ipost', street, D, seed, linie: meta.linie || [], sq: meta.sq, k: {p: TABLES[n][D.h], n, pt: D.pt, e: D.eff}, tot: D.hands[D.v], agg: D.agg};
    };
  if (icmFlopKann()) await icmFlopLaden().catch(() => {});
  const da = (await kzFertige(x, ICMF.list.filter(icmFlopGueltig), m => ({p: m.hp, n: ICMD.sc[m.sc].st.length, pt: m.pot === '3bet' ? '3b' : 'srp', e: m.eff}), (m, D, seed) => (ICMD.sc[D.id] ? probe(0, D, seed) : null))).filter(y => y.sq.bet[1] > y.sq.bet[0] === geg);
  return kzPost(
    z,
    P,
    lauf,
    da,
    async () => {
      const D = icmDeal({...ICMS(), hp: x && x.p && Math.random() < 0.7 ? [x.p] : [], vp: []});
      return D && probe(kzStreet(x), D, (RANDOM0() * 2147483647) | 0);
    },
    async y => {
      const meta = {};
      return (await icmDrillPost(null, y.street, y.D, y.seed, true, {alle: true, linie: y.linie, meta})) === 'prefetch' && meta.job ? meta : null;
    }
  );
}

/* ---------- Vorrat ---------- */
const kzSolver = () => !!window.ptNative && !!SET.solver,
  kzDarf = nurPre => id => {
    const t = KZ_T[kzThema(id)];
    return t.post ? !nurPre && kzSolver() : true;
  };
async function kzBau(nurPre, lauf) {
  const ev = SET.train.ev,
    P = kzProfilVon(ev),
    z = kzZiel(P, kzDarf(nurPre), KZ.letzte);
  if (!z) return null;
  const post = KZ_T[kzThema(z.id)].post,
    y = post ? await (ev === 'icm' ? kzPostIcm : kzPostCash)(z, P, lauf) : (ev === 'icm' ? kzPreIcm : kzPreCash)(z, P);
  if (y) {
    KZ.letzte = [...KZ.letzte, kzThema(y.z.id)].slice(-4);
    KZ.hand = [...KZ.hand, y.k.h].slice(-10);
  }
  return y;
}
async function kzFuellen() {
  if (KZ.busy || !kzAn()) return;
  KZ.busy = true;
  const lauf = KZ.lauf;
  try {
    for (let g = 0; g < 30 && KZ.q.length < KZ_VORRAT && lauf === KZ.lauf && kzAn(); g++) {
      const y = await kzBau(false, lauf);
      if (y && lauf === KZ.lauf && kzAn()) KZ.q.push(y);
      await new Promise(r => setTimeout(r, 0));
    }
  } catch (e) {
    console.error(e);
  } finally {
    Math.random = RANDOM0;
    KZ.busy = false;
    if (lauf !== KZ.lauf && kzAn()) setTimeout(kzFuellen, 50);
  }
}
function kzLeeren() {
  KZ.lauf++;
  KZ.q = [];
  KZ.akt = null;
  KZ.letzte = [];
  KZ.hand = [];
}
/* Nächster Spot: aus dem Vorrat; ist er leer, sofort einer vor dem Flop, solange der Solver noch rechnet */
async function kzDrill(my) {
  Dv.table.innerHTML = Dv.acts.innerHTML = Dv.chart.innerHTML = '';
  Dv.fb.className = 'fb';
  Dv.fb.innerHTML = '';
  $('#d-pay').innerHTML = '';
  Dv.info.textContent = 'Ein neuer Spot zu deinen Fehlern wird gebaut …';
  KZ.akt = null;
  const lauf = KZ.lauf;
  await new Promise(r => setTimeout(r, 0));
  let y = KZ.q.shift() || null;
  for (let t = 0; t < 5 && !y && my === drillId && lauf === KZ.lauf; t++) y = await kzBau(true, lauf);
  if (my !== drillId || lauf !== KZ.lauf) {
    if (y && lauf === KZ.lauf) KZ.q.unshift(y);
    return;
  }
  setTimeout(kzFuellen, 100);
  if (!y) {
    Dv.info.textContent = 'Zu deinen Fehlern habe ich gerade keinen passenden Spot gefunden. Beende das Training und spiel ein paar normale Spots, dann hat es mehr Grundlage.';
    return;
  }
  KZ.akt = y;
  if (y.art === 'pre') return drillPre(my, 0, y);
  if (y.art === 'ipre') return icmDrillPre(my, y.spot);
  if (y.art === 'post') {
    const r = await drillPost(my, y.street, y.D.e, {fest: {...y.D, hh: y.hh}, seed: y.seed, alle: y.alle, linie: y.linie});
    if (my === drillId && (r === 'skip' || r === 'abort')) return newDrill();
    return;
  }
  const D = y.D,
    /* hatte ein gefoldeter Spieler eine der Karten, bekommt er deine alten */
    alt = D.hands[D.h],
    hands = D.hands.map((h, p) => (p === D.h ? y.hh : p !== D.v && h.some(c => y.hh.includes(c)) ? h.map(c => (y.hh.includes(c) ? (y.hh.includes(alt[0]) ? alt[1] : alt[0]) : c)) : h)),
    r = await icmDrillPost(my, y.street, {...D, hands}, y.seed, false, {alle: true, linie: y.linie});
  if (my !== drillId) return;
  if (r === 'done') return drillNext(my, `${shortHand(y.hh)} am ${drillMeta.pos}, ${STREETS[y.street]}`);
  return newDrill();
}

/* ---------- Texte ---------- */
/* „AQs am UTG+2 gegen 4-Bet“ */
const kzWo = x => `${x.h || 'Hand'}${x.p ? ` am ${x.p}` : ''}${x.st ? `, ${ST_STR[x.st]}${x.pt && x.pt !== 'srp' ? ` im ${ST_POT[x.pt] || x.pt}` : ''}` : x.t === 'rfi' ? ' beim Eröffnen' : ` ${ST_T[x.t] || ''}`}`;
/* unter der Bewertung: worum es ging und warum dieser Spot kam */
function kzNach() {
  const y = kzAn() && KZ.akt;
  if (!y) return '';
  const {z, wie} = y,
    warum = z.art === 'gegen' ? `Gegenprobe: Dein Muster ist „${KZ_M[z.von][0]}“. Hier ist der andere Zug richtig, damit du den Unterschied siehst.` : z.art === 'neu' ? 'Zum Einschätzen: Zu diesem Thema gibt es noch wenig Entscheidungen von dir.' : `Dein Muster: ${KZ_M[z.von][0]}.`;
  return `<div class="kznach"><b>${KZ_T[kzThema(z.id)].frage}</b><p>${KZ_M[z.id][1]}</p><p class="lbl">${warum}${wie && z.art === 'fehler' ? ` Neu gebaut, ähnlich wie dein Fehler mit ${kzWo(wie.x)}.` : ''}</p></div>`;
}
/* Karte im Bereich „Leaks“ der Statistik */
function kzKarte(ev) {
  const P = kzProfilVon(ev),
    L = kzListe(P),
    zeile = k => {
      const K = kzKarten(k.E).slice(0, 3);
      return `<li><div class="kzt"><b>${KZ_M[k.id][0]}</b><small>${stN(k.nf, 'Fehler', 'Fehler')} in ${stN(k.n, 'Entscheidung', 'Entscheidungen')}${k.nf > k.ohne ? `, ${stGeldK(k.summe, ev)} verloren` : ''}</small></div>${K.length ? `<p class="lbl">Karten: ${K.map(g => `${g.name} (${g.h.slice(0, 4).join(', ')}${g.h.length > 4 ? ' …' : ''})`).join(' · ')}</p>` : ''}</li>`;
    };
  const los = `<div class="stfuss"><button class="haupt" data-kz="${ev}">Neue Spots dazu üben</button>${trLetztes(ev) ? `<button class="chip" data-kzaus="${ev}">Letzte Auswertung</button>` : ''}</div>`,
    weg = P.weg ? `<p class="lbl">${P.weg === 1 ? 'Ein gespeicherter Fehler zählt' : `${P.weg} gespeicherte Fehler zählen`} hier nicht mit, weil sich Chart und EV-Werte in diesen Spots widersprechen.</p>` : '';
  if (!L.length) return stKarte('Muster in deinen Fehlern', `<p class="stsatz">Noch keine Fehler, aus denen sich ein Muster ablesen lässt. Du kannst trotzdem starten, dann kommt jedes Thema dran.</p>${weg}${los}`, 'wide');
  return stKarte(
    'Muster in deinen Fehlern',
    `<ol class="kzl">${L.slice(0, 5).map(zeile).join('')}</ol>${weg}${los}`,
    'wide',
    `${P.nf < 10 ? 'Das ist noch eine kleine Grundlage und wird mit jedem Spot genauer. ' : ''}Die Übung baut neue Spots mit ähnlichen Karten und Lagen, dazu Gegenproben, in denen der andere Zug richtig ist.`
  );
}
