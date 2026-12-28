/* ---------- Statistik: Seite (Version 147) ----------
   Jede Grafik beantwortet eine von drei Fragen: Wo verliere ich am meisten? Werde ich besser? Wie aggressiv spiele ich welche Hände?
   Ursprung (Trainer | Import) und Bewertung (Chip-EV | ICM) sind Entweder-oder-Schalter: jede Zahl auf der Seite gehört zu genau einer Kombination.
   ng: null = automatisch die Spielergruppe mit den meisten Daten */
const SV = {tab: 'ov', o: 't', ev: 'chip', ng: null, sg: [], m: [], z: false, kz: 'ohne', zeit: 'all', sit: 'rfi', mv: 'akt', wer: 'ich', pos: [], hand: '', leak: '', hf: 'alle', hn: 50, auf: false, ex: false, exu: 'wahl', exm: '', pf: {sb: 10, bb: 10, ante: 0, ev: 'chip', andere: '', preise: '50 30 20', wer: 'push'}};
const SV_TAB = [
    ['ov', 'Übersicht'],
    ['leaks', 'Leaks'],
    ['matrix', 'Hand-Matrix'],
    ['trend', 'Fortschritt'],
    ['street', 'Streets'],
    ['hands', 'Hände']
  ],
  SV_ZEIT = [
    ['all', 'Alle'],
    ['30', '30 Tage'],
    ['7', '7 Tage'],
    ['l500', 'Letzte 500']
  ];
/* Bedeutung und Folge je Kennzahl für die Hinweise */
const ST_DEF = {
  vpip: ['VPIP', 'Wie oft du freiwillig Chips in den Pot legst', 'Zu hoch: du spielst schwache Hände. Zu niedrig: du verschenkst gute Spots.'],
  rfi: ['RFI', 'Raise First In: wie oft du raist, wenn alle vor dir gefoldet haben', 'Zu hoch: du eröffnest schwache Hände. Zu niedrig: du lässt die Blinds liegen.'],
  ats: ['Steal', 'Raise aus CO, BTN oder SB, wenn alle vor dir gefoldet haben', 'Zu niedrig: du lässt die Blinds zu oft liegen.'],
  tb: ['3-Bet', 'Wie oft du einen Raise noch einmal raist', 'Zu niedrig: Gegner können gegen dich fast alles raisen.'],
  f3: ['Fold gegen 3-Bet', 'Wie oft du deinen Raise nach einer 3-Bet aufgibst', 'Zu hoch: Gegner gewinnen mit jeder 3-Bet sofort.'],
  fb4: ['4-Bet', 'Wie oft du nach einer 3-Bet noch einmal raist', 'Zu niedrig: nur starke Hände, leicht zu lesen.'],
  wt: ['WTSD', 'Wie oft du nach dem Flop bis zum Showdown bleibst', 'Zu hoch: oft zu viele Calls am Turn und River.'],
  wsd: ['W$SD', 'Wie oft du am Showdown gewinnst', 'Niedrig bei hohem WTSD: du zahlst mit schwächeren Händen aus.'],
  cb: ['C-Bet', 'Bet als letzter Aggressor der Street davor', 'Zu hoch: leicht anzugreifen. Zu niedrig: du verschenkst Pots.'],
  agg: ['Aggression', 'Anteil Bet, Raise und All-in an allen deinen Zügen', 'Zu niedrig: Gegner sehen billig die nächste Karte.'],
  fcb: ['Fold gegen C-Bet', 'Wie oft du auf eine C-Bet foldest', 'Zu hoch: Gegner gewinnen mit jeder Bet sofort.'],
  q: ['Qualität', 'Durchschnitt aus den fünf Stufen, 100 = immer der beste Zug', 'Steigt sie, verlierst du weniger, egal wie die Karten fallen.'],
  f: ['Fehlerquote', 'Anteil der Züge, die als Fehler oder Patzer zählen', 'Diese Züge kosten am meisten.'],
  l: ['EV-Verlust', 'Was deine Züge gegenüber dem besten Zug kosten', 'Unabhängig vom Kartenglück.']
};
const stN = (n, a, b) => `${fmt(n)} ${n === 1 ? a : b}`;
const stGeldK = (x, ev) => (x == null ? '–' : stGeld(x, ev, Math.abs(x) >= 100 ? 0 : Math.abs(x) >= 10 ? 1 : Math.abs(x) >= 0.1 || x === 0 ? 2 : ev === 'icm' ? 4 : 3));
const stDatum = ts => (ts ? new Date(ts).toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: '2-digit'}) : 'ohne Datum');

/* ---------- Daten holen (gemerkt, solange sich nichts ändert) ---------- */
const STC = {k: '', a: [], hand: new Map()};
const stSit2 = x => {
  const d = x.sc && typeof ICMD !== 'undefined' && ICMD.sc[x.sc];
  if (!d) return null;
  const p = d.pv || (ICMD.pays.find(y => y.k === d.pk) || {}).p;
  return p ? {st: d.st, pay: p} : null;
};
function stAlle() {
  const im = [],
    /* das Review schreibt Bewertungen in denselben Eintrag: Anzahl und Stufen gehören zur Prüfung */
    zst = R => (R && R.d ? Object.values(R.d).reduce((s, y) => s + 10 + (y.q || 0), 1) : 0);
  let sum = 0;
  for (const id in RV.t || {}) for (const H of RV.t[id].hands || []) im.push(H);
  for (const H of im) sum += zst(RV.res[H.id]);
  const L = LOG[LOG.length - 1],
    k = [LOG.length, L ? L.ts : 0, im.length, sum, LSG.length, STC.ls || 0].join('|');
  if (k === STC.k) return STC.a;
  const a = [];
  for (const r of LOG) {
    const x = stAusLog(r);
    if (x) a.push(stVergleich(x, stSit2));
  }
  for (const H of im) {
    const res = RV.res[H.id],
      c = STC.hand.get(H.id);
    let r = c && c.res === zst(res) && c.ls === STC.ls ? c.r : null;
    if (!r) {
      try {
        r = stAusHand(H, rvPos(H), res).map(x => stVergleich(x, stSit2));
      } catch (e) {
        r = []; /* unlesbare Hand: lieber keine als falsche Werte */
      }
      STC.hand.set(H.id, {res: zst(res), ls: STC.ls, r});
    }
    for (const x of r) a.push(x);
  }
  a.sort((x, y) => x.ts - y.ts);
  STC.k = k;
  STC.a = a;
  return a;
}
function stAuswahl() {
  const alle = stAlle(),
    B = {o: SV.o, ev: SV.ev, kz: SV.kz},
    grund = stFiltern(alle, B),
    z = {};
  for (const x of grund) if (!x.hand) z[stNG(x.n)] = (z[stNG(x.n)] || 0) + 1;
  const gr = Object.keys(ST_NG)
    .sort((a, b) => 'x' === a || ('x' !== b && a - b))
    .filter(k => z[k]);
  let ng = SV.ng;
  if (ng) ng = ng.filter(k => z[k] || SV.leak);
  if (!ng) {
    const g = gr.filter(k => k !== 'x').sort((a, b) => z[b] - z[a])[0] || gr[0];
    ng = g ? [g] : [];
  }
  const F = Object.assign({}, B, {ng, sg: SV.sg, m: SV.o === 't' ? SV.m : [], z: SV.z && SV.o === 't'}, SV.zeit === 'l500' ? {letzte: 500} : SV.zeit === 'all' ? {} : {tage: +SV.zeit}),
    rows = stFiltern(alle, F),
    dec = rows.filter(x => !x.hand),
    ein = ng.length === 1 && ng[0] !== 'x' ? ng[0] : '';
  return {alle, grund, rows, dec, hd: rows.filter(x => x.hand), z, gr, ng, ein, F, PS: ein ? TABLES[{2: 2, 5: 5, 6: 6, 9: 9}[ein]] : []};
}

