/* ---------- Statistik ----------
   Datenbasis ist allein der Verlauf LOG: Entscheidungen (s:'p' preflop, s:0..2 Flop/Turn/River) und fertige Hände (s:'h').
   Quelle und Zeitraum gelten für alles auf der Seite gleich. */
const SV = {tab: 'ov', range: 0, src: 'all', sz: 'all'};
/* v131: Filter nach Spielern am Tisch (r.n): 9, 8–6, 5–3, 2. Einträge ohne n (alte Postflop-Züge, die sich nicht zuordnen ließen) zählen nur bei „Alle“. */
const szOf = n => (!n ? '' : n >= 9 ? '9' : n >= 6 ? '8' : n >= 3 ? '5' : '2'),
  szOk = n => SV.sz === 'all' || szOf(n) === SV.sz;
const SNAME = ['Flop', 'Turn', 'River'];
function svData() {
  const src = r => (SV.src === 'all' || r.m === SV.src) && szOk(r.n);
  const take = a => (SV.range ? a.slice(-SV.range) : a);
  return {
    pre: take(LOG.filter(r => r.s === 'p' && src(r))),
    post: take(LOG.filter(r => typeof r.s === 'number' && src(r))),
    hands: take(LOG.filter(r => r.s === 'h' && src(r)))
  };
}
const stCnt = rows => {
  const c = [0, 0, 0, 0, 0];
  let l = 0,
    ln = 0,
    p = 0,
    pn = 0;
  for (const r of rows) {
    c[r.q]++;
    if (r.l != null) {
      l += r.l;
      ln++;
    }
    if (r.lp != null) {
      p += r.lp;
      pn++;
    }
  }
  return {c, n: rows.length, l, ln, p, pn};
};
const stErr = a => (a.n ? (a.c[3] + a.c[4]) / a.n : 0),
  stAcc = a => (a.n ? a.c.reduce((x, y, i) => x + y * QW[i], 0) / a.n : 0);
const stPP = a => (a.pn ? fmt(Math.round((a.p / a.pn) * 1000) / 10) + ' %' : '–');
const stBB = x => dec2(Math.round(x * 100) / 100) + ' bb';
const stGroup = (rows, key) => {
  const m = new Map();
  for (const r of rows) {
    const k = key(r);
    if (k === undefined || k === null || k === '') continue;
    (m.get(k) || m.set(k, []).get(k)).push(r);
  }
  return m;
};
const stBar = (a, big) =>
  `<span class="cbar${big ? ' big' : ''}">${a.c.map((x, i) => (x ? `<i style="width:${(x / a.n) * 100}%;background:${QC[i]}" title="${QN[i]}: ${x}"></i>` : '')).join('')}</span>`;
