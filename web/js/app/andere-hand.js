/* ---------- Andere Hände im Chart ansehen (Version 167) ----------
   Klick auf eine Hand im Preflop-Chart unter einer Bewertung: Lösung, EV und Stufe jeder Aktion für diese Hand, in derselben Lage.
   Das Chart ist fertiges HTML (es wandert in „Letzte Spots“ und in die Auswertung am Ende der Hand), die Rechnung dazu liegt hier unter ihrer Nummer. */
const BW = {n: 0, map: new Map()};
/* 5000: das Review bewertet beim Import viele Hände auf einmal, das Chart im Drill soll dabei anklickbar bleiben.
   f(i) = {mix: HTML, zeilen: [{label, q, loss, ev, du}], da: Anteil, mit dem diese Hand hier ankommt, oder null} → Attribut für das Chart */
function bwMerken(f) {
  BW.map.set(++BW.n, f);
  if (BW.map.size > 5000) BW.map.delete(BW.map.keys().next().value);
  return ` data-bw="${BW.n}"`;
}
const bwHinweis = '<p class="lbl bwtext">Klick auf eine andere Hand zeigt ihre Bewertung.</p>';
/* Cash Game: Bewertung wie im Drill, aber für jede Hand. opts = Knöpfe des Spots, act = dein Zug, h = deine Position */
function bwCash({sp, opts, act, ext, rl, h, weg}) {
  const n = N,
    pop = SET.L.d.pop,
    gross = ext.S < 40 && ext.pushOK !== undefined && rl !== 'All-in';
  return bwMerken(i => {
    const p0 = SET.L.d.pop;
    SET.L.d.pop = pop;
    try {
      return atN(n, () => {
        const e = {...ext, ...(ext.mix ? {pushA: ext.mix.a[i]} : {}), ...(gross ? {pushOK: at(ext.S, () => solvePush(h).push).r[i] >= 0.5} : {})},
          R = opts.map(o => ({o, r: gradeMine(sp, i, o.a, e)}));
        return {
          mix: mixHTML(R[0].r.fr, rl, sp.kl),
          wid: R[0].r.wid,
          zeilen: R.map(({o, r}) => ({label: o.label + (/^[\d.,]+ bb$/.test(o.sub || '') ? ' ' + o.sub : ''), q: r.q, loss: r.loss, ev: r.evv ? r.evv[o.a] : null, du: o.a === act})),
          da: weg ? weg[i] : null
        };
      });
    } finally {
      SET.L.d.pop = p0;
    }
  });
}
/* Turnier: nd = icmNode. c = dein Zug, fehlt vor der Entscheidung */
const bwIcm = (nd, c) =>
  bwMerken(i => {
    const {sp, lab} = nd.sol(),
      e = nd.ev(i),
      ohneFold = !nd.opts.some(z => z.q === 'F'),
      null0 = ohneFold ? e[1] : 0;
    return {
      mix: icmMix(sp, i, lab),
      gegen: ohneFold ? 'Check' : 'Fold',
      zeilen: nd.opts.map(z => {
        const r = nd.judge(i, z);
        return {label: z.label + (z.sub ? ' ' + z.sub : ''), q: r.q, loss: r.loss, ev: e[z.qi] - null0, du: c && z.qi === c.qi};
      }),
      da: nd.weg ? nd.weg[i] : null
    };
  });
/* offenes Feld schließen, zum Beispiel bevor ein Spot in den Verlauf wandert */
function bwZu(el) {
  el.querySelectorAll('.bw').forEach(x => x.remove());
  el.querySelectorAll('.cell.wahl').forEach(x => x.classList.remove('wahl'));
}
function bwZeigen(grid, i) {
  const f = BW.map.get(+grid.dataset.bw),
    box = grid.parentElement;
  if (!f) return;
  const z = grid.children[i],
    offen = z.classList.contains('wahl');
  bwZu(box);
  if (offen) return;
  const r = f(i),
    ev = r.zeilen.some(y => y.ev != null);
  z.classList.add('wahl');
  const d = document.createElement('div');
  d.className = 'bw';
  d.setAttribute('role', 'status');
  d.innerHTML =
    `<div class="bwk"><b>${clsName(i)}</b><button class="chip" data-bwzu>Schließen</button></div>${r.mix}` +
    (r.da != null && r.da < 0.01 ? '<p class="lbl">Mit dieser Hand kommst du laut Lösung gar nicht bis hierher.</p>' : '') +
    `<table><tr><th>Aktion</th>${ev ? `<th>EV gegen ${r.gegen || 'Fold'}</th>` : ''}<th>Bewertung</th></tr>${r.zeilen
      .map(y => `<tr><td>${y.label}${y.du ? ' <small>dein Zug</small>' : ''}</td>${ev ? `<td>${y.ev == null ? '–' : sign2(y.ev) + ' bb'}</td>` : ''}<td class="${y.q <= 1 ? 'best' : y.q === 2 ? 'ok' : 'bad'}">${QN[y.q]}</td></tr>`)
      .join('')}</table>` +
    (r.wid ? '<p class="lbl">Chart und EV widersprechen sich bei dieser Hand, sie ist also unsicher.</p>' : '');
  grid.insertAdjacentElement('afterend', d);
  d.scrollIntoView({block: 'nearest'});
}
document.addEventListener('click', e => {
  const c = e.target.closest('.grid[data-bw] .cell');
  if (c) return bwZeigen(c.parentElement, +c.dataset.i);
  const b = e.target.closest('[data-bwzu]');
  if (b) bwZu(b.closest('.bw').parentElement);
});
