/* ---------- Oberfläche ---------- */
const RVE = {
  top: $('#r-top'),
  tours: $('#r-tours'),
  hands: $('#r-hands'),
  table: $('#r-table'),
  info: $('#r-info'),
  log: $('#r-log'),
  fb: $('#r-fb'),
  prog: $('#r-prog'),
  pos: $('#r-nav .hpos')
};
function rvProgress(t) {
  RVE.prog.textContent = t || '';
}
function rvWorst(H) {
  const R = RV.res[H.id];
  if (!R) return null;
  let w = -1,
    na = 0,
    n = 0;
  for (const k in R.d) {
    const x = R.d[k];
    if (x.na) na++;
    else {
      n++;
      w = Math.max(w, x.q);
    }
  }
  return {w, n, na, pend: R.post && !R.pdone && R.npost > 0};
}
function rvTours() {
  const ks = Object.keys(RV.t).sort((a, b) => (RV.t[b].d < RV.t[a].d ? -1 : 1));
  $('#v-review').classList.toggle('empty', !ks.length);
  if (!ks.length) {
    RVE.tours.innerHTML = '';
    RVE.hands.innerHTML = '';
    return;
  }
  if (!RVS.tid || !RV.t[RVS.tid]) RVS.tid = ks[0];
  RVE.tours.innerHTML = `<select id="r-tsel">${ks
    .map(k => {
      const T = RV.t[k];
      return `<option value="${k}"${k === RVS.tid ? ' selected' : ''}>${T.d.slice(5, 10).replace('/', '.')}. ${T.n.replace(/^DE EXKLUSIV - /, '')} (${T.hands.length} Hände)</option>`;
    })
    .join('')}</select>`;
  $('#r-tsel').onchange = e => {
    RVS.tid = e.target.value;
    RVS.hid = null;
    rvList();
    rvTSum();
    const b = RVE.hands.querySelector('.rh');
    if (b) rvShowHand(b.dataset.h);
  };
  rvTSum();
}
function rvTSum() {
  const T = RV.t[RVS.tid];
  if (!T) return;
  let nd = 0,
    nb = 0,
    loss = 0,
    net = 0,
    pend = 0;
  for (const H of T.hands) {
    const R = RV.res[H.id];
    if (!R) continue;
    net += R.net || 0;
    if (rvPending(H)) pend++;
    for (const k in R.d) {
      const x = R.d[k];
      if (x.na) continue;
      nd++;
      if (x.q >= 3) nb++;
      if (x.loss) loss += x.loss;
    }
  }
  $('#r-tsum').innerHTML =
    `<div class="kpis rk"><div class="kpi"><b>${T.hands.length}</b><span>Hände</span></div><div class="kpi"><b>${signed(Math.round(net * 10) / 10)}</b><span>bb Ergebnis</span></div><div class="kpi"><b>${nd}</b><span>bewertet</span></div><div class="kpi"><b>${nb}</b><span>Fehler/Patzer</span></div><div class="kpi"><b>${fmt(Math.round(loss * 10) / 10)}</b><span>bb EV-Verlust</span></div></div>` +
    `<div class="rrow"><span class="lbl">${RVS.run ? 'Analyse ab dem Flop läuft im Hintergrund.' : pend ? `${pend} Hände ab dem Flop noch offen.` : 'Ab dem Flop fertig analysiert.'}</span><button class="chip" id="r-run"${RVS.run || !pend ? ' hidden' : ''}>Analyse fortsetzen</button><button class="chip" id="r-stop"${RVS.run ? '' : ' hidden'}>Anhalten</button><button class="linkbtn" id="r-del">Turnier entfernen</button></div>`;
  $('#r-run').onclick = () => {
    rvAnalyzeAll();
  };
  $('#r-stop').onclick = () => {
    RVS.stop = true;
    setTimeout(rvTSum, 50);
  };
  $('#r-del').onclick = () => {
    if (!confirm('Dieses Turnier aus dem Review entfernen?')) return;
    for (const H of T.hands) delete RV.res[H.id];
    delete RV.t[RVS.tid];
    RVS.tid = null;
    RVS.hid = null;
    rvSave();
    rvTours();
    rvList();
    RVE.table.innerHTML = '';
    RVE.fb.innerHTML = '';
    RVE.log.innerHTML = '';
  };
}
function rvList() {
  const T = RV.t[RVS.tid];
  if (!T) {
    RVE.hands.innerHTML = '';
    return;
  }
  const f = RVS.filter;
  const rows = T.hands.filter(H => {
    const R = RV.res[H.id] || {},
      w = rvWorst(H);
    return f === 'all' || (f === 'play' && (R.vp || R.post)) || (f === 'bad' && w && w.w >= 3);
  });
  const QL = ['q0', 'q1', 'q2', 'q3', 'q4'];
  RVE.hands.innerHTML =
    `<div class="chips" id="r-filt" role="group" aria-label="Welche Hände anzeigen">${[
      ['play', 'Gespielt'],
      ['bad', 'Fehler'],
      ['all', 'Alle']
    ]
      .map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${k === f}">${l}</button>`)
      .join('')}</div>` +
    (rows.length
      ? `<ol class="rlist">${rows
          .map(H => {
            const R = RV.res[H.id] || {},
              w = rvWorst(H),
              q = w && w.n ? w.w : -1;
            return `<li><button class="rh${H.id === RVS.hid ? ' on' : ''}" data-h="${H.id}"><span class="rt">${H.ts.slice(11, 16)}</span><span class="rp">${R.pos || ''}</span><b>${shortHand(H.hc)}</b><span class="rn ${(R.net || 0) > 0 ? 'pos' : (R.net || 0) < 0 ? 'neg' : ''}">${signed(Math.round((R.net || 0) * 10) / 10)}</span><i class="rq ${q >= 0 ? QL[q] : w && w.pend ? 'pend' : ''}" title="${q >= 0 ? QN[q] : w && w.pend ? 'Ab dem Flop noch nicht analysiert' : 'nicht bewertet'}"></i></button></li>`;
          })
          .join('')}</ol>`
      : '<p class="lbl">Keine Hände für diesen Filter.</p>');
  $('#r-filt').onclick = e => {
    const b = e.target.closest('.chip');
    if (!b) return;
    RVS.filter = b.dataset.f;
    rvList();
  };
  RVE.hands.querySelectorAll('.rh').forEach(b => (b.onclick = () => rvShowHand(b.dataset.h)));
}
function rvFind(hid) {
  for (const k in RV.t) {
    const H = RV.t[k].hands.find(x => x.id === hid);
    if (H) return H;
  }
  return null;
}
function rvShowHand(hid, keep) {
  const H = rvFind(hid);
  if (!H) return;
  RVS.hid = hid;
  const S = withN(rvPos(H).N, () => rvSim(H));
  RVS.sim = {H, S};
  if (!keep) {
    RVS.step = S.snaps.length - 1;
    const R = RV.res[H.id];
    if (R) {
      const k = S.decs.findIndex(d => R.d[d.k] && !R.d[d.k].na && R.d[d.k].q >= 2);
      if (k >= 0) RVS.step = S.decs[k].snap;
    }
  }
  rvDraw();
  RVE.hands.querySelectorAll('.rh').forEach(b => b.classList.toggle('on', b.dataset.h === hid));
}
function rvDraw() {
  const {H, S} = RVS.sim || {};
  if (!H) return;
  const s = S.snaps[RVS.step],
    R = RV.res[H.id] || {d: {}},
    NM = ['Preflop', 'Flop', 'Turn', 'River'],
    QL = ['q0', 'q1', 'q2', 'q3', 'q4'];
  withN(S.Nr, () => renderTable(RVE.table, s.T));
  RVE.pos.textContent = `${RVS.step + 1}/${S.snaps.length}`;
  RVE.info.textContent = `${H.ts.slice(11, 16)} · ${H.cash ? H.tn : `Level ${H.lv} (${fmt(H.sb)}/${fmt(H.bb)}${H.an ? `, Ante ${fmt(H.an)}` : ''})`} · ${s.text}`;
  /* Verlauf mit deinen Entscheidungen */
  let h = '';
  S.snaps.forEach((x, i) => {
    if (x.dec >= 0) return;
    const d = S.decs.find(d => d.snap === i - 1),
      r = d && R.d[d.k];
    h += `<li class="${i === RVS.step || (S.snaps[RVS.step].dec >= 0 && i === RVS.step + 1) ? 'cur' : ''}${d ? ' h' : ''}" data-s="${d ? d.snap : i}"><i class="${r && !r.na ? QL[r.q] : ''}"></i><span>${x.text}</span></li>`;
  });
  RVE.log.innerHTML = h;
  RVE.log.querySelectorAll('li').forEach(
    li =>
      (li.onclick = () => {
        RVS.step = +li.dataset.s;
        rvDraw();
      })
  );
  /* Bewertung, wenn du an der Reihe bist */
  const d = s.dec >= 0 ? S.decs[s.dec] : null;
  if (d) {
    const r = R.d[d.k];
    if (!r) {
      RVE.fb.className = 'fb';
      RVE.fb.innerHTML = `<strong>${NM[d.st]}: ${d.t || ''}</strong><p>${d.st === 0 ? 'Keine Bewertung (zum Beispiel Big Blind ohne Raise).' : RVS.run ? 'Wird gerade im Hintergrund analysiert, das dauert etwas.' : 'Noch nicht analysiert.'}</p>`;
    } else if (r.na) {
      RVE.fb.className = 'fb';
      RVE.fb.innerHTML = `<strong>${NM[d.st]}: ${d.t || ''}</strong><p>Nicht bewertet: ${r.na}</p>`;
    } else {
      let html = r.html || '';
      if (d.st === 0) {
        const g = withN(S.Nr, () => rvGradePre(H, S, d));
        html = (g && g.html) || '';
      } else if (r.s) {
        const k = r.s;
        html = solverGrade({freq: k.fr, ev: k.ev, expl: k.x}, k.o, k.o[k.ci], k.eq, d.st - 1, k.pot, H.hc, k.cb).html;
      }
      RVE.fb.className = 'fb ' + r.g;
      RVE.fb.innerHTML = `<strong>${r.t}</strong><p>${NM[d.st]}, ${d.t || ''}</p>${html}`;
    }
  } else {
    const pna = R.pna && R.post ? `<p class="lbl">${R.pna}</p>` : '';
    RVE.fb.className = 'fb';
    RVE.fb.innerHTML = `<strong>${shortHand(H.hc)} am ${R.pos || ''}</strong><p>Ergebnis: ${signed(R.net || 0)} bb. Klicke im Verlauf auf eine deiner Aktionen (fett) oder blättere mit ◀ ▶.</p>${pna}`;
  }
}
function rvGo(x) {
  const S = RVS.sim && RVS.sim.S;
  if (!S) return;
  const n = S.snaps.length;
  RVS.step = x === 'first' ? 0 : x === 'last' ? n - 1 : Math.max(0, Math.min(n - 1, RVS.step + +x));
  rvDraw();
}
$('#r-nav').onclick = e => {
  const b = e.target.closest('.hb');
  if (b) rvGo(b.dataset.go);
};
document.addEventListener('keydown', e => {
  if ($('#v-review').hidden || e.target.closest('input,select,textarea')) return;
  if (e.key === 'ArrowLeft') {
    rvGo(-1);
    e.preventDefault();
  } else if (e.key === 'ArrowRight') {
    rvGo(1);
    e.preventDefault();
  } else if (e.key === 'Home') rvGo('first');
  else if (e.key === 'End') rvGo('last');
});
async function rvFiles(files) {
  const texts = [];
  for (const f of files) texts.push(await f.text());
  const {nh, ok} = rvImport(texts);
  rvProgress(
    nh
      ? `${nh} neue Hände geladen.${ok ? '' : ' Achtung: Der Speicher ist voll, entferne alte Turniere.'}`
      : 'Keine neuen Hände gefunden. Lade die Hand-Historie (Zeilen mit „Poker Hand #TM…“), nicht die Turnier-Zusammenfassung.'
  );
  rvTours();
  rvList();
  setTimeout(rvAnalyzeAll, 300);
}
$('#r-file').onchange = e => {
  rvFiles([...e.target.files]);
  e.target.value = '';
};
{
  const z = $('#v-review');
  z.addEventListener('dragover', e => {
    e.preventDefault();
    z.classList.add('drop');
  });
  z.addEventListener('dragleave', () => z.classList.remove('drop'));
  z.addEventListener('drop', e => {
    e.preventDefault();
    z.classList.remove('drop');
    rvFiles([...e.dataTransfer.files].filter(f => /\.txt$/i.test(f.name)));
  });
}
function rvOpen() {
  rvMigrate();
  rvTours();
  rvList();
  setTimeout(rvAnalyzeAll, 500);
  if (RVS.hid) rvDraw();
  else {
    const b = RVE.hands.querySelector('.rh');
    if (b) rvShowHand(b.dataset.h);
  }
}

/*REVIEW-END*/

setTimeout(() => {
  try {
    rvMigrate();
    if (Object.keys(RV.t).length) rvAnalyzeAll();
  } catch (e) {}
}, 8000);
