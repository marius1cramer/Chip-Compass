/* ---------- Range des Gegners nach der Entscheidung (Drill) ----------
   src: 169 Gewichte (preflop) oder Kombos [a,b,w] / {a,b,w} (ab dem Flop). Füllhöhe = Anteil der Kombos einer Hand in der Range. */
/* statt = {w: Anteil je Hand, allin, txt}: was der Gegner mit den fehlenden Händen macht (icmOppStatt) */
function oppRangeHTML(name, src, board, note, statt) {
  board = board || [];
  const bd = new Set(board),
    C = [];
  for (let k = 0; k < 169; k++) C.push({w: 0, n: 0});
  let all = 0;
  for (let a = 0; a < 52; a++) {
    if (bd.has(a)) continue;
    for (let b = a + 1; b < 52; b++) {
      if (bd.has(b)) continue;
      C[cls([a, b])].n++;
      all++;
    }
  }
  let tot = 0;
  if (src && src.length === 169 && typeof src[0] === 'number' && !Array.isArray(src[0]))
    for (let k = 0; k < 169; k++) {
      C[k].w = src[k] * C[k].n;
      tot += C[k].w;
    }
  else
    for (const x of src || []) {
      const a = Array.isArray(x) ? x[0] : x.a,
        b = Array.isArray(x) ? x[1] : x.b,
        w = Array.isArray(x) ? x[2] : x.w;
      if (!(w > 0) || bd.has(a) || bd.has(b)) continue;
      C[cls([a, b])].w += w;
      tot += w;
    }
  if (tot <= 0) return '';
  let h = `<div class="opprng"><h3 class="sub">Range von ${name} <small>${fmt(Math.round(tot * 10) / 10)} Kombos · ${pct(tot / all)} aller Hände</small></h3>`;
  if (note) h += `<p class="lbl">${note}</p>`;
  const da = statt && statt.w.some(v => v > 0.02);
  if (da)
    h += `<p class="lbl oppstatt ${statt.allin ? 'allin' : 'raise'}">Damit ${statt.txt}: ${pct(icmFreq169(statt.w))} aller Hände, hier nicht mitgezählt.</p>`;
  h += '<div class="grid sygrid oppgrid">';
  for (let k = 0; k < 169; k++) {
    const c = C[k],
      f = c.n ? Math.min(1, c.w / c.n) : 0,
      z = da && statt.w[k] > 0.02 ? Math.min(1 - f, statt.w[k]) : 0;
    h += `<div class="cell${f + z <= 0.001 ? ' out' : f + z < 0.5 ? ' lo' : ''}" title="${clsName(k)}: ${pct(f)}${z > 0.005 ? `, ${pct(z)} ${statt.allin ? 'All-in' : 'Raise'}` : ''}">${z > 0.005 ? `<span class="fill statt ${statt.allin ? 'allin' : 'raise'}" style="height:${z * 100}%;bottom:${f * 100}%"></span>` : ''}<span class="fill" style="height:${f > 0.001 ? Math.max(8, f * 100) : 0}%"></span><b>${clsName(k)}</b></div>`;
  }
  h += '</div>';
  return h + '</div>';
}
/* Range des Gegners v an deiner Entscheidung ab dem Flop (Chip-EV), gemeinsam für Drill, ganze Hand und „Spielen“ */
const oppPostHTML = (v, cs, bd, st) =>
  oppRangeHTML(
    POS[v],
    cs,
    bd,
    `So spielt ${POS[v]} an deiner Entscheidung am ${STREETS[st]}: seine Range nach dem Preflop und seinen bisherigen Aktionen laut Solver.`
  );
/* v119: „Bewertung erst am Ende der Hand“. Während eine Drill-Hand zu Ende gespielt wird, bleiben Bewertung, Lösung,
   Statistik und die Farbe deiner Wahl verborgen. Jede Bewertung wird beim nächsten Zug eingesammelt und am Ende der Hand
   zusammen gezeigt, je Entscheidung mit Street und Lage. */
