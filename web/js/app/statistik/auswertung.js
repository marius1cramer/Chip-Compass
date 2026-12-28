/* ---------- Auswertung nach einem Training (Version 167) ----------
   Fenster mit zwei getrennten Teilen: „Auswertung“ (Zahlen und Muster) und „Fehlerspots“ (Fehler aus diesem Training mit Tisch und Bewertung, darunter
   die eigenen Fehler aus dem normalen Spiel, aus denen die Muster stammen).
   TRN.s[].sp merkt sich je Entscheidung {ts, id, von, art, w}: Muster, Ausgangsmuster, Art des Spots und den Fehler, dem er ähnelt.
   Tischbild und Bewertung liegen nur im Speicher (TRB); nach einem Neustart tritt die mitgeschriebene Hand an ihre Stelle. */
const TRB = new Map();
const trIstKz = x => String((x && x.tr) || '').startsWith('kz|');

/* ---------- Zahlen über dem Tisch: im Training „Meine Fehler üben“ zählen nur dessen Spots, danach stehen wieder die alten dort ---------- */
const TRZ = ['dn', 'dp', 'ds', 'db', 'den', 'del', 'dpn', 'dpl', 'dfn', 'dfl', 'dh', 'dr', 'is'];
function trZahlenWeg() {
  const o = {sb: [ST.sb && ST.sb.d, ST.sb && ST.sb.i], hb: [hbOf('d'), hbOf('i')]};
  for (const k of TRZ) o[k] = ST[k];
  const z = JSON.parse(JSON.stringify(o));
  for (const k of TRZ) ST[k] = k === 'dr' ? [] : 0;
  ST.sb = Object.assign(ST.sb || {}, {d: null, i: null});
  hbNew('d');
  hbNew('i');
  save();
  return z;
}
function trZahlenHer(z) {
  if (!z) return;
  for (const k of TRZ)
    if (z[k] == null) delete ST[k];
    else ST[k] = z[k];
  ST.sb = Object.assign(ST.sb || {}, {d: z.sb[0], i: z.sb[1]});
  Object.assign(ST.hb, {d: z.hb[0], i: z.hb[1]});
  save();
}

/* ---------- Mitschreiben ---------- */
/* nach jeder gezählten Entscheidung, y = KZ.akt oder null */
function trMerken(r, y) {
  const s = SET.train && TRN.s.find(x => x.t0 === SET.train.t0);
  if (!s) return;
  const e = {ts: r.ts};
  if (y) {
    Object.assign(e, {id: y.z.id, von: y.z.von, art: y.z.art});
    if (y.wie && y.z.art === 'fehler') e.w = y.wie.x.ts;
  }
  (s.sp = s.sp || []).push(e);
  trSpeichern();
}
/* Tisch und Bewertung einer Fehlentscheidung, sobald beides gezeichnet ist */
function trBild(g, title, html) {
  if (!SET.train || g !== 'bad') return;
  const s = TRN.s.find(x => x.t0 === SET.train.t0),
    e = s && s.sp && s.sp[s.sp.length - 1];
  if (e && !TRB.has(e.ts)) TRB.set(e.ts, {tisch: Dv.table.innerHTML, info: Dv.info.textContent, titel: title, html});
}

