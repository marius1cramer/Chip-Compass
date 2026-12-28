/* ---------- Hand History der Fehler (Version 156) ----------
   Zeichnet jede Trainer-Hand mit und behält die Hände, in denen ein Fehler oder Patzer steckt, für den Export (statistik/fehler-export.js).
   Mitgeschrieben wird an drei Stellen: renderTable (Stand am Tisch), ask (deine Wahl), pushLog (Bewertung). Aus den Tischständen macht hvBauen die
   Folge der Züge. Eine Hand: {i Kennung, ts, n Spieler, h dein Platz, hc deine Karten, st Stacks in bb, an Ante des Big Blind, bd Board,
     a: [[Street 0–3, Platz, Art, Einsatz auf dieser Street, All-in]], d: [{a: Nummer des Zugs, q, l, u, gs, g, o: [[Option, Häufigkeit, EV]]}], sh {Platz: Karten}, e Ergebnis-Text,
     p0 Pot und s0 Street, wenn die Aufzeichnung erst nach dem Flop beginnt}
     Art: f Fold, x Check, c Call, b Bet, r Raise */
const HV = {},
  HV_KEY = 'pokertrainer-hh',
  HV_BLOCK = 100, /* Hände je Speicherblock, beim Speichern wird nur der letzte Block geschrieben */
  HVS = {k: 1, map: new Map(), block: []};
{
  const holen = k => (typeof window !== 'undefined' && window.ptArchiv && window.ptArchiv[HV_KEY + k]) || localStorage.getItem(HV_KEY + k);
  try {
    for (let k = 1; ; k++) {
      const t = holen(k);
      if (!t) break;
      HVS.k = k;
      HVS.block = JSON.parse(t);
      for (const H of HVS.block) HVS.map.set(H.i, H);
    }
  } catch (e) {}
}
const hvKopie = c => (Array.isArray(c) ? c.slice() : null);
function hvNeu(a) {
  HV[a] = {i: HAND.i, ev: [], fehler: false};
}
function hvStand(a, T) {
  const R = HV[a];
  if (!R || R.ev.length > 200) return;
  R.h = T.hero;
  R.an = T.icm ? 1 : 0;
  R.ev.push({b: T.board.slice(), pot: T.pot, s: T.seats.map(s => [s.stack, s.bet || 0, s.folded ? 1 : 0]), c: T.seats.map(s => hvKopie(s.cards))});
}
function hvWahl(a, opts, o) {
  const R = HV[a];
  if (!R) return;
  HAND.i = R.i; /* Spielen und Drill können gleichzeitig offen sein: ab jetzt zählt die Hand, in der du gerade entscheidest */
  R.ev.push({w: {a: o.a, to: o.to, lab: o.label, sub: o.sub || ''}, opts: opts.map(x => x.label + (x.sub ? ' ' + x.sub : ''))});
}
/* Lösung je Option merken, kurz bevor die Bewertung geschrieben wird */
function hvLoesung(freq, ev) {
  HV.lsg = {f: Array.from(freq), ev: Array.from(ev)};
}
function hvBewertung(r) {
  const L = HV.lsg;
  HV.lsg = null;
  for (const a of ['p', 'd']) {
    const R = HV[a];
    if (!R || !r.i || R.i !== r.i) continue;
    const E = R.ev.filter(x => x.w).pop();
    if (!E || E.r) continue;
    E.r = {q: r.q, l: r.l, u: r.u, gs: r.gs, g: r.g, kd: r.kd};
    if (L && L.f.length === E.opts.length) E.r.o = E.opts.map((t, k) => [t, r2(L.f[k]), Math.round(L.ev[k] * 100) / 100]);
    if (r.q >= 3 && r.gs && r.gs !== 'X') R.fehler = true;
    if (R.fehler) hvSpeichern(R);
  }
}
/* am Ende der Hand noch einmal, dann mit Rest der Hand und Ergebnis */
function hvEnde(a, text) {
  const R = HV[a];
  if (!R || !R.fehler) return;
  if (/Ergebnis:/.test(text)) R.text = text;
  hvSpeichern(R);
}
function hvSpeichern(R) {
  let H;
  try {
    H = hvBauen(R);
  } catch (e) {
    return; /* lieber keine Hand als eine falsche */
  }
  if (!H) return;
  const alt = HVS.map.get(H.i);
  H.ts = alt ? alt.ts : Date.now();
  HVS.map.set(H.i, H);
  const j = HVS.block.findIndex(x => x.i === H.i);
  if (j >= 0) HVS.block[j] = H;
  else {
    if (HVS.block.length >= HV_BLOCK) {
      HVS.k++;
      HVS.block = [];
    }
    HVS.block.push(H);
  }
  try {
    localStorage.setItem(HV_KEY + HVS.k, JSON.stringify(HVS.block));
  } catch (e) {} /* Speicher im Browser voll: die Hand bleibt bis zum Neuladen da */
}
function hvLeeren() {
  for (let k = 1; k <= HVS.k; k++)
    try {
      localStorage.setItem(HV_KEY + k, '');
    } catch (e) {}
  Object.assign(HVS, {k: 1, map: new Map(), block: []});
}

