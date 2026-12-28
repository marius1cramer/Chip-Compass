/* ---------- Statistik: Datenmodell (Version 147) ----------
   Ohne Oberfläche, damit Node-Tests damit rechnen können (tests/node/statistik.js).
   Aus dem Verlauf LOG (Trainer) und den importierten Händen RV (Review) werden einheitliche Datensätze:
   Entscheidung {o,ev,unk,f,n,e,sg,ts,i,st,t,p,v,h,a,ag,q,l,u,gs,g,z,m,...} und Hand {o,ev,...,h,p,net,sf,sd}.
     o   Ursprung: 't' Trainer, 'i' Import
     ev  Bewertung: 'chip' oder 'icm'; unk = Turnierhand ohne bekannte Auszahlung („ICM unbekannt“, nie gegen GTO gewertet)
     f   Format: 'cash' oder 'mtt'
     n   Spieler am Tisch (0 = nicht zugeordnet), e effektiver Stack in bb (null = nur grob bekannt)
     sg  mögliche Stack-Gruppen (ältere Einträge kennen nur „unter 20“, „20 bis 50“, „ab 50“)
     st  0 Preflop, 1 Flop, 2 Turn, 3 River; t Situation preflop
     l   EV-Verlust in bb, u Buy-ins je bb (nur ICM): Preisgeld-Verlust = l·u
     gs  Vergleich: 'B' berechnet, 'N' Näherung, 'I' importiert, '' keiner; g Lösung [Raise/Bet-, Call/Check-Anteil] für genau diese Entscheidung */
const ST_SG = ['unter 10', '10–20', '20–50', '50–100', 'über 100'],
  ST_NG = {2: 'Heads-Up', 5: '3–5', 6: '6-max', 9: 'Full Ring', x: 'nicht zugeordnet'},
  ST_T = {rfi: 'Open', open: 'gegen Raise', '3bet': 'gegen 3-Bet', '4bet': 'gegen 4-Bet', limp: 'gegen Limp', kalt: 'gegen Raise und 3-Bet', fz: 'Freizeit-Tisch'},
  ST_STR = ['Preflop', 'Flop', 'Turn', 'River'],
  ST_POT = {srp: 'einfach geraist', '3b': '3-Bet-Pot', '4b': '4-Bet-Pot', limp: 'Limp-Pot', mw: 'mehr als 2 Spieler', fz: 'Freizeit-Tisch'},
  ST_GS = {B: 'Berechnet', N: 'Näherung', I: 'Importiert'},
  ST_AK = {raise: 'Raise', allin: 'All-in', call: 'Call', limp: 'Limp', check: 'Check', fold: 'Fold', bet: 'Bet'},
  PFMAX = 15;
const stNG = n => (!n ? 'x' : n === 2 ? '2' : n <= 5 ? '5' : n === 6 ? '6' : '9'),
  stSG = e => (e < 10 ? 0 : e < 20 ? 1 : e < 50 ? 2 : e <= 100 ? 3 : 4),
  ST_ALT = [[0, 1], [2], [3, 4]],
  ST_AGG = a => a === 'raise' || a === 'allin' || a === 'bet';
/* gelten für Trainer-Quellen: s Spielen, d Drill, f Freizeit = Cash/Chip-EV; t ICM, i Drill ICM = Turnier/ICM */
const ST_M = {s: 'Spielen', d: 'Drill', f: 'Freizeit-Tisch', t: 'ICM spielen', i: 'Drill ICM'};

