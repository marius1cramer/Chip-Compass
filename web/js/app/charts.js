/* ---------- Charts ---------- */
const C = {type: 'rfi', hero: 3, vill: -1, v2: -1};
function chartsFix() {
  if (!typeOK(C.type)) C.type = 'rfi';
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
  const {hs, vsL, v2L} = chartsFix();
  const chips = (arr, cur, key) =>
    arr
      .map(x => `<button class="chip" data-k="${key}" data-v="${x[0]}" aria-pressed="${x[0] === cur}">${x[1]}</button>`)
      .join('');
  $('#c-type').innerHTML = chips(
    ['rfi', 'open', '3bet', 'cold'].filter(typeOK).map(t => [t, TL(t)]),
    C.type,
    'type'
  );
  $('#c-v2').innerHTML = chips(
    v2L.map(p => [p, POS[p]]),
    C.v2,
    'v2'
  );
  $('#c-v2l').hidden = $('#c-v2').hidden = C.type !== 'cold';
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
      `Alle vor dir folden, du bist am ${POS[C.hero]}.` +
      (sp.a ? ' Bei diesem Stack mischen sich kleine Raises und All-ins.' : '');
  } else if (C.type === 'open') {
    sp = baseOpen(C.hero, C.vill);
    rl = RL('open');
    desc = `${POS[C.vill]} ${STACK < PF ? 'geht All-in' : 'raist'}, du bist am ${POS[C.hero]}.`;
  } else if (C.type === 'cold') {
    sp = coldSpot(C.hero, C.vill, C.v2);
    rl = sp.jam ? 'All-in' : '4-Bet';
    desc = `${POS[C.vill]} raist auf ${fmt(openSize(C.vill))} bb, ${POS[C.v2]} 3-bettet auf ${fmt(threeBetSize(C.v2))} bb, du bist am ${POS[C.hero]}. ${sp.jam ? 'Eine 4-Bet ist hier gleich All-in.' : `4-Bet auf ${fmt(sp.cb)} bb.`} Näherung: für drei Spieler gibt es keinen vollen Preflop-Solve, die Range kommt aus einem kleinen EV-Modell gegen die Charts der beiden Gegner.`;
  } else {
    sp = base3(C.hero, C.vill);
    rl = RL('3bet');
    desc = `Du raist am ${POS[C.hero]}, ${POS[C.vill]} ${STACK < 40 ? 'geht All-in' : '3-bettet'}.`;
  }
  if (rl === 'All-in' && !sp.a) sp = Object.assign({}, sp, {ai: true});
  let r = 0,
    c = 0,
    al = 0;
  for (let i = 0; i < 169; i++) {
    const a = (i / 13) | 0,
      b = i % 13,
      n = a === b ? 6 : a < b ? 4 : 12;
    r += sp.r[i] * n;
    c += sp.c[i] * n;
    if (sp.a) al += sp.a[i] * n;
  }
  r /= 1326;
  c /= 1326;
  al /= 1326;
  const AI = sp.ai;
  $('#c-desc').textContent = `${N} Spieler, ${STACK} bb. ${desc}`;
  $('#c-key').innerHTML =
    (r > 0 || (!c && !al) ? `<span style="--c:${AI ? 'var(--allin)' : 'var(--raise)'}">${rl} ${pct(r)}</span>` : '') +
    (al > 0 ? `<span style="--c:var(--allin)">All-in ${pct(al)}</span>` : '') +
    (c > 0 ? `<span style="--c:var(--call)">Call ${pct(c)}</span>` : '') +
    `<span style="--c:var(--fold)">Fold ${pct(Math.max(0, 1 - r - c - al))}</span>`;
  $('#c-grid').innerHTML = chartHTML(sp, -1);
  $('#c-grid').onclick = e => {
    const el = e.target.closest('.cell');
    if (!el) return;
    const i = +el.dataset.i;
    document.querySelectorAll('#c-grid .hl').forEach(x => x.classList.remove('hl'));
    el.classList.add('hl');
    const ai = sp.a ? sp.a[i] : 0,
      f = Math.max(0, 1 - sp.r[i] - sp.c[i] - ai),
      parts = [];
    if (sp.r[i] > 0) parts.push(`${rl} ${pct(sp.r[i])}`);
    if (ai > 0) parts.push(`All-in ${pct(ai)}`);
    if (sp.c[i] > 0) parts.push(`Call ${pct(sp.c[i])}`);
    if (f > 0.001) parts.push(`Fold ${pct(f)}`);
    $('#c-detail').textContent = `${clsName(i)}: ${parts.join(', ')}`;
  };
  $('#c-detail').textContent = 'Tippe auf eine Hand, um die genauen Häufigkeiten zu sehen.';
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
  C.type = 'rfi';
  C.hero = +b.dataset.p;
  renderCharts();
  window.scrollTo(0, 0);
};
$('#v-charts').addEventListener('click', e => {
  const b = e.target.closest('.chip');
  if (!b) return;
  const k = b.dataset.k;
  C[k] = k === 'type' ? b.dataset.v : +b.dataset.v;
  renderCharts();
});
