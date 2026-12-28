/* ---------- „Eigenes Turnier“ (Version 144): Auszahlung eingeben, Situationen in der App rechnen, dann spielen und als Chart ansehen; Eingaben seit Version 157 als Entwurf ----------
   Gespeichert wird in TURKEY (am PC in der Datenbank). Fertige Situationen kommen zu den mitgelieferten in ICMD, mit der Auszahlung am Datensatz (pv).
   Mitgeliefert und fertig gerechnet ist ICM_TUR; es zählt, solange noch nichts Eigenes gespeichert ist. */
const TURKEY = 'pokertrainer-turniere';
const turGueltig = T => {
  try {
    return (
      turPlaetze(T.p) > 0 &&
      T.p.every(x => x.every(y => typeof y === 'number' && y > 0)) &&
      T.ent > 1 &&
      T.avg > 0 &&
      Object.entries(T.sc).every(
        ([id, c]) =>
          /^[\w-]+$/.test(id) &&
          c.ph in ICMP &&
          c.st.length > 1 &&
          c.st.length < 10 &&
          c.left === c.st.length + c.field.length &&
          c.st.concat(c.field).every(x => typeof x === 'number' && x > 0) &&
          (!c.s || Object.values(c.s).every(x => /^[A-U\d,]+$/.test(x)))
      )
    );
  } catch (e) {
    return false;
  }
};
let TUR = (() => {
  try {
    const x = JSON.parse(localStorage.getItem(TURKEY));
    if (Array.isArray(x)) return x.filter(turGueltig);
  } catch (e) {}
  return [JSON.parse(JSON.stringify(ICM_TUR))];
})();
const turSpeichern = () => {
  try {
    localStorage.setItem(TURKEY, JSON.stringify(TUR));
    return true;
  } catch (e) {
    return false;
  }
};
const turEsc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const turOffen = T => Object.entries(T.sc).filter(([, c]) => !c.s);
/* Fertige Situationen in die Auswahl für „ICM“, Drill und Charts übernehmen */
function turMischen() {
  ICMD.pays = ICMD.pays.filter(p => !p.eigen);
  for (const id in ICMD.sc) if (ICMD.sc[id].pv && ICMD.sc[id].pv.eigen) delete ICMD.sc[id];
  ICM_KEEP.length = 0;
  const I = SET.icm || (SET.icm = {on: false}),
    kennt = (I.tur || []).filter(k => TUR.some(T => T.id === k));
  I.tur = kennt;
  for (const T of TUR) {
    const da = Object.entries(T.sc).filter(([, c]) => c.s);
    if (!da.length) continue;
    const n = turPlaetze(T.p),
      pv = {
        k: T.id,
        nm: turEsc(T.nm),
        sub: `${fmtN(T.ent)} Spieler, ${n} bezahlt`,
        src: 'Dein eigenes Turnier',
        p: T.p,
        ent: T.ent,
        eigen: 1
      };
    ICMD.pays.push(pv);
    for (const [id, c] of da)
      ICMD.sc[T.id + (T.v ? '-' + T.v : '') + ':' + id] = {pk: T.id, ph: c.ph, left: c.left, st: c.st, field: c.field, ent: T.ent, pv, s: c.s};
    /* neu dabei: gleich mitspielen */
    if (!kennt.includes(T.id)) {
      kennt.push(T.id);
      if (Array.isArray(I.pv) && I.pv.length && !I.pv.includes(T.id)) I.pv.push(T.id);
    }
    /* war vor dem Neurechnen ausgewählt (siehe turUebernehmen): jetzt wieder, und wieder allein, wenn du inzwischen nichts anderes gewählt hast */
    const W = I.pvW;
    if (W && W.id === T.id && Array.isArray(I.pv)) {
      const alle = I.pv.filter(k => k !== T.id).length >= ICMD.pays.length;
      if (!W.nur || !alle) {
        if (!I.pv.includes(T.id)) I.pv.push(T.id);
        delete I.pvW;
      } else if (Object.keys(icmIds({...ICMS(), pv: [T.id]})).length) {
        I.pv = [T.id];
        delete I.pvW;
      }
    }
  }
}
turMischen();

