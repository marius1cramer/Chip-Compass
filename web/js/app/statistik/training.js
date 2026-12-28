/* ---------- Leaks gezielt trainieren (Version 147) ----------
   „Jetzt trainieren“ stellt den Drill auf genau diese Spots ein, merkt sich die eigenen Einstellungen und stellt sie danach wieder her.
   Einträge aus dem Training tragen tr = Schlüssel des Leaks. TRN.s: beendete und laufende Trainings {k, t0, t1, n} */
const TRKEY = 'pokertrainer-training',
  TRZIEL = 25;
let TRN = {s: []};
try {
  const x = JSON.parse(localStorage.getItem(TRKEY));
  if (x && Array.isArray(x.s)) TRN = x;
} catch (e) {}
const trSpeichern = () => {
  try {
    localStorage.setItem(TRKEY, JSON.stringify(TRN));
  } catch (e) {}
};
/* Einstellungen vor dem Training merken */
const trVorher = () => {
  const kl = o => JSON.parse(JSON.stringify(o === undefined ? null : o));
  return {n: SET.n, dsel: kl(SET.dsel), d: kl(SET.L.d), icm: kl(ICMS())};
};
/* „Meine Fehler üben“: Spots aus konzept-drill.js, ev = 'chip' oder 'icm' (nie gemischt) */
function trStartKz(ev) {
  if (SET.train) trEnde(true);
  if (ev === 'icm' && !icmPC()) ev = 'chip';
  const prev = trVorher();
  SET.train = {k: 'kz|' + ev, kz: 1, ev, t0: Date.now(), n: 0, prev, zahlen: trZahlenWeg()};
  ICMS().on = ev === 'icm';
  if (ev === 'chip') {
    /* Tischgröße, an der die meisten Fehler passiert sind */
    const m = {};
    for (const k of kzListe(kzProfilVon('chip'))) for (const e of k.E) if (e.x.n >= 6) m[e.x.n] = (m[e.x.n] || 0) + 1;
    const n = Object.keys(m).sort((a, b) => m[b] - m[a])[0];
    if (n && TABLES[n]) SET.n = +n;
    Object.assign(SET.L.d, {real: false, all: false, rand: true, pop: false});
  } else Object.assign(ICMS(), {ph: ['ft', 'itm', 'bub', 'pbub', 'sat'], fn: ['9', '8', '6', '4', '2'], hs: ['b', 'm', 's'], hp: [], vp: [], full: false});
  SET.L.d.full = false;
  TRN.s.push({k: SET.train.k, t0: SET.train.t0, t1: 0, n: 0});
  trSpeichern();
  kzLeeren();
  saveSet();
  stats();
  location.hash = '#drill';
  applySet();
  drillUI();
  trLeiste();
}
/* '' = geht, sonst der Grund */
function trGrund(k) {
  const [ev, st, a, b, ng] = k.split('|');
  if (ng === 'x') return 'Bei diesen älteren Händen fehlt die Spielerzahl, ein Vorher/Nachher wäre nicht möglich.';
  if (ev === 'icm') {
    if (!icmPC()) return 'Turnier-Spots gibt es nur am PC.';
    if (st !== '0' && a === '?') return 'Bei diesen älteren Händen fehlt die Position.';
    return '';
  }
  if (ng !== '6' && ng !== '9') return 'Der Cash-Drill hat 6 bis 9 Spieler.';
  if (st !== '0' && !['srp', '3b', '4b', 'mw'].includes(a)) return 'Diese Pot-Art gibt es im Drill nicht.';
  if (a === 'mw' && !window.ptNative) return 'Spots mit 3 Spielern gibt es nur im Programm.';
  return '';
}
function trStart(k, rows) {
  if (trGrund(k)) return;
  if (SET.train) trEnde(true);
  const [ev, st, a, b, ng] = k.split('|'),
    I = ICMS(),
    mein = rows.filter(x => stKey(x) === k),
    haeuf = f => {
      const m = {};
      for (const x of mein) {
        const y = f(x);
        if (y != null) m[y] = (m[y] || 0) + 1;
      }
      return Object.keys(m).sort((x, y) => m[y] - m[x])[0];
    };
  SET.train = {k, t0: Date.now(), n: 0, prev: trVorher()};
  if (ev === 'icm') {
    Object.assign(I, {on: true, st: [st === '0' ? 'pre' : String(st - 1)], hp: [st === '0' ? b : a], vp: [], ph: ['ft', 'itm', 'bub', 'pbub', 'sat'], fn: ['9', '8', '6', '4', '2'], ng});
    if (st === '0') I.t = [a];
  } else {
    I.on = false;
    const n = ng === '6' ? 6 : +haeuf(x => (x.n >= 7 ? x.n : null)) || (N >= 7 ? N : 9);
    SET.n = n;
    const D = SET.dsel || {};
    SET.dsel = {
      streets: [st === '0' ? 'pre' : String(st - 1)],
      types: st === '0' ? [a] : D.types || ['rfi'],
      pot: st === '0' ? D.pot || ['srp'] : [a],
      tex: {hi: 'any', suit: 'any', struct: 'any'},
      pos: st === '0' ? String(TABLES[n].indexOf(b)) : '-1'
    };
    /* Stacks wie in den Händen, in denen der Fehler vorkam */
    const g = haeuf(x => (x.sg.every(y => y < 2) ? 's' : x.sg.includes(2) ? 'm' : 'b')) || 'b';
    Object.assign(SET.L.d, {real: false, full: false, rand: true, pop: false, hs: hsNeu([g])});
  }
  TRN.s.push({k, t0: SET.train.t0, t1: 0, n: 0});
  trSpeichern();
  saveSet();
  location.hash = '#drill';
  applySet();
  drillUI();
  trLeiste();
}
/* stellt die Einstellungen von vor dem Training wieder her */
function trEnde(still) {
  const t = SET.train;
  if (!t) return;
  const s = TRN.s.find(x => x.t0 === t.t0);
  if (s) {
    s.t1 = Date.now();
    s.n = t.n;
    if (!t.n) TRN.s.splice(TRN.s.indexOf(s), 1);
  }
  /* Einzelheiten nur zu den letzten Trainings behalten */
  for (const x of TRN.s.slice(0, -10)) delete x.sp;
  trSpeichern();
  trZahlenHer(t.zahlen);
  SET.n = t.prev.n;
  if (t.prev.dsel) SET.dsel = t.prev.dsel;
  else delete SET.dsel;
  SET.L.d = t.prev.d;
  SET.L.d.hs = hsNeu(SET.L.d.hs); /* Training vor Version 148 begonnen */
  SET.icm = t.prev.icm;
  delete SET.train;
  if (t.kz) kzLeeren();
  saveSet();
  trLeiste();
  if (still) return;
  applySet();
  drillUI();
  stats();
  if (t.n) trZeigen(s);
}
/* aufgerufen für jeden neuen Eintrag im Verlauf: gehört er zum laufenden Training? */
function trainLaeuft(r) {
  const t = SET.train;
  if (!t || (r.m !== 'd' && r.m !== 'i') || r.s === 'h') return '';
  if (t.kz) {
    if (!KZ.akt) return '';
  } else {
    const x = stAusLog(r);
    if (!x || stKey(x) !== t.k) return '';
  }
  t.n++;
  trMerken(r, t.kz ? KZ.akt : null);
  saveSet();
  setTimeout(trLeiste, 0);
  return t.kz ? `kz|${KZ.akt.z.id}|${KZ.akt.z.art}` : t.k;
}
function trLeiste() {
  const el = $('#d-train'),
    t = SET.train;
  el.hidden = !t;
  $('#d-kz').hidden = !!t;
  if (!t) return;
  const T = t.kz ? {titel: `Deine Fehler · ${t.ev === 'icm' ? 'Turnier (ICM)' : 'Chip-EV'}`} : stKeyText(t.k),
    fertig = t.n >= TRZIEL;
  el.innerHTML = `<b>Training: ${T.titel}</b><span class="trfort" role="progressbar" aria-valuemin="0" aria-valuemax="${TRZIEL}" aria-valuenow="${Math.min(t.n, TRZIEL)}" aria-label="Fortschritt"><i style="width:${Math.min(100, (t.n / TRZIEL) * 100)}%"></i></span><span>${t.n} von ${TRZIEL}</span><button class="chip${fertig ? ' haupt' : ''}" id="d-trende">${fertig ? 'Auswertung ansehen' : 'Training beenden'}</button>`;
  $('#d-trende').onclick = () => trEnde();
}
$('#d-kz').onclick = () => trStartKz(icmOn() ? 'icm' : 'chip');
/* Vorher/Nachher: alles vor dem ersten Training gegen alles danach, nur derselbe Spot */
function trVergleich(k, rows) {
  const s = TRN.s.filter(x => x.k === k);
  if (!s.length) return null;
  const t0 = Math.min(...s.map(x => x.t0)),
    mein = rows.filter(x => stKey(x) === k);
  return {s, t0, vor: stQual(mein.filter(x => x.ts < t0)), nach: stQual(mein.filter(x => x.ts >= t0)), L: stLeak(k, mein.filter(x => x.ts >= t0))};
}
const TRSTAT = {neu: ['Neu', '○'], arbeit: ['In Arbeit', '◐'], besser: ['Verbessert', '▲'], behoben: ['Behoben', '✓']};
function trStatus(k, rows) {
  const v = trVergleich(k, rows);
  if (!v) return 'neu';
  if (v.nach.n < LEAKMIN || !v.vor.n) return 'arbeit';
  const z = stZM({n: v.nach.n, m: v.nach.acc, se: v.nach.accSe}, {n: v.vor.n, m: v.vor.acc, se: v.vor.accSe});
  if (v.L && !v.L.ist && v.nach.n >= 2 * LEAKMIN) return 'behoben';
  return z >= 1.96 ? 'besser' : 'arbeit';
}