/* Aus Tischständen und deinen Entscheidungen die Züge der Reihe nach */
const hvR = x => Math.round(x * 100) / 100;
function hvBauen(R) {
  const z = R.ev.filter(e => e.s);
  if (!z.length) return null;
  const S0 = z[0],
    n = S0.s.length,
    h = R.h,
    blind = p => (p === n - 2 ? 0.5 : p === n - 1 ? 1 : 0),
    zu = z[z.length - 1].s.map((s, p) => z.some(e => e.s[p][2])),
    E = 1e-6;
  /* Startstacks. Beginnt die Aufzeichnung erst am Flop, haben die Spieler im Pot gleich viel bezahlt, der Rest sind Blinds und Ante */
  let start, inv;
  const drin = S0.s.map((s, p) => p).filter(p => !S0.s[p][2]);
  if (!S0.b.length) {
    start = S0.s.map(s => s[0] + s[1]);
    inv = start.map((s, p) => Math.min(blind(p), s));
  } else {
    const tot = S0.s.reduce((s, x, p) => s + (x[2] ? blind(p) : 0), R.an),
      je = (S0.pot - S0.s.reduce((s, x) => s + x[1], 0) - tot) / drin.length;
    start = S0.s.map((s, p) => s[0] + s[1] + (s[2] ? blind(p) : je));
    inv = S0.s.map((s, p) => (s[2] ? blind(p) : je));
  }
  const a = [],
    d = [],
    weg = S0.s.map((s, p) => (S0.b.length ? !!s[2] : false));
  let st = S0.b.length ? S0.b.length - 2 : 0,
    basis = S0.b.length ? Math.max(...drin.map(p => inv[p])) : 0,
    max = S0.b.length ? basis : 1,
    dran = st ? (n === 2 ? 1 : n - 2) : 0,
    fertig = new Set(), /* hat seit der letzten Erhöhung gehandelt */
    wahl = null;
  const lebt = p => !weg[p] && start[p] - inv[p] > E,
    zug = (p, art, to) => {
      if (art === 'f') weg[p] = true;
      if (art === 'c' || art === 'b' || art === 'r') {
        inv[p] = to;
        if (to > max + E) {
          max = to;
          fertig = new Set();
        }
      }
      fertig.add(p);
      a.push([st, p, art, art === 'f' || art === 'x' ? 0 : hvR(to - basis), art !== 'f' && art !== 'x' && start[p] - to < 0.01 ? 1 : 0]);
      dran = (p + 1) % n;
    },
    setzt = (p, to) => zug(p, to > max + E ? (st && max <= basis + E ? 'b' : 'r') : 'c', to),
    /* wer übergangen wurde, hat gecheckt oder (am Tisch erst später gezeigt) gefoldet */
    bis = ziel => {
      for (let k = 0; k < n && dran !== ziel; k++) {
        const p = dran;
        if (lebt(p) && !fertig.has(p)) {
          if (inv[p] > max - E) zug(p, 'x');
          else if (zu[p]) zug(p, 'f');
        }
        dran = (p + 1) % n;
      }
    },
    meins = neu => {
      const w = wahl.w,
        r = wahl.r;
      wahl = null;
      bis(h);
      const zahl = +(String(w.sub).match(/\d+(,\d+)?/) || String(w.lab).match(/\d+(,\d+)?/) || ['0'])[0].replace(',', '.');
      if (w.a === 'fold') zug(h, 'f');
      else if (w.a === 'check') zug(h, 'x');
      else if (w.a === 'call') zug(h, 'c', Math.min(start[h], max));
      else if (neu != null && neu > inv[h] + E) setzt(h, neu);
      else setzt(h, Math.min(start[h], /All-in/.test(w.lab) ? start[h] : basis + (w.to || zahl)));
      if (r) d.push(Object.assign({a: a.length - 1, w: w.lab + (w.sub ? ' ' + w.sub : '')}, r));
    };
  let bd = S0.b;
  for (const e of R.ev) {
    if (e.w) {
      if (wahl) meins(null);
      wahl = e;
      continue;
    }
    const neu = e.s.map((s, p) => start[p] - s[0]);
    if (wahl) meins(neu[h]);
    for (let k = 0; k < 2 * n; k++) {
      /* der nächste Spieler ab „dran“, bei dem sich etwas getan hat */
      let p = -1;
      for (let j = 0; j < n && p < 0; j++) {
        const q = (dran + j) % n;
        if (!weg[q] && ((e.s[q][2] && q !== h) || neu[q] > inv[q] + E)) p = q;
      }
      if (p < 0) break;
      bis(p);
      if (weg[p]) continue;
      if (neu[p] > inv[p] + E) setzt(p, neu[p]);
      else zug(p, 'f');
    }
    /* der letzte Call vor dem Showdown steht nur im Pot */
    const off = e.pot - R.an - inv.reduce((s, x) => s + x, 0);
    if (off > 0.05) {
      const q = inv.findIndex((x, p) => p !== h && lebt(p) && x < max - E && Math.abs(Math.min(start[p], max) - x - off) < 0.06);
      if (q >= 0) setzt(q, Math.min(start[q], max));
    }
    if (e.b.length > bd.length && e.b.length >= 3) {
      while (st < e.b.length - 2) {
        /* Street zu Ende: wer noch nichts getan hat, hat gecheckt */
        const frei = inv.filter((x, p) => lebt(p)).length > 1;
        if (frei) for (let k = 0; k < n; k++) bis((dran + n - 1) % n), dran = (dran + 1) % n;
        st++;
        basis = max;
        dran = n === 2 ? 1 : n - 2;
        fertig = new Set();
      }
      bd = e.b;
    }
  }
  if (wahl) meins(null);
  const l = z[z.length - 1],
    sh = {};
  l.c.forEach((c, p) => {
    if (p !== h && c) sh[p] = c;
  });
  const hc = z.map(e => e.c[h]).find(Boolean);
  if (!hc) return null;
  return {i: R.i, n, h, hc, st: start.map(hvR), an: R.an, bd: bd.slice(), a, d, sh, e: R.text || '', ...(S0.b.length ? {p0: hvR(S0.pot - S0.s.reduce((s, x) => s + x[1], 0)), s0: S0.b.length - 2} : {})};
}