/* ---------- Leiste ---------- */
function stLeiste(D) {
  const zahl = (o, ev) => D.alle.reduce((s, x) => s + (x.o === o && x.ev === ev ? 1 : 0), 0),
    m = {};
  for (const x of D.grund) if (!x.hand) m[x.m] = (m[x.m] || 0) + 1;
  const hz = new Set(D.rows.filter(x => x.i).map(x => x.i)).size,
    aktiv = [SV.o === 't' && SV.kz === 'nur' && 'Training', SV.sg.length && 'Stack', SV.m.length && 'Herkunft', SV.zeit !== 'all' && 'Zeitraum', SV.z && 'zufällig'].filter(Boolean).length;
  const unk = SV.o === 'i' && SV.ev === 'icm';
  return `<div class="stz1">
    ${stSeg('s-o', 'Ursprung der Daten', [['t', 'Trainer'], ['i', 'Import']], SV.o)}
    ${stSeg('s-ev', 'Bewertung', [['chip', 'Chip-EV<small>Cash</small>'], ['icm', 'ICM<small>Turnier</small>']], SV.ev)}
    <p class="stbasis" id="s-basisz" aria-live="polite"><b>${stN(D.dec.length, 'Entscheidung', 'Entscheidungen')}</b><span>${hz ? stN(hz, 'Hand', 'Hände') + ' · ' : ''}${SV.o === 't' ? 'Trainer' : 'Import'} · ${unk ? 'ICM unbekannt' : SV.ev === 'icm' ? 'ICM in Buy-ins' : 'Chip-EV in bb'}</span></p>
    <button class="chip stfauf" id="s-auf" aria-expanded="${SV.auf}" aria-controls="s-filter">Filter${aktiv ? ` (${aktiv})` : ''}</button>
    <button class="chip" id="s-ex" aria-expanded="${SV.ex}" aria-controls="s-export">Export</button>
  </div>
  ${SV.ex ? stExport(D) : ''}
  <div class="stz2${SV.auf ? ' offen' : ''}" id="s-filter">
    <div class="stf"><span>Spieler</span>${stChips('s-ng', 'Spieler am Tisch', D.gr.length ? D.gr.map(k => [k, ST_NG[k], `${fmt(D.z[k])} Entscheidungen`]) : [['x', 'keine Daten']], D.ng)}</div>
    <div class="stf"><span>Stack in bb</span>${stChips('s-sg', 'Effektiver Stack in bb', ST_SG.map((l, i) => [i, l]), SV.sg)}</div>
    <div class="stf"><span>Zeitraum</span>${stSeg('s-zeit', 'Zeitraum', SV_ZEIT, SV.zeit)}</div>
    ${SV.o === 't' && Object.keys(m).length > 1 ? `<div class="stf"><span>Herkunft</span>${stChips('s-m', 'Herkunft im Trainer', Object.keys(ST_M).filter(k => m[k]).map(k => [k, ST_M[k]]), SV.m)}</div>` : ''}
    ${SV.o === 't' ? `<div class="stf"><span>Preflop</span>${stChips('s-z', 'Preflop-Hände', [['z', 'Nur zufällig ausgeteilte', 'Ohne Hände, die der Drill gezielt ausgesucht hat']], SV.z ? ['z'] : [])}</div>` : ''}
    ${SV.o === 't' && D.alle.some(x => x.ev === SV.ev && trIstKz(x)) ? `<div class="stf"><span>„Meine Fehler üben“</span>${stSeg('s-kz', 'Spots aus „Meine Fehler üben“', [['ohne', 'nicht mitzählen'], ['nur', 'nur diese']], SV.kz)}</div>` : ''}
  </div>
  ${unk && zahl('i', 'icm') ? '<p class="sthin">ICM unbekannt: In den Handdateien fehlen Auszahlung und die Stacks der anderen Tische. Deshalb gibt es hier keinen Vergleich mit GTO.</p>' : ''}`;
}
/* ---------- Export ---------- */
const stExWas = D => {
  if (SV.exu === 'alles') return 'Alles: Trainer und Import, Chip-EV und ICM, jeweils getrennt ausgewiesen';
  const t = [EX_O[SV.o], EX_EV[SV.ev], D.ng.map(k => ST_NG[k]).join(', ')];
  if (SV.sg.length) t.push(`Stack ${SV.sg.slice().sort().map(i => ST_SG[i]).join(', ')} bb`);
  if (SV.zeit !== 'all') t.push(SV_ZEIT.find(z => z[0] === SV.zeit)[1]);
  if (SV.o === 't' && SV.m.length) t.push(SV.m.map(k => ST_M[k]).join(', '));
  if (SV.o === 't' && SV.z) t.push('nur zufällig ausgeteilte Preflop-Hände');
  if (SV.o === 't' && D.alle.some(trIstKz)) t.push(SV.kz === 'nur' ? 'nur Spots aus „Meine Fehler üben“' : 'ohne Spots aus „Meine Fehler üben“');
  return t.filter(Boolean).join(' · ');
};
const stFehler = rows => feSammeln(rows, Object.values(RV.t || {}).flatMap(T => T.hands || []).map(H => ({H, pos: rvPos(H), res: RV.res[H.id]})), HVS.map);
const stExRows = D => (SV.exu === 'alles' ? D.alle : D.rows);
function stExport(D) {
  const n = stExRows(D).reduce((s, x) => s + (x.hand ? 0 : 1), 0),
    aus = n ? '' : ' disabled',
    f = feAnzahl(stFehler(stExRows(D)));
  return `<div class="stexp" id="s-export">${stSeg('s-exu', 'Umfang', [['wahl', 'Aktuelle Auswahl'], ['alles', 'Alles']], SV.exu)}
    <p><b>${stN(n, 'Entscheidung', 'Entscheidungen')}</b><span>${stExWas(D)}</span></p>
    <div class="strow"><button class="chip haupt" id="s-exx"${aus}>Excel-Datei</button><button class="chip" id="s-exc"${aus} title="Eine Tabelle mit jeder Entscheidung, auch für andere Programme">Nur Züge als CSV</button><button class="chip" id="s-exf"${f.fehler ? '' : ' disabled'} title="Textdatei: jeder Fehler mit der ganzen Hand und der Lösung">Alle Fehler mit Hand History (${fmt(f.fehler)})</button></div>
    <p class="lbl" id="s-exm" role="status">${SV.exm || 'Die Excel-Datei enthält Übersicht, Kennzahlen, Leaks, Verlauf, Hand-Matrix und alle Züge.'}${f.alt && !SV.exm ? ` Hand History: ${stN(f.haende, 'Hand', 'Hände')} vollständig. Zu ${fmt(f.alt)} älteren Fehlern (vor Version 156) fehlen Board und genaue Karten.` : ''}</p></div>`;
}
async function stExSpeichern(art) {
  const D = stAuswahl(),
    rows = stExRows(D),
    name = `chip-compass-${art === 'txt' ? 'fehler' : 'statistik'}-${SV.exu === 'alles' ? 'alles' : `${SV.o === 't' ? 'trainer' : 'import'}-${SV.ev === 'icm' ? 'icm' : 'chip-ev'}`}-${dateiZeit()}.${art}`;
  try {
    await dateiSpeichern(name, art === 'txt' ? new Blob([feText(stFehler(rows), stExWas(D), window.ptVersion || '')], {type: 'text/plain;charset=utf-8'}) : art === 'csv' ? new Blob([exCsv(exZuege(rows))], {type: 'text/csv;charset=utf-8'}) : await exXlsx(exMappe(rows, stExWas(D), window.ptVersion || '')));
    /* am Handy meldet die App selbst, ob gespeichert wurde */
    SV.exm = window.PTAndroid ? '' : `✓ ${name} liegt in deinem Download-Ordner.`;
  } catch (e) {
    SV.exm = 'Das hat nicht geklappt: ' + stEsc((e && e.message) || e);
  }
  if (SV.ex) renderStats();
}
/* leere Auswahl: Knöpfe zu den anderen Bereichen, in denen etwas steht */
function stWoanders() {
  const z = {};
  for (const x of stAlle()) if (!x.hand && !(x.o === SV.o && x.ev === SV.ev)) z[x.o + '|' + x.ev] = (z[x.o + '|' + x.ev] || 0) + 1;
  const k = ['t|chip', 't|icm', 'i|chip', 'i|icm'].filter(y => z[y]);
  return k.length ? `<p class="stsatz">Hier stehen Entscheidungen:</p><div class="strow">${k.map(y => `<button class="chip" id="s-zu-${y.replace('|', '-')}" data-woan="${y}">${EX_O[y[0]]} · ${EX_EV[y.slice(2)]} (${fmt(z[y])})</button>`).join('')}</div>` : '';
}
const stLeer = t => `<section class="scard wide stleer" style="margin-top:12px"><h3>${t || 'Noch keine Daten für diese Auswahl'}</h3><p class="stsatz">${SV.o === 'i' ? 'Lies Handdateien im Review ein oder ändere die Filter.' : 'Spiele ein paar Hände oder ändere die Filter.'}</p>${SV.sg.length || SV.m.length || SV.zeit !== 'all' || SV.z || SV.ng ? '<button class="chip" id="s-alles">Filter zurücksetzen</button>' : ''}${t ? '' : stWoanders()}</section>`;

