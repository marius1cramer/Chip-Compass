/* ---------- Statistik: alle Fehler mit ganzer Hand History als Textdatei (Version 156) ----------
   Trainer-Hände kommen aus handverlauf.js (ab Version 156 mitgeschrieben), importierte Hände aus dem Review. Beide werden erst in dieselbe Form
   gebracht (siehe handverlauf.js) und dann gleich aufgeschrieben. Ältere Fehler stellt feAlt aus den Angaben der Statistik nach und sagt dazu, was nicht gespeichert wurde. */
const feK = c => '23456789TJQKA'[c >> 2] + '♠♥♦♣'[c & 3],
  feKs = cs => cs.map(feK).join(' '),
  feZ = (x, d = 2) => (Math.round(x * 10 ** d) / 10 ** d).toLocaleString('de-DE', {maximumFractionDigits: d, useGrouping: false}),
  feP = x => Math.round(x * 100) + ' %',
  feZeit = ts => (ts ? new Date(ts).toLocaleString('de-DE', {day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'}) : 'ohne Datum');
/* Importierte Hand in dieselbe Form: Einsätze in bb, je Street */
function feImport(H, P, res) {
  const PN = TABLES[P.N],
    bb = H.bb,
    n = H.pl.length,
    a = [],
    d = [],
    folge = H.pl.map((_, p) => p).sort((x, y) => P.pos[x] - P.pos[y]);
  let ein = H.pl.map(() => 0),
    ante = 0;
  const bl = H.pl.map(() => 0); /* Blinds wie gezahlt, auch bei totem Small Blind */
  H.a.forEach(([s, p, ty, amt, ai], k) => {
    if (ty === 'st') ein = ein.map(() => 0);
    else if (ty === 'ante') ante += amt;
    else if (ty === 'sb' || ty === 'bb') (ein[p] += amt), (bl[p] += amt / bb);
    else if (s >= 0 && 'fxcbr'.includes(ty)) {
      ein[p] = ty === 'r' ? amt : ein[p] + amt;
      a.push([s, p, ty, ty === 'f' || ty === 'x' ? 0 : ein[p] / bb, ai || 0]);
      const g = res && res.d && res.d[k];
      if (g && !g.na && p === H.hero) d.push({a: a.length - 1, q: g.q, l: g.loss, g: g.fr, gs: s === 0 && (g.e || 99) >= PFMAX ? 'N' : 'B', kd: g.t});
    }
  });
  const net = res && res.net != null ? res.net : null;
  return {i: H.id, ts: Date.parse(H.ts.replace(/\//g, '-').replace(' ', 'T')) || 0, n, h: H.hero, hc: H.hc, st: H.pl.map(p => p.c / bb), an: ante / bb, bd: H.bd, a, d, sh: Object.fromEntries(Object.entries(H.sh).filter(([p]) => +p !== H.hero)), e: net != null ? `Ergebnis: ${signed(r2(net))} bb.` : '', namen: H.pl.map((_, p) => PN[P.pos[p]]), folge, bl};
}
/* Eine Hand als Zeilen */
function feHand(H, x) {
  const nm = H.namen || TABLES[H.n],
    wer = p => (p === H.h ? 'Du' : nm[p]),
    z = [],
    tun = ([, p, ty, to, ai]) => {
      const du = p === H.h,
        v = (a, b) => `${wer(p)} ${du ? a : b}`,
        t = ty === 'f' ? v('foldest', 'foldet') : ty === 'x' ? v('checkst', 'checkt') : ty === 'c' ? v('callst', 'callt') + ` ${feZ(to)} bb` : ty === 'b' ? v('setzt', 'setzt') + ` ${feZ(to)} bb` : v('raist', 'raist') + ` auf ${feZ(to)} bb`;
      return t + (ai ? ' (All-in)' : '');
    },
    pot = new Array(4).fill(0);
  /* Pot zu Beginn jeder Street: höchster Einsatz je Spieler und Street, der nicht bezahlte Teil zählt nicht */
  const blind = p => (H.bl ? H.bl[p] : nm[p] === 'SB' ? 0.5 : nm[p] === 'BB' ? 1 : 0);
  let summe = H.an;
  for (let s = 0; s < 3; s++) {
    const e = nm.map((_, p) => (s ? 0 : blind(p)));
    for (const y of H.a) if (y[0] === s && y[3]) e[y[1]] = y[3];
    const o = e.slice().sort((q, w) => w - q);
    summe += e.reduce((q, w) => q + Math.min(w, o[1]), 0);
    pot[s + 1] = summe = H.p0 != null && s + 1 === H.s0 ? H.p0 : summe;
  }
  z.push(`${feZeit(H.ts)} · ${x} · ${H.n} Spieler`);
  z.push(`Du: ${nm[H.h]} mit ${feKs(H.hc)}`);
  z.push(`Stacks: ${(H.folge || nm.map((_, p) => p)).map(p => `${nm[p]}${p === H.h ? ' (du)' : ''} ${feZ(H.st[p], 1)}`).join(' · ')} bb`);
  z.push(`Blinds 0,5/1 bb${H.an ? `, Ante zusammen ${feZ(H.an)} bb` : ''}`);
  const bis = Math.max(H.bd.length >= 3 ? H.bd.length - 2 : 0, ...H.a.map(y => y[0]));
  if (H.p0 != null) z.push(`Die Übung beginnt am ${ST_STR[H.s0]}, die Züge davor gab es nicht.`);
  for (let s = H.s0 || 0; s <= bis; s++) {
    z.push('');
    z.push(s ? `${ST_STR[s].toUpperCase()}  ${feKs(H.bd.slice(0, s + 2))}  (Pot ${feZ(pot[s])} bb)` : 'PREFLOP');
    let f = [];
    const leer = () => {
      if (f.length) z.push(f.length > 1 ? `  ${f.join(', ')} folden` : `  ${f[0]} foldet`);
      f = [];
    };
    H.a.forEach((y, k) => {
      if (y[0] !== s) return;
      if (y[2] === 'f' && y[1] !== H.h) return f.push(nm[y[1]]);
      leer();
      z.push('  ' + tun(y));
      const g = H.d.find(q => q.a === k);
      if (!g) return;
      if (!g.gs || g.gs === 'X') return z.push('     Kein GTO-Vergleich');
      if (g.q < 3) return z.push(`     ${QN[g.q]}`);
      z.push(`  >> ${QN[g.q].toUpperCase()}${g.kd ? `: ${g.kd}` : ''}${g.l != null ? ` · Verlust ${feZ(g.l)} bb${g.u ? ` = ${feZ(g.l * g.u, 4)} Buy-ins (ICM)` : ''}` : ''}`);
      const l = feLoesung(g, y[0]);
      if (l) z.push(`     Lösung (${ST_GS[g.gs] || 'Berechnet'}): ${l}`);
    });
    leer();
  }
  z.push('');
  for (const p in H.sh) z.push(`${nm[p]} zeigt ${feKs(H.sh[p])}`);
  z.push(H.e || 'Die Aufzeichnung endet hier.');
  return z;
}
function feLoesung(g, st) {
  if (Array.isArray(g.o)) return g.o.filter(y => y[1] >= 0.005).sort((a, b) => b[1] - a[1]).map(y => `${y[0].replace(/^Bet ([\d,]+) (?!bb)(.*Pot)$/, 'Bet $1 bb ($2)')} ${feP(y[1])}`).join(' · ');
  if (!g.g) return '';
  return [[st ? 'Bet/Raise' : 'Raise', g.g[0]], [st ? 'Check/Call' : 'Call', g.g[1]], ['Fold', Math.max(0, 1 - g.g[0] - g.g[1])]].filter(y => y[1] >= 0.005).sort((a, b) => b[1] - a[1]).map(y => `${y[0]} ${feP(y[1])}`).join(' · ');
}
/* ---------- Hände von vor Version 156: nur die eigenen Entscheidungen sind bekannt ---------- */
const FE_TX = {a: 'höchste Karte Ass', k: 'höchste Karte König, Dame oder Bube', low: 'höchste Karte 10 oder kleiner', rain: 'drei Farben', two: 'zwei Farben', mono: 'eine Farbe', pair: 'mit Paar', conn: 'verbunden', dry: 'nicht verbunden'},
  FE_HS = ['nichts getroffen', 'ein Paar', 'zwei Paare', 'Drilling', 'Straße', 'Flush', 'Full House', 'Vierling', 'Straight Flush'],
  FE_DU = {fold: 'Du foldest', call: 'Du callst', raise: 'Du raist', allin: 'Du gehst All-in', limp: 'Du limpst', check: 'Du checkst', bet: 'Du setzt'};
/* Was vor deiner Preflop-Entscheidung geschah. Größen nur dort, wo der Trainer immer dieselben nimmt (Cash, ab 40 bb) */
function feDavor(x, vor) {
  const v = x.v || 'Ein Gegner',
    fest = x.ev === 'chip' && x.e >= 40,
    blind = p => p === 'SB' || p === 'BB',
    gr = (art, p) => (!fest || !p ? '' : ` auf ${feZ(Math.min(x.e, art === 2 ? (p === 'SB' ? 3 : 2.5) : art === 3 ? (blind(p) ? 10 : 7.5) : blind(p) ? 23 : 18))} bb`),
    z = [];
  if (x.t === 'rfi') {
    if (!/^UTG$/.test(x.p)) z.push('Alle vor dir folden');
  } else if (x.t === 'open') z.push(`${v} raist${gr(2, x.v)}`);
  else if (x.t === '3bet') {
    if (!vor) z.push(`Du raist${gr(2, x.p)}`);
    z.push(x.ev === 'chip' && x.e != null && x.e < 40 ? `${v} geht All-in` : `${v} 3-bettet${gr(3, x.v)}`);
  } else if (x.t === '4bet') {
    if (!vor) z.push(`${v} raist${gr(2, x.v)}`, `Du 3-bettest${gr(3, x.p)}`);
    /* nach deiner eigenen 4-Bet ist es schon die 5-Bet, deren Größe wechselt */
    z.push(vor && vor.t === '3bet' ? `${v} raist noch einmal` : `${v} 4-bettet${x.v ? gr(4, x.p) : ''}`);
  } else if (x.t === 'limp') z.push(`${v} limpt`);
  else if (x.t === 'kalt') z.push('Vor dir gab es einen Raise und eine 3-Bet');
  return z;
}
/* xs = alle Entscheidungen einer Hand der Reihe nach, auch die guten */
function feAlt(xs) {
  const a = xs[0],
    e = xs.map(x => x.e).find(x => x != null),
    n = xs.map(x => x.n).find(Boolean),
    h = xs.map(x => x.h).find(Boolean),
    p = xs.map(x => x.p).find(Boolean),
    z = [`${feZeit(a.ts)} · ${EX_O.t}, ${ST_M[a.m]} · ${EX_EV[a.ev]}${n ? ` · ${n} Spieler` : ''}`];
  if (h || p) z.push(`Du: ${[p, h].filter(Boolean).join(' mit ')}`);
  if (e != null) z.push(`Stack: ${feZ(e, 1)} bb (der kleinere von dir und dem Gegner)`);
  let st = -1;
  xs.forEach((x, k) => {
    if (x.st !== st) {
      if (x.st && st < 0) z.push('', `PREFLOP  ${ST_POT[x.pt] || x.pt}${x.la === 1 ? ', du hast zuletzt geraist' : x.la === 0 ? ', der Gegner hat zuletzt geraist' : ''}`);
      z.push('', ST_STR[x.st].toUpperCase());
      if (x.st) {
        if (x.tx) z.push(`  Flop-Karten: ${x.tx.map(t => FE_TX[t] || t).join(', ')}`);
        if (x.hs != null && FE_HS[x.hs]) z.push(`  Du hast: ${FE_HS[x.hs]} (Board mitgezählt)`);
        if (x.ip != null && x.pt !== 'mw') z.push(`  Du bist ${x.ip ? 'nach' : 'vor'} dem Gegner dran`);
      }
      st = x.st;
    }
    const pot = x.st && x.lp > 0.005 && x.l > 0.05 ? x.l / x.lp : 0;
    if (pot) z.push(`  Pot vor deiner Entscheidung: etwa ${feZ(pot, 1)} bb`);
    if (!x.st) z.push(...feDavor(x, xs[k - 1]).map(t => '  ' + t));
    else if (x.fb) z.push(x.rf ? '  Der Gegner raist deinen Einsatz' : '  Der Gegner setzt');
    else if (!x.ip && x.pt !== 'mw') z.push('  Du bist zuerst dran');
    else if (x.ip && x.pt !== 'mw') z.push('  Der Gegner checkt');
    const gr = /Pot$/.test(x.ak || '') ? ` (${x.ak.replace(/^Bet /, '')})` : '';
    z.push(`  ${FE_DU[x.a] || `Du: ${ST_AK[x.a] || x.a}`}${gr}`);
    if (!x.gs) return z.push('     Kein GTO-Vergleich');
    if (x.q < 3) return z.push(`     ${QN[x.q]}`);
    const v = stVerlust(x),
      l = feLoesung(x, x.st);
    z.push(`  >> ${QN[x.q].toUpperCase()}${x.kd ? `: ${x.kd}` : ''}${v ? ` · Verlust ${feZ(v, x.ev === 'icm' ? 4 : 2)} ${x.ev === 'icm' ? 'Buy-ins (ICM)' : 'bb'}` : ''}`);
    if (l) z.push(`     Lösung (${ST_GS[x.gs]}): ${l}`);
  });
  return z;
}
/* rows = Auswahl der Statistik; importe = [{H, pos, res}] aus dem Review; hvs = mitgeschriebene Hände (Map) */
function feSammeln(rows, importe, hvs) {
  const T = [],
    I = [],
    alt = [],
    ids = new Set(rows.filter(x => x.o === 'i' && x.i).map(x => x.i)),
    je = new Map();
  for (const x of rows) if (x.o === 't' && !x.hand && x.gs && x.q >= 3) (x.i && hvs.has(x.i) ? je.get(x.i) || je.set(x.i, []).get(x.i) : alt).push(x);
  for (const [i, xs] of je) T.push({H: hvs.get(i), n: xs.length, x: `${EX_O.t}, ${ST_M[xs[0].m]} · ${EX_EV[xs[0].ev]}`});
  for (const {H, pos, res} of importe) {
    if (!ids.has(H.id) || !res || !Object.values(res.d || {}).some(g => g.q >= 3 && !g.na)) continue;
    const E = feImport(H, pos, res);
    I.push({H: E, n: E.d.filter(g => g.q >= 3).length, x: `Import, ${H.tn}${H.cash ? ' · Chip-EV' : ' · bewertet mit Chip-EV, ohne ICM'}`});
  }
  /* zu jedem alten Fehler auch die übrigen Entscheidungen derselben Hand */
  const hand = new Map();
  for (const x of rows) if (x.o === 't' && !x.hand && x.i) (hand.get(x.i) || hand.set(x.i, []).get(x.i)).push(x);
  for (const xs of hand.values()) xs.sort((a, b) => a.ts - b.ts);
  const da = new Set(),
    altH = [];
  for (const x of alt.sort((a, b) => b.ts - a.ts)) {
    if (da.has(x)) continue;
    const xs = (x.i && hand.get(x.i)) || [x];
    xs.forEach(y => da.add(y));
    altH.push(xs);
  }
  const neu = (a, b) => b.H.ts - a.H.ts;
  return {T: T.sort(neu), I: I.sort(neu), alt, altH};
}
const feAnzahl = S => ({haende: S.T.length + S.I.length, fehler: [...S.T, ...S.I].reduce((s, y) => s + y.n, 0) + S.alt.length, alt: S.alt.length});
function feText(S, was, version) {
  const A = feAnzahl(S),
    linie = '='.repeat(72),
    z = [`Chip Compass${version ? ` ${version}` : ''} · Alle Fehler mit Hand History`, `Exportiert am ${feZeit(Date.now())}`, `Auswahl: ${was}`, `${stN(A.haende, 'Hand', 'Hände')} mit ganzer Hand History, ${stN(S.altH.length, 'ältere Hand', 'ältere Hände')} ohne Board und genaue Karten`, `Zusammen ${A.fehler} Fehler und Patzer`, '', 'Beträge in bb. Bei Bets, Calls und Raises steht der gesamte Einsatz auf dieser Street.', '>> markiert deine Fehler, darunter steht, wie oft die Lösung welche Aktion spielt.'];
  let nr = 0;
  for (const [t, L] of [['TRAINER', S.T], ['IMPORTIERTE HÄNDE', S.I]]) {
    if (!L.length) continue;
    z.push('', linie, t, linie);
    for (const y of L) z.push('', `--- Hand ${++nr} ${'-'.repeat(50)}`, ...feHand(y.H, y.x));
  }
  if (S.alt.length) {
    z.push('', linie, 'ÄLTERE HÄNDE, SOWEIT GESPEICHERT', linie, 'Diese Hände hast du gespielt, bevor die App ganze Hände mitgeschrieben hat (ab Version 156). Board, Farben deiner Karten,', 'Bet-Größen des Gegners und der Ausgang fehlen. Alles andere steht hier der Reihe nach.');
    S.altH.forEach((xs, k) => z.push('', `--- Ältere Hand ${k + 1} ${'-'.repeat(43)}`, ...feAlt(xs)));
  }
  return '\ufeff' + z.join('\r\n') + '\r\n';
}
