/* ---------- Einstellungen ---------- */
function locUI(mode) {
  const L = SET.L[mode],
    el = $(mode === 's' ? '#p-loc' : '#d-loc');
  $(mode === 's' ? '#p-loc-sum' : '#d-loc-sum').textContent =
    (mode === 'd' ? 'Einstellungen: ' : '') +
    [
      mode === 'd' && L.pop ? 'GTO + Population-Exploits' : null,
      mode === 'd' && L.real ? 'Preflop realistisch' : null,
      mode === 's' && L.flop ? 'ab dem Flop' : null,
      L.rand ? 'zufällige Stacks' : L.stack + ' bb',
      L.close && !(mode === 'd' && L.real) && !(mode === 's' && L.flop) ? 'nur knappe Hände' : null,
      mode === 'd' && L.full ? (L.blind !== false ? 'zu Ende spielen, Bewertung am Ende' : 'zu Ende spielen') : null
    ]
      .filter(Boolean)
      .join(', ');
  el.querySelector('.locb').innerHTML =
    (mode === 's'
      ? `<label class="chk"><input type="checkbox" data-k="flop"${L.flop ? ' checked' : ''}> Ab dem Flop spielen: Preflop spielt der Computer für dich nach Chart, es kommen nur Hände, mit denen du den Flop siehst</label>`
      : '') +
    (mode === 's' && L.flop
      ? ''
      : `<label class="chk"><input type="checkbox" data-k="close"${L.close ? ' checked' : ''}> Nur knappe Preflop-Hände ${mode === 's' ? 'austeilen' : 'abfragen'}</label>`) +
    (mode === 'd'
      ? `<label class="chk"><input type="checkbox" data-k="auto"${L.auto !== false ? ' checked' : ''}> Nach der Bewertung automatisch weiter (nach 5 Sekunden)</label><label class="chk"><input type="checkbox" data-k="full"${L.full ? ' checked' : ''}> Hand nach der Entscheidung zu Ende spielen</label>${L.full ? `<label class="chk sub"><input type="checkbox" data-k="blind"${L.blind !== false ? ' checked' : ''}> Bewertung und Lösung erst am Ende der Hand zeigen (damit sie deine Entscheidungen an Turn und River nicht beeinflussen)</label>` : ''}<label class="chk"><input type="checkbox" data-k="pop"${L.pop ? ' checked' : ''}> GTO + Population-Exploits: Gegner spielen wie die typische Spielerpopulation (3-Bets und große River-Bets fast nur Value, zu viele Folds gegen 3-Bets, Steals und am Turn); bewertet wird die beste Antwort darauf</label><label class="chk"><input type="checkbox" data-k="real"${L.real ? ' checked' : ''}> Preflop realistisch: alle Hände so oft wie am Tisch, auch klare Folds; Open-Raise, 3-Bet und 4-Bet so oft wie in echten Händen (Spot-Arten und „nur knappe Hände“ gelten dann nicht)</label>`
      : '') +
    `<label class="chk"><input type="checkbox" data-k="rand"${L.rand ? ' checked' : ''}> Zufällige Stack-Größe für jeden Spieler</label>` +
    (L.rand
      ? `<p class="rng">Mein eigener Stack</p><div class="chips" style="margin:8px 0 12px">${[
          ['s', 'Short (3–20 bb)'],
          ['m', 'Mid (20–50 bb)'],
          ['b', 'Big (50–100 bb)']
        ]
          .map(x => `<button class="chip" data-h="${x[0]}" aria-pressed="${L.hs.includes(x[0])}">${x[1]}</button>`)
          .join('')}</div>`
      : `<div class="row" style="margin-bottom:12px"><label for="${mode}-stk">Stack-Größe für alle Spieler</label><select id="${mode}-stk" data-k="stack">${STACKS.map(x => `<option value="${x}"${x === L.stack ? ' selected' : ''}>${x} bb</option>`).join('')}</select></div>`);
}
for (const mode of ['s', 'd']) {
  const el = $(mode === 's' ? '#p-loc' : '#d-loc'),
    done = () => {
      saveSet();
      syncSetUI();
      if (mode === 'd') drillUI();
      (mode === 's' ? playHand : newDrill)();
    };
  el.addEventListener('change', e => {
    const k = e.target.dataset.k;
    if (!k) return;
    SET.L[mode][k] = k === 'stack' ? +e.target.value : e.target.checked;
    done();
  });
  el.addEventListener('click', e => {
    const b = e.target.closest('.chip');
    if (!b) return;
    const L = SET.L[mode],
      k = b.dataset.h,
      on = L.hs.includes(k);
    if (on && L.hs.length === 1) return;
    L.hs = on ? L.hs.filter(x => x !== k) : L.hs.concat(k);
    done();
  });
}
function syncSetUI() {
  $('#set-stack').innerHTML = STACKS.map(
    x => `<button class="chip" data-s="${x}" aria-pressed="${x === SET.stack}">${x} bb</button>`
  ).join('');
  const D = SET.L.d;
  document.querySelectorAll('#d-types .chip').forEach(b => {
    const t = b.dataset.t;
    b.hidden = !D.rand && (t === '4bet' ? D.stack < 40 : !at(D.stack, () => typeOK(t)));
    if (!b.hidden)
      b.textContent =
        t === '4bet'
          ? 'Gegen 4-Bet'
          : D.rand
            ? {rfi: 'Open', open: 'Gegen Open', '3bet': 'Gegen 3-Bet'}[t]
            : at(D.stack, () => TL(t));
  });
  $('#set-solver').checked = !!SET.solver;
  $('#set-fullbox').hidden = !window.PTAndroid;
  $('#set-full').checked = !!SET.full;
  document
    .querySelectorAll('#set-lossu .chip')
    .forEach(b => b.setAttribute('aria-pressed', String((SET.lossU || 'd') === b.dataset.v)));
  packUI();
  for (const b of document.querySelectorAll('#set-sq .chip'))
    b.setAttribute('aria-pressed', (SET.solverQ || 'normal') === b.dataset.q);
  for (const b of document.querySelectorAll('#set-st .chip'))
    b.setAttribute('aria-pressed', (SET.solverT || 1) === +b.dataset.t);
  for (const b of document.querySelectorAll('#set-lib .chip'))
    b.setAttribute('aria-pressed', (SET.libMax ?? 50000) === +b.dataset.m);
  $('#set-skip').value = SET.skipEq;
  $('#skip-out').textContent = SET.skipEq > 0 ? fmt(SET.skipEq) + ' %' : '0 % (aus)';
  $('#set-skip').disabled = !SET.solver;
  locUI('s');
  locUI('d');
  icmUI();
}
/* Einstellungen der Bereiche (Zahnrad): eigenes Fenster je Bereich */
const ovlArea = (id, o) => {
  const ov = $('#' + id);
  if (!ov) return;
  ov.hidden = !o;
  document.querySelectorAll(`[data-ovl="${id}"]`).forEach(b => b.setAttribute('aria-expanded', o));
  if (o) ov.querySelector('[data-close]').focus();
  else {
    const b = [...document.querySelectorAll(`[data-ovl="${id}"]`)].find(x => x.offsetParent);
    if (b) b.focus();
  }
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-ovl]');
  if (b) {
    ovlArea(b.dataset.ovl, true);
    return;
  }
  const c = e.target.closest('.ovl.area [data-close]');
  if (c) {
    ovlArea(c.closest('.ovl').id, false);
    return;
  }
  if (e.target.classList && e.target.classList.contains('area')) ovlArea(e.target.id, false);
});
/* Offenes Fenster: Tab bleibt darin */
document.addEventListener('keydown', e => {
  const o = e.key === 'Tab' && document.querySelector('.ovl:not([hidden])');
  if (!o) return;
  const f = [...o.querySelectorAll('button, select, input, summary, a[href]')].filter(
      x => x.checkVisibility() && !x.disabled && !(x.closest('details:not([open])') && x.tagName !== 'SUMMARY')
    ),
    to = e.shiftKey ? f[f.length - 1] : f[0],
    end = e.shiftKey ? f[0] : f[f.length - 1];
  if (f.length && (document.activeElement === end || !o.contains(document.activeElement))) {
    e.preventDefault();
    to.focus();
  }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const o = document.querySelector('.ovl.area:not([hidden])');
  if (o) ovlArea(o.id, false);
});
window.addEventListener('hashchange', () =>
  document.querySelectorAll('.ovl.area:not([hidden])').forEach(o => ovlArea(o.id, false))
);
const setOpen = o => {
  $('#set-panel').hidden = !o;
  if (o) gpuUI();
  $('#set-btn').setAttribute('aria-expanded', o);
  (o ? $('#set-close') : $('#set-btn')).focus();
};
$('#set-btn').onclick = () => setOpen(true);
$('#set-close').onclick = () => setOpen(false);
$('#set-panel').onclick = e => {
  if (e.target === $('#set-panel')) setOpen(false);
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#set-panel').hidden) setOpen(false);
});
$('#set-stack').onclick = e => {
  const b = e.target.closest('.chip');
  if (!b || +b.dataset.s === SET.stack) return;
  SET.stack = +b.dataset.s;
  saveSet();
  applySet();
};
$('#set-solver').onchange = e => {
  SET.solver = e.target.checked;
  saveSet();
  syncSetUI();
};
$('#set-full').onchange = e => {
  SET.full = e.target.checked;
  saveSet();
  route();
  stats();
};
$('#set-lossu').onclick = e => {
  const b = e.target.closest('[data-v]');
  if (!b) return;
  SET.lossU = b.dataset.v;
  saveSet();
  syncSetUI();
  stats();
};
/* Klick auf die Zeile „Ø bb verloren“ in Drill/Spielen schaltet ebenfalls um */
document.addEventListener(
  'toggle',
  e => {
    const d = e.target;
    if (!d.classList || !d.classList.contains('stdet')) return;
    SET.stOpen = SET.stOpen || {};
    SET.stOpen[d.dataset.m] = d.open;
    saveSet();
  },
  true
);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-decn]');
  if (!b) return;
  SET.decN = b.dataset.decn;
  saveSet();
  stats();
  frzBox();
});
/* während einer verdeckten Drill-Hand zeigt die Tabelle weiter den Stand vom Handbeginn, die Umschalter wirken trotzdem */
function frzBox() {
  if (window.__dFreeze)
    document.querySelectorAll('#v-drill details.stdet').forEach(d => {
      d.outerHTML = streetBox(d.dataset.m);
    });
}
document.addEventListener('click', e => {
  if (!e.target.closest('.decr')) return;
  const i = DECR.indexOf(SET.decR || 0);
  SET.decR = DECR[(i + 1) % DECR.length];
  saveSet();
  stats();
  frzBox();
  if (typeof renderStats === 'function' && !$('#v-statistik').hidden) renderStats();
});
document.addEventListener('click', e => {
  if (!e.target.closest('.lossu')) return;
  SET.lossU = SET.lossU === 'h' ? 'd' : 'h';
  saveSet();
  syncSetUI();
  stats();
  frzBox();
});
/* Spot-Pakete: am PC alle fertig gelösten Bibliotheks-Spots als Datei speichern, in der Handy-App einlesen (dann rechnet das Handy nicht selbst) */
async function packUI() {
  const box = $('#set-packbox');
  if (!window.ptNative) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const app = !!window.PTAndroid;
  $('#set-pack').textContent = app ? 'Spot-Paket vom PC laden' : 'Spot-Paket für die Handy-App speichern';
  let n = 0;
  try {
    const o = await libApi('count', {sett: libSett(), streets: [0, 1, 2], pts: ['srp', '3b', '4b'], pos: -1, tex: 0});
    n = o.total || 0;
  } catch (e) {}
  $('#set-packinfo').textContent = app
    ? `Fertig gelöste Spots auf dem Handy: ${fmtN(n)} (für 9 Spieler, 100 bb, Solver normal). Mehr Spots: am PC unter Einstellungen „Spot-Paket für die Handy-App speichern“, die Datei aufs Handy kopieren und hier laden.`
    : `Fertig gelöste Spots in der Bibliothek: ${fmtN(n)} (aktuelle Einstellungen). Die Datei aufs Handy kopieren und in der App unter Einstellungen laden: dort muss der Drill diese Spots nicht mehr rechnen.`;
}
$('#set-pack').onclick = () => {
  if (window.PTAndroid) {
    try {
      window.PTAndroid.importPack();
    } catch (e) {}
    return;
  }
  const a = document.createElement('a');
  a.href = '/api/lib/export';
  a.download = 'spot-paket.db';
  document.body.appendChild(a);
  a.click();
  a.remove();
};
/* Nur im PC-Programm: Grafikkarte (die Suche läuft beim Programmstart, daher beim Öffnen der Einstellungen nachfragen) */
async function gpuUI() {
  if (!window.ptNative) return;
  let i = {};
  try {
    i = await (await fetch('/api/info', {cache: 'no-store'})).json();
  } catch (e) {}
  $('#set-gpubox').hidden = i.gpu === undefined;
  if (i.gpu === undefined) return;
  $('#set-gpu').hidden = !i.gpu;
  $('#set-gpuinfo').textContent = i.gpu || 'Prozessor (Grafikkarte: ' + i.gpuWhy + ')';
  for (const b of document.querySelectorAll('#set-gpu .chip')) {
    b.setAttribute('aria-pressed', (SET.gpu !== false) === (b.dataset.g === '1'));
    b.onclick = () => {
      SET.gpu = b.dataset.g === '1';
      saveSet();
      gpuUI();
    };
  }
}
/* Nur im PC-Programm: Genauigkeit und Rechenzeit des nativen Solvers */
if (window.ptNative) {
  $('#set-native').hidden = false;
  for (const b of document.querySelectorAll('#set-sq .chip'))
    b.onclick = () => {
      SET.solverQ = b.dataset.q;
      saveSet();
      syncSetUI();
      setTimeout(prefetchFill, 300);
      libCount();
    };
  for (const b of document.querySelectorAll('#set-st .chip'))
    b.onclick = () => {
      SET.solverT = +b.dataset.t;
      saveSet();
      syncSetUI();
      setTimeout(prefetchFill, 300);
      libCount();
    };
  for (const b of document.querySelectorAll('#set-lib .chip'))
    b.onclick = () => {
      SET.libMax = +b.dataset.m;
      saveSet();
      syncSetUI();
      libCount();
      setTimeout(prefetchFill, 300);
    };
}
$('#set-skip').oninput = e => {
  $('#skip-out').textContent = +e.target.value > 0 ? fmt(+e.target.value) + ' %' : '0 % (aus)';
};
$('#set-skip').onchange = e => {
  SET.skipEq = +e.target.value;
  saveSet();
  syncSetUI();
};
function applySet() {
  setPlayers(SET.n);
  setStack(SET.stack);
  syncSetUI();
  document.querySelectorAll('#set-n .chip').forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === N));
  $('#p-pos').innerHTML =
    '<option value="-1">Zufällig</option>' + POS.map((n, i) => `<option value="${i}">${n}</option>`).join('');
  $('#d-pos').innerHTML =
    '<option value="-1">Alle</option>' + POS.map((n, i) => `<option value="${i}">${n}</option>`).join('');
  dselLoad();
  C.hero = N - 3;
  C.vill = -1;
  renderCharts();
  newDrill();
  playHand();
  if (FZ.started) {
    fzUI();
    fzHand();
  }
}
document.querySelectorAll('select.pmode').forEach(x =>
  x.addEventListener('change', e => {
    e.stopPropagation();
    SET.pmode = x.value === 'fz' ? 'fz' : 'gto';
    saveSet();
    route();
  })
);
$('#f-loc').addEventListener('change', e => {
  if (e.target.id === 'f-mode') return;
  const FS = SET.fz || (SET.fz = {fish: 0.5, pos: -1});
  if (e.target.id === 'f-fish') FS.fish = +e.target.value;
  if (e.target.id === 'f-pos') FS.pos = +e.target.value;
  saveSet();
  fzUI();
  fzHand();
});
$('#f-reset').onclick = () => {
  if (!sicher('Hände und Bilanz am Freizeit-Tisch zurücksetzen?')) return;
  ST.rsT = Object.assign(ST.rsT || {}, {f: Date.now()});
  ST.fh = 0;
  ST.fbb = 0;
  if (ST.sb) ST.sb.f = null;
  hbNew('f');
  save();
  stats();
};
$('#set-n').onclick = e => {
  const b = e.target.closest('.chip');
  if (!b || +b.dataset.n === N) return;
  SET.n = +b.dataset.n;
  saveSet();
  applySet();
  C.hero = C.type === 'open' ? 1 : 0;
  C.vill = -1;
  renderCharts();
};