/* Quelle des Vergleichs für die vierte Zeile der Hinweise */
function stQuelle(rows) {
  const c = {B: 0, N: 0, I: 0};
  for (const x of rows) if (c[x.gs] != null) c[x.gs]++;
  return Object.keys(c).filter(k => c[k]).sort((a, b) => c[b] - c[a]).map(k => ST_GS[k]).join(' und ') || 'Noch kein GTO-Vergleich';
}
/* ---------- Übersicht ---------- */
const stBalken = (z, def, gs, min = 20) => {
  const y = stW(z),
    ziel = z.go >= min && z.go >= z.o * 0.5 ? z.g / z.go : null;
  if (y.o < min) return `<div class="stb klein"${tipA(def[1], `Bisher ${y.o} Gelegenheiten`, `Ab ${min} wird der Wert gezeigt.`)}><span>${def[0]}</span><i class="spur"></i><b>–</b><small>${y.o} von ${min}</small></div>`;
  const /* gesichert und mindestens 3 Punkte daneben */
    ab = ziel == null ? '' : y.lo > ziel && y.w - ziel >= 0.03 ? 'hoch' : y.hi < ziel && ziel - y.w >= 0.03 ? 'tief' : 'ok';
  return `<div class="stb"${tipA(def[1], `Du: ${stP(y.w)}${ziel != null ? ` · Ziel: ${stP(ziel)}` : ' · noch kein GTO-Vergleich'}`, def[2], `${fmt(y.n)} von ${fmt(y.o)} Gelegenheiten (${stP(y.lo)} bis ${stP(y.hi)}) · ${ziel != null ? gs : 'ohne Vergleich'}`)}><span>${def[0]}</span><i class="spur"><i class="spann" style="left:${y.lo * 100}%;width:${(y.hi - y.lo) * 100}%"></i>${ziel != null ? `<i class="zielm" style="left:${ziel * 100}%"></i>` : ''}<i class="ich" style="left:${y.w * 100}%"></i></i><b>${stP(y.w)}</b><small>${ziel != null ? `${{hoch: '▲', tief: '▼', ok: '✓'}[ab]} Ziel ${stP(ziel)}` : 'kein Ziel'}</small></div>`;
};
function stKennzahlen(D, Q) {
  const o = [],
    ein = SV.ev === 'icm' ? 'Buy-ins' : 'bb',
    qu = stQuelle(D.dec);
  if (Q.n) {
    const pm = 1.96 * Q.accSe;
    o.push(stZahl(Math.round(Q.acc), 'Qualität (0–100)', Q.n < LEAKMIN ? 'wenig Daten' : `${{good: 'gut', mid: 'mittel', bad: 'schwach'}[stQF(Q.acc)]} · ± ${Math.max(1, Math.round(pm))}`, tipA(ST_DEF.q[1], `Du: ${fmt(Math.round(Q.acc * 10) / 10)} · Ziel: 100`, ST_DEF.q[2], `${fmt(Q.n)} bewertete Züge · ${qu}`), Q.n >= LEAKMIN ? stQF(Q.acc) : ''));
    o.push(stZahl(stP(Q.f.w), 'Fehlerquote', `wahrscheinlich ${stP(Q.f.lo)} bis ${stP(Q.f.hi)}`, tipA(ST_DEF.f[1], `Du: ${stP(Q.f.w, 1)} · Ziel: 0 %`, ST_DEF.f[2], `${fmt(Q.f.n)} von ${fmt(Q.f.o)} Zügen · ${qu}`)));
    o.push(stZahl(Q.ln ? stGeldK(Q.lm * 100, SV.ev).replace(' ' + ein, '') : '–', `${ein} Verlust je 100 Züge`, Q.ohne ? `${fmt(Q.ohne)} ohne Wert` : SV.ev === 'icm' ? 'Preisgeld' : '', tipA(ST_DEF.l[1], `Du: ${stGeldK(Q.ln ? Q.lm * 100 : null, SV.ev)} je 100 Züge · Ziel: 0`, ST_DEF.l[2], `${fmt(Q.ln)} Züge mit Wert · ${qu}`)));
  }
  if (D.hd.length) {
    const s = stMittel(D.hd.map(x => x.net)),
      eng = s.n >= 100;
    o.push(stZahl(eng ? signed(Math.round(s.m * 100)) : '–', 'bb je 100 Hände (Ergebnis)', eng ? `± ${fmt(Math.round(196 * s.se))} durch Zufall` : `${s.n} von 100 Händen`, tipA('Gewonnene oder verlorene Chips, mit Kartenglück', eng ? `Du: ${signed(Math.round(s.m * 100))} bb je 100 Hände` : 'Ab 100 Händen', 'Schwankt stark. Für Fortschritt zählt die Qualität.', `${fmt(s.n)} Hände`)));
  }
  return o.length ? `<div class="kpis">${o.join('')}</div>` : '';
}
function stPosWerte(D) {
  const o = {};
  for (const p of D.PS) {
    const r = D.dec.filter(x => x.st === 0 && x.p === p);
    const e = r.filter(x => x.erste),
      a = stAnteil(e.filter(x => x.ag).length, e.length),
      g = e.filter(x => x.gs && x.g),
      ziel = g.length >= 20 ? g.reduce((s, x) => s + x.g[0], 0) / g.length : null,
      ri = ziel == null ? '' : a.lo > ziel && a.w - ziel >= 0.03 ? 'aggro' : a.hi < ziel && ziel - a.w >= 0.03 ? 'passiv' : 'ok';
    o[p] = a.o >= 10 ? {txt: stP(a.w), cls: ri, tip: tipA(`Wie oft du am ${p} vor dem Flop raist`, `Du: ${stP(a.w)}${ziel != null ? ` · Ziel: ${stP(ziel)}` : ' · noch kein GTO-Vergleich'}`, {aggro: 'Zu aggressiv für diese Position.', passiv: 'Zu passiv für diese Position.', ok: 'Passt zur Lösung.'}[ri], `${a.o} erste Entscheidungen · ${stQuelle(g)}`)} : {txt: a.o ? `${a.o} H.` : '–', cls: 'klein', tip: tipA(`${p}: bisher ${a.o} Entscheidungen, ab 10 wird ein Wert gezeigt.`)};
  }
  return o;
}
const ST_RLEG = stLeg([['q-passiv', '◀ zu passiv'], ['q-ok', '✓ passt'], ['q-aggro', '▶ zu aggressiv']]);
function stOv(D) {
  if (!D.dec.length && !D.hd.length) return stLeer();
  const Q = stQual(D.dec),
    L = stLeaks(D.dec),
    leak = L.filter(x => x.ist),
    S = stHud(D.rows),
    qu = stQuelle(D.dec);
  let h = stKennzahlen(D, Q) + '<div class="sgrid">';
  if (leak.length) h += stLeakKarte(leak[0], D, 'Dein größter Leak', 'gross');
  else
    h += stKarte(
      'Dein größter Leak',
      `<p class="stsatz">${Q.n ? `Noch keiner gesichert. Ein Leak zählt erst ab ${LEAKMIN} gleichen Spots und deutlicher Abweichung.` : 'Noch kein GTO-Vergleich für diese Auswahl.'}</p>${Q.n && L[0] ? `<p class="lbl">Am nächsten dran: ${L[0].titel} (${L[0].n} von ${LEAKMIN} Spots)</p>` : ''}`
    );
  const V = stVerlauf(D.dec, stFenster(Q.n));
  if (Q.n) h += stKarte('Wirst du besser?', stQualDia(V, D) || `<p class="stsatz">Ab 40 bewerteten Zügen siehst du hier die Kurve. Bisher ${Q.n}.</p>`, '', stTrendSatz(D.dec));
  if (D.ein) h += stKarte('Wie oft du raist, je Position', stTisch(D.ein, [], stPosWerte(D)) + ST_RLEG, 'stposk', 'Klick auf eine Position öffnet ihre Hand-Matrix.');
  h += stKarte(
    'Dein Stil vor dem Flop',
    ['vpip', 'rfi', 'tb', 'ats', 'f3', 'fb4'].map(k => stBalken(S[k], ST_DEF[k], qu)).join('') + stLeg([['l-ich', 'Du'], ['l-spann', 'wahrscheinlicher Bereich'], ['l-ziel', 'Ziel der Lösung']]),
    '',
    (D.dec.some(x => x.gs && x.g && !x.st) ? 'Das Ziel gilt für genau die Hände, die du bekommen hast.' : 'Ziele erscheinen, sobald neue bewertete Züge dazukommen.') + ' Maus darüber oder antippen erklärt jede Zeile.'
  );
  if (Q.ln) {
    const st = [0, 1, 2, 3].map(s => stQual(D.dec.filter(x => x.st === s))),
      mx = Math.max(...st.map(x => x.sum), 1e-9);
    h += stKarte(
      'Wo du verlierst',
      st.map((q, i) => (q.n ? `<div class="stv"${tipA(`Summe aller EV-Verluste am ${ST_STR[i]}`, `${stGeldK(q.ln ? q.sum : null, SV.ev)} in ${fmt(q.ln)} Zügen`, `Im Schnitt ${stGeldK(q.lm, SV.ev)} je Zug, Qualität ${Math.round(q.acc)}`, stQuelle(D.dec.filter(x => x.st === i)))}><span>${ST_STR[i]}</span><i class="spur"><i style="width:${(q.sum / mx) * 100}%"></i></i><b>${stGeldK(q.ln ? q.sum : null, SV.ev)}</b></div>` : '')).join('')
    );
  }
  return h + '</div>';
}
/* gleitender Durchschnitt: wächst mit der Datenmenge, damit die Kurve ruhig bleibt */
const stFenster = n => (n > 1000 ? Math.min(400, Math.round(n / 20)) : Math.min(50, Math.max(10, Math.floor(n / 4))));
function stQualDia(V, D, breit) {
  if (V.P.length < 10) return '';
  const M = TRN.s.filter(s => s.k.startsWith(SV.ev + '|')).map((s, i) => {
    const j = V.rows.findIndex(x => x.ts >= s.t0);
    return j < 0 ? null : [j + 1, stKeyText(s.k).titel, i + 1];
  }).filter(Boolean);
  return stLinie([{name: 'Qualität', cls: '', pts: V.P.map(p => [p[0], p[1], `Zug ${fmt(p[0])} · ${stDatum(p[2])}`])}], {fmtY: y => fmt(Math.round(y)), fmtX: x => `Zug ${fmt(x)}`, yMin: 0, yMax: 100, marken: SV.o === 't' ? M : [], label: `Qualität, Durchschnitt der letzten ${V.w} Züge`, W: breit ? 1400 : 760});
}
function stTrendSatz(rows) {
  const T = stTrend(rows);
  if (!T) return `Für einen sicheren Trend braucht es 120 bewertete Züge. Bisher ${rows.filter(x => x.q != null && x.gs).length}.`;
  const d = Math.round(Math.abs(T.d) * 10) / 10;
  return T.sicher ? `${T.d > 0 ? '▲ Ja, du bist besser geworden' : '▼ Zuletzt schlechter'}: Qualität ${Math.round(T.vor.m)} → ${Math.round(T.nach.m)}.` : `Bisher kein sicherer Unterschied (${fmt(d)} Punkte, kann Zufall sein).`;
}

