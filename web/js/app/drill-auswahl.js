/* ---------- Auswahl im Drill: Streets, Spot-Arten, Pot-Art, Board-Textur, Position ---------- */
{
  const b = $('#d-pot [data-s="mw"]');
  if (b && !window.ptNative) b.hidden = true;
}
$('#d-tex').innerHTML = TEXG.map(
  ([g, name, opts]) =>
    `<div class="row" style="margin-top:6px"><span style="min-width:58px">${name}</span><div class="chips" data-g="${g}" role="group" aria-label="${name}">` +
    opts.map(x => `<button class="chip" data-k="${x[0]}" aria-pressed="${x[0] === 'any'}">${x[1]}</button>`).join('') +
    '</div></div>'
).join('');
function texUI() {
  /* Monoton und Gepaart schließen sich aus */
  const sel = texSel(),
    pair = $('#d-tex [data-k="pair"]'),
    mono = $('#d-tex [data-k="mono"]');
  pair.disabled = sel.suit === 'mono';
  mono.disabled = sel.struct === 'pair';
}
$('#d-tex').onclick = e => {
  const b = e.target.closest('.chip');
  if (!b || b.disabled || b.getAttribute('aria-pressed') === 'true') return;
  b.parentNode.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x === b));
  texUI();
  newDrill();
};
function drillSelSum() {
  const on = id => [...document.querySelectorAll(id + ' [aria-pressed="true"]')].map(b => b.textContent.trim());
  const st = on('#d-streets'),
    parts = [st.join(', ')];
  if (!$('#d-types').hidden) parts.push(on('#d-types').join(', '));
  else if (SET.L.d.real && st.includes('Preflop')) parts.push('Preflop realistisch');
  if (!$('#d-pot').hidden) parts.push(on('#d-pot').join(', '));
  const pv = $('#d-pos');
  if (pv && pv.value !== '-1') parts.push(pv.options[pv.selectedIndex].text);
  if (icmOn()) return icmUI();
  $('#d-sel-sum').textContent = 'Spots: ' + parts.filter(Boolean).join(' · ');
}
/* Drill-Auswahl (Streets, Spot-Arten, Pot-Art, Board-Textur, Position) speichern und beim Start wiederherstellen */
function dselSave() {
  const on = id =>
    [...document.querySelectorAll(id + ' [aria-pressed="true"]')].map(b => b.dataset.s || b.dataset.t || b.dataset.k);
  const tex = {};
  document.querySelectorAll('#d-tex .chips').forEach(c => {
    const b = c.querySelector('[aria-pressed="true"]');
    if (b) tex[c.dataset.g] = b.dataset.k;
  });
  SET.dsel = {streets: on('#d-streets'), types: on('#d-types'), pot: on('#d-pot'), tex, pos: $('#d-pos').value};
  saveSet();
  setTimeout(prefetchFill, 300);
  libCount();
}
function dselLoad() {
  const D = SET.dsel;
  if (!D) return;
  const set = (id, attr, vals) => {
    if (!vals || !vals.length) return;
    const bs = [...document.querySelectorAll(id + ' .chip')];
    if (!bs.some(b => vals.includes(b.dataset[attr]))) return;
    bs.forEach(b => b.setAttribute('aria-pressed', vals.includes(b.dataset[attr]) ? 'true' : 'false'));
  };
  set('#d-streets', 's', D.streets);
  set('#d-types', 't', D.types);
  set('#d-pot', 's', D.pot);
  if (D.tex)
    document.querySelectorAll('#d-tex .chips').forEach(c => {
      const k = D.tex[c.dataset.g];
      if (k && c.querySelector(`[data-k="${k}"]`))
        c.querySelectorAll('.chip').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === k ? 'true' : 'false'));
    });
  if (D.pos != null && [...$('#d-pos').options].some(o => o.value === D.pos)) $('#d-pos').value = D.pos;
  drillUI();
  texUI();
  drillSelSum();
}
function drillUI() {
  const on = [...document.querySelectorAll('#d-streets [aria-pressed="true"]')].map(b => b.dataset.s),
    pre = on.includes('pre'),
    post = on.some(x => x !== 'pre');
  $('#d-types').hidden = $('#d-types-lbl').hidden = !pre || !!SET.L.d.real;
  setTimeout(drillSelSum, 0);
  $('#d-tex').hidden = $('#d-tex-lbl').hidden = $('#d-pot').hidden = $('#d-pot-lbl').hidden = !post;
}
for (const id of ['#d-streets', '#d-pot'])
  $(id).onclick = e => {
    const b = e.target.closest('.chip');
    if (!b) return;
    const on = b.getAttribute('aria-pressed') === 'true';
    if (on && document.querySelectorAll(id + ' [aria-pressed="true"]').length === 1) return;
    b.setAttribute('aria-pressed', on ? 'false' : 'true');
    drillUI();
    newDrill();
  };
$('#d-types').onclick = e => {
  const b = e.target.closest('.chip');
  if (!b) return;
  const on = b.getAttribute('aria-pressed') === 'true';
  if (on && document.querySelectorAll('#d-types [aria-pressed="true"]').length === 1) return;
  b.setAttribute('aria-pressed', on ? 'false' : 'true');
  newDrill();
};
$('#d-pos').onchange = () => newDrill();
