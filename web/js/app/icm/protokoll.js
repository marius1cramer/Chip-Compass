/* ---------- Prüfprotokoll (Version 129): jede Turnierhand mit allen Werten, zum Nachrechnen mit werkzeuge/icm/protokoll_pruefen.js ----------
   Liegt nur im Browser-Speicher (nicht in der Datenbank), höchstens 300 Hände oder 1,8 Mio. Zeichen, die ältesten fallen weg. */
const ICMLOG = {K: 'chip-compass-icmlog', L: []};
try {
  const l = JSON.parse(localStorage.getItem(ICMLOG.K));
  if (Array.isArray(l)) ICMLOG.L = l;
} catch (e) {}
const icmR4 = x =>
  x == null ? x : Array.isArray(x) ? x.map(icmR4) : typeof x === 'number' ? Math.round(x * 1e4) / 1e4 : x;
function icmLogSave() {
  const A = ICMLOG;
  if (A.L.length > 300) A.L.splice(0, A.L.length - 300);
  for (;;) {
    const j = JSON.stringify(A.L);
    if (j.length > 1.8e6 && A.L.length > 1) {
      A.L.splice(0, Math.ceil(A.L.length / 5));
      continue;
    }
    try {
      localStorage.setItem(A.K, j);
    } catch (e) {
      if (A.L.length > 1) {
        A.L.splice(0, Math.ceil(A.L.length / 3));
        continue;
      }
    }
    break;
  }
  document.querySelectorAll('[data-icmlogn]').forEach(z => {
    z.textContent = A.L.length === 1 ? '1 Hand' : A.L.length + ' Hände';
  });
}
/* neuer Eintrag; er kommt erst mit add() in die Liste (automatisch gespielte Hände ohne Flop nicht) */
function icmLogRec(m, X, h, hands, rest) {
  const d = X.d,
    r = {
      t: new Date().toISOString(),
      m,
      sc: X.id,
      pk: d.pk,
      ph: d.ph,
      left: d.left,
      h,
      pos: TABLES[X.n][h],
      st: d.st,
      rk: d.st.map((_, p) => X.rank(p)),
      avg: icmR4(X.avg),
      paid: X.pay.length,
      v0: icmR4(X.tr.V0[h]),
      hands,
      hand: hands[h].map(cardTxt).join(' '),
      rest,
      dec: []
    };
  r.add = () => {
    if (!ICMLOG.L.includes(r)) ICMLOG.L.push(r);
  };
  Object.defineProperty(r, 'add', {enumerable: false});
  return r;
}
const icmLogPre = (S, nd, c, r, T, idx) => ({
  s: 'Preflop',
  key: S.key,
  acts: S.acts,
  cls: idx,
  opts: nd.opts.map(z => z.q),
  ch: c.q,
  pot: icmR4(T.pot),
  eff: icmR4(nd.eff),
  f: icmR4(r.dbg.f),
  ev: icmR4(r.dbg.ev),
  bb: Math.round(r.dbg.bb * 1e6) / 1e6,
  loss: icmR4(r.loss),
  q: r.q
});
function icmLogErr(e) {
  if (!icmOn() && !icmPOn()) return;
  ICMLOG.L.push({
    t: new Date().toISOString(),
    err: String((e && e.message) || e).slice(0, 300),
    stack: String((e && e.stack) || '').slice(0, 900)
  });
  icmLogSave();
}
window.addEventListener('error', e => icmLogErr(e.error || e.message));
window.addEventListener('unhandledrejection', e => icmLogErr(e.reason));
function icmLogFile() {
  const v = window.ptVersion || '',
    o = {
      app: 'Chip Compass ICM-Prüfprotokoll',
      version: v,
      erstellt: new Date().toISOString(),
      einst: {
        skipEq: SET.skipEq,
        solver: !!SET.solver,
        solverQ: SET.solverQ,
        icm: SET.icm,
        flop: !!SET.L.s.flop,
        close: [SET.L.d.close, SET.L.s.close]
      },
      fenster: [innerWidth, innerHeight],
      anzahl: ICMLOG.L.length
    };
  const txt =
      JSON.stringify(o).slice(0, -1) + ',"haende":[\n' + ICMLOG.L.map(x => JSON.stringify(x)).join(',\n') + '\n]}',
    n = new Date(),
    z = x => String(x).padStart(2, '0');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([txt], {type: 'application/json'}));
  a.download = `icm-pruefprotokoll-${n.getFullYear()}-${z(n.getMonth() + 1)}-${z(n.getDate())}-${z(n.getHours())}${z(n.getMinutes())}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