/* ---------- Leaks ---------- */
const ST_SI = ['niedrig', 'mittel', 'hoch'];
function stLeakKarte(L, D, titel, cls = '') {
  const s = trStatus(L.k, D.grund),
    r = L.dir && ST_RICHT[L.dir],
    g = trGrund(L.k),
    AK = {agg: L.st === 0 ? 'Raise' : 'Bet oder Raise', call: L.st === 0 ? 'Call' : 'Check oder Call', fold: 'Fold'},
    v = L.abw,
    zeile = v
      ? `<div class="stvgl"><span>${AK[v.a]}</span><b>${stP(v.ich)}</b><small>du</small><b>${stP(v.soll)}</b><small>Ziel</small><i class="spur"><i class="zielm" style="left:${v.soll * 100}%"></i><i class="ich" style="left:${v.ich * 100}%"></i></i></div>`
      : `<div class="stvgl"><span>Fehler</span><b>${stP(L.Q.f.w)}</b><small>du</small><b>0 %</b><small>Ziel</small><i class="spur"><i class="zielm" style="left:0"></i><i class="ich" style="left:${L.Q.f.w * 100}%"></i></i></div>`;
  return `<section class="scard stleak ${cls}" data-leak="${stEsc(L.k)}">
    ${titel ? `<h3>${titel}</h3>` : ''}
    <div class="stlk"><b class="stlt">${L.titel}</b>${L.tisch ? `<small>${L.tisch}</small>` : ''}<span class="ststat ${s}">${TRSTAT[s][1]} ${TRSTAT[s][0]}</span></div>
    <div class="stko"${tipA('EV-Verlust mal Häufigkeit in deiner Auswahl', L.kosten != null ? `${stGeldK(L.kosten, L.ev)} in ${fmt(L.n)} Spots` : 'Verlust nicht bekannt', L.schaetz ? 'Schätzung: Bei einem Teil der Züge fehlt der genaue Wert.' : 'Diese Kosten verschwinden, wenn du hier richtig spielst.', `${fmt(L.n)} Spots · ${ST_GS[L.gs]}`)}><b>${L.kosten != null ? (L.schaetz ? '≈ ' : '') + stGeldK(L.kosten, L.ev) : 'Kosten unbekannt'}</b><span>verloren in ${fmt(L.n)} Spots</span>${r ? `<span class="strich ${r[2]}">${r[1]} ${r[0]}</span>` : ''}</div>
    ${zeile}
    <p class="stsatz">${stRat(L)}</p>
    <div class="stfuss"><button class="haupt" data-train="${stEsc(L.k)}"${g ? ' disabled' : ''}>Jetzt trainieren</button><span class="stsich"${tipA('Wie sicher dieser Leak ist', `${ST_SI[L.sicher]}: ${fmt(L.n)} Spots`, 'Hoch ab 150 Spots mit berechneter Lösung, mittel ab 60.', ST_GS[L.gs])}><i class="pp n${L.sicher}" aria-hidden="true"><i></i><i></i><i></i></i>Sicherheit ${ST_SI[L.sicher]}</span><span class="stgs ${L.gs}">${ST_GS[L.gs]}</span></div>
    ${g ? `<p class="lbl">${g}</p>` : ''}${stVorNach(L.k, D)}</section>`;
}
function stVorNach(k, D) {
  const v = trVergleich(k, D.grund);
  if (!v || SV.tab !== 'leaks') return '';
  if (!v.vor.n) return `<p class="lbl">Seit dem Training: ${stN(v.nach.n, 'Spot', 'Spots')}. Vorher gab es noch keine.</p>`;
  const z = q => (q.n ? `${Math.round(q.acc)}` : '–');
  return `<div class="stvn"><h4>Vorher / Nachher</h4><table><tr><th></th><th>vor dem Training</th><th>seitdem</th></tr><tr><td>Qualität</td><td>${z(v.vor)}</td><td><b>${z(v.nach)}</b></td></tr><tr><td>Fehlerquote</td><td>${stP(v.vor.f.w)}</td><td><b>${stP(v.nach.f.w)}</b></td></tr><tr><td>Spots</td><td>${fmt(v.vor.n)}</td><td>${fmt(v.nach.n)}</td></tr></table>${v.nach.n < LEAKMIN ? `<p class="lbl">Noch ${LEAKMIN - v.nach.n} Spots bis zu einem belastbaren Vergleich.</p>` : ''}</div>`;
}
/* Leak-Landkarte: Position × Situation (bzw. Street × Pot-Art), Farbe = Kosten */
function stKarteLeaks(L, D) {
  /* je Tabelle eine eigene Farbskala, sonst verschwinden die kleinen Pots vor dem Flop neben den großen danach */
  const mxv = f => Math.max(...L.filter(x => x.n >= LEAKMIN && f(x)).map(x => x.kosten || 0), 1e-9),
    mxp = mxv(x => SV.ev === 'icm' || x.st === 0),
    mxs = mxv(x => x.st > 0),
    ng = D.ein,
    zelle = k => {
      const l = L.find(x => x.k === k);
      if (!l) return '<td class="leer">–</td>';
      const w = Math.min(1, (l.kosten || 0) / (SV.ev === 'icm' || l.st === 0 ? mxp : mxs)),
        kl = l.n < LEAKMIN;
      return `<td><button data-lk="${stEsc(k)}" class="${kl ? 'wenig' : ''}${SV.leak === k ? ' an' : ''}" style="--w:${kl ? 0 : Math.round(w * 78)}%" aria-label="${stEsc(l.titel)}: ${stGeldK(l.kosten, l.ev)}, ${l.n} Spots"${tipA(l.titel, `Verlust: ${stGeldK(l.kosten, l.ev)} · Qualität ${Math.round(l.Q.acc)}`, kl ? `Zu wenig Daten für ein Urteil (ab ${LEAKMIN} Spots).` : l.ist ? 'Gesicherter Leak.' : 'Kein gesicherter Leak.', `${l.n} Spots · ${ST_GS[l.gs]}`).replace(' tabindex="0"', '')}>${l.kosten == null ? '?' : stGeldK(l.kosten, l.ev).replace(/ (bb|Buy-ins)$/, '')}</button></td>`;
    };
  let h = `<div class="stkarte"><table style="--n:${D.PS.length}"><tr><th></th>${D.PS.map(p => `<th>${p}</th>`).join('')}</tr>`;
  for (const t of ['rfi', 'open', '3bet', '4bet']) h += `<tr><th>${ST_T[t]}</th>${D.PS.map(p => zelle([SV.ev, 0, t, p, ng].join('|'))).join('')}</tr>`;
  if (SV.ev === 'icm') for (const s of [1, 2, 3]) h += `<tr><th>${ST_STR[s]}</th>${D.PS.map(p => zelle([SV.ev, s, p, '', ng].join('|'))).join('')}</tr>`;
  h += '</table>';
  if (SV.ev === 'chip') {
    const pt = ['srp', '3b', '4b', 'limp', 'mw'];
    h += `<table style="--n:5"><tr><th></th>${pt.map(p => `<th>${ST_POT[p]}</th>`).join('')}</tr>${[1, 2, 3].map(s => `<tr><th>${ST_STR[s]}</th>${pt.map(p => zelle([SV.ev, s, p, '', ng].join('|'))).join('')}</tr>`).join('')}</table>`;
  }
  return h + `</div>${stLeg([['k-0', 'kostet nichts'], ['k-1', `am teuersten${SV.ev === 'icm' ? ' (Buy-ins)' : ' in der Tabelle (bb)'}`], ['k-w', `unter ${LEAKMIN} Spots`]])}`;
}
function stTabLeaks(D) {
  if (!D.dec.length) return stLeer();
  const L = stLeaks(D.dec);
  if (!L.length) return stLeer('Noch kein GTO-Vergleich für diese Auswahl');
  const ist = L.filter(x => x.ist),
    /* „Behoben“ rutscht nicht einfach aus der Liste, sondern bleibt mit Vergleich sichtbar */
    tr = [...new Set(TRN.s.map(x => x.k))].map(k => L.find(x => x.k === k)).filter(x => x && !x.ist),
    wahl = SV.leak && L.find(x => x.k === SV.leak && !ist.includes(x) && !tr.includes(x)),
    rest = L.filter(x => !x.ist && x.n < LEAKMIN && x.Q.f.n).slice(0, 5);
  let h = '<div class="sgrid">' + (SV.o === 't' ? kzKarte(SV.ev) : '');
  h += stKarte('Leak-Landkarte', D.ein ? stKarteLeaks(L, D) : '<p class="stsatz">Wähle oben genau eine Spielerzahl, dann passen die Positionen zusammen.</p>', 'wide', D.ein ? 'Je kräftiger das Rot, desto mehr hast du dort insgesamt verloren. Klick zeigt den Spot.' : '');
  if (wahl) h += stLeakKarte(wahl, D, 'Ausgewählter Spot');
  h += ist.map((x, i) => stLeakKarte(x, D, `Leak ${i + 1}`)).join('') + tr.map(x => stLeakKarte(x, D, 'Trainiert')).join('');
  if (!ist.length) h += stKarte('Keine gesicherten Leaks', `<p class="stsatz">Ein Leak zählt erst ab ${LEAKMIN} gleichen Spots und deutlicher Abweichung.</p>`);
  if (rest.length) h += stKarte('Noch zu wenig Daten', rest.map(x => `<div class="stzl"><span>${x.titel}</span><small>${x.Q.f.n} Fehler in ${x.n} Spots</small></div>`).join(''), '', `Ab ${LEAKMIN} Spots wird daraus ein Urteil.`);
  h += stWo(D);
  return h + '</div>';
}
/* Aufschlüsselung nach einem Merkmal, nur mit genügend Daten eingefärbt */
const ST_WO = [
  ['pt', 'Pot-Art', x => x.st && (ST_POT[x.pt] || x.pt)],
  ['lage', 'Lage', x => (x.st && x.ip != null ? (x.ip ? 'in Position' : 'ohne Position') : '')],
  ['tx', 'Board', x => x.st && x.tx],
  ['hs', 'Handstärke', x => x.st && x.hs],
  ['a', 'Eigene Aktion', x => ({raise: 'Raise', allin: 'All-in', bet: 'Bet', call: 'Call', check: 'Check', fold: 'Fold', limp: 'Limp'})[x.a] || ''],
  ['v', 'Gegner sitzt', x => !x.st && x.v],
  ['sg', 'Stack', x => (x.sg.length === 1 ? ST_SG[x.sg[0]] + ' bb' : '')]
];
function stWo(D) {
  const da = ST_WO.filter(w => D.dec.some(x => x.gs && x.q != null && w[2](x)));
  if (!da.length) return '';
  const w = da.find(y => y[0] === SV.wo) || da[0],
    m = {};
  for (const x of D.dec) {
    const t = x.gs && x.q != null && w[2](x);
    if (!t) continue;
    for (const y of Array.isArray(t) ? t : [t]) (m[y] = m[y] || []).push(x);
  }
  const r = Object.entries(m).map(([k, v]) => [k, stQual(v)]).sort((a, b) => a[1].acc - b[1].acc);
  return stKarte(
    'Wo genau?',
    stSeg('s-wo', 'Merkmal', da.map(y => [y[0], y[1]]), w[0]) +
      r.map(([k, q]) => `<div class="stv qu ${q.n < LEAKMIN ? 'klein' : stQF(q.acc)}"${tipA(stEsc(k), `Qualität ${Math.round(q.acc)} · Fehlerquote ${stP(q.f.w)}`, q.ln ? `Verlust ${stGeldK(q.lm, SV.ev)} je Zug` : '', `${fmt(q.n)} Züge`)}><span>${stEsc(k)}</span><i class="spur"><i style="width:${q.acc}%"></i></i><b>${Math.round(q.acc)}</b><small>${fmt(q.n)}</small></div>`).join(''),
    '',
    `Qualität je Gruppe, schwächste zuerst: grün ab 90, gelb ab 80, rot darunter. Blass: unter ${LEAKMIN} Züge. Rechts die Zahl der Züge.`
  );
}