const kpi = (v, l, sub, cls) =>
  `<div class="kpi${cls ? ' ' + cls : ''}"><b>${v}</b><span>${l}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
const scard = (title, body, cls) =>
  `<section class="scard${cls ? ' ' + cls : ''}">${title ? `<h3>${title}</h3>` : ''}${body}</section>`;

/* Liniendiagramm (eine Reihe, SVG) mit Hover-Linie und Tooltip; zero: Nulllinie zeigen */
function lineChart(id, pts, {fmtY, fmtX, zero, yMin, yMax, label}) {
  if (pts.length < 2) return '<p class="lbl">Noch zu wenig Daten für eine Kurve.</p>';
  const W = 1100,
    Hh = 220,
    L = 52,
    R = 12,
    T = 12,
    B = 26;
  let lo = Math.min(...pts.map(p => p[1])),
    hi = Math.max(...pts.map(p => p[1]));
  if (yMin != null) lo = Math.min(lo, yMin);
  if (yMax != null) hi = Math.max(hi, yMax);
  if (zero) {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  if (hi - lo < 1e-9) {
    hi += 1;
    lo -= 1;
  }
  /* runde Achsenwerte: Schritt 1, 2 oder 5 mal Zehnerpotenz, etwa 4 Stufen */
  const raw = (hi - lo) / 4,
    mag = Math.pow(10, Math.floor(Math.log10(raw))),
    stp = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= raw);
  if (yMax == null || hi < yMax) hi = Math.ceil(hi / stp) * stp;
  if (yMin == null || lo > yMin) lo = Math.floor(lo / stp) * stp;
  if (yMax != null) hi = Math.min(hi, yMax);
  const x0 = pts[0][0],
    x1 = pts[pts.length - 1][0];
  const X = x => L + ((x - x0) / Math.max(1e-9, x1 - x0)) * (W - L - R),
    Y = y => T + ((hi - y) / (hi - lo)) * (Hh - T - B);
  /* Gitter: 4 Stufen */
  let grid = '';
  for (let v = lo; v <= hi + stp * 1e-6; v += stp) {
    const y = Y(v);
    grid += `<line x1="${L}" x2="${W - R}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" class="g"/><text x="${L - 6}" y="${(y + 4).toFixed(1)}" class="ax" text-anchor="end">${fmtY(v)}</text>`;
  }
  const z = zero ? `<line x1="${L}" x2="${W - R}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" class="z"/>` : '';
  const d = pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join(' ');
  const last = pts[pts.length - 1];
  const xl = `<text x="${L}" y="${Hh - 6}" class="ax">${fmtX(x0)}</text><text x="${W - R}" y="${Hh - 6}" class="ax" text-anchor="end">${fmtX(x1)}</text>`;
  return `<div class="lc" id="${id}" data-pts='${JSON.stringify(pts.map(p => [p[0], Math.round(p[1] * 100) / 100]))}'>
    <svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${label}">${grid}${z}<path d="${d}" class="ln"/>
      <circle cx="${X(last[0]).toFixed(1)}" cy="${Y(last[1]).toFixed(1)}" r="4" class="pt"/>${xl}
      <line class="hx" y1="${T}" y2="${Hh - B}" x1="0" x2="0" visibility="hidden"/><circle class="hp" r="4" visibility="hidden"/>
      <rect x="${L}" y="${T}" width="${W - L - R}" height="${Hh - T - B}" fill="transparent" class="hit"/></svg>
    <div class="tip" hidden></div></div>`;
}
/* Hover für alle Liniendiagramme: nächster Punkt, senkrechte Linie, Tooltip (Texte je Diagramm aus STATFMT) */
function lineHover(root) {
  root.querySelectorAll('.lc').forEach(box => {
    const f = STATFMT[box.id] || {x: String, y: String},
      pts = JSON.parse(box.dataset.pts),
      svg = box.querySelector('svg'),
      hit = box.querySelector('.hit');
    const hx = box.querySelector('.hx'),
      hp = box.querySelector('.hp'),
      tip = box.querySelector('.tip'),
      vb = svg.viewBox.baseVal;
    const xy = box
      .querySelector('.ln')
      .getAttribute('d')
      .split(/[ML]/)
      .filter(Boolean)
      .map(t => t.trim().split(' ').map(Number));
    hit.addEventListener('pointermove', e => {
      const r = svg.getBoundingClientRect(),
        x = ((e.clientX - r.left) / r.width) * vb.width;
      let k = 0,
        bd = 1e9;
      xy.forEach((p, i) => {
        const dd = Math.abs(p[0] - x);
        if (dd < bd) {
          bd = dd;
          k = i;
        }
      });
      const [px, py] = xy[k];
      hx.setAttribute('x1', px);
      hx.setAttribute('x2', px);
      hx.setAttribute('visibility', 'visible');
      hp.setAttribute('cx', px);
      hp.setAttribute('cy', py);
      hp.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.innerHTML = `${f.x(pts[k][0])}<b>${f.y(pts[k][1])}</b>`;
      const left = (px / vb.width) * r.width;
      tip.style.left = Math.min(r.width - tip.offsetWidth - 4, Math.max(4, left - tip.offsetWidth / 2)) + 'px';
      tip.style.top = Math.max(0, (py / vb.height) * r.height - 48) + 'px';
    });
    hit.addEventListener('pointerleave', () => {
      hx.setAttribute('visibility', 'hidden');
      hp.setAttribute('visibility', 'hidden');
      tip.hidden = true;
    });
  });
}
/* Genauigkeit in Blöcken von 25 Entscheidungen */
function accBlocks(rows) {
  const out = [];
  for (let e = 25; e <= rows.length; e += 25) out.push([e, stAcc(stCnt(rows.slice(e - 25, e)))]);
  return out;
}

/* Leaks (Preflop nach Situation und Position, Postflop nach Fehlerart) */
function leaksPre(data) {
  const DIRT = {
    tight: 'zu tight gefoldet',
    loose: 'zu loose gespielt',
    passiv: 'gecallt statt geraist',
    aggro: 'geraist statt gecallt'
  };
  return [...stGroup(data, r => r.t + '|' + r.p)]
    .map(([k, rows]) => ({k, rows, a: stCnt(rows)}))
    .filter(x => x.a.n >= 8 && x.a.c[3] + x.a.c[4] >= 3 && stErr(x.a) >= 0.15)
    .map(x => {
      const [t, pos] = x.k.split('|'),
        dc = [0, 0, 0, 0];
      for (const r of x.rows) if (r.q >= 3 && r.d >= 0) dc[r.d]++;
      let d = 0;
      for (let i = 1; i < 4; i++) if (dc[i] > dc[d]) d = i;
      return {
        w: x.a.ln ? x.a.l : (x.a.c[3] + x.a.c[4]) * 0.5,
        html: `<b>Preflop · ${TYPE_L[t] || t} am ${pos}:</b> ${x.a.c[3] + x.a.c[4]} von ${x.a.n} falsch (${pct(stErr(x.a))}), meist ${DIRT[DIRS[d]]}${x.a.ln ? `, zusammen ${fmt(Math.round(x.a.l * 10) / 10)} bb` : ''}.`
      };
    });
}
function leaksPost(data) {
  return [
    ...stGroup(
      data.filter(r => r.q >= 2),
      r => r.kd
    )
  ]
    .map(([k, rows]) => ({k, a: stCnt(rows)}))
    .filter(x => x.a.n >= 3)
    .map(x => ({
      w: x.a.ln ? x.a.l : x.a.n,
      html: `<b>Postflop · ${x.k}:</b> ${x.a.n}-mal${x.a.pn ? `, im Schnitt ${stPP(x.a)} des Pots` : ''}${x.a.ln ? `, zusammen ${fmt(Math.round(x.a.l * 10) / 10)} bb` : ''}.`
    }));
}
const leakList = (ls, n) => {
  ls = ls.sort((x, y) => y.w - x.w).slice(0, n);
  return ls.length
    ? ls.map(x => `<div class="leak">${x.html}</div>`).join('')
    : '<p class="lbl">Noch keine klaren Leaks. Eine Aussage gibt es ab etwa 8 Entscheidungen in derselben Preflop-Situation oder 3 gleichen Postflop-Fehlern.</p>';
};

function renderStats() {
  const el = $('#s-body');
  for (const [id, k] of [
    ['#s-tab', 'tab'],
    ['#s-range', 'range'],
    ['#s-src', 'src'],
    ['#s-sz', 'sz']
  ])
    document
      .querySelectorAll(id + ' .chip')
      .forEach(b => b.setAttribute('aria-pressed', String(SV[k]) === b.dataset.v));
  const D = svData();
  let h = '';
  for (const id of ['#s-range', '#s-src']) $(id).closest('.row').style.display = SV.tab === 'hud' ? 'none' : '';
  if (SV.tab === 'hud') h = statsHUD();
  else if (SV.tab === 'ov') h = statsOverview(D);
  else h = statsDetail(SV.tab === 'post', SV.tab === 'post' ? D.post : D.pre, D.hands);
  if (SV.sz !== 'all') {
    const m = SV.tab === 'hud' ? SV.hsrc || 'r' : SV.src,
      o =
        m === 'r' && SV.tab === 'hud'
          ? 0
          : LOG.filter(r => typeof r.s === 'number' && !r.n && (m === 'all' || r.m === m)).length;
    if (o && SV.tab !== 'pre')
      h += `<p class="lbl">${fmt(o)} ältere ${o === 1 ? 'Entscheidung' : 'Entscheidungen'} ab dem Flop ohne gespeicherte Spielerzahl ${o === 1 ? 'steht' : 'stehen'} nur unter „Alle“.</p>`;
  }
  el.innerHTML = h;
  const hs = $('#s-hsrc');
  if (hs)
    hs.onclick = e => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      SV.hsrc = b.dataset.v;
      renderStats();
    };
  lineHover(el);
}
/* eigene Tooltip-Texte je Diagramm */
const STATFMT = {
  'lc-bil': {x: x => `Hand ${fmt(x)}`, y: y => `${signed(Math.round(y * 10) / 10)} bb`},
  'lc-acc': {x: x => `bis Entscheidung ${fmt(x)}`, y: y => `${Math.round(y)} % Genauigkeit`}
};
