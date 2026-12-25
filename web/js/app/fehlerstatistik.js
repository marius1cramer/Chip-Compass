/* ---------- Fehlerstatistik ---------- */
const ER0 = () => ({hp: {}});
let ER = ER0();
try {
  const e = JSON.parse(localStorage.getItem('pokertrainer-err'));
  if (e && e.hp) ER = {hp: e.hp};
} catch (e) {}
const saveER = () => {
  try {
    localStorage.setItem('pokertrainer-err', JSON.stringify(ER));
  } catch (e) {}
};
/* Eine zu Ende gespielte Hand zählen (Spielen und Drill „zu Ende spielen“): Hände, Bilanz, bb/100, Ergebnis je Position, Datenbank */
/* fertige Hand in den Verlauf (s:'h'): Grundlage für Hände, Bilanz und bb/100 in der Statistik, gefiltert nach Quelle */
function logHandRow(m, pos, stack, net, x) {
  pushLog(Object.assign({s: 'h', m, p: pos, n: N, k: grp(stack || 0), net: Math.round(net * 100) / 100}, x || {}));
}
function countHand(pos, hn, stack, net, mode, x) {
  if ((mode || 's') !== 'd') hbOf('p').h++;
  ST.ph++;
  ST.pbb += net;
  save();
  stats();
  logHand(pos, net);
  logHandRow(mode || 's', pos, stack, net, x);
  if (window.ptLog) ptLog('hand', {position: pos, hand: hn, players: N, stack, net_bb: net});
}
function logHand(pos, net) {
  const a = ER.hp[pos] || (ER.hp[pos] = [0, 0]);
  a[0]++;
  a[1] += net;
  saveER();
}
/* jede Entscheidung als kleiner Datensatz, daraus wird die Statistik frei ausgewertet */
const QN = ['Bester Zug', 'Guter Zug', 'Ungenauigkeit', 'Fehler', 'Patzer'],
  QC = ['var(--q0)', 'var(--q1)', 'var(--q2)', 'var(--q3)', 'var(--q4)'],
  QW = [100, 90, 60, 25, 0];
const DIRS = ['tight', 'loose', 'passiv', 'aggro'],
  LOGMAX = 8000;
let LOG = [],
  logTimer = 0;
try {
  const l = JSON.parse(localStorage.getItem('pokertrainer-log'));
  if (Array.isArray(l)) LOG = l;
} catch (e) {}
/* bb pro 100 Hände: Hände und Verluste immer aus demselben Zeitraum (ST.hb[m] = {h Hände/Spots, n/l Entscheidungen/Verlust je Street}).
   Beim ersten Start ab Version 100 werden Spielen und Freies Spiel aus dem Verlauf übernommen, der Drill beginnt bei 0. */
function hbNew(m) {
  ST.hb = ST.hb || {};
  return (ST.hb[m] = {h: 0, n: [0, 0, 0, 0], l: [0, 0, 0, 0]});
}
function hbOf(m) {
  const b = ST.hb && ST.hb[m];
  return b && Array.isArray(b.l) && Array.isArray(b.n) ? b : hbNew(m);
}
if (!ST.hb) {
  ST.hb = {};
  hbNew('d');
  for (const m of ['p', 'f']) {
    const b = hbNew(m),
      lm = m === 'p' ? 's' : 'f';
    let on = false;
    for (const r of LOG) {
      if (!r || r.m !== lm) continue;
      if (r.s === 'h') {
        if (on) b.h++;
        on = true;
        continue;
      }
      if (!on || r.l == null || !isFinite(r.l)) continue;
      const st = r.s === 'p' ? 0 : +r.s + 1;
      if (st >= 0 && st < 4) {
        b.n[st]++;
        b.l[st] += r.l;
      }
    }
  }
  save();
}
/* v131: Postflop-Züge aus älteren Versionen haben keine Spielerzahl. Sie bekommen die des zeitlich nächsten Eintrags derselben Quelle
   (Preflop-Zug oder fertige Hand, höchstens 10 Minuten entfernt); sonst bleiben sie ohne Zuordnung. */