/* ---------- Hand-Matrix ---------- */
const MWENIG = 5; /* darunter schraffiert */
function stTabMatrix(D) {
  const pf = SV.sit === 'pf',
    pos = SV.pos.filter(p => D.PS.includes(p)),
    C = stMatrix(D.rows, SV.sit, pos),
    n = C.reduce((s, c) => s + c.n, 0),
    gn = C.reduce((s, c) => s + c.gn, 0),
    erg = SV.mv === 'erg',
    ohne = !gn ? (SV.o === 'i' && SV.ev === 'icm' ? 'ICM unbekannt: ohne Auszahlung kein Vergleich' : D.dec.some(x => x.gs && x.q != null && stSit(x, SV.sit)) ? 'Zu diesen älteren Zügen ist keine GTO-Häufigkeit gespeichert, neue Züge haben sie' : 'Noch kein GTO-Vergleich für diese Auswahl') : '',
    wer = erg || !gn ? 'ich' : SV.wer;
  let h = '<div class="sgrid stmx"><section class="scard stmatrix"><h3>Hand-Matrix</h3>';
  h += stSeg('s-sit', 'Situation', ST_SIT, SV.sit);
  h += `<div class="strow">${stSeg('s-mv', 'Ansicht', [['akt', 'Aktionen'], ['agg', 'Aggression'], ['erg', 'Ergebnis']], SV.mv)}${stSeg('s-wer', 'Vergleich', [['ich', 'Ich'], ['gto', 'GTO', !gn || erg, ohne || 'Beim Ergebnis gibt es kein GTO-Ziel'], ['diff', 'Differenz', !gn || erg, ohne || 'Beim Ergebnis gibt es kein GTO-Ziel']], wer)}</div>`;
  if (!n) h += '<p class="stsatz">In dieser Situation gibt es noch keine Hände in deiner Auswahl.</p></section>';
  else {
    if (ohne) h += `<p class="lbl">${ohne}.</p>`;
    h += `<div class="grid stgrid" id="s-grid" role="group" aria-label="Hand-Matrix, mit Pfeiltasten bewegen">${C.map((c, i) => stZelle(c, i, wer)).join('')}</div>`;
    h +=
      wer === 'diff'
        ? stLeg([['q-passiv', '◀ seltener Raise als GTO'], ['q-ok', 'gleich'], ['q-aggro', '▶ öfter Raise als GTO'], ['k-w', `unter ${MWENIG} Hände`]])
        : erg
          ? stLeg([['q-plus', 'gewonnen'], ['q-minus', 'verloren'], ['k-w', `unter ${MWENIG} Hände`]])
          : SV.mv === 'agg'
            ? stLeg([['q-agg0', '0 % Raise'], ['q-agg1', '100 % Raise'], ['k-w', `unter ${MWENIG} Hände`]])
            : stLeg([['a-raise', 'Raise'], ['a-allin', 'All-in'], ['a-call', 'Call'], ['a-fold', 'Fold'], ['k-w', `unter ${MWENIG} Hände`]]);
    h += `<p class="stsatz">${erg ? 'Ergebnis in bb je 100 Hände: je Hand reines Kartenglück, erst ab Hunderten Händen aussagekräftig.' : `${stN(n, 'Entscheidung', 'Entscheidungen')}${wer !== 'ich' ? `, davon ${fmt(gn)} mit Lösung (${stQuelle(D.dec.filter(x => stSit(x, SV.sit)))})` : ''}.`}</p></section>`;
  }
  h += '<div class="stseite">';
  if (D.ein) h += stKarte('Position', stTisch(D.ein, pos, stPosSit(D)) + (pos.length ? '<button class="chip" id="s-posweg">Alle Positionen</button>' : ''), 'stposk', pos.length ? `Zeigt nur ${pos.join(', ')}.` : 'Klick filtert die Matrix, mehrere sind möglich.');
  else h += stKarte('Position', '<p class="stsatz">Wähle oben genau eine Spielerzahl, dann kannst du Positionen auswählen.</p>');
  h += stHandKarte(D, pos) + '</div>';
  h += stGruppenKarte(D) + stPFKarte();
  return h + '</div>';
}
function stPosSit(D) {
  const o = {};
  for (const p of D.PS) {
    const r = D.dec.filter(x => x.p === p && stSit(x, SV.sit)),
      a = stAnteil(r.filter(x => x.ag).length, r.length);
    o[p] = {txt: r.length >= 10 ? stP(a.w) : r.length ? r.length + ' H.' : '–', cls: r.length < 10 ? 'klein' : '', tip: tipA(`${p}: Raise oder All-in in dieser Situation`, r.length ? `Du: ${stP(a.w)}` : 'Noch keine Hände', '', `${r.length} Entscheidungen`)};
  }
  return o;
}
function stZelle(c, i, wer) {
  const nm = clsName(i),
    wenig = c.n < MWENIG,
    ag = c.n ? (c.r + c.ai) / c.n : 0;
  let bg = '',
    cl = '',
    z = '',
    txt = '';
  const mix = t => {
    const s = [];
    let x = 0;
    for (const [f, w] of t)
      if (w > 0.001) {
        s.push(`var(--${f}) ${(x * 100).toFixed(1)}% ${((x += w) * 100).toFixed(1)}%`);
      }
    return `linear-gradient(90deg,${s.join(',')})`;
  };
  if (!c.n || (wer !== 'ich' && !c.gn)) cl = 'leer';
  else if (wer === 'diff') {
    const g = c.gr / c.gn,
      d = ag - g;
    /* nur eindeutige Unterschiede kräftig */
    bg = `color-mix(in srgb,var(--${d > 0 ? 'st-aggro' : 'st-passiv'}) ${Math.round(Math.min(1, Math.abs(d)) * 100)}%,var(--st-null))`;
    cl = Math.abs(d) > 0.45 ? '' : 'hell';
    z = Math.abs(d) < 0.03 ? '=' : (d > 0 ? '+' : '−') + Math.round(Math.abs(d) * 100);
    txt = `Du ${stP(ag)} · GTO ${stP(g)} Raise`;
  } else if (SV.mv === 'erg') {
    if (!c.hn) cl = 'leer';
    else {
      const m = (c.net / c.hn) * 100;
      bg = `color-mix(in srgb,var(--${m >= 0 ? 'good' : 'bad'}) ${Math.round(Math.min(1, Math.abs(m) / 400) * 85 + 10)}%,var(--st-null))`;
      cl = Math.abs(m) > 180 ? '' : 'hell';
      z = signed(Math.round(m));
      txt = `${signed(Math.round(m))} bb je 100 Hände (${c.hn} Hände)`;
    }
  } else {
    const r = wer === 'gto' ? c.gr / c.gn : c.r / c.n,
      ai = wer === 'gto' ? 0 : c.ai / c.n,
      ca = wer === 'gto' ? c.gc / c.gn : c.c / c.n,
      f = Math.max(0, 1 - r - ai - ca);
    if (SV.mv === 'agg') {
      bg = `color-mix(in srgb,var(--raise) ${Math.round((r + ai) * 100)}%,var(--st-null))`;
      cl = r + ai > 0.45 ? '' : 'hell';
      z = Math.round((r + ai) * 100);
    } else bg = mix([['raise', r], ['allin', ai], ['call', ca], ['fold', f]]);
    txt = [['Raise', r], ['All-in', ai], ['Call', ca], ['Fold', f]].filter(y => y[1] > 0.005).map(y => `${y[0]} ${stP(y[1])}`).join(' · ');
  }
  if (wenig && cl !== 'leer') cl += ' wenig';
  const n = SV.mv === 'erg' ? c.hn : c.n;
  return `<button class="cell ${cl}${SV.hand === nm ? ' hl' : ''}" data-h="${nm}" tabindex="${(SV.hand || 'AA') === nm ? 0 : -1}" aria-label="${nm}: ${cl === 'leer' ? 'keine Daten' : txt}, ${n} Hände" style="${bg ? `background:${bg}` : ''}"${tipA(nm, txt || 'Noch keine Daten', wenig && c.n ? 'Zu wenig Hände für ein Urteil.' : '', `${stN(c.n, 'Entscheidung', 'Entscheidungen')}`).replace(' tabindex="0"', '')}>${nm}${z !== '' && cl.indexOf('leer') < 0 ? `<small>${z}</small>` : ''}</button>`;
}
function stHandKarte(D, pos) {
  const nm = SV.hand;
  if (!nm) return stKarte('Eine Hand ansehen', '<p class="stsatz">Klick auf eine Hand in der Matrix zeigt, wie du sie spielst.</p>');
  const R = D.rows.filter(x => x.h === nm),
    P = R.filter(x => !x.hand && x.st === 0),
    c = stMatrix(P, SV.sit, pos)[stIdx(nm)],
    ids = new Set(R.filter(x => x.i).map(x => x.i));
  const nach = D.PS.map(p => {
    const r = P.filter(x => x.p === p && stSit(x, SV.sit));
    return r.length ? `<div class="stv"><span>${p}</span><i class="spur"><i class="ag" style="width:${(r.filter(x => x.ag).length / r.length) * 100}%"></i></i><b>${stP(r.filter(x => x.ag).length / r.length)}</b><small>${r.length}</small></div>` : '';
  }).join('');
  /* ab dem Flop steht die Hand nicht in jedem Eintrag, die Hand-Kennung verbindet sie */
  const post = [1, 2, 3].map(s => {
    const r = D.dec.filter(x => x.st === s && (x.h === nm || (x.i && ids.has(x.i))));
    return `<div class="stv"><span>${ST_STR[s]}</span><i class="spur"><i class="ag" style="width:${r.length ? (r.filter(x => x.ag).length / r.length) * 100 : 0}%"></i></i><b>${r.length ? stP(r.filter(x => x.ag).length / r.length) : '–'}</b><small>${r.length}</small></div>`;
  }).join('');
  return stKarte(
    `${nm} ${ST_SIT.find(x => x[0] === SV.sit)[1]}`,
    `${c.n ? stAktBalken(c) + `<p class="lbl">${[['Raise', c.r], ['All-in', c.ai], ['Call', c.c], ['Fold', c.f]].filter(y => y[1]).map(y => `${y[0]} ${y[1]}`).join(' · ')}</p>` : '<p class="stsatz">In dieser Situation noch nicht gespielt.</p>'}
    ${nach ? `<h4>Aggression nach Position</h4>${nach}` : ''}<h4>Aggression nach dem Flop</h4>${post}
    <button class="chip" id="s-zuhand">Zugehörige Hände ansehen</button>`,
    'sthand'
  );
}
function stGruppenKarte(D) {
  if (!D.ein) return '';
  const G = stGruppen(D.dec, SV.sit),
    PS = D.PS.filter(p => Object.values(G.M).some(m => m[p]));
  if (!PS.length) return '';
  return stKarte(
    'Handgruppen im Vergleich',
    `<div class="stkarte sthg"><table style="--n:${PS.length}"><tr><th></th>${PS.map(p => `<th>${p}</th>`).join('')}</tr>${ST_HG.map(([k, l, was]) => `<tr><th title="${was}">${l}</th>${PS.map(p => {
      const z = (G.M[k] || {})[p];
      if (!z) return '<td class="leer">–</td>';
      const w = z.n / z.o,
        ziel = z.go >= 10 ? z.g / z.go : null;
      return `<td><span class="${z.o < 20 ? 'wenig' : ''}" style="--w:${Math.round(w * 100)}%"${tipA(`${l} (${was}) am ${p}`, `Raise: ${stP(w)}${ziel != null ? ` · Ziel ${stP(ziel)}` : ''}`, z.o < 20 ? 'Zu wenig Hände für einen Vergleich.' : '', `${z.o} Hände`)}>${Math.round(w * 100)}</span></td>`;
    }).join('')}</tr>`).join('')}</table></div>${stLeg([['q-agg0', '0 % Raise'], ['q-agg1', '100 % Raise'], ['k-w', 'unter 20 Hände']])}`,
    'wide',
    'Zahl = wie oft du raist, in Prozent. ' + (G.satz || 'Noch kein gesicherter Unterschied zwischen den Positionen.')
  );
}
/* Push/Fold: selbst gerechnetes Gleichgewicht SB gegen BB */
function stPFRechnen() {
  const f = SV.pf,
    z = t => (String(t).trim() ? String(t).trim().split(/[\s;/]+/).map(lsZahl) : []),
    P = {sb: lsZahl(f.sb), bb: lsZahl(f.bb), ante: lsZahl(f.ante) || 0};
  if (!(P.sb >= 1 && P.sb <= 25 && P.bb >= 1 && P.bb <= 25)) return {err: 'Stacks von 1 bis 25 bb eingeben.'};
  if (!(P.ante >= 0 && P.ante <= 2) || P.bb <= 1 + P.ante) return {err: 'Die Ante muss zwischen 0 und 2 bb liegen und kleiner als der Stack des Big Blind sein.'};
  if (f.ev === 'icm') {
    const a = z(f.andere),
      p = z(f.preise);
    if (!p.length || [...a, ...p].some(x => !(x >= 0)) || a.length > 7) return {err: 'Für ICM braucht es die Preise und die Stacks aller anderen Spieler (höchstens 7).'};
    P.icm = {andere: a, preise: p};
  }
  try {
    return pfHolen(P);
  } catch (e) {
    return {err: 'Diese Eingabe lässt sich nicht rechnen.'};
  }
}
function stPFKarte() {
  const f = SV.pf,
    R = SV.sit === 'pf' ? stPFRechnen() : null;
  if (!R) return '';
  const v = R.err ? null : f.wer === 'push' ? R.push : R.call,
    ev = R.err ? null : f.wer === 'push' ? R.evP : R.evC,
    ein = f.ev === 'icm' ? 'Preisgeld' : 'bb',
    inp = (id, l, w, t) => `<label>${l}<input id="${id}" value="${stEsc(w)}" inputmode="${t || 'decimal'}" autocomplete="off"></label>`;
  return `<section class="scard wide stpf"><h3>Push/Fold rechnen <span class="stgs B">Berechnet</span></h3>
    <div class="strow">${stSeg('s-pfev', 'Bewertung für Push/Fold', [['chip', 'Chip-EV'], ['icm', 'ICM']], f.ev)}${stSeg('s-pfw', 'Spieler', [['push', 'Small Blind: All-in'], ['call', 'Big Blind: Call']], f.wer)}</div>
    <div class="stein">${inp('s-pfsb', 'Stack SB (bb)', f.sb)}${inp('s-pfbb', 'Stack BB (bb)', f.bb)}${inp('s-pfan', 'BB-Ante (bb)', f.ante)}${f.ev === 'icm' ? inp('s-pfa', 'Andere Stacks (bb)', f.andere, 'text') + inp('s-pfp', 'Preise', f.preise, 'text') : ''}<button class="chip" id="s-pfgo">Rechnen</button></div>
    ${
      R.err
        ? `<p class="sthin" role="alert">${R.err}</p>`
        : `<div class="stpfg"><div class="grid stgrid">${Array.from({length: 169}, (_, i) => {
            const c = v[i];
            return `<span class="cell${c > 0.45 ? '' : ' hell'}" style="background:color-mix(in srgb,var(--${f.wer === 'push' ? 'allin' : 'call'}) ${Math.round(c * 100)}%,var(--st-null))" data-tip="${stEsc(JSON.stringify([clsName(i), `${f.wer === 'push' ? 'All-in' : 'Call'} ${stP(c)}`, `Gegenüber Fold: ${ev[i] >= 0 ? '+' : '−'}${Math.abs(ev[i]).toLocaleString('de-DE', {maximumFractionDigits: 3})} ${ein}`, 'Berechnet in der App']))}">${clsName(i)}</span>`;
          }).join('')}</div><div><p class="stgross"><b>${stP(f.wer === 'push' ? R.pPush : R.pCall, 1)}</b> aller Hände ${f.wer === 'push' ? 'All-in' : 'Call'}</p><p class="stsatz">Nur All-in oder Fold, alle vor dem Small Blind haben gefoldet.</p>${f.ev === 'icm' ? '<p class="lbl">ICM-Werte stehen in der Einheit deiner Preise, nicht in bb.</p>' : ''}</div></div>`
    }</section>`;
}