/* ---------- Rechnen im Hintergrund, eine Situation je Prozessorkern ---------- */
const TR = {arbeiter: [], offen: [], laeuft: new Map(), id: '', gesamt: 0, fertig: 0, t0: 0, fehler: '', geben: false};
const turAktiv = () => TR.arbeiter.length > 0;
let _turUrl = '';
/* Die Rechenteile stehen schon in der Seite: Block „engine“ und der Abschnitt zwischen den Marken ICM-BEGIN und ICM-SOLVE-END */
function turArbeiterUrl() {
  if (_turUrl) return _turUrl;
  const von = '/*ICM-' + 'BEGIN*/',
    bis = '/*ICM-SOLVE-' + 'END*/',
    text = [...document.scripts].map(s => s.textContent).find(t => t.includes(von) && t.includes(bis));
  const melden = `onmessage = e => {
    const {c, preise} = e.data;
    let z = 0;
    const r = icmRechne(c, preise, 2500, (n, ziel) => {
      if (Date.now() - z > 400) { z = Date.now(); postMessage({n, ziel}); }
    });
    postMessage({s: r.s});
  };`;
  return (_turUrl = URL.createObjectURL(
    new Blob(
      [
        document.getElementById('engine').textContent,
        `\nconst ICM_ANT=${JSON.stringify(ICM_ANT)};\n`,
        text.slice(text.indexOf(von), text.indexOf(bis)),
        melden
      ],
      {type: 'text/javascript'}
    )
  ));
}
function turStopp(fehler) {
  for (const w of TR.arbeiter) w.terminate();
  TR.arbeiter = [];
  TR.laeuft.clear();
  TR.fehler = fehler || '';
  if (!turSpeichern()) TR.fehler = 'Der Speicher ist voll. Lösche ein altes Turnier.';
  turStand();
}
function turStart(T) {
  turStopp();
  Object.assign(TR, {
    offen: turOffen(T).sort((a, b) => b[1].st.length - a[1].st.length),
    id: T.id,
    fertig: 0,
    t0: Date.now()
  });
  TR.gesamt = TR.offen.length;
  const n = Math.min(TR.gesamt, Math.max(1, (navigator.hardwareConcurrency || 4) - 2)),
    preise = turListe(T.p);
  const weiter = w => {
    const [id, c] = TR.offen.shift() || [];
    if (!id) {
      w.terminate();
      TR.arbeiter = TR.arbeiter.filter(x => x !== w);
      if (!TR.arbeiter.length) turStopp();
      return;
    }
    TR.laeuft.set(w, 0);
    w.onmessage = e => {
      if (!e.data.s) {
        TR.laeuft.set(w, e.data.n / e.data.ziel);
        return;
      }
      c.s = e.data.s;
      TR.fertig++;
      TR.laeuft.delete(w);
      turNeuGerechnet();
      weiter(w);
    };
    w.postMessage({c: {st: c.st, field: c.field}, preise});
  };
  try {
    for (let i = 0; i < n; i++) {
      const w = new Worker(turArbeiterUrl());
      w.onerror = e => turStopp('Beim Rechnen ist ein Fehler aufgetreten: ' + (e.message || 'unbekannt'));
      TR.arbeiter.push(w);
    }
    for (const w of TR.arbeiter.slice()) weiter(w);
  } catch (e) {
    turStopp('Dieser Browser kann nicht im Hintergrund rechnen. Nimm die Datei zum Doppelklicken und lade ihr Ergebnis.');
  }
  turStand();
}
let _turZeit = 0;
/* Nach jeder fertigen Situation: übernehmen, höchstens alle 5 Sekunden speichern (am Ende immer) */
function turNeuGerechnet() {
  turMischen();
  icmPreisChips();
  /* neue Werte: Die Hände im Hintergrund gehören noch zum alten Stand. Ist das Fenster schon zu, spielst du deine Hand zu Ende */
  if (TR.geben && ICMS().pv.includes(TR.id)) {
    TR.geben = false;
    saveSet();
    icmUI();
    if (!$('#t-set').hidden) {
      if (icmOn()) newDrill();
      playHand();
    }
  }
  if (Date.now() - _turZeit > 5000) {
    _turZeit = Date.now();
    turSpeichern();
  }
  turStand();
}
setInterval(() => turAktiv() && turStand(), 1000);

/* ---------- Eingaben ----------
   Alles, was im Fenster steht, ist ein Entwurf und wird sofort gespeichert (TURENTW): Fenster zu, App zu, später weiter.
   Ins Turnier selbst kommen die Werte erst mit „Preflop rechnen“, bis dahin gelten die alten Charts.
   Entwurf = {nm, z: Preise als [[Plätze, Text], …], ent, avg (Texte), umf, n, left, eig, st: Eingabe für einen eigenen Tisch} */