const BLIND = {on: false, items: [], at: ''};
function blindSet(on) {
  if (!on && window.__dFreeze) {
    window.__dFreeze = false;
    stats();
  }
  window.__dFreeze = on ? {t: Date.now(), sb: JSON.stringify((ST.sb && ST.sb.d) || null)} : false;
  BLIND.on = on;
  BLIND.items = [];
  BLIND.at = '';
  $('#v-drill').classList.toggle('blind', on);
}
function blindGrab() {
  if (!BLIND.on) return;
  const fb = Dv.fb;
  if (!fb.querySelector(':scope>strong')) return;
  const g = ['best', 'ok', 'bad'].find(c => fb.classList.contains(c)) || 'none';
  BLIND.items.push({g, html: fb.innerHTML, chart: Dv.chart.innerHTML, at: BLIND.at});
  fb.className = 'fb';
  fb.innerHTML = '';
  Dv.chart.innerHTML = '';
}
function blindStreet() {
  const n = Dv.table.querySelectorAll('.board .card:not(.ph)').length;
  return n >= 5 ? 'River' : n === 4 ? 'Turn' : n === 3 ? 'Flop' : 'Preflop';
}
/* Mehrere Entscheidungen zusammen zeigen, je Entscheidung mit Street und Lage; it = [{g, html, chart, at}].
   Rückgabe: html = Bewertungen, chart = Range des Gegners zu jeder Entscheidung (die letzte offen), gehört in die Chart-Spalte */
function auswertung(it, titel) {
  const GN = {best: 'richtig', ok: 'Ungenauigkeit', bad: 'Fehler', none: 'ohne Bewertung'},
    worst = it.reduce((w, x) => gWorse(w, x.g === 'none' ? null : x.g), null) || 'best';
  const nOK = it.filter(x => x.g === 'best').length,
    nB = it.filter(x => x.g !== 'none').length /* automatisch gespielte Züge zählen nicht */,
    R = it.filter(x => x.chart);
  let h = `<strong>${titel}: ${nOK} von ${nB} ${nB === 1 ? 'Entscheidung' : 'Entscheidungen'} richtig</strong>`;
  h += it
    .map(
      (x, i) =>
        `<details class="bdec ${x.g}"${(i === 0 && it.length === 1) || x.g !== 'best' ? ' open' : ''}><summary><b>${i + 1}. ${x.at}</b> <span class="bg ${x.g}">${GN[x.g]}</span></summary><div class="fb ${x.g}">${x.html}</div></details>`
    )
    .join('');
  const chart =
    R.length > 1
      ? `<div class="oppalle"><h3 class="sub">Range des Gegners</h3>${R.map((x, i) => `<details class="bdec" name="oppalle"${i === R.length - 1 ? ' open' : ''}><summary><b>${x.at}</b></summary>${x.chart}</details>`).join('')}</div>`
      : R.length
        ? R[0].chart
        : '';
  return {g: worst, html: h, chart};
}
function blindFinish() {
  if (!BLIND.on) return;
  decGrab();
  blindGrab();
  const it = BLIND.items;
  blindSet(false);
  if (!it.length) return;
  const A = auswertung(it, 'Auswertung der Hand');
  Dv.fb.className = 'fb ' + A.g;
  Dv.fb.innerHTML = A.html;
  Dv.chart.innerHTML = A.chart;
}
function drillEnv(my) {
  const nap = ms =>
    new Promise(r =>
      setTimeout(
        () => {
          if (my === drillId) r();
        },
        window.__fast ? 0 : ms
      )
    );
  const end = async () => {
    blindFinish();
    const real = drillMeta && drillMeta.real;
    await drillNext(
      my,
      drillMeta ? `${drillMeta.hand} am ${drillMeta.pos}${real ? '' : ', zu Ende gespielt'}` : '',
      real && drillG === 'best' ? 2 : 5
    );
    return 'end';
  };
  if ((icmOn() ? ICMS().full : SET.L.d.full) && SET.L.d.blind !== false && !BLIND.on) blindSet(true);
  return {
    mode: 'd',
    nap,
    record: drillRecord,
    end,
    ctx: {
      acts: Dv.acts,
      fb: Dv.fb,
      record: drillRecord,
      alive: () => my === drillId,
      plog: t => histNote('d', t),
      mode: 'd'
    }
  };
}
/* Vorausrechnung: die nächsten Postflop-Spots im Hintergrund bis zur Entscheidung durchspielen,
   damit das Programm ihre Lösungen schon rechnet. Nur im PC-Programm mit Solver. */
const PREF = {q: [], key: '', busy: false, loaded: false},
  PREF_N = 12;
/* Warteschlange merken: die Lösungen liegen in der Datenbank des Programms und stehen nach einem Neustart sofort bereit */
const prefSave = () => {
  SET.pref = {key: PREF.key, q: PREF.q.slice(0, PREF_N)};
  saveSet();
};
function prefLoad() {
  if (PREF.loaded) return;
  PREF.loaded = true;
  const sp = SET.pref;
  if (sp && sp.key === prefKey() && Array.isArray(sp.q)) {
    PREF.key = sp.key;
    PREF.q = sp.q.slice();
  }
}
const prefKey = () =>
  JSON.stringify([N, SET.dsel, SET.L && SET.L.d, SET.solverQ || 'normal', SET.solverT || 1, !!SET.solver, RAISEMENU]);
