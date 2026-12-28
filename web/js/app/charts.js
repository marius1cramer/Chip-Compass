/* ---------- Charts ---------- */
const C = {type: 'rfi', hero: 3, vill: -1, v2: -1, lw: 'sb', lt: '-'};
const chTypOK = t => (t === 'limp' ? !!limpDaten() : typeOK(t));
/* ---------- Small Blind limpt, Big Blind antwortet (Version 154) ----------
   SB_LIMP kommt aus dem Preflop-Rechner (werkzeuge/charts/limp.py): nur SB gegen BB, der SB darf folden, limpen, raisen und bis 40 bb All-in gehen.
   Je Stack und Spot: [Aktionen, Größe des Raises, Häufigkeiten je Aktion …]. Spot = bisherige Aktionen: - (SB beginnt), C (Limp), CR, CA. */
const limpDaten = () => (STACK < PF ? null : SB_LIMP[STACK]);
const LIMP_SB = {'-': 'Du eröffnest', CR: 'BB raist nach deinem Limp', CA: 'BB geht nach deinem Limp All-in'};
function limpCharts() {
  const D = limpDaten(),
    sb = C.lw === 'sb';
  if (!sb) C.lt = 'C';
  else if (!LIMP_SB[C.lt] || !D[C.lt]) C.lt = '-';
  const [akt, zu, ...fr] = D[C.lt],
    F = Object.fromEntries([...akt].map((a, j) => [a, preDec(fr[j])])),
    nichts = C.lt === '-' ? 'Limp' : C.lt === 'C' ? 'Check' : 'Call',
    teile = [
      [F.R || ZERO, 'Raise', 'var(--raise)'],
      [F.A || ZERO, 'All-in', 'var(--allin)'],
      [F.C || F.X, nichts, 'var(--call)'],
      [F.F || ZERO, 'Fold', 'var(--fold)']
    ],
    sp = {r: teile[0][0], a: teile[1][0], c: teile[2][0]},
    limp = preDec(D['-'][2 + D['-'][0].indexOf('C')]);
  const knopf = (k, v, txt, an) => `<button class="chip" data-k="${k}" data-v="${v}" aria-pressed="${an}">${txt}</button>`;
  $('#c-hero').innerHTML = knopf('lw', 'sb', 'SB', sb) + knopf('lw', 'bb', 'BB', !sb);
  $('#c-vl').hidden = $('#c-vill').hidden = !sb;
  $('#c-vl').textContent = 'Was ist passiert?';
  $('#c-vill').innerHTML = Object.entries(LIMP_SB)
    .filter(([t]) => D[t])
    .map(([t, l]) => knopf('lt', t, l, t === C.lt))
    .join('');
  const raise = F.R ? ` Raise auf ${fmt(zu)} bb.` : '',
    was = {
      '-': `Alle folden zu dir im Small Blind, Limpen ist erlaubt.${raise}`,
      C: `Der Small Blind limpt, du bist im Big Blind.${raise}`,
      CR: `Du limpst im Small Blind, der Big Blind raist auf ${fmt(D.C[1])} bb.${raise}`,
      CA: 'Du limpst im Small Blind, der Big Blind geht All-in.'
    }[C.lt];
  $('#c-desc').textContent = `${STACK} bb. ${was} Näherung: eigene Rechnung nur für SB gegen BB, ab dem Flop vereinfacht. Im Chart „Open-Raise“ gibt es für den SB kein Limp, deshalb raist er dort andere Hände.`;
  $('#c-key').outerHTML = chartKey(teile, sb && C.lt !== '-' ? limp : null).replace('class="key"', 'class="key" id="c-key"');
  $('#c-grid').innerHTML = chartHTML(sp, -1);
  chartKlick(i => teile.map(([v, l]) => [l, v[i]]));
}
/* Klick auf eine Hand: ihre Häufigkeiten, werte(i) = [[Name, Anteil] …] */
function chartKlick(werte) {
  $('#c-grid').onclick = e => {
    const el = e.target.closest('.cell');
    if (!el) return;
    const i = +el.dataset.i;
    document.querySelectorAll('#c-grid .hl').forEach(x => x.classList.remove('hl'));
    el.classList.add('hl');
    $('#c-detail').textContent = `${clsName(i)}: ${werte(i)
      .filter(x => x[1] > 0.001)
      .map(([l, v]) => `${l} ${pct(v)}`)
      .join(', ')}`;
  };
  $('#c-detail').textContent = 'Tippe auf eine Hand, um die genauen Häufigkeiten zu sehen.';
}
function chartsFix() {
  if (!chTypOK(C.type)) C.type = 'rfi';
  const cold = C.type === 'cold';
  const hs = [];
  for (let p = 0; p < N; p++) if (cold ? p >= 2 : C.type === 'open' ? p >= 1 : p <= N - 2) hs.push(p);
  if (!hs.includes(C.hero)) C.hero = N - 3;
  let vsL = [],
    v2L = [];
  if (C.type === 'open') for (let p = 0; p < C.hero; p++) vsL.push(p);
  if (C.type === '3bet') for (let p = C.hero + 1; p < N; p++) vsL.push(p);
  if (cold) for (let p = 0; p < C.hero - 1; p++) vsL.push(p);
  if (!vsL.includes(C.vill)) C.vill = vsL.length ? vsL[cold ? 0 : vsL.length - 1] : -1;
  if (cold) {
    for (let p = C.vill + 1; p < C.hero; p++) v2L.push(p);
    if (!v2L.includes(C.v2)) C.v2 = v2L[v2L.length - 1];
  }
  return {hs, vsL, v2L};
}
function renderCharts() {
  icmChUI();
  if (icmChOn()) return icmCharts();
  mitOpen(SET.chOpen, cashCharts);
}
/* Größe des Open-Raise wählen; der SB-Limp-Chart hat feste Größen */
function openUI() {
  const W = C.type === 'limp' ? [] : openWahl(),
    jetzt = OPENZ || openStd();
  $('#c-opl').hidden = $('#c-op').hidden = !W.length;
  $('#c-op').innerHTML = W.map(
    x => `<button class="chip" data-op="${x}" aria-pressed="${x === jetzt}">${fmt(x)} bb</button>`
  ).join('');
}
function cashCharts() {
  const {hs, vsL, v2L} = chartsFix();
  const chips = (arr, cur, key) =>
    arr
      .map(x => `<button class="chip" data-k="${key}" data-v="${x[0]}" aria-pressed="${x[0] === cur}">${x[1]}</button>`)
      .join('');
  $('#c-type').innerHTML = chips(
    ['rfi', 'open', '3bet', 'limp', 'cold'].filter(chTypOK).map(t => [t, t === 'limp' ? 'SB-Limp' : TL(t)]),
    C.type,
    'type'
  );
  $('#c-v2').innerHTML = chips(
    v2L.map(p => [p, POS[p]]),
    C.v2,
    'v2'
  );
  $('#c-v2l').hidden = $('#c-v2').hidden = C.type !== 'cold';
  openUI();
  openUebersicht();
  if (C.type === 'limp') return limpCharts();
  $('#c-hero').innerHTML = chips(
    hs.map(p => [p, POS[p]]),
    C.hero,
    'hero'
  );
  $('#c-vill').innerHTML = chips(
    vsL.map(p => [p, POS[p]]),
    C.vill,
    'vill'
  );
  $('#c-vl').hidden = $('#c-vill').hidden = !vsL.length;
  $('#c-vl').textContent =
    C.type === 'cold'
      ? 'Wer hat eröffnet?'
      : C.type === 'open' && STACK >= PF
        ? 'Wer hat geraist?'
        : STACK >= 40
          ? 'Wer hat ge-3-bettet?'
          : 'Wer ist All-in gegangen?';
  let sp, rl, desc;
  if (C.type === 'rfi') {
    sp = rfiMix(C.hero) || baseRfi(C.hero);
    rl = RL('rfi');
    desc =
      `Alle vor dir folden, du bist am ${POS[C.hero]}.${STACK < PF ? '' : ` Dein Raise geht auf ${fmt(openSize(C.hero))} bb.`}` +
      (sp.a ? ' Bei diesem Stack mischen sich kleine Raises und All-ins.' : '');
  } else if (C.type === 'open') {
    const os = openSize(C.vill),
      t3 = STACK >= PF && STACK < 40 ? klein3(C.hero, os, STACK) : 0;
    sp = t3 ? offenKurz(C.vill, C.hero, os, t3) : baseOpen(C.hero, C.vill);
    rl = RL('open');
    desc = `${POS[C.vill]} ${STACK < PF ? 'geht All-in' : `raist auf ${fmt(os)} bb`}, du bist am ${POS[C.hero]}.${t3 ? ` Deine 3-Bet geht auf ${fmt(t3)} bb.` : ''}`;
  } else if (C.type === 'cold') {
    sp = coldSpot(C.hero, C.vill, C.v2);
    rl = sp.jam ? 'All-in' : '4-Bet';
    desc = `${POS[C.vill]} raist auf ${fmt(openSize(C.vill))} bb, ${POS[C.v2]} 3-bettet auf ${fmt(threeBetSize(C.v2, C.vill))} bb, du bist am ${POS[C.hero]}. ${sp.jam ? 'Eine 4-Bet ist hier gleich All-in.' : `4-Bet auf ${fmt(sp.cb)} bb.`} Näherung: für drei Spieler gibt es keinen vollen Preflop-Solve, die Range kommt aus einem kleinen EV-Modell gegen die Charts der beiden Gegner.`;
  } else {
    sp = base3(C.hero, C.vill);
    rl = RL('3bet');
    desc = `Du raist am ${POS[C.hero]} auf ${fmt(openSize(C.hero))} bb, ${POS[C.vill]} ${STACK < 40 ? 'geht All-in' : `3-bettet auf ${fmt(threeBetSize(C.vill, C.hero))} bb`}.`;
  }
  if (rl === 'All-in' && !sp.a && !sp.k) sp = Object.assign({}, sp, {ai: true});
  $('#c-desc').textContent = `${N} Spieler, ${STACK} bb. ${desc}${OPENZ && C.type !== 'cold' ? ' Näherung für diese Raise-Größe.' : ''}`;
  $('#c-key').outerHTML = chartKeySp(sp, sp.ai ? 'All-in' : rl, chartWeg(C.type, C.hero, C.vill)).replace('class="key"', 'class="key" id="c-key"');
  $('#c-grid').innerHTML = chartHTML(sp, -1);
  chartKlick(i => {
    const ai = sp.a ? sp.a[i] : 0,
      k = sp.k ? sp.k[i] : 0;
    return [
      ['3-Bet', k],
      [rl, sp.r[i] - k],
      ['All-in', ai],
      ['Call', sp.c[i]],
      ['Fold', Math.max(0, 1 - sp.r[i] - sp.c[i] - ai)]
    ];
  });
}
function openUebersicht() {
  const ov = [];
  for (let q = 0; q < N - 1; q++) {
    const m = rfiMix(q),
      bs = m || baseRfi(q),
      a = playedPct(bs),
      ai = m ? playedPct({r: m.a, c: ZERO}) : STACK < PF ? a : 0;
    /* bei Mischzone: Raise-Anteil plus All-in-Anteil */
    const tot = m ? Math.min(1, a + ai) : a;
    ov.push(
      `<button class="ov" data-p="${q}" aria-current="${C.type === 'rfi' && C.hero === q}"><b>${POS[q]}</b><span class="bar"><i style="width:${(m ? a : STACK < PF ? 0 : a) * 100}%;float:left"></i><i style="width:${(m ? ai : STACK < PF ? a : 0) * 100}%;float:left;background:var(--allin)"></i></span><span>${pct(tot)}</span></button>`
    );
  }
  $('#c-over-h').textContent = 'So viele Hände öffnet der Solver pro Position';
  $('#c-over').innerHTML = ov.join('');
}
/* Pfeiltasten im Chart: nächste Hand wählen */
$('#c-grid').addEventListener('keydown', e => {
  const step = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -13, ArrowDown: 13}[e.key];
  if (!step) return;
  e.preventDefault();
  const cells = [...document.querySelectorAll('#c-grid .cell')],
    i = cells.findIndex(x => x.classList.contains('hl')),
    to = i < 0 ? 0 : i + step;
  if (cells[to] && (Math.abs(step) > 1 || ((i / 13) | 0) === ((to / 13) | 0) || i < 0)) cells[to].click();
});
$('#c-over').onclick = e => {
  const b = e.target.closest('.ov');
  if (!b) return;
  if (icmChOn()) {
    Object.assign(icmCh(), {t: 'rfi', h: +b.dataset.p});
    saveSet();
    return renderCharts();
  }
  C.type = 'rfi';
  C.hero = +b.dataset.p;
  renderCharts();
  window.scrollTo(0, 0);
};
$('#v-charts').addEventListener('click', e => {
  const g = e.target.closest('.chip[data-op]');
  if (g) {
    SET.chOpen = +g.dataset.op;
    saveSet();
    return renderCharts();
  }
  const b = e.target.closest('.chip[data-k]');
  if (!b || b.disabled) return;
  if (icmChOn()) return icmChKlick(b);
  const k = b.dataset.k;
  C[k] = ['type', 'lw', 'lt'].includes(k) ? b.dataset.v : +b.dataset.v;
  if (k === 'type' && C.type === 'limp') Object.assign(C, {lw: 'bb', lt: 'C'});
  renderCharts();
});
