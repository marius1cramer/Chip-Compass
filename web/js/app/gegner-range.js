/* ---------- Range des Gegners nach der Entscheidung (Drill) ----------
   src: 169 Gewichte (preflop) oder Kombos [a,b,w] / {a,b,w} (ab dem Flop). Füllhöhe = Anteil der Kombos einer Hand in der Range. */
function oppRangeHTML(name, src, board, note) {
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
  h += '<div class="grid sygrid oppgrid">';
  for (let k = 0; k < 169; k++) {
    const c = C[k],
      f = c.n ? Math.min(1, c.w / c.n) : 0;
    h += `<div class="cell${f <= 0.001 ? ' out' : f < 0.5 ? ' lo' : ''}" title="${clsName(k)}: ${pct(f)}"><span class="fill" style="height:${f > 0.001 ? Math.max(8, f * 100) : 0}%"></span><b>${clsName(k)}</b></div>`;
  }
  h += '</div>';
  return h + '</div>';
}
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
function blindFinish() {
  if (!BLIND.on) return;
  blindGrab();
  const it = BLIND.items;
  blindSet(false);
  if (!it.length) return;
  const GN = {best: 'richtig', ok: 'Ungenauigkeit', bad: 'Fehler', none: 'ohne Bewertung'},
    worst = it.reduce((w, x) => gWorse(w, x.g === 'none' ? null : x.g), null) || 'best';
  const nOK = it.filter(x => x.g === 'best').length;
  let h = `<strong>Auswertung der Hand: ${nOK} von ${it.length} ${it.length === 1 ? 'Entscheidung' : 'Entscheidungen'} richtig</strong>`;
  h += it
    .map(
      (x, i) =>
        `<details class="bdec ${x.g}"${(i === 0 && it.length === 1) || x.g !== 'best' ? ' open' : ''}><summary><b>${i + 1}. ${x.at}</b> <span class="bg ${x.g}">${GN[x.g]}</span></summary><div class="fb ${x.g}">${x.html}</div>${x.chart ? `<details class="bchart"><summary>Chart und Range</summary>${x.chart}</details>` : ''}</details>`
    )
    .join('');
  Dv.fb.className = 'fb ' + worst;
  Dv.fb.innerHTML = h;
  Dv.chart.innerHTML = '';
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
  if (SET.L.d.full && SET.L.d.blind !== false && !BLIND.on) blindSet(true);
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
  JSON.stringify([N, SET.dsel, SET.L && SET.L.d, SET.solverQ || 'normal', SET.solverT || 1, !!SET.solver]);