const TURENTW = 'pokertrainer-turnier-entwurf';
let TENT = (() => {
  try {
    const x = JSON.parse(localStorage.getItem(TURENTW));
    if (x && x.e) {
      for (const [id, f] of Object.entries(x.e))
        if (!/^e\d+$/.test(id) || !Array.isArray(f.z) || !f.z.every(z => z[0] >= 1 && typeof z[1] === 'string')) delete x.e[id];
      return x;
    }
  } catch (e) {}
  return {letzt: '', e: {}};
})();
let _tentZeit = 0;
function turEntwSpeichern() {
  clearTimeout(_tentZeit);
  _tentZeit = 0;
  let ok = true;
  try {
    localStorage.setItem(TURENTW, JSON.stringify(TENT));
  } catch (e) {
    ok = false;
  }
  const g = $('#t-gesp');
  g.textContent = ok ? '✓ Gespeichert' : 'Speichern klappt nicht, der Speicher ist voll';
  g.classList.toggle('falsch', !ok);
}
addEventListener('pagehide', () => _tentZeit && turEntwSpeichern());
/* Preise als Felder: bis 18 Plätze jeder einzeln, darüber bleiben gleiche Preise eine Gruppe */
const turZeilen = p => {
    const t = v => String(v).replace('.', ',');
    return turPlaetze(p) <= 18 ? turListe(p).map(v => [1, t(v)]) : p.map(([n, v]) => [n, t(v)]);
  },
  turEntwurf = T =>
    T
      ? {nm: T.nm, z: turZeilen(T.p), ent: String(T.ent), avg: String(T.avg), umf: turUmf(T), n: 6, left: '', st: []}
      : {nm: '', z: [], ent: '', avg: '15', umf: 1, n: 6, left: '', st: []};
/* Felder in Preise wandeln: {p} oder {fehler, i: falsches Feld}; leere Felder am Ende zählen nicht */
function turFelder(z) {
  const p = [];
  let ende = z.length,
    a = 0,
    vor = Infinity;
  while (ende && !z[ende - 1][1].trim()) ende--;
  if (!ende) return {fehler: 'Trage den Preis für den 1. Platz ein, danach erscheint der nächste Platz.', leer: true};
  for (let i = 0; i < ende; i++) {
    const [n, t] = z[i],
      v = /^\d+([.,]\d+)?$/.test(t.trim()) ? turZahl(t.trim()) : 0,
      wo = n > 1 ? `Platz ${a + 1} bis ${a + n}` : `Platz ${a + 1}`;
    if (!t.trim()) return {fehler: `Bei ${wo} fehlt der Preis.`, i};
    if (!(v > 0)) return {fehler: `Bei ${wo} muss eine Zahl über 0 stehen.`, i};
    if (v > vor) return {fehler: `Platz ${a + 1} bekommt mehr als Platz ${a}.`, i};
    if (v === vor) p[p.length - 1][0] += n;
    else p.push([n, v]);
    vor = v;
    a += n;
  }
  return a > 2000 ? {fehler: 'Höchstens 2.000 bezahlte Plätze.', i: ende - 1} : {p};
}

/* ---------- Fenster ---------- */
const TF = {id: '', neu: false, f: null}; /* offenes Turnier: Kennung, noch nie gerechnet, Eingaben */
const turHier = () => TUR.find(T => T.id === TF.id) || TUR[0];
/* Eingaben geändert: merken und kurz danach speichern */
function turGeaendert(gleich) {
  TENT.e[TF.id] = TF.f;
  TENT.letzt = TF.id;
  TR.fehler = '';
  clearTimeout(_tentZeit);
  if (gleich) turEntwSpeichern();
  else _tentZeit = setTimeout(turEntwSpeichern, 250);
}
const turFormular = () => {
  const f = TF.f,
    r = turFelder(f.z),
    ent = Math.round(turZahl(f.ent || '')),
    avg = turZahl(f.avg || ''),
    plaetze = r.p ? turPlaetze(r.p) : 0;
  const fehler =
    r.fehler ||
    (!f.ent.trim()
      ? 'Trage noch ein, wie viele Spieler starten.'
      : !(ent > plaetze && ent <= 10000)
        ? `Bei ${plaetze} bezahlten Plätzen müssen mindestens ${plaetze + 1} Spieler starten, höchstens 10.000.`
        : !(avg >= 5 && avg <= 200)
          ? 'Der durchschnittliche Stack muss zwischen 5 und 200 bb liegen.'
          : '');
  return {
    fehler,
    offen: !!r.leer || (!r.fehler && !f.ent.trim()) /* nur noch nicht fertig ausgefüllt */,
    preis: r.fehler,
    i: r.i,
    p: r.p,
    ent,
    avg,
    umf: f.umf,
    nm: f.nm.trim().slice(0, 40) || 'Mein Turnier'
  };
};
const turUmf = T => (T.umf > 5 ? 8 : T.umf > 1 ? 3 : 1);
const turTischName = c => `${c.left} übrig: ${c.st.join(' / ')} bb`;
/* Ein Preisfeld; a = erster Platz des Felds */
const turFeldHtml = ([n, v], i, a, letztes) =>
  n > 1
    ? `<div class="tplatz gruppe"><span>${a}. bis</span><input data-bis="${i}" inputmode="numeric" value="${a + n - 1}" aria-label="Letzter Platz der Gruppe"><span>je</span><input data-z="${i}" inputmode="decimal" value="${turEsc(v)}" placeholder="Preis" aria-label="Preis je Platz"><button data-raus="${i}" tabindex="-1" aria-label="Gruppe entfernen" title="Entfernen">×</button></div>`
    : `<div class="tplatz"><span>${a}.</span><input data-z="${i}" inputmode="decimal" autocomplete="off" value="${turEsc(v)}" placeholder="Preis" aria-label="Preis für Platz ${a}"><button data-raus="${i}" tabindex="-1" aria-label="Platz ${a} entfernen" title="Entfernen"${letztes ? ' hidden' : ''}>×</button></div>`;