route();
stats();
applySet();
if (window.ptNative) {
  $('#set-quitbox').hidden = !!window.PTAndroid; /* in der Android-App beendet das System die App */
  setInterval(() => {
    if (!window.ptQuitting) fetch('/api/info', {cache: 'no-store'}).catch(() => {});
  }, 300000); /* Lebenszeichen: solange die Oberfläche offen ist, beendet sich das Programm nicht */
  $('#set-quit').onclick = () => {
    if (!confirm('Chip Compass beenden? Deine Daten sind gespeichert.')) return;
    window.ptQuitting = true;
    fetch('/api/quit', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'}).catch(() => {});
    document.body.innerHTML =
      '<p style="font:500 18px system-ui,sans-serif;color:#ddd;padding:40px">Chip Compass ist beendet. Du kannst dieses Fenster schließen.</p>';
  };
}
if (window.ptVersion) $('#ver').textContent = 'Version ' + window.ptVersion;
/* Vorausrechnung früh starten und laufend auffüllen (beim Start, bei geänderter Auswahl, beim Tabwechsel, alle paar Sekunden) */
setTimeout(prefetchFill, 1500);
setInterval(prefetchFill, 4000);
setTimeout(libCount, 1200);
window.addEventListener('hashchange', () => setTimeout(prefetchFill, 200));
for (const id of ['#d-types', '#d-pot', '#d-tex', '#d-streets'])
  $(id).addEventListener('click', () =>
    setTimeout(() => {
      drillSelSum();
      dselSave();
    }, 0)
  );
$('#d-pos').addEventListener('change', () => {
  drillSelSum();
  dselSave();
});
try {
  const wide = window.matchMedia('(min-width: 1000px)'),
    homes = [];
  for (const sec of ['#v-spielen', '#v-drill'])
    $(sec)
      .querySelectorAll('.gearbar')
      .forEach(el =>
        homes.push({el, parent: el.parentNode, next: el.nextSibling, side: $(sec).querySelector('.pside')})
      );
  const place = () => {
    col3Off();
    if (wide.matches) {
      const bySide = new Map();
      for (const h of homes) {
        (bySide.get(h.side) || bySide.set(h.side, []).get(h.side)).push(h.el);
      }
      for (const [side, els] of bySide) side.prepend(...els);
    } else for (const h of homes) h.parent.insertBefore(h.el, h.next && h.next.parentNode === h.parent ? h.next : null);
    if (wide.matches)
      for (const [v, m] of [
        ['#v-drill', 'd'],
        ['#v-spielen', 'p']
      ])
        $(v + ' .pside').prepend($('#' + m + '-game'));
    if (wide.matches) $('#v-drill .pside').insertBefore($('#d-strip'), $('#d-fb'));
    else $('#d-cap').after($('#d-strip'));
    if (SPALTEN3.matches) col3On();
  };
  place();
  wide.addEventListener('change', place);
  SPALTEN3.addEventListener('change', place);
} catch (e) {}
drillUI();
drillSelSum();