function stKopf(r) {
  const icm = r.m === 't' || r.m === 'i',
    e = r.e != null ? r.e : null;
  return {
    o: 't',
    ev: icm ? 'icm' : 'chip',
    unk: false,
    f: icm ? 'mtt' : 'cash',
    /* nz: Spielerzahl wurde früher nur aus dem zeitlich nächsten Eintrag vermutet, das zählt nicht als Zuordnung */
    n: r.n && !r.nz ? r.n : 0,
    e,
    sg: e != null ? [stSG(e)] : ST_ALT[r.k] || [0, 1, 2, 3, 4],
    ts: r.ts || 0,
    i: r.i || '',
    m: r.m,
    h: r.h || '',
    p: r.p || '',
    sc: r.sc
  };
}
/* Aktion ab dem Flop aus dem Verlaufstext („Bet bis ½ Pot“) */
const stAkt = a => (/^(Bet|Overbet)/.test(a) ? 'bet' : a ? a.toLowerCase() : '');
/* ein Eintrag aus dem Verlauf; null = keiner */
function stAusLog(r) {
  if (!r || !ST_M[r.m]) return null;
  if (r.s === 'h') return Object.assign(stKopf(r), {hand: 1, net: +r.net || 0, sf: r.sf, sd: r.sd, vp: r.vp, pr: r.pr});
  if (r.q == null || (r.s !== 'p' && typeof r.s !== 'number')) return null;
  const x = stKopf(r),
    pre = r.s === 'p';
  x.st = pre ? 0 : r.s + 1;
  x.q = r.q;
  x.l = r.l != null && isFinite(r.l) ? r.l : null;
  if (r.u) x.u = r.u;
  if (r.g) x.g = r.g;
  if (r.tr) x.tr = r.tr;
  if (pre) {
    x.t = r.m === 'f' || r.t === 'fz' ? 'fz' : r.li ? 'limp' : r.t;
    x.a = /^raise\d$/.test(r.a) ? 'raise' : r.a;
    x.v = r.v || '';
    x.d = r.d;
    x.b = r.b;
    x.z = r.z ? 1 : 0;
    x.erste = x.t === 'rfi' || x.t === 'open' || x.t === 'limp';
    x.gs = r.gs || (x.ev === 'icm' ? 'B' : 'N');
  } else {
    x.a = stAkt(r.a);
    x.ak = r.a;
    x.pt = r.pt || 'srp';
    x.ip = r.ip;
    x.fb = r.fb;
    x.la = r.la !== undefined ? r.la : r.pt === 'mw' ? undefined : r.ag;
    x.rf = r.rf;
    x.kd = r.kd;
    x.tx = r.tx;
    x.hs = r.hs;
    x.lp = r.lp;
    x.gs = r.gs || (x.l != null ? 'B' : '');
  }
  /* Freizeit-Tisch rechnet gegen schwache Gegner, der Exploit-Drill gegen die Population: beides ist kein GTO-Vergleich */
  if (r.m === 'f' || x.gs === 'X') stOhne(x);
  x.ag = ST_AGG(x.a);
  return x;
}
function stOhne(x) {
  x.gs = '';
  x.q = x.l = null;
  delete x.g;
  delete x.d;
}
/* Eine importierte Hand: alle eigenen Entscheidungen und das Ergebnis. pos = rvPos(H), res = Bewertung aus dem Review */
function stAusHand(H, pos, res) {
  const bb = H.bb,
    hp = H.hero,
    n = H.pl.length,
    PN = TABLES[pos.N],
    name = p => PN[pos.pos[p]],
    stk = H.pl.map(p => p.c / bb),
    alive = new Set(H.pl.map((_, p) => p)),
    mtt = !H.cash,
    ts = Date.parse(H.ts.replace(/\//g, '-').replace(' ', 'T')) || 0,
    h = clsName(cls(H.hc)),
    eHand = Math.min(stk[hp], Math.max(...stk.filter((_, p) => p !== hp)));
  const kopf = e => ({
    o: 'i',
    ev: mtt ? 'icm' : 'chip',
    unk: mtt,
    f: mtt ? 'mtt' : 'cash',
    n,
    e: Math.round(e * 10) / 10,
    sg: [stSG(e)],
    ts,
    i: H.id,
    m: 'r',
    h,
    p: name(hp),
    z: 1
  });
  const out = [],
    zahl = H.pl.map(() => 0);
  let bet = H.pl.map(() => 0),
    st = 0,
    raises = 0,
    limps = 0,
    dran = false,
    mein = '',
    aggr = -1,
    vor = -1,
    wer = -1,
    sf = false,
    jam = false,
    pt = 'srp',
    k = -1;
  for (const a of H.a) {
    k++;
    const [s, p, ty, amt] = a;
    if (ty === 'st') {
      if (st === 0) pt = raises === 0 ? 'limp' : raises === 1 ? 'srp' : raises === 2 ? '3b' : '4b';
      vor = wer >= 0 ? wer : -1;
      st = s;
      bet = bet.map(() => 0);
      wer = -1;
      raises = 0;
      if (st === 1 && alive.has(hp)) sf = true;
      continue;
    }
    if (ty === 'ret') {
      zahl[p] -= amt;
      continue;
    }
    if (ty === 'ante') {
      zahl[p] += amt;
      continue;
    }
    if (p === hp && s >= 0) {
      const maxBet = Math.max(...bet),
        zu = maxBet - bet[hp] > 1e-9,
        g = res && res.d && res.d[k];
      let x = null;
      if (st === 0) {
        const behind = [...alive].filter(q => q !== hp && pos.pos[q] > pos.pos[hp]).map(q => stk[q]);
        let t, v;
        if (!dran) t = raises === 0 ? (limps ? 'limp' : 'rfi') : raises === 1 ? 'open' : 'kalt';
        else t = mein === 'open' && raises === 2 ? '3bet' : mein === '3bet' && raises === 3 ? '4bet' : 'kalt';
        v = raises ? wer : -1;
        const e = v >= 0 ? Math.min(stk[hp], stk[v]) : Math.min(stk[hp], behind.length ? Math.max(...behind) : eHand),
          allin = !!a[4];
        x = Object.assign(kopf(e), {
          st: 0,
          t,
          v: v >= 0 ? name(v) : '',
          a: ty === 'f' ? 'fold' : ty === 'x' ? 'check' : ty === 'c' ? (raises ? 'call' : 'limp') : allin ? 'allin' : 'raise',
          erste: !dran
        });
        if (!dran && raises === 1 && limps) x.li = 1;
        if (raises && jam) x.vjam = 1; /* der Raise vor dir war All-in */
        if (ty === 'r' || ty === 'b') mein = raises === 0 ? 'open' : raises === 1 ? '3bet' : '4bet';
        else if (!dran) mein = 'c';
        dran = true;
        /* Bewertung der Charts: nur Cash, nie bei Turnierhänden */
        if (g && !g.na && !mtt) Object.assign(x, {q: g.q, l: g.loss != null ? g.loss : null, gs: (g.e || e) < PFMAX ? 'B' : 'N'}, g.fr ? {g: g.fr} : {});
      } else {
        const ordn = q => (pos.pos[q] - (pos.N - 2) + pos.N) % pos.N; /* SB zuerst, Button zuletzt */
        const e2 = Math.min(stk[hp], Math.max(0, ...[...alive].filter(q => q !== hp).map(q => stk[q])));
        const hu = n === 2,
          ip = hu ? pos.pos[hp] === pos.N - 2 : [...alive].every(q => q === hp || ordn(q) < ordn(hp));
        x = Object.assign(kopf(e2), {
          st,
          a: {f: 'fold', x: 'check', c: 'call', b: 'bet', r: 'raise'}[ty],
          pt: alive.size > 2 ? 'mw' : pt,
          ip: ip ? 1 : 0,
          fb: zu ? 1 : 0,
          la: vor === hp ? 1 : vor >= 0 ? 0 : -1,
          rf: raises > 1 || (raises === 1 && bet[hp] > 0) ? 1 : 0,
          /* gegen eine Bet zählt als „gegen C-Bet“ nur, wenn der Aggressor der Vor-Street gesetzt hat */
          cb: zu && wer === vor && raises === 1 ? 1 : 0
        });
        if (g && !g.na && !mtt) Object.assign(x, {q: g.q, l: g.loss != null ? g.loss : null, gs: g.loss != null ? 'B' : ''});
      }
      x.q = x.q != null ? x.q : null;
      x.l = x.l != null ? x.l : null;
      x.gs = x.gs || '';
      x.ag = ST_AGG(x.a);
      out.push(x);
    }
    if (ty === 'f') alive.delete(p);
    else if (ty === 'c') {
      zahl[p] += amt;
      bet[p] += amt;
      if (st === 0 && raises === 0) limps++;
    } else if (ty === 'sb' || ty === 'bb') {
      zahl[p] += amt;
      bet[p] += amt;
    } else if (ty === 'b' || ty === 'r') {
      const zu = ty === 'r' ? amt - bet[p] : amt;
      zahl[p] += zu;
      bet[p] += zu;
      raises++;
      wer = p;
      jam = !!a[4];
    }
  }
  const net = ((H.won[hp] || 0) - zahl[hp]) / bb,
    meine = out.filter(x => x.st === 0);
  out.push(
    Object.assign(kopf(eHand), {
      hand: 1,
      net: Math.round(net * 100) / 100,
      sf: sf ? 1 : 0,
      sd: alive.has(hp) && alive.size > 1 ? 1 : 0,
      vp: meine.some(x => !['fold', 'check'].includes(x.a)) ? 1 : 0,
      pr: meine.some(x => x.ag) ? 1 : 0
    })
  );
  return out;
}
/* Zugehörigkeit zu einer Auswahl F = {o, ev, f:[...], ng:[...], sg:[...], m:[...], z, tage, letzte}; leere Listen = alles.
   Chip-EV und ICM sind keine Mehrfachauswahl: F.ev ist immer genau eines von beiden. */
function stPasst(x, F, jetzt) {
  if (x.o !== F.o || x.ev !== F.ev) return false;
  if (F.f && F.f.length && !F.f.includes(x.f)) return false;
  if (F.ng && F.ng.length && !F.ng.includes(stNG(x.n))) return false;
  if (F.sg && F.sg.length && !x.sg.every(s => F.sg.includes(s))) return false;
  if (F.m && F.m.length && x.o === 't' && !F.m.includes(x.m)) return false;
  if (F.z && x.o === 't' && x.st === 0 && !x.z) return false;
  /* Spots aus „Meine Fehler üben“ sind gezielt ausgesucht: sie stehen für sich */
  if (F.kz && x.o === 't' && String(x.tr || '').startsWith('kz|') !== (F.kz === 'nur')) return false;
  if (F.tage && x.ts < (jetzt || Date.now()) - F.tage * 864e5) return false;
  return true;
}
function stFiltern(alle, F, jetzt) {
  let a = alle.filter(x => stPasst(x, F, jetzt));
  if (F.letzte) {
    const d = a.filter(x => !x.hand);
    if (d.length > F.letzte) {
      const t0 = d[d.length - F.letzte].ts;
      a = a.filter(x => x.ts >= t0);
    }
  }
  return a;
}
/* ---------- Rechnen mit Unsicherheit ---------- */
/* Anteil mit Wilson-Intervall (95 %) */
function stAnteil(n, o) {
  if (!o) return {n: 0, o: 0, w: null, lo: 0, hi: 1};
  const z = 1.96,
    p = n / o,
    d = 1 + (z * z) / o,
    m = (p + (z * z) / (2 * o)) / d,
    s = (z * Math.sqrt((p * (1 - p)) / o + (z * z) / (4 * o * o))) / d;
  return {n, o, w: p, lo: Math.max(0, m - s), hi: Math.min(1, m + s)};
}
function stMittel(a) {
  const n = a.length;
  if (!n) return {n: 0, m: null, se: null};
  const m = a.reduce((x, y) => x + y, 0) / n,
    v = n > 1 ? a.reduce((x, y) => x + (y - m) * (y - m), 0) / (n - 1) : 0;
  return {n, m, se: Math.sqrt(v / n)};
}
/* Unterschied zweier Anteile: z-Wert (ab 1,96 gesichert) */
function stZ(a, b) {
  if (!a.o || !b.o) return 0;
  const p = (a.n + b.n) / (a.o + b.o),
    s = Math.sqrt(p * (1 - p) * (1 / a.o + 1 / b.o));
  return s ? (a.w - b.w) / s : 0;
}
const stZM = (a, b) => {
  const s = Math.sqrt(a.se * a.se + b.se * b.se);
  return a.n && b.n && s ? (a.m - b.m) / s : 0;
};
/* Verlust einer Entscheidung in der Einheit der Bewertung: bb (Chip-EV) oder Buy-ins Preisgeld (ICM); null = nicht bekannt */
const stVerlust = x => (x.l == null || !x.gs ? null : x.ev === 'icm' ? (x.u ? x.l * x.u : x.l === 0 ? 0 : null) : x.l);
function stQual(rows) {
  const b = rows.filter(x => x.q != null && x.gs),
    v = b.map(stVerlust).filter(y => y != null),
    q = stMittel(b.map(x => QW[x.q])),
    s = stMittel(v);
  return {
    n: b.length,
    acc: q.m,
    accSe: q.se,
    f: stAnteil(b.filter(x => x.q >= 3).length, b.length),
    c: [0, 1, 2, 3, 4].map(i => b.filter(x => x.q === i).length),
    ln: s.n,
    lm: s.m,
    lse: s.se,
    sum: v.reduce((x, y) => x + y, 0),
    ohne: b.length - s.n
  };
}
/* ---------- HUD-Werte, immer Treffer / Gelegenheiten ---------- */
function stHud(rows) {
  const Z = () => ({n: 0, o: 0, g: 0, go: 0}),
    S = {vpip: Z(), pfr: Z(), rfi: Z(), ats: Z(), tb: Z(), f3: Z(), fb4: Z(), wt: Z(), wsd: Z(), str: [null, 1, 2, 3].map(i => i && {})};
  for (let i = 1; i <= 3; i++) for (const k of ['cb', 'fcb', 'agg']) S.str[i][k] = {alle: Z(), ip: Z(), oop: Z()};
  /* t Treffer, soll = Anteil der Lösung für genau diese Entscheidung */
  const add = (z, t, soll) => {
    z.o++;
    if (t) z.n++;
    if (soll != null) {
      z.go++;
      z.g += soll;
    }
  };
  const steal = ['CO', 'BTN', 'SB'];
  for (const x of rows) {
    if (x.hand) {
      if (x.sf) {
        add(S.wt, x.sd);
        if (x.sd) add(S.wsd, x.net > 0);
      }
      continue;
    }
    const g = x.gs && x.g,
      ga = g ? g[0] : null,
      gf = g ? Math.max(0, 1 - g[0] - g[1]) : null;
    if (x.st === 0) {
      if (x.erste) {
        add(S.vpip, !['fold', 'check'].includes(x.a), x.t === 'limp' ? null : g ? 1 - gf : null);
        add(S.pfr, x.ag, ga);
      }
      if (x.t === 'rfi') add(S.rfi, x.ag, ga);
      if (x.t === 'rfi' && steal.includes(x.p)) add(S.ats, x.ag, ga);
      if (x.t === 'open') add(S.tb, x.ag, ga);
      if (x.t === '3bet') {
        add(S.f3, x.a === 'fold', gf);
        add(S.fb4, x.ag, ga);
      }
      continue;
    }
    const s = S.str[x.st],
      l = x.ip === 1 ? 'ip' : 'oop',
      zwei = (z, t, soll) => {
        add(z.alle, t, soll);
        if (x.ip != null) add(z[l], t, soll);
      };
    zwei(s.agg, x.ag, ga);
    if (x.la === 1 && x.fb === 0) zwei(s.cb, x.a === 'bet', ga);
    if (x.la === 0 && x.fb === 1 && !x.rf && (x.cb === undefined ? x.pt !== 'mw' : x.cb)) zwei(s.fcb, x.a === 'fold', gf);
  }
  return S;
}
const stW = z => stAnteil(z.n, z.o);
/* ---------- Situationen für Leaks, Landkarte und Training ---------- */
/* Schlüssel: Bewertung | Street | Situation | Position bzw. Pot-Art | Spielergruppe. So lässt sich jede Gruppe im Drill genau einstellen. */
const stKey = x =>
  x.hand || !x.ev || (x.st === 0 && !['rfi', 'open', '3bet', '4bet'].includes(x.t))
    ? ''
    : x.st === 0
      ? [x.ev, 0, x.t, x.p, stNG(x.n)].join('|')
      : x.ev === 'icm'
        ? [x.ev, x.st, x.p || '?', '', stNG(x.n)].join('|')
        : [x.ev, x.st, x.pt, '', stNG(x.n)].join('|');
function stKeyText(k) {
  const [ev, st, a, b, ng] = k.split('|'),
    tisch = ng === 'x' ? '' : ST_NG[ng];
  return {
    ev,
    st: +st,
    a,
    pos: +st === 0 ? b : ev === 'icm' && a !== '?' ? a : '',
    ng,
    titel: +st === 0 ? `${b} · ${ST_T[a]}` : ev === 'icm' ? `${ST_STR[st]}${a !== '?' ? ' · ' + a : ''}` : `${ST_STR[st]} · ${ST_POT[a] || a}`,
    tisch
  };
}
const LEAKMIN = 30;
const ST_RICHT = {tight: ['zu tight', '◀', 'passiv'], loose: ['zu loose', '▶', 'aggro'], passiv: ['zu passiv', '◀', 'passiv'], aggro: ['zu aggressiv', '▶', 'aggro']};
/* eine Gruppe auswerten. Leak nur ab LEAKMIN Entscheidungen und wenn die Fehlerquote auch am unteren Rand der Unsicherheit über 3 % liegt
   oder der mittlere Verlust deutlich über 0 (0,05 bb) */
function stLeak(k, rows) {
  const Q = stQual(rows),
    B = rows.filter(x => x.q != null && x.gs);
  if (!Q.n) return null;
  const t = stKeyText(k),
    icm = t.ev === 'icm',
    bbs = stMittel(B.filter(x => x.l != null).map(x => x.l)),
    ist = Q.n >= LEAKMIN && (Q.f.lo > 0.03 || (bbs.n >= LEAKMIN && bbs.m - 1.96 * bbs.se > 0.05));
  /* Kosten: bekannte Verluste; fehlt bei einem Teil der Wert, wird auf alle hochgerechnet und als Schätzung gezeigt */
  const kosten = Q.ln ? Q.lm * Q.n : null,
    G = B.filter(x => x.g),
    naeh = B.filter(x => x.gs === 'N').length > B.length / 2;
  let abw = null;
  if (G.length >= LEAKMIN) {
    const akt = [
      ['agg', x => x.ag, x => x.g[0]],
      ['call', x => x.a === 'call' || x.a === 'limp' || x.a === 'check', x => x.g[1]],
      ['fold', x => x.a === 'fold', x => Math.max(0, 1 - x.g[0] - x.g[1])]
    ];
    for (const [a, ich, soll] of akt) {
      const m = G.filter(ich).length / G.length,
        s = G.reduce((y, x) => y + soll(x), 0) / G.length,
        se = Math.sqrt(G.reduce((y, x) => y + soll(x) * (1 - soll(x)), 0.25)) / G.length,
        z = (m - s) / se;
      if (Math.abs(z) > 1.96 && (!abw || Math.abs(m - s) > Math.abs(abw.ich - abw.soll))) abw = {a, ich: m, soll: s, z};
    }
  }
  /* Richtung aus den falschen Zügen */
  const falsch = B.filter(x => x.q >= 2),
    dz = [0, 0, 0, 0];
  for (const x of falsch) if (x.d >= 0) dz[x.d]++;
  const dm = Math.max(...dz),
    dir = dm && dm >= falsch.length * 0.5 ? DIRS[dz.indexOf(dm)] : abw ? (abw.a === 'agg' ? (abw.ich > abw.soll ? 'aggro' : 'passiv') : abw.a === 'fold' ? (abw.ich > abw.soll ? 'tight' : 'loose') : '') : '';
  const hz = {};
  for (const x of falsch) if (x.h && (!dir || x.d == null || DIRS[x.d] === dir)) hz[x.h] = (hz[x.h] || 0) + 1;
  const kd = {};
  for (const x of falsch) if (x.kd) kd[x.kd] = (kd[x.kd] || 0) + 1;
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]);
  const sicher = Q.n >= 150 && !naeh ? 2 : Q.n >= 60 ? 1 : 0;
  return {
    k,
    ...t,
    n: Q.n,
    Q,
    ist,
    kosten,
    schaetz: !Q.ln || Q.ohne > 0,
    /* ohne EV-Werte: Abweichung mal Häufigkeit */
    rang: kosten != null ? kosten : (abw ? Math.abs(abw.ich - abw.soll) : Q.f.w) * Q.n * 1e-6,
    abw,
    dir,
    haende: top(hz).slice(0, 4).map(y => y[0]),
    fehler: top(kd)[0] || null,
    gs: naeh ? 'N' : B.some(x => x.gs === 'I') ? 'I' : 'B',
    sicher,
    einheit: icm ? 'Buy-in' : 'bb'
  };
}
function stLeaks(rows) {
  const m = new Map();
  for (const x of rows) {
    const k = stKey(x);
    if (k) (m.get(k) || m.set(k, []).get(k)).push(x);
  }
  return [...m].map(([k, r]) => stLeak(k, r)).filter(Boolean).sort((a, b) => b.rang - a.rang);
}
/* ein Satz mit der konkreten Korrektur */
function stRat(L) {
  const h = L.haende.length ? ` Zuerst ansehen: ${L.haende.join(', ')}.` : '';
  if (L.st === 0) {
    const was = {rfi: 'eröffnen', open: '3-betten', '3bet': '4-betten', '4bet': 'All-in gehen'}[L.a],
      sp = {
        tight: `Folde ${L.a === 'rfi' ? `am ${L.pos}` : `${ST_T[L.a]} am ${L.pos}`} weniger und spiele mehr Hände mit.`,
        loose: `Folde am ${L.pos} ${ST_T[L.a] === 'Open' ? '' : ST_T[L.a] + ' '}öfter, du spielst zu viele Hände.`.replace('  ', ' '),
        passiv: `Statt nur zu callen, solltest du am ${L.pos} öfter ${was}.`,
        aggro: `Am ${L.pos} callst du zu selten: weniger oft ${was}, öfter nur callen.`
      }[L.dir];
    return (sp || `Hier gehen viele Züge an der Lösung vorbei, ohne klare Richtung.`) + h;
  }
  if (L.fehler) return `Häufigster Fehler hier: „${L.fehler[0]}“ (${L.fehler[1]}-mal).` + h;
  return 'Hier gehen viele Züge an der Lösung vorbei, ohne klare Richtung.' + h;
}
/* ---------- 13×13-Matrix ---------- */
const ST_SIT = [
  ['rfi', 'Open'],
  ['open', 'gegen Raise'],
  ['3bet', 'gegen 3-Bet'],
  ['4bet', 'gegen 4-Bet'],
  ['pf', `Push/Fold (bis ${PFMAX} bb)`]
];
const stSit = (x, s) => x.st === 0 && (s === 'pf' ? x.e != null && x.e <= PFMAX && (x.t === 'rfi' || x.t === 'open') : x.t === s);
function stMatrix(rows, sit, pos) {
  const C = Array.from({length: 169}, () => ({n: 0, r: 0, ai: 0, c: 0, f: 0, gn: 0, gr: 0, gc: 0, hn: 0, net: 0, net2: 0}));
  const ids = new Set();
  for (const x of rows) {
    if (x.hand || !x.h || !stSit(x, sit) || (pos && pos.length && !pos.includes(x.p))) continue;
    const c = C[stIdx(x.h)];
    if (!c) continue;
    c.n++;
    if (x.i) ids.add(x.i);
    if (x.a === 'allin') c.ai++;
    else if (x.ag) c.r++;
    else if (x.a === 'fold') c.f++;
    else c.c++;
    if (x.gs && x.g) {
      c.gn++;
      c.gr += x.g[0];
      c.gc += x.g[1];
    }
  }
  /* Ergebnis: ganze Hände, in denen genau diese Situation vorkam */
  for (const x of rows)
    if (x.hand && x.h && x.i && ids.has(x.i)) {
      const c = C[stIdx(x.h)];
      if (!c) continue;
      c.hn++;
      c.net += x.net;
      c.net2 += x.net * x.net;
    }
  return C;
}
const ST_IDX = {};
const stIdx = h => {
  if (ST_IDX.AA === undefined) for (let i = 0; i < 169; i++) ST_IDX[clsName(i)] = i;
  return ST_IDX[h];
};
/* Handgruppen, jede Hand gehört zu höchstens einer */
const ST_HG = [
  ['hp', 'Hohe Paare', 'TT bis AA'],
  ['kp', 'Kleine Paare', '22 bis 99'],
  ['sa', 'Suited Aces', 'A2s bis AKs'],
  ['bw', 'Broadways', 'zwei Karten ab T, ohne Paare und Suited Aces'],
  ['sc', 'Suited Connectors', '54s bis T9s'],
  ['of', 'Offsuit-Hände', 'alle übrigen Hände in zwei Farben']
];
function stHG(h) {
  const R = '23456789TJQKA',
    a = R.indexOf(h[0]),
    b = R.indexOf(h[1]);
  if (a === b) return a >= 8 ? 'hp' : 'kp';
  if (h[2] === 's' && a === 12) return 'sa';
  if (a >= 8 && b >= 8) return 'bw';
  if (h[2] === 's') return a - b === 1 && b >= 2 ? 'sc' : '';
  return 'of';
}
/* Aggression je Handgruppe und Position in einer Situation; satz = größter gesicherter Unterschied */
function stGruppen(rows, sit, min = 20) {
  const M = {};
  for (const x of rows) {
    if (x.hand || !x.h || !stSit(x, sit)) continue;
    const g = stHG(x.h);
    if (!g) continue;
    const o = (M[g] = M[g] || {}),
      z = (o[x.p] = o[x.p] || {n: 0, o: 0, g: 0, go: 0});
    z.o++;
    if (x.ag) z.n++;
    if (x.gs && x.g) {
      z.go++;
      z.g += x.g[0];
    }
  }
  let best = null;
  for (const g in M) {
    const ps = Object.keys(M[g]).filter(p => M[g][p].o >= min);
    for (const p of ps)
      for (const q of ps) {
        const a = stW(M[g][p]),
          b = stW(M[g][q]),
          z = stZ(a, b);
        /* mehrere Vergleiche: strengere Grenze */
        if (z < -2.6 && (!best || b.w - a.w > best.d)) best = {g, p, q, a, b, d: b.w - a.w};
      }
  }
  const nm = best && ST_HG.find(y => y[0] === best.g)[1];
  return {
    M,
    satz: best ? `${nm} spielst du am ${best.p} deutlich passiver als am ${best.q} (${Math.round(best.a.w * 100)} % gegen ${Math.round(best.b.w * 100)} % Raise).` : ''
  };
}
/* ---------- Fortschritt ---------- */
function stVerlauf(rows, w = 50) {
  const b = rows.filter(x => x.q != null && x.gs).sort((a, c) => a.ts - c.ts),
    P = [];
  let s = 0;
  b.forEach((x, i) => {
    s += QW[x.q];
    if (i >= w) s -= QW[b[i - w].q];
    if (i >= w - 1) P.push([i + 1, s / w, x.ts]);
  });
  const schritt = Math.max(1, Math.floor(P.length / 300));
  return {n: b.length, w, rows: b, P: P.filter((_, i) => i % schritt === 0 || i === P.length - 1)};
}
/* Trend: letztes Drittel gegen erstes Drittel; null = Stichprobe zu klein */
function stTrend(rows, min = 40) {
  const b = rows.filter(x => x.q != null && x.gs).sort((a, c) => a.ts - c.ts),
    d = Math.floor(b.length / 3);
  if (d < min) return null;
  const a = stMittel(b.slice(0, d).map(x => QW[x.q])),
    c = stMittel(b.slice(-d).map(x => QW[x.q])),
    z = stZM(c, a);
  return {vor: a, nach: c, d: c.m - a.m, z, sicher: Math.abs(z) >= 1.96};
}
/* größte Verbesserung und größter Rückschritt: je Situation erste gegen zweite Hälfte, nur gesichert */
function stSpruenge(rows, min = 30) {
  const m = new Map();
  for (const x of rows) {
    const k = stKey(x);
    if (k && x.q != null && x.gs) (m.get(k) || m.set(k, []).get(k)).push(x);
  }
  const L = [];
  for (const [k, r] of m) {
    if (r.length < 2 * min) continue;
    r.sort((a, b) => a.ts - b.ts);
    const h = r.length >> 1,
      a = stMittel(r.slice(0, h).map(x => QW[x.q])),
      b = stMittel(r.slice(h).map(x => QW[x.q])),
      z = stZM(b, a);
    if (Math.abs(z) >= 1.96) L.push({k, vor: a, nach: b, d: b.m - a.m});
  }
  L.sort((a, b) => b.d - a.d);
  return {auf: L.length && L[0].d > 0 ? L[0] : null, ab: L.length && L[L.length - 1].d < 0 ? L[L.length - 1] : null};
}
/* ---------- Muster (Hinweise, keine Beweise) ---------- */
function stMuster(S) {
  const o = [],
    P = z => Math.round(z.w * 100) + ' %',
    vp = stW(S.vpip),
    pf = stW(S.pfr),
    cf = stW(S.str[1].cb.alle),
    ct = stW(S.str[2].cb.alle),
    wt = stW(S.wt),
    ws = stW(S.wsd);
  if (vp.o >= 100 && vp.w - pf.w > 0.1)
    o.push({t: 'Viele passive Einstiege', s: `Du spielst ${P(vp)} deiner Hände (VPIP), raist aber nur ${P(pf)}. Das deutet auf viele Calls statt Raises hin.`, b: `${vp.o} Gelegenheiten`, r: 'ab 10 Punkten Abstand und 100 Gelegenheiten'});
  if (cf.o >= 30 && ct.o >= 30 && cf.w - ct.w > 0.2 && stZ(cf, ct) > 1.96)
    o.push({t: 'Gibt am Turn oft auf', s: `Am Flop setzt du als Aggressor in ${P(cf)} der Fälle, am Turn nur noch in ${P(ct)}. Das kann heißen, dass du nach dem Flop oft aufgibst.`, b: `Flop ${cf.o}, Turn ${ct.o} Gelegenheiten`, r: 'ab 20 Punkten Abstand und je 30 Gelegenheiten'});
  if (wt.o >= 60 && ws.o >= 30 && wt.w > 0.32 && ws.w < 0.48)
    o.push({t: 'Oft mit der schlechteren Hand am Showdown', s: `Du gehst in ${P(wt)} der Flops bis zum Showdown, gewinnst dort aber nur ${P(ws)}. Das kann an zu vielen Calls am Turn und River liegen.`, b: `${wt.o} Flops, ${ws.o} Showdowns`, r: 'WTSD über 32 %, W$SD unter 48 %'});
  return o;
}