/* Preisfelder zeichnen; am Ende steht immer ein leeres für den nächsten Platz. fokus = Feld, in dem es weitergeht */
function turPreisFelder(fokus) {
  const z = TF.f.z;
  while (z.length > 1 && !z[z.length - 1][1].trim() && !z[z.length - 2][1].trim() && z[z.length - 1][0] === 1) z.pop();
  if (!z.length || z[z.length - 1][1].trim()) z.push([1, '']);
  let a = 1;
  $('#t-plaetze').innerHTML = z
    .map((x, i) => {
      const h = turFeldHtml(x, i, a, i === z.length - 1 && x[0] === 1);
      a += x[0];
      return h;
    })
    .join('');
  const e = fokus != null && $(`#t-plaetze [data-z="${Math.max(0, Math.min(fokus, z.length - 1))}"]`);
  if (e) {
    e.focus();
    e.select();
  }
}
function turUI() {
  if (!TF.id) TF.id = TENT.e[TENT.letzt] || TUR.some(T => T.id === TENT.letzt) ? TENT.letzt : '';
  if (!TF.id && !TUR.length) TF.id = Object.keys(TENT.e)[0] || turId();
  TF.neu = !!TF.id && !TUR.some(T => T.id === TF.id);
  const T = TF.neu ? null : turHier();
  if (T) TF.id = T.id;
  TF.f = TENT.e[TF.id] || turEntwurf(T);
  const w = TF.f,
    knopf = (id, txt, an, kl = '') => `<button class="chip${kl}" data-t="${id}" aria-pressed="${an}">${txt}</button>`,
    neue = Object.keys(TENT.e).filter(id => id !== TF.id && !TUR.some(x => x.id === id));
  if (TF.neu) neue.push(TF.id);
  $('#t-gesp').textContent = '';
  $('#t-inhalt').innerHTML =
    `<div class="chips" id="t-liste" role="group" aria-label="Turnier">${TUR.map(x => knopf(x.id, turEsc(x.nm), !TF.neu && x.id === TF.id)).join('')}${neue.map(id => knopf(id, turEsc((id === TF.id ? w : TENT.e[id]).nm.trim() || 'Neues Turnier'), id === TF.id, ' entwurf')).join('')}${knopf('', '+ Neues Turnier', false)}</div>` +
    `<div class="tfeld"><label for="t-name">Name</label><input id="t-name" maxlength="40" autocomplete="off" value="${turEsc(w.nm)}" placeholder="Zum Beispiel: Sonntagsturnier"></div>` +
    `<div class="tfeld" role="group" aria-labelledby="t-pl"><label id="t-pl">Preise in Buy-ins</label><div class="tplaetze" id="t-plaetze"></div><p class="lbl" id="t-summe" aria-live="polite"></p>` +
    `<div class="tmehr"><button class="linkbtn" id="t-gruppe">Mehrere Plätze mit gleichem Preis</button><select id="t-vor" aria-label="Preise aus einer Vorlage übernehmen"><option value="">Vorlage übernehmen …</option>${ICMD.pays
      .filter(p => p.p && p.k !== TF.id && p.k !== 'zz')
      .map(p => `<option value="${p.k}">${p.eigen ? 'Eigenes: ' : ''}${p.nm}, ${turPlaetze(p.p)} bezahlt</option>`)
      .join('')}</select></div></div>` +
    `<div class="tzwei"><div class="tfeld"><label for="t-ent">Spieler am Start</label><input id="t-ent" inputmode="numeric" autocomplete="off" value="${turEsc(w.ent)}" placeholder="Zum Beispiel: 144"></div>` +
    `<div class="tfeld"><label for="t-avg">Durchschnittlicher Stack, wenn es ums Geld geht (bb)</label><input id="t-avg" inputmode="decimal" autocomplete="off" value="${turEsc(w.avg)}"></div></div>` +
    `<p class="lbl">Wie viele Situationen?</p><div class="chips" id="t-umf" role="group" aria-label="Umfang">${[
      [1, 'Normal'],
      [3, 'Ausführlich (3-mal so viele)'],
      [8, 'Sehr viele (8-mal)']
    ]
      .map(x => `<button class="chip" data-v="${x[0]}" aria-pressed="${w.umf === x[0]}">${x[1]}</button>`)
      .join('')}</div>` +
    (T
      ? `<h3 class="sec">Eigene Tische</h3><p class="lbl">Eine bestimmte Situation nachstellen: Wie viele sind übrig, wer hat wie viel?</p><div id="t-tische">${Object.entries(
          T.sc
        )
          .filter(([, c]) => c.eig)
          .map(
            ([id, c]) =>
              `<div class="ttisch"><span>${turTischName(c)}${c.s ? '' : ' <small>(noch nicht gerechnet)</small>'}</span><button class="linkbtn gefahr" data-weg="${id}">Entfernen</button></div>`
          )
          .join('')}</div>` +
        `<div class="tzwei"><div class="tfeld"><label for="t-n">Spieler am Tisch</label><select id="t-n">${[2, 3, 4, 5, 6, 7, 8, 9].map(n => `<option${n === w.n ? ' selected' : ''}>${n}</option>`).join('')}</select></div>` +
        `<div class="tfeld"><label for="t-left">Spieler übrig im Turnier</label><input id="t-left" inputmode="numeric" autocomplete="off"></div></div>` +
        `<div class="tstacks" id="t-stacks"></div><div class="chips"><button class="chip" id="t-tisch">Tisch hinzufügen</button></div>`
      : '') +
    `<div class="tfuss"><p id="t-stand" aria-live="polite"></p><div class="tbalken" id="t-balken" hidden><i></i></div><div class="chips"><button class="chip haupt" id="t-los"></button><button class="chip" id="t-halt" hidden>Anhalten</button><button class="chip" id="t-charts">Charts ansehen</button><button class="chip" id="t-nur"></button></div>` +
    `<div class="chips"><label class="chip rfile">Ergebnis laden<input type="file" id="t-datei" accept=".json,application/json"></label><button class="linkbtn" id="t-zurueck" hidden>Änderungen verwerfen</button><button class="linkbtn gefahr" id="t-weg">Turnier löschen</button></div></div>`;
  turPreisFelder();
  if (T) turStackFelder();
  turStand();
}
/* Stacks für einen eigenen Tisch; leer = Durchschnitt */
function turStackFelder() {
  const f = TF.f;
  $('#t-stacks').innerHTML = TABLES[f.n]
    .map(
      (p, i) =>
        `<label>${p} (bb)<input inputmode="decimal" autocomplete="off" value="${turEsc(f.st[i] || '')}" placeholder="${turEsc(f.avg)}" data-stack="${i}"></label>`
    )
    .join('');
  if (!f.eig || !(+f.left >= f.n)) f.left = String(f.n);
  $('#t-left').value = f.left;
}
const turAnders = (T, F) => !T || JSON.stringify([F.p, F.ent, F.avg, F.umf]) !== JSON.stringify([T.p, T.ent, T.avg, turUmf(T)]);
/* Was am gerechneten Turnier anders ist als im Formular, zum Beispiel „144 Spieler am Start“ */
const turAlt = (T, F) =>
  [
    F.ent !== T.ent && `${fmtN(T.ent)} Spieler am Start`,
    F.avg !== T.avg && `Durchschnitt ${fmt(T.avg)} bb`,
    JSON.stringify(F.p) !== JSON.stringify(T.p) && 'alte Preise',
    F.umf !== turUmf(T) && 'andere Zahl an Situationen'
  ]
    .filter(Boolean)
    .join(', ');