/* ---------- Fortschritt ---------- */
function stTabTrend(D) {
  if (!D.dec.length && !D.hd.length) return stLeer();
  const Q = stQual(D.dec),
    V = stVerlauf(D.dec, stFenster(Q.n)),
    dia = stQualDia(V, D, matchMedia('(min-width:1000px)').matches);
  let h = '<div class="sgrid">';
  const M = TRN.s.filter(s => s.k.startsWith(SV.ev + '|'));
  h += stKarte('Qualität deiner Entscheidungen', dia ? dia + (SV.o === 't' && M.length ? `<ol class="stmk">${M.map(s => `<li>${stKeyText(s.k).titel} <small>${stDatum(s.t0)}, ${stN(s.n || (SET.train && SET.train.t0 === s.t0 ? SET.train.n : 0), 'Spot', 'Spots')}</small></li>`).join('')}</ol>` : '') : `<p class="stsatz">${Q.n ? `Ab 40 bewerteten Zügen siehst du hier die Kurve. Bisher ${Q.n}.` : 'Noch kein GTO-Vergleich für diese Auswahl.'}</p>`, 'wide', Q.n ? stTrendSatz(D.dec) : '', dia ? tipA(ST_DEF.q[1], `Durchschnitt der letzten ${V.w} Züge`, ST_DEF.q[2], `${fmt(Q.n)} Züge · ${stQuelle(D.dec)}`) : '');
  /* Ergebnis getrennt von der Qualität */
  if (D.hd.length >= 2) {
    let s = 0;
    const sch = Math.max(1, Math.floor(D.hd.length / 300)),
      p = [[0, 0, 'Start']];
    D.hd.forEach((x, i) => {
      s += x.net;
      if ((i + 1) % sch === 0 || i === D.hd.length - 1) p.push([i + 1, s, `Hand ${fmt(i + 1)} · ${stDatum(x.ts)}`]);
    });
    h += stKarte('Gewinn und Verlust', stLinie([{name: 'Ergebnis', cls: 'erg', pts: p}], {fmtY: y => signed(Math.round(y)), fmtX: x => `Hand ${fmt(x)}`, null0: true, label: 'Ergebnis in bb'}), '', `In bb${SV.ev === 'icm' ? ' Chips, kein Preisgeld' : ''}, mit Kartenglück. Sagt wenig über deinen Fortschritt.`);
  }
  const J = stSpruenge(D.dec),
    sp = (x, t, z) => `<div class="stspr ${z}"><small>${t}</small>${x ? `<b>${z === 'good' ? '▲' : '▼'} ${stKeyText(x.k).titel}</b><span>Qualität ${Math.round(x.vor.m)} → ${Math.round(x.nach.m)}</span>` : '<span>noch keine gesichert</span>'}</div>`;
  if (Q.n) h += stKarte('Größte Veränderungen', sp(J.auf, 'Verbesserung', 'good') + sp(J.ab, 'Rückschritt', 'bad'), '', 'Erste gegen zweite Hälfte, ab 60 gleichen Spots.');
  h += stTrainEcht(D);
  return h + '</div>';
}
function stTrainEcht(D) {
  const F = Object.assign({}, D.F, {m: []}),
    a = stFiltern(D.alle, Object.assign({}, F, {o: 't'})),
    b = stFiltern(D.alle, Object.assign({}, F, {o: 'i'}));
  if (!a.length || !b.length) return stKarte('Im Training gegen echtes Spiel', `<p class="stsatz">${b.length ? 'Es fehlen Trainer-Hände' : 'Es fehlen importierte Hände'} mit dieser Bewertung und Spielerzahl.</p>`);
  const A = stHud(a),
    B = stHud(b),
    qa = stQual(a),
    qb = stQual(b),
    z = (n, x, y, tip) => `<tr${tip}><th>${n}</th><td>${x}</td><td>${y}</td></tr>`,
    w = q => {
      const y = stW(q);
      return y.o < 20 ? `<small>erst ${y.o}</small>` : stP(y.w);
    };
  return stKarte(
    'Im Training gegen echtes Spiel',
    `<table class="stte"><tr><th></th><th>Training</th><th>Echtes Spiel</th></tr>${z('Qualität', qa.n >= LEAKMIN ? Math.round(qa.acc) : `<small>erst ${qa.n}</small>`, qb.n >= LEAKMIN ? Math.round(qb.acc) : `<small>${SV.ev === 'icm' ? 'ICM unbekannt' : 'erst ' + qb.n}</small>`, tipA(ST_DEF.q[1], '', ST_DEF.q[2], `${qa.n} und ${qb.n} Züge`))}${['vpip', 'pfr', 'tb', 'f3'].map(k => z(ST_DEF[k][0], w(A[k]), w(B[k]), tipA(ST_DEF[k][1], '', ST_DEF[k][2], `${A[k].o} und ${B[k].o} Gelegenheiten`))).join('')}${z('C-Bet Flop', w(A.str[1].cb.alle), w(B.str[1].cb.alle), tipA(ST_DEF.cb[1], '', ST_DEF.cb[2], `${A.str[1].cb.alle.o} und ${B.str[1].cb.alle.o} Gelegenheiten`))}</table>`,
    '',
    'Nebeneinander, nie zusammengezählt. Der Drill sucht Spots aus, deshalb sind Unterschiede normal.'
  );
}