function logFillN(L) {
  const last = {},
    gap = 6e5;
  let c = 0;
  const near = L.map(r => {
    const p = last[r.m];
    if (r.n && !r.nz) last[r.m] = r;
    return p;
  });
  for (const k in last) delete last[k];
  for (let i = L.length - 1; i >= 0; i--) {
    const r = L[i];
    if (r.n) {
      if (!r.nz) last[r.m] = r;
      continue;
    }
    if (typeof r.s !== 'number' || !r.ts) continue;
    let b = null,
      d = gap + 1;
    for (const x of [near[i], last[r.m]])
      if (x && x.ts && Math.abs(x.ts - r.ts) < d) {
        b = x;
        d = Math.abs(x.ts - r.ts);
      }
    if (b) {
      r.n = b.n;
      r.nz = 1;
      c++;
    }
  }
  return c;
}
if (logFillN(LOG)) setTimeout(() => saveLOG(true), 0);
function saveLOG(now) {
  clearTimeout(logTimer);
  const w = () => {
    try {
      localStorage.setItem('pokertrainer-log', JSON.stringify(LOG));
    } catch (e) {}
  };
  if (now) w();
  else logTimer = setTimeout(w, 800);
}
addEventListener('pagehide', () => saveLOG(true));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) saveLOG(true);
});
const grp = e => (e < 20 ? 0 : e < 50 ? 1 : 2);
function texOf(board) {
  const f = board.slice(0, 3),
    r = f.map(c => c >> 2).sort((x, y) => y - x),
    su = new Set(f.map(c => c & 3)).size,
    [a, b, c] = r;
  const paired = a === b || b === c,
    conn = !paired && (a - c <= 4 || (a === 12 && b <= 3));
  return [
    a === 12 ? 'a' : a >= 9 ? 'k' : 'low',
    su === 3 ? 'rain' : su === 2 ? 'two' : 'mono',
    paired ? 'pair' : conn ? 'conn' : 'dry'
  ];
}
const actBucket = (o, pot) =>
  o.a === 'bet'
    ? o.amt / pot <= 0.5
      ? 'Bet bis ½ Pot'
      : o.amt / pot <= 1.01
        ? 'Bet über ½ Pot'
        : 'Overbet über Pot'
    : o.a === 'raise'
      ? 'Raise'
      : o.a === 'check'
        ? 'Check'
        : o.a === 'call'
          ? 'Call'
          : 'Fold';
function pushLog(r) {
  if (r.ts === undefined) r.ts = Date.now();
  LOG.push(r);
  if (LOG.length > LOGMAX) LOG.splice(0, LOG.length - LOGMAX);
  saveLOG();
}
function logPre(type, pos, idx, act, q, fr, close, stack, mode, loss) {
  const best = fr.raise >= fr.call && fr.raise >= fr.fold ? 'raise' : fr.call >= fr.fold ? 'call' : 'fold';
  const am = act === 'limp' ? 'call' : act === 'allin' || act === 'raise3' ? 'raise' : act;
  const d =
    am === best && act === am
      ? -1
      : DIRS.indexOf(am === 'fold' ? 'tight' : best === 'fold' ? 'loose' : am === 'call' ? 'passiv' : 'aggro');
  pushLog(
    Object.assign(
      {
        s: 'p',
        t: type,
        p: pos,
        k: grp(stack === undefined ? SET.stack : stack),
        c: close ? 1 : 0,
        n: N,
        m: mode,
        q,
        d,
        h: clsName(idx),
        a: act,
        b: best
      },
      loss != null ? {l: Math.round(loss * 100) / 100} : {}
    )
  );
  if (window.ptLog)
    ptLog('decision', {
      street: 'preflop',
      kind: type,
      position: pos,
      hand: clsName(idx),
      action: act,
      grade: QN[q],
      ev_loss_bb: loss != null ? Math.round(loss * 100) / 100 : null
    });
}
function logPost(r) {
  if (!r.n) r.n = N;
  if (r.l !== undefined) r.l = Math.round(r.l * 100) / 100;
  else delete r.l;
  if (r.lp !== undefined) r.lp = Math.round(r.lp * 10000) / 10000;
  else delete r.lp;
  pushLog(r);
  if (window.ptLog)
    ptLog('decision', {street: ['flop', 'turn', 'river'][r.s], kind: r.kd, action: r.a, grade: QN[r.q]});
}
const TYPE_L = {
  rfi: 'Open-Raise',
  open: 'Gegen Open',
  '3bet': 'Gegen 3-Bet',
  '4bet': 'Gegen 4-Bet',
  fz: 'Freizeit-Tisch'
};
const RAISE_L = {rfi: 'Raise', open: '3-Bet', '3bet': '4-Bet', '4bet': 'All-in', fz: 'Raise'};
const DIR_L = {
  tight: 'Zu tight gefoldet',
  loose: 'Zu loose gespielt',
  passiv: 'Call statt Raise',
  aggro: 'Raise statt Call'
};
const POS_ALL = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