/* Statuszeile, Balken und Knöpfe; läuft beim Rechnen jede Sekunde */
function turStand() {
  if ($('#t-set').hidden || !$('#t-stand')) return;
  const T = TF.neu ? null : turHier(),
    F = turFormular(),
    rechnet = turAktiv(),
    hier = rechnet && T && TR.id === T.id;
  $('#t-summe').textContent =
    F.preis ||
    `${turPlaetze(F.p) === 1 ? '1 bezahlter Platz' : turPlaetze(F.p) + ' bezahlte Plätze'}, zusammen ${fmt(Math.round(turSumme(turListe(F.p)) * 10) / 10)} Buy-ins`;
  $('#t-summe').classList.toggle('falsch', !!F.preis && !F.offen);
  document.querySelectorAll('#t-plaetze .tplatz').forEach((x, i) => x.classList.toggle('falsch', i === F.i));
  const anders = turAnders(T, F),
    alle = T ? Object.keys(T.sc).length : 0,
    offen = T ? turOffen(T).length : 0,
    da = alle - offen;
  let txt = '';
  $('#t-balken').hidden = !hier;
  $('#t-zurueck').hidden = !T || !(F.fehler || anders);
  if (hier) {
    const q = Math.min(1, (TR.fertig + [...TR.laeuft.values()].reduce((a, b) => a + b, 0)) / TR.gesamt),
      rest = ((Date.now() - TR.t0) * (1 - q)) / Math.max(q, 0.001) / 60000;
    $('#t-balken i').style.width = q * 100 + '%';
    txt = `${TR.fertig} von ${TR.gesamt} Situationen fertig${q > 0.04 ? `, noch ${rest < 1 ? 'unter 1 Minute' : 'etwa ' + Math.round(rest) + (Math.round(rest) === 1 ? ' Minute' : ' Minuten')}` : ''}. Du kannst dabei weiterspielen, nur das Programmfenster muss offen bleiben.`;
    if (F.fehler) txt = (F.preis ? '' : F.fehler + ' ') + `Gerechnet wird noch mit den alten Werten (${turAlt(T, F)}).`;
    else if (anders) txt = `Achtung: Gerechnet wird noch mit den alten Werten (${turAlt(T, F)}). Klick auf „Neu rechnen“, damit deine Änderungen gelten.`;
  } else if (TR.fehler) txt = TR.fehler;
  else if (rechnet) txt = 'Gerade wird ein anderes Turnier gerechnet.';
  else if (F.fehler) txt = F.preis ? '' : F.fehler;
  else if (anders)
    txt = T
      ? `Deine Änderungen sind gespeichert, gelten aber erst nach „Preflop rechnen“.${da ? ` Bis dahin spielst du noch mit den alten Werten (${turAlt(T, F)}).` : ''}`
      : `${Object.keys(turSpots(F)).length} typische Situationen vom Final Table bis kurz vor dem Geld. Das Rechnen dauert je nach PC einige Minuten.`;
  else if (offen) txt = `${da} von ${alle} Situationen sind gerechnet.`;
  else if (alle) txt = `Alle ${alle} Situationen sind gerechnet.`;
  $('#t-stand').textContent = txt;
  const los = $('#t-los');
  const neu = hier && anders && !F.fehler; /* läuft mit überholten Werten */
  los.textContent = neu ? 'Neu rechnen' : hier ? 'Anhalten' : 'Preflop rechnen';
  $('#t-halt').hidden = !neu;
  los.disabled = !hier && (rechnet || !!F.fehler || !(anders || offen));
  $('#t-charts').disabled = $('#t-nur').disabled = !da;
  $('#t-nur').textContent =
    T && ICMS().pv.length === 1 && ICMS().pv[0] === T.id ? 'Wieder alle Turniere spielen' : 'Nur dieses Turnier spielen';
}
const turId = () => 'e' + (1 + Math.max(0, ...TUR.map(T => T.id).concat(Object.keys(TENT.e)).map(id => +id.slice(1) || 0)));
/* Geänderte Eingaben übernehmen; liefert das Turnier */
function turUebernehmen() {
  const F = turFormular();
  if (F.fehler) return null;
  const alt = TF.neu ? null : turHier(),
    T = alt || {id: TF.id || turId()},
    vorher = alt && {p: alt.p, sc: alt.sc},
    neu = turAnders(alt, F),
    werte = neu && (!alt || JSON.stringify([F.p, F.ent, F.avg]) !== JSON.stringify([T.p, T.ent, T.avg]));
  Object.assign(T, {nm: F.nm, p: F.p, ent: F.ent, avg: F.avg, umf: F.umf});
  if (neu) turNeuStellen(T, vorher);
  if (werte) {
    /* neuer Stand: Vorbereitete Spots, Flops und Statistik-Einträge der alten Tische passen nicht mehr und finden sie auch nicht */
    T.v = Date.now().toString(36);
    const I = ICMS();
    if (I.pv.includes(T.id)) I.pvW = {id: T.id, nur: I.pv.length === 1};
    TR.geben = true;
  }
  if (!alt) TUR.push(T);
  TF.neu = false;
  TF.id = T.id;
  /* die Tisch-Eingabe bleibt stehen, der Rest gehört jetzt zum Turnier */
  const f = TENT.e[T.id];
  if (f) TENT.e[T.id] = Object.assign(turEntwurf(T), {n: f.n, left: f.left, eig: f.eig, st: f.st});
  TENT.letzt = T.id;
  turEntwSpeichern();
  return T;
}
/* Nach Änderungen an der Liste: überall neu anbieten */
function turFertig() {
  TR.fehler = '';
  if (!turSpeichern()) TR.fehler = 'Der Speicher ist voll. Lösche ein altes Turnier.';
  turMischen();
  ICMS();
  saveSet();
  icmPreisChips();
  icmUI();
  if (icmChOn()) renderCharts();
}
/* freie Kennung für einen eigenen Tisch */
const turFrei = T => {
  let i = 1;
  while (T.sc['t' + i]) i++;
  return 't' + i;
};
function turLaden(text) {
  let T;
  try {
    T = JSON.parse(text).turnier;
  } catch (e) {}
  if (!T || !turGueltig(T)) return 'In dieser Datei steckt kein Turnier-Ergebnis. Nimm die Datei mein-turnier.json.';
  const da = TUR.findIndex(x => x.nm === T.nm);
  T = {id: da >= 0 ? TUR[da].id : turId(), v: Date.now().toString(36), nm: String(T.nm || 'Mein Turnier').slice(0, 40), p: T.p, ent: T.ent, avg: T.avg, umf: T.umf, sc: T.sc};
  if (da >= 0) {
    /* gleicher Name: ersetzen, in der App angelegte Tische zu denselben Preisen bleiben */
    const alt = TUR[da],
      gleich = c => JSON.stringify([c.left, c.st]);
    if (JSON.stringify(alt.p) === JSON.stringify(T.p))
      for (const c of Object.values(alt.sc))
        if (c.eig && !Object.values(T.sc).some(x => x.eig && gleich(x) === gleich(c))) T.sc[turFrei(T)] = c;
    TUR[da] = T;
  } else TUR.push(T);
  Object.assign(TF, {id: T.id, neu: false});
  delete TENT.e[T.id];
  TENT.letzt = T.id;
  turEntwSpeichern();
  turFertig();
  return '';
}
const turBox = $('#t-set');
turBox.addEventListener('input', e => {
  const z = e.target,
    f = TF.f,
    d = z.dataset;
  if (z.type === 'file' || z.id === 't-vor') return;
  if (d.z != null) {
    f.z[d.z][1] = z.value;
    /* im letzten Feld getippt: gleich das nächste anbieten */
    if (+d.z === f.z.length - 1 && z.value.trim()) {
      z.parentNode.querySelector('button').hidden = false;
      f.z.push([1, '']);
      $('#t-plaetze').insertAdjacentHTML(
        'beforeend',
        turFeldHtml([1, ''], f.z.length - 1, 1 + f.z.slice(0, -1).reduce((a, x) => a + x[0], 0), true)
      );
    }
  } else if (d.bis != null) {
    /* bis zu welchem Platz die Gruppe geht; die Plätze danach rücken nach (gezeichnet wird beim Verlassen) */
    const vor = f.z.slice(0, d.bis).reduce((a, x) => a + x[0], 0),
      n = Math.round(+z.value) - vor;
    if (n >= 1 && n <= 2000) f.z[d.bis][0] = n;
  } else if (d.stack != null) f.st[d.stack] = z.value;
  else if (z.id === 't-left') {
    f.left = z.value;
    f.eig = 1;
  } else if (z.id === 't-name') {
    f.nm = z.value;
    $('#t-liste [aria-pressed=true]').textContent = z.value.trim() || (TF.neu ? 'Neues Turnier' : turHier().nm);
  } else if (z.id === 't-ent') f.ent = z.value;
  else if (z.id === 't-avg') {
    f.avg = z.value;
    document.querySelectorAll('#t-stacks input').forEach(x => (x.placeholder = z.value));
  } else return;
  turGeaendert();
  turStand();
});
/* Liste aus der Zwischenablage: ab diesem Platz verteilen, im 1. Platz alles ersetzen */
turBox.addEventListener('paste', e => {
  const i = e.target.dataset.z;
  if (i == null) return;
  const r = turPreise(e.clipboardData.getData('text')),
    neu = r.p ? turZeilen(r.p) : [];
  if (neu.length < 2) return;
  e.preventDefault();
  TF.f.z.splice(+i, TF.f.z.length, ...neu);
  turGeaendert(true);
  turPreisFelder(TF.f.z.length);
  turStand();
});
turBox.addEventListener('keydown', e => {
  const d = e.target.dataset,
    z = TF.f && TF.f.z;
  if (d.z == null) return;
  if (e.key === 'Enter') {
    const x = $(`#t-plaetze [data-z="${+d.z + 1}"]`);
    if (x) {
      x.focus();
      x.select();
    } else $('#t-ent').focus();
    e.preventDefault();
  } else if (e.key === 'Backspace' && !e.target.value && +d.z > 0) {
    /* leeres Feld: Platz weg, im vorigen weiter */
    e.preventDefault();
    z.splice(+d.z, 1);
    turGeaendert(true);
    turPreisFelder(+d.z - 1);
    turStand();
  }
});
turBox.addEventListener('change', async e => {
  const z = e.target,
    f = TF.f;
  if (_tentZeit) turEntwSpeichern();
  if (z.id === 't-n') {
    f.n = +z.value;
    f.eig = 0;
    turGeaendert(true);
    turStackFelder();
  }
  if (z.dataset.bis != null) {
    turPreisFelder();
    turStand();
  }
  if (z.id === 't-vor' && z.value) {
    const p = ICMD.pays.find(x => x.k === z.value);
    z.value = '';
    if (f.z.some(x => x[1].trim()) && !sicher('Die eingetragenen Preise durch die Vorlage ersetzen?')) return;
    f.z = turZeilen(p.p);
    if (p.ent && !f.ent.trim()) f.ent = $('#t-ent').value = String(p.ent);
    turGeaendert(true);
    turPreisFelder();
    turStand();
  }
  if (z.id === 't-name' && !TF.neu && z.value.trim()) {
    turHier().nm = z.value.trim().slice(0, 40);
    turFertig();
  }
  if (z.id === 't-datei' && z.files[0]) {
    if (turAktiv()) turStopp();
    const f = turLaden(await z.files[0].text());
    if (!f) turUI();
    TR.fehler = f;
    turStand();
  }
});
turBox.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const T = TF.neu ? null : turHier();
  if (b.dataset.t != null) {
    if (_tentZeit) turEntwSpeichern();
    TF.id = b.dataset.t;
    TR.fehler = '';
    if (!TF.id) {
      /* ein noch leeres neues Turnier wieder nehmen statt ein zweites anzulegen */
      TF.id =
        Object.keys(TENT.e).find(
          id => !TUR.some(x => x.id === id) && !TENT.e[id].nm.trim() && !TENT.e[id].z.some(x => x[1].trim())
        ) || turId();
      TF.f = TENT.e[TF.id] || turEntwurf();
    }
    TENT.letzt = TF.id;
    if (!TUR.some(x => x.id === TF.id)) TENT.e[TF.id] = TENT.e[TF.id] || TF.f;
    turEntwSpeichern();
    turUI();
    if (TF.neu && !TF.f.nm) $('#t-name').focus();
    return;
  }
  if (b.dataset.raus != null) {
    TF.f.z.splice(+b.dataset.raus, 1);
    turGeaendert(true);
    turPreisFelder(+b.dataset.raus);
    return turStand();
  }
  if (b.id === 't-gruppe') {
    const z = TF.f.z;
    while (z.length && !z[z.length - 1][1].trim()) z.pop();
    z.push([9, '']);
    turGeaendert(true);
    turPreisFelder(z.length - 1);
    return turStand();
  }
  if (b.id === 't-zurueck') {
    delete TENT.e[TF.id];
    turEntwSpeichern();
    return turUI();
  }
  if (b.parentNode.id === 't-umf') {
    b.parentNode.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x === b));
    TF.f.umf = +b.dataset.v;
    turGeaendert(true);
    return turStand();
  }
  if (b.dataset.weg) {
    if (turAktiv()) turStopp();
    delete T.sc[b.dataset.weg];
    turFertig();
    return turUI();
  }
  if (b.id === 't-halt') return turStopp();
  if (b.id === 't-los') {
    if (turAktiv()) {
      const F = turFormular(),
        neu = T && TR.id === T.id && !F.fehler && turAnders(T, F);
      turStopp();
      if (!neu) return;
    }
    const X = turUebernehmen();
    if (!X) return;
    turFertig();
    turUI();
    return turStart(X);
  }
  if (b.id === 't-tisch') {
    const f = TF.f,
      st = TABLES[f.n].map((_, i) => Math.round(turZahl((f.st[i] || '').trim() || f.avg) * 2) / 2),
      left = Math.round(+f.left),
      F = turFormular();
    TR.fehler =
      F.fehler ||
      (st.some(x => !(x >= 1 && x <= 1000)) || !(left >= st.length && left <= F.ent)
        ? `Jeder Stack braucht 1 bis 1.000 bb, und es müssen ${st.length} bis ${fmtN(F.ent)} Spieler übrig sein.`
        : turPhase(F.p, left) === 'sat' && left <= turPlaetze(F.p)
          ? 'Hier haben schon alle ihr Ticket, es gibt nichts mehr zu entscheiden.'
          : '');
    if (TR.fehler) return turStand();
    if (turAktiv() && TR.id === T.id) turStopp();
    turUebernehmen();
    T.sc[turFrei(T)] = turTisch(T, left, st);
    if (TENT.e[T.id]) Object.assign(TENT.e[T.id], {st: [], left: '', eig: 0});
    turEntwSpeichern();
    turFertig();
    turUI();
    if (!turAktiv()) turStart(T);
    return;
  }
  if (b.id === 't-weg') {
    const f = TF.f,
      leer = !T && !f.nm.trim() && !f.z.some(x => x[1].trim());
    if (!leer && !sicher(T ? `„${T.nm}“ mit allen Charts löschen?` : `„${f.nm.trim() || 'Neues Turnier'}“ löschen?`)) return;
    delete TENT.e[TF.id];
    TENT.letzt = '';
    turEntwSpeichern();
    if (T) {
      if (turAktiv() && TR.id === T.id) turStopp();
      TUR = TUR.filter(x => x !== T);
      turFertig();
    }
    TF.id = '';
    return turUI();
  }
  if (b.id === 't-charts') {
    icmChZeigen(T.id);
    return ovlArea('t-set', false);
  }
  if (b.id === 't-nur') {
    const I = ICMS(),
      nur = I.pv.length === 1 && I.pv[0] === T.id;
    I.pv = nur ? [] : [T.id];
    if (!nur) Object.assign(I, {ph: Object.keys(ICMP), fn: []});
    ICMS();
    saveSet();
    icmUI();
    if (icmOn()) newDrill();
    playHand();
    if (!nur) {
      ovlArea('t-set', false);
      if (location.hash !== '#drill' || !icmOn()) location.hash = '#spielen';
    } else turStand();
  }
});