/* ---------- Streets ---------- */
function stTabStreet(D) {
  if (!D.dec.length) return stLeer();
  const S = stHud(D.rows),
    r = k => [
      {name: 'in Position', cls: 'ip', z: [1, 2, 3].map(s => S.str[s][k].ip)},
      {name: 'ohne Position', cls: 'oop', z: [1, 2, 3].map(s => S.str[s][k].oop)}
    ],
    leg = stLeg([['l-ip', 'in Position'], ['l-oop', 'ohne Position'], ['l-hohl', 'Ziel der Lösung']]);
  let h = '<div class="sgrid">';
  for (const k of ['cb', 'agg', 'fcb']) {
    const d = ST_DEF[k],
      a = [1, 2, 3].map(s => stW(S.str[s][k].alle));
    h += stKarte(d[0], stStrassen(r(k), d[0], [d[1], d[2]]) + leg, '', `Insgesamt: ${a.map((y, i) => `${ST_STR[i + 1]} ${y.o >= 10 ? stP(y.w) : '–'}`).join(' · ')}`, tipA(d[1], a.map((y, i) => `${ST_STR[i + 1]} ${y.o >= 10 ? stP(y.w) : '–'}`).join(' · '), d[2], `${a.reduce((s, y) => s + y.o, 0)} Gelegenheiten`));
  }
  const M = stMuster(S);
  h += stKarte('Auffällige Muster', M.length ? M.map(m => `<div class="stmu"><b>${m.t}</b><p>${m.s}</p><small>${m.b}. Regel der App, kein GTO-Wert: ${m.r}.</small></div>`).join('') : '<p class="stsatz">Bisher kein auffälliges Muster.</p>', '', M.length ? 'Hinweise, keine Beweise.' : '');
  const qu = stQuelle(D.dec);
  h += stKarte('Showdown', stBalken(S.wt, ST_DEF.wt, qu) + stBalken(S.wsd, ST_DEF.wsd, qu), '', S.wt.o ? '' : 'Dafür braucht es zu Ende gespielte Hände.');
  return h + stWo(D) + '</div>';
}

/* ---------- Hände ---------- */
const ST_AF = {raise: 'raise', bet: 'raise', allin: 'allin', call: 'call', limp: 'call', check: 'call', fold: 'fold'};
function stTabHands(D) {
  const net = new Map(D.hd.filter(x => x.i).map(x => [x.i, x.net])),
    ids = SV.hand ? new Set(D.rows.filter(x => x.h === SV.hand && x.i).map(x => x.i)) : null;
  let r = D.dec.filter(x => !SV.hand || x.h === SV.hand || (x.i && ids.has(x.i)));
  if (SV.hf === 'fehler') r = r.filter(x => x.gs && x.q >= 3);
  if (SV.hf === 'teuer') r = r.filter(x => stVerlust(x) > 0).sort((a, b) => stVerlust(b) - stVerlust(a));
  else r = r.slice().reverse();
  const n = r.length,
    erg = SV.o === 'i' || r.slice(0, SV.hn).some(x => net.has(x.i)); /* leere Spalte weglassen */
  let h = `<div class="sgrid"><section class="scard wide"><h3>${SV.hand ? `Hände mit ${SV.hand}` : 'Deine Entscheidungen'}</h3><div class="strow">${stSeg('s-hf', 'Auswahl', [['alle', 'Neueste'], ['fehler', 'Nur Fehler'], ['teuer', 'Teuerste']], SV.hf)}${SV.hand ? `<button class="chip" id="s-handweg">${SV.hand} ×</button>` : ''}</div>`;
  if (!n) return h + '<p class="stsatz">Keine Entscheidungen in dieser Auswahl.</p>' + (D.dec.length ? '' : stWoanders()) + '</section></div>';
  h += `<div class="sttab"><table><thead><tr><th>Datum</th><th>Hand</th><th>Spot</th><th>Aktion</th><th>Bewertung</th><th>Verlust</th>${erg ? '<th>Ergebnis der Hand</th>' : ''}</tr></thead><tbody>${r
    .slice(0, SV.hn)
    .map(x => {
      const spot = x.st === 0 ? `${x.p ? x.p + ' · ' : ''}${ST_T[x.t] || ''}${x.v ? ' (' + stEsc(x.v) + ')' : ''}` : `${ST_STR[x.st]} · ${ST_POT[x.pt] || ''}`,
        e = net.get(x.i);
      return `<tr><td>${stDatum(x.ts)}</td><td><b>${stEsc(x.h || '–')}</b></td><td>${spot}</td><td><i class="stpkt" style="background:var(--${ST_AF[x.a] || 'fold'})"></i>${ST_AK[x.a] || '–'}</td><td>${x.gs && x.q != null ? `<i class="stpkt rund q${x.q}" style="background:var(--q${x.q})"></i>${QN[x.q]}` : '<small>kein GTO-Vergleich</small>'}</td><td>${stVerlust(x) ? `<b>${stGeldK(stVerlust(x), x.ev)}</b>` : `<small>${stVerlust(x) === 0 ? '0' : '–'}</small>`}</td>${erg ? `<td>${e != null ? `${signed(Math.round(e * 10) / 10)} bb` : ''}${x.o === 'i' ? ` <button class="chip" data-hid="${stEsc(x.i)}">Ansehen</button>` : ''}</td>` : ''}</tr>`;
    })
    .join('')}</tbody></table></div>`;
  if (n > SV.hn) h += `<button class="chip" id="s-mehr">Weitere anzeigen (${fmt(n - SV.hn)})</button>`;
  return h + '</section></div>';
}

/* ---------- Vergleichsbasis und Lösungs-Import ---------- */
let stLsMeld = '';
function stBasis(D) {
  const c = {B: 0, N: 0, I: 0, '': 0};
  for (const x of D.dec) c[x.gs && x.q != null ? x.gs : '']++;
  return `<p>In deiner Auswahl: ${[['B', 'Berechnet'], ['N', 'Näherung'], ['I', 'Importiert'], ['', 'ohne GTO-Vergleich']].filter(y => c[y[0]]).map(y => `${fmt(c[y[0]])} ${y[1]}`).join(', ') || 'keine Entscheidungen'}.</p>
  <ul><li><b>Berechnet:</b> Solver ab dem Flop, Turnier-Tabellen mit ICM, Push/Fold bis ${PFMAX} bb.</li><li><b>Näherung:</b> Cash-Ranges vor dem Flop über ${PFMAX} bb. Sie sind sinnvoll gebaut, aber nicht von einem Solver gelöst.</li><li><b>Importiert:</b> Lösungen aus einer Datei von dir. Sie zählen nur, wenn Tisch, Position, Stack, Ante und bei ICM auch die Auszahlung passen.</li></ul>
  <div class="strow"><button class="chip" id="s-lsgo">Lösungen einlesen (CSV oder JSON)</button><button class="chip" id="s-lsvor">Spaltennamen kopieren</button><input type="file" id="s-lsfile" accept=".csv,.json,.txt" multiple hidden></div>
  <div id="s-lsm" role="status">${stLsMeld}</div>
  ${LSG.length ? `<div class="stls">${LSG.map((S, i) => `<div class="stzl"><span>${stEsc(`${S.p} ${S.folge}${S.v ? ' ' + S.v : ''} · ${S.e} bb · ${S.n} Spieler · ${S.ev === 'icm' ? 'ICM' : 'Chip-EV'}`)}</span><small>${stEsc(`${S.quelle} ${S.version}`)} · ${Object.keys(S.h).length} Hände</small><button class="linkbtn gefahr" data-lsweg="${i}">Entfernen</button></div>`).join('')}</div>` : ''}`;
}
async function stLsDateien(fs) {
  let ok = 0;
  const f = [];
  for (const d of fs) {
    const E = lsLesen(await d.text());
    if (E.sets.length)
      try {
        lsAufnehmen(E.sets);
        ok += E.sets.length;
      } catch (e) {
        f.push(`${d.name}: Speicher voll, nichts übernommen.`);
      }
    for (const x of E.fehler) f.push(`${d.name}: ${x}`);
  }
  STC.ls = (STC.ls || 0) + 1;
  stLsMeld = `<p>${ok ? `✓ ${stN(ok, 'Spot', 'Spots')} übernommen.` : 'Nichts übernommen.'}</p>${f.length ? `<ul>${f.slice(0, 8).map(x => `<li>${stEsc(x)}</li>`).join('')}${f.length > 8 ? `<li>und ${f.length - 8} weitere</li>` : ''}</ul>` : ''}`;
  renderStats();
}