/* ---------- Rechnen ---------- */
function trZahlen(xs) {
  const v = xs.map(stVerlust).filter(y => y != null);
  return {n: xs.length, gut: xs.filter(x => x.q <= 1).length, mittel: xs.filter(x => x.q === 2).length, f: xs.filter(x => x.q >= 3).length, l: v.reduce((a, b) => a + b, 0), nl: v.length};
}
/* s = Training aus TRN.s; null = nichts gespielt oder Daten gelöscht */
function trAuswertung(s) {
  if (!s || !s.sp || !s.sp.length) return null;
  const zu = new Map(s.sp.map(e => [e.ts, e])),
    xs = [];
  for (let i = LOG.length - 1; i >= 0 && (LOG[i].ts || 0) >= s.t0; i--) {
    const e = LOG[i].tr && zu.get(LOG[i].ts),
      x = e && stAusLog(LOG[i]);
    if (x && x.q != null) xs.unshift(Object.assign(x, {e2: e}));
  }
  if (!xs.length) return null;
  const kz = s.k.startsWith('kz|'),
    ev = kz ? s.k.split('|')[1] : s.k.split('|')[0],
    G = new Map();
  for (const x of xs) {
    const k = !kz ? s.k : x.e2.art === 'neu' ? 'neu' : x.e2.von;
    if (!G.has(k)) G.set(k, {k, xs: [], gegen: []});
    G.get(k)[x.e2.art === 'gegen' ? 'gegen' : 'xs'].push(x);
  }
  const L = [...G.values()].map(g => ({k: g.k, M: trZahlen(g.xs), G: trZahlen(g.gegen)})).sort((a, b) => (a.k === 'neu') - (b.k === 'neu') || b.M.n + b.G.n - a.M.n - a.G.n);
  /* eigene Fehler aus dem normalen Spiel zu den geübten Mustern, neueste zuerst; was einem gespielten Spot als Vorbild diente, steht vorn */
  const echt = [];
  if (kz) {
    const P = kzProfilVon(ev),
      vor = new Set(s.sp.map(e => e.w).filter(Boolean)),
      da = new Set();
    for (const g of L)
      if (g.k !== 'neu')
        for (const {x} of P.K[g.k].E)
          if (!trIstKz(x) && x.ts < s.t0 && !da.has(x)) {
            da.add(x);
            echt.push({x, k: g.k, vor: vor.has(x.ts)});
          }
    echt.sort((a, b) => b.vor - a.vor || b.x.ts - a.x.ts);
  }
  return {s, kz, ev, xs, Z: trZahlen(xs), L, fehler: xs.filter(x => x.q >= 3), echt};
}
/* ein, zwei Sätze: was sitzt, was noch nicht. Erst ab drei Spots, darunter ist es Zufall */
function trFazit(A) {
  if (!A.kz) return '';
  const M = A.L.filter(g => g.k !== 'neu'),
    name = g => `„${KZ_M[g.k][0]}“`,
    schwach = M.filter(g => g.M.n >= 3 && g.M.f >= 2).sort((a, b) => b.M.f / b.M.n - a.M.f / a.M.n)[0],
    um = M.filter(g => g.G.n >= 3 && g.G.f >= 2 && g.G.f / g.G.n > (g.M.n ? g.M.f / g.M.n : 0)).sort((a, b) => b.G.f - a.G.f)[0],
    stark = M.filter(g => g.M.n >= 3 && g.M.gut / g.M.n >= 0.8 && g !== um).sort((a, b) => b.M.n - a.M.n)[0],
    z = [];
  if (stark) z.push(`Das klappte gut: ${name(stark)}, ${stark.M.gut} von ${stark.M.n} richtig.`);
  if (um) z.push(`Bei den Gegenproben zu ${name(um)} lagst du ${um.G.f} von ${um.G.n} Mal daneben. Pass auf, dass du nicht zu stark in die andere Richtung gehst.`);
  if (schwach && schwach !== um) z.push(`Daran weiterarbeiten: ${name(schwach)}, ${schwach.M.f} von ${schwach.M.n} falsch. ${KZ_M[schwach.k][1]}`);
  if (!z.length) z.push(A.Z.n < 10 ? 'Für ein Urteil zu einzelnen Mustern waren es noch zu wenige Spots.' : 'Kein Muster sticht heraus.');
  return z.join(' ');
}

