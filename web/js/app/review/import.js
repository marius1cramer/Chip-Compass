/* ---------- Import ---------- */
function rvImport(texts) {
  let nh = 0;
  for (const tx of texts) {
    for (const H of parseGG(tx)) {
      const T = RV.t[H.tid] || (RV.t[H.tid] = {n: H.tn, d: H.ts, hands: []});
      if (T.hands.some(x => x.id === H.id)) continue;
      T.hands.push(H);
      nh++;
      if (H.ts < T.d) T.d = H.ts;
    }
  }
  for (const k in RV.t) {
    RV.t[k].hands.sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));
  }
  /* Preflop sofort bewerten */
  for (const k in RV.t) for (const H of RV.t[k].hands) rvPreAll(H);
  const ok = rvSave();
  return {nh, ok};
}
function rvPreAll(H) {
  const R = RV.res[H.id] || (RV.res[H.id] = {d: {}, net: null});
  const S = withN(rvPos(H).N, () => rvSim(H));
  R.net = S.net;
  R.pos = POS.length && TABLES[S.Nr][S.hi];
  R.vp = S.pre.some(a => a[1] === H.hero && a[2] !== 'f');
  R.post = H.a.some(a => a[0] >= 1 && a[1] === H.hero);
  withN(S.Nr, () => {
    for (const d of S.decs) {
      if (d.st !== 0 || R.d[d.k]) continue;
      const g = rvGradePre(H, S, d);
      if (!g) continue;
      R.d[d.k] = g.na
        ? {na: g.na, st: 0}
        : {g: g.g, q: g.q, t: g.t, loss: g.loss, st: 0}; /* Text wird beim Anzeigen neu erzeugt (spart Speicher) */
      if (!g.na && !R.logged0) {
        const L = g.log;
        logPre(L.ty, L.pos, L.hc, L.act, L.q, L.fr, L.close, L.e, 'r', L.loss);
        LOG[LOG.length - 1].n = H.pl.length;
      } /* echte Spielerzahl, die Charts beginnen erst bei 6 */
    }
  });
  R.logged0 = true;
  if (R.post) {
    const S2 = withN(S.Nr, () => rvPostCtx(H, S));
    R.pna = S2.na || null;
    R.npost = S2.list.length;
  }
}
/* Analyse ab dem Flop: läuft automatisch im Hintergrund über alle Turniere (ausgewähltes zuerst) */
const rvPending = H => {
  const R = RV.res[H.id];
  return R && R.post && !R.pdone && R.npost > 0;
};
async function rvAnalyzeAll() {
  if (RVS.run || !window.ptNative || !SET.solver) return;
  RVS.run = true;
  RVS.stop = false;
  rvTSum();
  try {
    for (;;) {
      const ks = Object.keys(RV.t).sort(
        (a, b) => (b === RVS.tid) - (a === RVS.tid) || (RV.t[b].d < RV.t[a].d ? -1 : 1)
      );
      const tid = ks.find(k => RV.t[k].hands.some(rvPending));
      if (!tid || RVS.stop) break;
      await rvAnalyzeT(tid);
    }
  } finally {
    RVS.run = false;
  }
  if (Object.keys(RV.t).length) rvProgress(RVS.stop ? 'Analyse angehalten.' : 'Analyse ab dem Flop fertig.');
  rvTours();
  rvList();
}
async function rvAnalyzeT(tid) {
  const T = RV.t[tid],
    todo = T.hands.filter(rvPending),
    nm = T.n.replace(/^DE EXKLUSIV - /, '');
  let i = 0;
  for (const H of todo) {
    if (RVS.stop) break;
    i++;
    rvProgress(`Analyse ab dem Flop: ${nm}, Hand ${i} von ${todo.length} …`);
    const R = RV.res[H.id],
      S = withN(rvPos(H).N, () => rvSim(H)),
      C = withN(S.Nr, () => rvPostCtx(H, S));
    R.pna = C.na || null;
    R.npost = C.list.length;
    for (const c of C.list) {
      if (RVS.stop) break;
      if (R.d[c.k] && !R.d[c.k].na) continue;
      const g = await withNAsync(S.Nr, () => rvGradePost(H, S, c));
      R.d[c.k] = g.na
        ? {na: g.na, st: c.st + 1}
        : Object.assign({g: g.g, q: g.q, t: g.t, loss: g.loss, st: g.st}, g.keep ? {s: g.keep} : {html: g.html});
      if (!g.na) withN(S.Nr, () => logPost({...g.log, n: H.pl.length}));
      rvSave();
      if (RVS.hid === H.id) rvShowHand(H.id, true);
      if (RVS.tid === tid) {
        rvList();
        rvTSum();
      }
    }
    if (!RVS.stop) {
      R.pdone = true;
      rvSave();
    }
  }
}
/* Version 84: Limp- und 3-Wege-Pots werden jetzt auch ab dem Flop bewertet → betroffene Hände neu vormerken */
function rvMigrate() {
  if (RV.v === 2) return;
  let n = 0;
  for (const k in RV.t)
    for (const H of RV.t[k].hands) {
      const R = RV.res[H.id];
      if (!R || !R.post) continue;
      if (R.pna || !R.npost) {
        delete R.pdone;
        R.pna = null;
        try {
          const S = withN(rvPos(H).N, () => rvSim(H)),
            C = withN(S.Nr, () => rvPostCtx(H, S));
          R.pna = C.na || null;
          R.npost = C.list.length;
        } catch (e) {}
        n++;
      }
    }
  RV.v = 2;
  rvSave();
  return n;
}
/* Solver-Anfrage braucht N nur beim Aufbau (synchron); das Warten läuft mit dem normalen N */
async function withNAsync(n, f) {
  const o = N;
  setPlayers(n);
  let p;
  try {
    p = f();
  } finally {
    setPlayers(o);
  }
  return p;
}