/* ---------- Zeichnen und Bedienen ---------- */
const ST_BAU = {ov: stOv, leaks: stTabLeaks, matrix: stTabMatrix, trend: stTabTrend, street: stTabStreet, hands: stTabHands};
function renderStats() {
  const ak = document.activeElement,
    /* Fokus nach dem Neuzeichnen wieder auf dieselbe Taste */
    fk = ak && ak.closest && ak.closest('#v-statistik') ? (ak.id ? '#' + ak.id : ak.dataset.v != null && ak.parentElement.id ? `#${ak.parentElement.id} [data-v="${ak.dataset.v}"]` : ak.dataset.h ? `#s-grid [data-h="${ak.dataset.h}"]` : ak.dataset.pos ? `.sttisch [data-pos="${ak.dataset.pos}"]` : ak.dataset.lk ? `[data-lk="${CSS.escape(ak.dataset.lk)}"]` : '') : '';
  stTipWeg();
  for (const k in ST_DIA) delete ST_DIA[k];
  if (!SV.start) {
    /* beim ersten Öffnen dort anfangen, wo die meisten Daten liegen */
    const z = {};
    for (const x of stAlle()) if (!x.hand) z[x.o + '|' + x.ev] = (z[x.o + '|' + x.ev] || 0) + 1;
    const b = Object.keys(z).sort((x, y) => z[y] - z[x])[0];
    if (b) {
      [SV.o, SV.ev] = b.split('|');
      SV.start = 1;
    }
  }
  const D = stAuswahl();
  $('#s-bar').innerHTML = stLeiste(D);
  $('#s-tab').innerHTML = SV_TAB.map(([v, l]) => `<button class="chip" data-v="${v}" aria-pressed="${SV.tab === v}">${l}</button>`).join('');
  $('#s-body').innerHTML = ST_BAU[SV.tab](D);
  $('#s-basisb').innerHTML = stBasis(D);
  if (fk) {
    const e = document.querySelector('#v-statistik ' + fk);
    if (e) e.focus({preventScroll: true});
  }
}
const stUm = (l, v) => (l.includes(v) ? l.filter(x => x !== v) : [...l, v]);
/* Schalter: Kennung der Gruppe → Wirkung */
const ST_KN = {
  's-o': v => Object.assign(SV, {o: v, ng: null, m: [], leak: '', pos: [], hand: ''}),
  's-ev': v => Object.assign(SV, {ev: v, ng: null, m: [], leak: '', pos: [], hand: ''}),
  's-ng': v => Object.assign(SV, {ng: stUm(stAuswahl().ng, v), leak: '', pos: []}),
  's-sg': v => (SV.sg = stUm(SV.sg, +v)),
  's-m': v => (SV.m = stUm(SV.m, v)),
  's-z': () => (SV.z = !SV.z),
  's-kz': v => Object.assign(SV, {kz: v, ng: null, leak: '', pos: [], hand: ''}),
  's-exu': v => Object.assign(SV, {exu: v, exm: ''}),
  's-zeit': v => (SV.zeit = v),
  's-tab': v => Object.assign(SV, {tab: v, hn: 50}, v === 'hands' ? {hand: ''} : {}),
  's-sit': v => (SV.sit = v),
  's-mv': v => (SV.mv = v),
  's-wer': v => (SV.wer = v),
  's-wo': v => (SV.wo = v),
  's-hf': v => Object.assign(SV, {hf: v, hn: 50}),
  's-pfev': v => (stPFEin(), (SV.pf.ev = v)),
  's-pfw': v => (stPFEin(), (SV.pf.wer = v))
};
function stPFEin() {
  for (const [id, k] of [['s-pfsb', 'sb'], ['s-pfbb', 'bb'], ['s-pfan', 'ante'], ['s-pfa', 'andere'], ['s-pfp', 'preise']]) {
    const e = $('#' + id);
    if (e) SV.pf[k] = e.value;
  }
}
$('#v-statistik').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const g = b.dataset.v != null && b.parentElement.id;
  if (g && ST_KN[g]) ST_KN[g](b.dataset.v);
  else if (b.dataset.kz) return trStartKz(b.dataset.kz);
  else if (b.dataset.kzaus) return void trZeigen(trLetztes(b.dataset.kzaus));
  else if (b.dataset.train) return trStart(b.dataset.train, stAlle().filter(x => x.o === SV.o && x.ev === SV.ev));
  else if (b.dataset.pos) {
    if (SV.tab === 'matrix') SV.pos = stUm(SV.pos, b.dataset.pos);
    else Object.assign(SV, {tab: 'matrix', pos: [b.dataset.pos]});
  } else if (b.dataset.h) SV.hand = SV.hand === b.dataset.h ? '' : b.dataset.h;
  else if (b.dataset.lk) {
    SV.leak = b.dataset.lk;
    renderStats();
    const z = document.querySelector(`#s-body [data-leak="${CSS.escape(SV.leak)}"]`);
    if (z) z.scrollIntoView({block: 'center'});
    return;
  } else if (b.dataset.hid) {
    location.hash = '#review';
    setTimeout(() => rvShowHand(b.dataset.hid), 0);
    return;
  } else if (b.dataset.lsweg) {
    if (!sicher('Diese Lösung entfernen?')) return;
    LSG.splice(+b.dataset.lsweg, 1);
    localStorage.setItem(LS_KEY, JSON.stringify(LSG));
    STC.ls = (STC.ls || 0) + 1;
  } else if (b.id === 's-exx' || b.id === 's-exc' || b.id === 's-exf') {
    b.disabled = true;
    return stExSpeichern({'s-exc': 'csv', 's-exf': 'txt'}[b.id] || 'xlsx');
  } else if (b.id === 's-ex') Object.assign(SV, {ex: !SV.ex, exm: ''});
  else if (b.id === 's-exlink') {
    Object.assign(SV, {ex: true, exm: ''});
    renderStats();
    scrollTo(0, 0);
    return $('#s-exx').focus({preventScroll: true});
  } else if (b.id === 's-auf') SV.auf = !SV.auf;
  else if (b.dataset.woan) Object.assign(SV, {o: b.dataset.woan[0], ev: b.dataset.woan.slice(2), ng: null, sg: [], m: [], zeit: 'all', z: false, kz: 'ohne', leak: '', pos: [], hand: ''});
  else if (b.id === 's-alles') Object.assign(SV, {ng: null, sg: [], m: [], zeit: 'all', z: false, kz: 'ohne'});
  else if (b.id === 's-posweg') SV.pos = [];
  else if (b.id === 's-handweg') SV.hand = '';
  else if (b.id === 's-zuhand') SV.tab = 'hands';
  else if (b.id === 's-mehr') SV.hn += 200;
  else if (b.id === 's-pfgo') stPFEin();
  else if (b.id === 's-lsgo') return $('#s-lsfile').click();
  else if (b.id === 's-lsvor') {
    navigator.clipboard.writeText(LS_FELD.join(';')).then(() => ($('#s-lsm').textContent = 'Spaltennamen kopiert.'), () => ($('#s-lsm').textContent = LS_FELD.join(';')));
    return;
  } else return;
  renderStats();
});
$('#v-statistik').addEventListener('change', e => {
  if (e.target.id === 's-lsfile') stLsDateien([...e.target.files]);
});
$('#v-statistik').addEventListener('keydown', e => {
  const t = e.target;
  if (e.key === 'Enter' && t.id && t.id.startsWith('s-pf') && t.tagName === 'INPUT') {
    stPFEin();
    return renderStats();
  }
  const d = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -13, ArrowDown: 13}[e.key];
  if (!d) return;
  if (t.closest('#s-grid')) {
    const i = [...t.parentElement.children].indexOf(t),
      j = i + d;
    if (j < 0 || j > 168 || (Math.abs(d) === 1 && ((i / 13) | 0) !== ((j / 13) | 0))) return;
    e.preventDefault();
    t.tabIndex = -1;
    const z = t.parentElement.children[j];
    z.tabIndex = 0;
    z.focus();
  } else if (ST_DIA[t.id] && Math.abs(d) === 1) {
    e.preventDefault();
    const D = ST_DIA[t.id],
      p = D.serien[0].pts,
      i = D.i == null ? p.length : p.findIndex(q => q[0] >= D.i);
    stLinieZeig(t, p[Math.min(p.length - 1, Math.max(0, i + d))][0]);
  }
});
$('#v-statistik').addEventListener('pointermove', e => {
  const b = e.target.closest('.lc[id]'),
    D = b && ST_DIA[b.id];
  if (!D) return;
  const r = b.querySelector('svg').getBoundingClientRect(),
    x = ((e.clientX - r.left) / r.width) * D.W;
  stLinieZeig(b, D.x0 + ((Math.min(D.W - D.R, Math.max(D.L, x)) - D.L) / (D.W - D.L - D.R)) * (D.x1 - D.x0));
});
for (const ev of ['pointerout', 'focusout'])
  $('#v-statistik').addEventListener(ev, e => {
    const b = e.target.closest('.lc[id]');
    if (b && !b.contains(e.relatedTarget)) stLinieZeig(b, null);
  });
/* ---------- Hinweise: Maus, Tastatur, Antippen; Esc schließt ---------- */
let stTipEl = null;
function stTipWeg() {
  if (stTipEl) stTipEl.removeAttribute('aria-describedby');
  stTipEl = null;
  $('#s-tip').hidden = true;
}
function stTipZeig(el) {
  if (el === stTipEl) return;
  stTipWeg();
  const t = $('#s-tip');
  t.textContent = '';
  JSON.parse(el.dataset.tip).forEach((z, i) => {
    const d = document.createElement('div');
    d.className = 'z' + i;
    d.textContent = z;
    t.append(d);
  });
  t.hidden = false;
  stTipEl = el;
  el.setAttribute('aria-describedby', 's-tip');
  const r = el.getBoundingClientRect(),
    b = t.getBoundingClientRect(),
    zo = b.width / t.offsetWidth || 1, /* die Seite kann als Ganzes vergrößert sein */
    x = Math.min(innerWidth - b.width - 8, Math.max(8, r.left + r.width / 2 - b.width / 2)),
    y = r.top - b.height - 8 > 0 ? r.top - b.height - 8 : r.bottom + 8;
  t.style.left = x / zo + 'px';
  t.style.top = y / zo + 'px';
}
$('#v-statistik').addEventListener('pointerover', e => {
  if (e.pointerType === 'touch') return;
  const el = e.target.closest('[data-tip]');
  if (el) stTipZeig(el);
  else if (stTipEl && !stTipEl.contains(document.activeElement)) stTipWeg();
});
$('#v-statistik').addEventListener('pointerleave', e => e.pointerType !== 'touch' && stTipWeg());
/* Finger: Antippen zeigt den Hinweis, noch einmal oder daneben schließt ihn. Tasten mit eigener Wirkung bleiben Tasten, Punkte im Diagramm haben keine. */
$('#v-statistik').addEventListener('click', e => {
  if (e.pointerType !== 'touch') return;
  const el = e.target.closest('[data-tip]');
  if (el && el !== stTipEl && (!e.target.closest('button') || el.matches('.stpunkt'))) stTipZeig(el);
  else stTipWeg();
});
$('#v-statistik').addEventListener('focusin', e => {
  const el = e.target.closest('[data-tip]');
  if (el && e.target.matches(':focus-visible')) stTipZeig(el);
  else stTipWeg();
});
$('#v-statistik').addEventListener('focusout', stTipWeg);
addEventListener('keydown', e => {
  if (e.key === 'Escape' && stTipEl) {
    e.stopPropagation();
    stTipWeg();
  }
}, true);
addEventListener('scroll', () => stTipEl && stTipWeg(), {passive: true});
$('#s-reset').onclick = () => {
  if (!sicher('Statistik zurücksetzen? Alle gespeicherten Entscheidungen und Ergebnisse aus dem Trainer werden gelöscht. Das lässt sich nicht rückgängig machen, exportiere sie vorher, wenn du sie behalten willst. Importierte Hände bleiben.')) return;
  if (SET.train) trEnde(true);
  logLeeren();
  ER = ER0();
  saveER();
  TRN = {s: []};
  trSpeichern();
  Object.assign(SV, {leak: '', hand: '', ng: null});
  renderStats();
};