/* ---------- Fenster ---------- */
let TRF = {A: null, teil: 'aus'};
const trGeld = (x, ev) => stGeldK(x, ev).replace('-', '−');
function trSpot(x, body, zusatz = '') {
  const v = stVerlust(x),
    l = feLoesung(x, x.st);
  return `<details class="trsp"><summary><b>${kzWo(x)}</b><span class="trv">${v ? `−${trGeld(v, x.ev)}` : QN[x.q]}</span><small>${FE_DU[x.a] || ST_AK[x.a] || x.a}${l ? ` · Lösung: ${l}` : ''}</small>${zusatz}</summary><div class="trbild">${body}</div></details>`;
}
/* Bild vom Tisch, sonst die mitgeschriebene Hand, sonst das, was über die Entscheidung bekannt ist */
function trInhalt(x) {
  const B = TRB.get(x.ts),
    H = x.i && HVS.map.get(x.i);
  if (B) return `<div class="trtisch" aria-hidden="true">${B.tisch}</div><p>${stEsc(B.info)}</p><div class="fb bad"><strong>${B.titel}</strong>${B.html}</div>`;
  return `<pre>${stEsc((H ? feHand(H, `${EX_O.t}, ${ST_M[x.m]} · ${EX_EV[x.ev]}`) : feAlt([x])).join('\n'))}</pre>`;
}
function trTeilAus(A) {
  const Z = A.Z,
    q = g => (g.n ? `${g.gut} von ${g.n}` : '–'),
    name = g => (!A.kz ? stKeyText(g.k).titel : g.k === 'neu' ? 'Neue Themen zum Einschätzen' : KZ_M[g.k][0]);
  return `<div class="trz">${stZahl(fmt(Z.n), Z.n === 1 ? 'Entscheidung' : 'Entscheidungen', '', '')}${stZahl(stP(Z.gut / Z.n), 'richtig', `${Z.gut} von ${Z.n}`, '')}${stZahl(fmt(Z.f), 'Fehler', Z.mittel ? stN(Z.mittel, 'Ungenauigkeit', 'Ungenauigkeiten') : '', '')}${stZahl(Z.nl ? trGeld(Z.l, A.ev) : '–', 'verloren', '', '')}</div>
    ${trFazit(A) ? `<p>${trFazit(A)}</p>` : ''}
    <table class="trt"><tr><th>${A.kz ? 'Muster' : 'Spot'}</th><th>richtig</th>${A.kz ? '<th>Gegenprobe</th>' : ''}<th>Fehler</th></tr>${A.L.map(g => `<tr><td>${name(g)}</td><td>${q(g.M)}</td>${A.kz ? `<td>${q(g.G)}</td>` : ''}<td>${g.M.f + g.G.f}</td></tr>`).join('')}</table>
    ${A.kz ? '<p class="lbl">Diese Spots zählen nicht in deine übrige Statistik, weil sie gezielt schwer ausgesucht sind.</p>' : ''}`;
}
function trTeilFehler(A) {
  const alt = new Map(A.echt.map(e => [e.x.ts, e.x])),
    zu = x => {
      const w = x.e2.w && alt.get(x.e2.w);
      return w ? `<small>Ähnlich wie dein echter Fehler: ${kzWo(w)}, ${stDatum(w.ts)}</small>` : x.e2.art === 'gegen' ? '<small>Gegenprobe</small>' : '';
    },
    E = A.echt.slice(0, 12);
  return `<h3 class="sec">In diesem Training (${A.fehler.length})</h3>${A.fehler.length ? A.fehler.map(x => trSpot(x, trInhalt(x), zu(x))).join('') : '<p>Kein einziger Fehler, stark.</p>'}
    ${A.kz ? `<h3 class="sec">Deine echten Fehler dazu (${A.echt.length})</h3>${E.length ? `<p class="lbl">Aus deinem normalen Spiel, zu den Mustern aus diesem Training.${A.echt.length > E.length ? ` Hier stehen ${E.length} davon, zuerst die Vorbilder deiner Spots.` : ''}</p>${E.map(e => trSpot(e.x, trInhalt(e.x), `<small>${KZ_M[e.k][0]} · ${stDatum(e.x.ts)}</small>`)).join('')}` : '<p class="lbl">Zu diesen Mustern gibt es noch keine Fehler aus dem normalen Spiel.</p>'}` : ''}`;
}
function trFenster() {
  const {A, teil} = TRF;
  if (!A) return;
  $('#tr-h').textContent = `Training: ${A.kz ? `Deine Fehler · ${A.ev === 'icm' ? 'Turnier (ICM)' : 'Chip-EV'}` : stKeyText(A.s.k).titel}`;
  $('#tr-seg').innerHTML = stSeg('tr-teil', 'Teil der Auswertung', [['aus', 'Auswertung'], ['fehler', `Fehlerspots (${A.fehler.length})`]], teil);
  $('#tr-body').innerHTML = teil === 'aus' ? trTeilAus(A) : trTeilFehler(A);
  $('#tr-stat').textContent = A.kz ? 'Zur Statistik' : 'Vorher/Nachher ansehen';
}
/* s = Training; false = es gibt nichts zu zeigen */
function trZeigen(s) {
  const A = trAuswertung(s);
  if (!A) return false;
  TRF = {A, teil: 'aus'};
  trFenster();
  ovlArea('tr-fenster', true);
  $('#tr-fenster .sheet').scrollTop = 0;
  return true;
}
const trLetztes = ev => TRN.s.filter(s => s.k === 'kz|' + ev && s.t1 && s.sp && s.sp.length).pop();
$('#tr-seg').onclick = e => {
  const b = e.target.closest('button[data-v]');
  if (!b) return;
  TRF.teil = b.dataset.v;
  trFenster();
  $(`#tr-teil [data-v="${TRF.teil}"]`).focus();
};
$('#tr-stat').onclick = () => {
  const {A} = TRF;
  ovlArea('tr-fenster', false);
  Object.assign(SV, {tab: 'leaks', leak: A.kz ? '' : A.s.k, o: 't', ev: A.ev, ng: A.kz ? null : [A.s.k.split('|')[4]], zeit: 'all', sg: [], m: [], z: false, kz: 'ohne'});
  if (location.hash === '#statistik') renderStats();
  else location.hash = '#statistik';
};
$('#tr-noch').onclick = () => {
  const {A} = TRF;
  ovlArea('tr-fenster', false);
  if (A.kz) trStartKz(A.ev);
  else trStart(A.s.k, stAlle().filter(x => x.o === 't' && x.ev === A.ev));
};
