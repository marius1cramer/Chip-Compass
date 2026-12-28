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
  pushLog(Object.assign({s: 'h', m, p: pos, n: N, k: grp(stack || 0), e: r1(stack || 0), i: HAND.i, net: Math.round(net * 100) / 100}, x || {}));
}
function countHand(pos, hn, stack, net, mode, x) {
  if ((mode || 's') !== 'd') hbOf('p').h++;
  ST.ph++;
  ST.pbb += net;
  save();
  stats();
  logHand(pos, net);
  logHandRow(mode || 's', pos, stack, net, Object.assign({h: hn}, x));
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
/* Version 147: Nichts wird mehr gelöscht. Sind es über LOGMAX Einträge, wandern die ältesten als Block nach „pokertrainer-log-a1“, „-a2“ …
   LOG enthält immer alles; LARC.n Einträge am Anfang stehen in den Blöcken. Am PC liegen die Blöcke nur in der Datenbank (pc-start.js). */
const LARC = {n: 0, k: 0, key: k => 'pokertrainer-log-a' + k},
  archGet = k => (window.ptArchiv ? window.ptArchiv[LARC.key(k)] : localStorage.getItem(LARC.key(k)));
try {
  for (let k = 1; ; k++) {
    const t = archGet(k);
    if (!t) break;
    LARC.k = k;
    const a = JSON.parse(t);
    if (Array.isArray(a)) for (const r of a) LOG.push(r);
  }
} catch (e) {}
LARC.n = LOG.length;
try {
  let l = JSON.parse(localStorage.getItem('pokertrainer-log'));
  if (Array.isArray(l)) {
    /* Abbruch zwischen „Block geschrieben“ und „Rest gekürzt“: der letzte Block steht dann doppelt da */
    const z = LARC.k ? JSON.parse(archGet(LARC.k)) : [];
    if (z.length && l.length >= z.length && JSON.stringify(l[0]) === JSON.stringify(z[0])) l = l.slice(z.length);
    for (const r of l) LOG.push(r);
  }
} catch (e) {}
function logArchiv() {
  if (LARC.n > LOG.length) LARC.n = 0;
  while (LOG.length - LARC.n > LOGMAX) {
    const teil = LOG.slice(LARC.n, LARC.n + LOGMAX / 2);
    try {
      localStorage.setItem(LARC.key(LARC.k + 1), JSON.stringify(teil));
    } catch (e) {
      /* Speicher im Browser voll (nur ohne PC-Programm möglich): dann fallen wie früher die ältesten weg */
      LOG.splice(LARC.n, teil.length);
      continue;
    }
    LARC.k++;
    LARC.n += teil.length;
  }
}
function logLeeren() {
  for (let k = 1; k <= LARC.k; k++)
    try {
      localStorage.setItem(LARC.key(k), '[]');
    } catch (e) {}
  hvLeeren();
  LARC.n = 0;
  LOG = [];
  saveLOG(true);
}
/* Eine Kennung je Hand (i) verbindet Preflop, Flop, Turn, River und Ergebnis derselben Hand */
let HAND = {i: ''},
  handZ = 0;
const neueHand = () => (HAND = {i: Date.now().toString(36) + (handZ++ % 1296).toString(36)});
const r1 = x => Math.round(x * 10) / 10;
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
      localStorage.setItem('pokertrainer-log', JSON.stringify(LARC.n ? LOG.slice(LARC.n) : LOG));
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
const r2 = x => Math.round(x * 100) / 100;
/* Zusatz für Entscheidungen ab dem Flop (Version 147): Hand, Position, Stack, Lösung [Bet/Raise, Call/Check] und Herkunft */
const postPlus = (hero, pos, eff, opts, res, x) =>
  Object.assign(
    {h: clsName(cls(hero)), p: pos, e: r1(eff), i: HAND.i},
    res && res.freq
      ? {
          g: ['bet raise allin', 'check call'].map(k =>
            r2(opts.reduce((s, o, j) => s + (k.includes(o.a) ? (res.freqG || res.freq)[j] : 0), 0))
          ),
          gs: res.pop ? 'X' : 'B'
        }
      : {},
    x || {}
  );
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
  if (r.s !== 'h') hvBewertung(r);
  logArchiv();
  const tr = typeof trainLaeuft === 'function' && trainLaeuft(r);
  if (tr) r.tr = tr;
  saveLOG();
}
/* zuf: Hand wurde ohne Auswahl ausgeteilt (z:1), nur solche Hände zeigen echte Tendenzen wie VPIP.
   Ab Version 147 zusätzlich: e effektiver Stack genau, i Hand, g [Raise-, Call-Anteil der Lösung], gs Herkunft der Lösung
   (B berechnet, N Näherung, X Exploit gegen die Population); x: v Gegner, li gegen einen Limp, u Preisgeld in Buy-ins je bb, sc Turnier-Situation, pop */
function logPre(type, pos, idx, act, q, fr, close, stack, mode, loss, zuf, x) {
  const e0 = stack === undefined ? SET.stack : stack,
    icm = mode === 't' || mode === 'i',
    plus = {e: r1(e0), i: HAND.i, g: [r2(fr.raise), r2(fr.call)], gs: x && x.pop ? 'X' : icm || e0 < PF ? 'B' : 'N'};
  if (x) {
    if (x.v) plus.v = x.v;
    if (x.li) plus.li = 1;
    if (x.u) plus.u = x.u;
    if (x.sc) plus.sc = x.sc;
  }
  const best = fr.raise >= fr.call && fr.raise >= fr.fold ? 'raise' : fr.call >= fr.fold ? 'call' : 'fold';
  const am = act === 'limp' ? 'call' : act === 'allin' || act === 'raise3' || act === 'raise2' || act === 'raise5' ? 'raise' : act;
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
      loss != null ? {l: Math.round(loss * 100) / 100} : {},
      zuf ? {z: 1} : {},
      plus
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
/* Spielergruppe für die Tabelle „Je Street“ in Spielen und Drill */
const szOf = n => (!n ? '' : n >= 9 ? '9' : n >= 6 ? '8' : n >= 3 ? '5' : '2');
