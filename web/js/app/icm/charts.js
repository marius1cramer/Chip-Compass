/* ---------- Charts für Turniere (Version 144) ----------
   Dieselbe Ansicht wie im Cash Game, für jede gerechnete Situation: Turnier und Situation wählen, dann Position, Spot und Gegner.
   Auswahl in SET.icm.ch: {on, pk: Preisverteilung, id: Situation, t: Spot, h: Position, g: Gegner und seine Aktion}. */
const icmCh = () => {
    const I = ICMS();
    return I.ch || (I.ch = {on: false});
  },
  icmChOn = () => icmPC() && icmCh().on;
const ICM_CHT = {rfi: 'Open', open: 'Gegen Open', '3bet': 'Gegen 3-Bet', '4bet': 'Gegen 4-Bet'};
const icmChName = d =>
  `${ICMP[d.ph]}, ${d.left} übrig: ${d.st
    .slice()
    .sort((a, b) => b - a)
    .map(fmt)
    .join(' / ')} bb`;
/* Tisch vor der Entscheidung S: Einsätze und Pot, wie icmNode sie braucht */
function icmChTisch(X, {t, o, k, a, x, key}) {
  const {n, d} = X,
    max = p => d.st[p] - (p === n - 1 ? 1 : 0),
    b = d.st.map((_, p) => (p === n - 2 ? 0.5 : p === n - 1 ? 1 : 0));
  if (t !== 'rfi') b[o] = a.jam || t === '4bet' ? max(o) : a.os;
  if (t === '3bet') b[k] = key[0] === 'J' ? max(k) : x.tb;
  if (t === '4bet') b[k] = x.tb;
  return {seats: b.map(bet => ({bet})), pot: 1 + b.reduce((p, q) => p + q, 0)};
}
/* Der Gegner in einem Wort: wer macht was */
const icmChGegner = (X, S) => {
  const PS = TABLES[X.n];
  if (S.t === 'open') return `${PS[S.o]} ${S.a.jam ? 'All-in' : S.a.a === 'L' ? 'limpt' : 'raist'}`;
  if (S.t === '3bet')
    return `${PS[S.k]} ${S.key[0] === 'J' ? 'All-in' : S.a.a === 'L' ? 'raist' : '3-bettet'}${S.a.a === 'L' ? ' (du limpst)' : ''}`;
  return `${PS[S.o]} All-in`;
};
/* Kürzel für Gegner und Aktion, unabhängig von der Position; so bleibt die Wahl beim Wechsel der Situation möglichst stehen */
const icmChKey = (X, S) => icmChGegner(X, S);
function icmChWahl() {
  const c = icmCh(),
    ids = k => Object.keys(ICMD.sc).filter(id => ICMD.sc[id].pk === k),
    eigene = ICMD.pays.filter(p => p.eigen).map(p => p.k),
    alle = [...eigene, ...ICMD.pays.filter(p => !p.eigen).map(p => p.k), 'zz', 'sa'];
  if (!alle.includes(c.pk)) c.pk = alle[0];
  let L = ids(c.pk);
  if (!L.includes(c.id)) c.id = L[0];
  const X = icmLoad(c.id);
  if (!(c.h >= 0 && c.h < X.n)) c.h = Math.max(0, X.n - 3);
  const spots = icmSpots(X, c.h, Object.keys(ICM_CHT)),
    da = Object.keys(ICM_CHT).filter(t => spots.some(S => S.t === t));
  if (!da.includes(c.t)) c.t = da[0];
  const G = spots.filter(S => S.t === c.t),
    S = G.find(s => icmChKey(X, s) === c.g) || G[0];
  if (S && S.t !== 'rfi') c.g = icmChKey(X, S);
  return {c, alle, L, X, da, G, S};
}
/* Situationen einer Auszahlung für die Auswahlliste: erst eigene Tische, dann Final Table bis Pre-Bubble */
const icmChFolge = L => {
  const ph = Object.keys(ICMP),
    eig = id => (/:t\d+$/.test(id) ? 0 : 1);
  return L.slice().sort((a, b) => {
    const A = ICMD.sc[a],
      B = ICMD.sc[b];
    return eig(a) - eig(b) || ph.indexOf(A.ph) - ph.indexOf(B.ph) || B.left - A.left;
  });
};
function icmCharts() {
  const {c, alle, L, X, da, G, S} = icmChWahl(),
    {d, n} = X,
    PS = TABLES[n],
    st = d.st,
    chip = (k, v, txt, an, aus) =>
      `<button class="chip" data-k="${k}" data-v="${v}" aria-pressed="${an}"${aus ? ' disabled' : ''}>${txt}</button>`,
    nam = k => {
      const p = ICMD.pays.find(y => y.k === k);
      return k === 'zz' ? 'Zufällige Auszahlungen' : k === 'sa' ? 'Satellites' : (p.eigen ? 'Eigenes: ' : '') + p.nm;
    };
  $('#c-tur').innerHTML = alle.map(k => `<option value="${k}"${k === c.pk ? ' selected' : ''}>${nam(k)}</option>`).join('');
  $('#c-sit').innerHTML = icmChFolge(L)
    .map(
      id =>
        `<option value="${id}"${id === c.id ? ' selected' : ''}>${/:t\d+$/.test(id) ? 'Eigener Tisch, ' : ''}${icmChName(ICMD.sc[id])}</option>`
    )
    .join('');
  $('#c-type').innerHTML = Object.entries(ICM_CHT)
    .map(([t, l]) => chip('t', t, l, t === c.t, !da.includes(t)))
    .join('');
  $('#c-hero').innerHTML = PS.map((p, i) => chip('h', i, `${p} <small>${fmt(st[i])} bb</small>`, i === c.h)).join('');
  $('#c-vl').textContent = c.t === 'open' ? 'Wer eröffnet?' : c.t === '3bet' ? 'Wer antwortet auf deinen Raise?' : 'Wer 4-bettet?';
  $('#c-vl').hidden = $('#c-vill').hidden = !S || S.t === 'rfi';
  $('#c-vill').innerHTML = G.map(s => chip('g', icmChKey(X, s), icmChGegner(X, s), s === S)).join('');
  $('#c-v2l').hidden = $('#c-v2').hidden = true;
  $('#c-pay').innerHTML = icmPay(X);
  /* Übersicht: Eröffnen je Position, All-in in Lila */
  $('#c-over-h').textContent = 'So viele Hände eröffnet jede Position';
  $('#c-over').innerHTML = X.tr.opens
    .map(O => {
      const s = X.str['A' + O.o],
        z = (f, a) => (f ? icmFreq(s[a + 1]) : 0),
        al = O.acts.reduce((q, x, a) => q + z(x.jam, a), 0),
        r = O.acts.reduce((q, x, a) => q + z(!x.jam, a), 0);
      return `<button class="ov" data-p="${O.o}" aria-current="${c.t === 'rfi' && c.h === O.o}"><b>${PS[O.o]}</b><span class="bar"><i style="width:${r * 100}%;float:left"></i><i style="width:${al * 100}%;float:left;background:var(--allin)"></i></span><span>${pct(r + al)}</span></button>`;
    })
    .join('');
  if (!S) {
    $('#c-desc').textContent = 'Für diese Position gibt es hier keine Entscheidung.';
    $('#c-key').innerHTML = $('#c-grid').innerHTML = $('#c-detail').textContent = '';
    return;
  }
  const nd = icmNode(X, S, c.h, icmChTisch(X, S)),
    {sp, sv, lab} = nd.sol(),
    vil = S.t === 'rfi' ? -1 : c.h === S.o ? S.k : S.o,
    paid = X.pay.length;
  $('#c-desc').textContent =
    `${d.left} Spieler übrig, ${paid} bezahlt. Du bist am ${PS[c.h]} mit ${fmt(st[c.h])} bb (Platz ${X.rank(c.h)}). ` +
    (S.t === 'rfi'
      ? (c.h === 0
        ? 'Du bist als Erster dran.'
        : 'Alle vor dir folden.') +
        (X.tr.opens[c.h].acts.some(a => a.a === 'R') ? ` Raise auf ${fmt(X.tr.opens[c.h].rs)} bb, die Turnier-Lösungen gibt es nur für diese Größe.` : '')
      : `${icmChGegner(X, S)}${S.t === 'open' && !S.a.jam && S.a.a !== 'L' ? ` auf ${fmt(S.a.os)} bb` : S.t === '3bet' && S.key[0] === 'T' ? ` auf ${fmt(S.x.tb)} bb` : ''} (Stack ${fmt(st[vil])} bb, Platz ${X.rank(vil)}).`);
  $('#c-key').outerHTML = icmKey(sp, lab, nd.weg).replace('class="key"', 'class="key" id="c-key"');
  const K = icmKnapp(nd);
  $('#c-grid').innerHTML = chartHTML(sp, -1, 'Raise', K);
  $('#c-detail').textContent =
    'Tippe auf eine Hand, um Häufigkeit und EV zu sehen.' +
    (K.size ? ` Punkt = fast egal: Die zwei besten Züge liegen höchstens ${dec2(ICM_KNAPP)} bb auseinander.` : '');
  $('#c-grid').onclick = e => {
    const el = e.target.closest('.cell');
    if (!el) return;
    const i = +el.dataset.i,
      ev = nd.ev(i),
      fold = S.acts.indexOf('F');
    document.querySelectorAll('#c-grid .hl').forEach(x => x.classList.remove('hl'));
    el.classList.add('hl');
    $('#c-detail').textContent = `${clsName(i)}: ${nd.opts
      .map(z => `${z.label} ${pct(sv[z.qi][i])}${z.qi === fold ? '' : ` (${sign2(ev[z.qi])} bb)`}`)
      .join(' · ')}. In Klammern: EV gegenüber Fold.`;
  };
}
/* Klick auf einen Chip im Bereich Charts */
function icmChKlick(b) {
  const c = icmCh(),
    {k, v} = b.dataset;
  c[k] = k === 'h' ? +v : v;
  saveSet();
  renderCharts();
}
/* Umschalter und Auswahl; die Teile fürs Cash Game sind solange weg */
function icmChUI() {
  const an = icmChOn();
  document.querySelectorAll('#c-game .chip').forEach(b => b.setAttribute('aria-pressed', (b.dataset.g === 'icm') === an));
  $('#c-icm').hidden = $('#c-pay').hidden = !an;
  $('#stack-lbl').hidden = $('#set-stack').hidden = an;
  if (an) $('#c-opl').hidden = $('#c-op').hidden = true;
  $('#v-charts details.note').hidden = an;
}
function icmChZeigen(pk) {
  Object.assign(icmCh(), {on: true, pk, id: ''});
  saveSet();
  renderCharts();
  location.hash = '#charts';
}
$('#c-game').onclick = e => {
  const b = e.target.closest('.chip');
  if (!b) return;
  icmCh().on = b.dataset.g === 'icm';
  saveSet();
  renderCharts();
};
$('#c-tur').onchange = e => {
  Object.assign(icmCh(), {pk: e.target.value, id: ''});
  saveSet();
  renderCharts();
};
$('#c-sit').onchange = e => {
  icmCh().id = e.target.value;
  saveSet();
  renderCharts();
};
