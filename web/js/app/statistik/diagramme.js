/* ---------- Statistik: Bausteine und Diagramme (Version 147) ---------- */
const stEsc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
/* Hinweis beim Darüberfahren oder Fokussieren, höchstens 4 Zeilen: Bedeutung | mein Wert und Ziel | Folge | Stichprobe und Quelle */
const tipA = (...z) => ` tabindex="0" data-tip="${stEsc(JSON.stringify(z.filter(Boolean).slice(0, 4)))}"`;
const stP = (w, d = 0) => (w == null ? '–' : (Math.round(w * 100 * 10 ** d) / 10 ** d).toFixed(d).replace('.', ',') + ' %');
/* Verlust mit Einheit; Chip-EV in bb, ICM in Buy-ins Preisgeld */
const stGeld = (x, ev, d = 2) => (x == null ? '–' : `${x.toLocaleString('de-DE', {minimumFractionDigits: Math.min(2, d), maximumFractionDigits: d, useGrouping: 'min2'})} ${ev === 'icm' ? 'Buy-ins' : 'bb'}`);
const stKarte = (titel, body, cls = '', satz = '', tip = '') =>
  `<section class="scard ${cls}"><h3${tip}>${titel}</h3>${body}${satz ? `<p class="stsatz">${satz}</p>` : ''}</section>`;
const stSeg = (id, name, opts, wert) =>
  `<div class="stseg" id="${id}" role="group" aria-label="${name}">${opts
    .map(([v, l, aus, warum]) => `<button data-v="${v}" aria-pressed="${String(v) === String(wert)}"${aus ? ` disabled title="${stEsc(warum || '')}"` : ''}>${l}</button>`)
    .join('')}</div>`;
const stChips = (id, name, opts, werte) =>
  `<div class="chips stchips" id="${id}" role="group" aria-label="${name}">${opts
    .map(([v, l, t]) => `<button class="chip" data-v="${v}" aria-pressed="${werte.includes(v)}"${t ? ` title="${stEsc(t)}"` : ''}>${l}</button>`)
    .join('')}</div>`;
/* Kennzahl; cls good | mid | bad mit Zeichen, damit es nicht nur an der Farbe hängt */
const stZahl = (wert, name, unter, tip, cls) =>
  `<div class="kpi stkpi${cls ? ' ' + cls : ''}"${tip}><b>${cls ? `<i aria-hidden="true">${{good: '●', mid: '◆', bad: '▲'}[cls]}</i>` : ''}${wert}</b><span>${name}</span>${unter ? `<small>${unter}</small>` : ''}</div>`;
/* Farbe der Kosten: grün, gelb, rot nach mittlerem Verlust bzw. Qualität */
const stQF = acc => (acc == null ? '' : acc >= 90 ? 'good' : acc >= 80 ? 'mid' : 'bad');

/* Liniendiagramm. serien: [{name, cls, pts: [[x, y, text]]}], marken: [[x, text]] */
let stDiaNr = 0;
const ST_DIA = {};
function stLinie(serien, {fmtY, fmtX, yMin, yMax, null0, marken = [], label, h = 210, W = 760}) {
  /* am Handy schmaler zeichnen, sonst wird die Schrift zu klein */
  if (innerWidth < 600) W = 380;
  const alle = serien.flatMap(s => s.pts);
  if (alle.length < 2) return '';
  const L = 50,
    R = 14,
    T = 14,
    B = 26;
  let lo = Math.min(...alle.map(p => p[1])),
    hi = Math.max(...alle.map(p => p[1]));
  if (null0) {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  if (hi - lo < 1e-9) {
    hi += 1;
    lo -= 1;
  }
  const raw = (hi - lo) / 3,
    mag = 10 ** Math.floor(Math.log10(raw)),
    stp = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= raw);
  lo = Math.floor(lo / stp) * stp;
  hi = Math.ceil(hi / stp) * stp;
  if (yMin != null) lo = Math.max(lo, yMin);
  if (yMax != null) hi = Math.min(hi, yMax);
  const x0 = Math.min(...alle.map(p => p[0])),
    x1 = Math.max(...alle.map(p => p[0])),
    X = x => L + ((x - x0) / Math.max(1e-9, x1 - x0)) * (W - L - R),
    Y = y => T + ((hi - y) / (hi - lo)) * (h - T - B);
  let s = '';
  for (let v = lo; v <= hi + stp * 1e-6; v += stp)
    s += `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="${null0 && Math.abs(v) < stp * 1e-6 ? 'z' : 'g'}"/><text x="${L - 6}" y="${(Y(v) + 4).toFixed(1)}" class="ax" text-anchor="end">${fmtY(v)}</text>`;
  for (const [x, , nr] of marken)
    if (x >= x0 && x <= x1) s += `<line x1="${X(x).toFixed(1)}" x2="${X(x).toFixed(1)}" y1="${T}" y2="${h - B}" class="mk"/><text x="${X(x).toFixed(1)}" y="${T - 3}" class="mkt" text-anchor="middle">${nr}</text>`;
  for (const r of serien) {
    s += `<path d="${r.pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join(' ')}" class="ln ${r.cls || ''}"/>`;
    const e = r.pts[r.pts.length - 1];
    s += `<circle cx="${X(e[0]).toFixed(1)}" cy="${Y(e[1]).toFixed(1)}" r="4" class="pt ${r.cls || ''}"/>`;
  }
  s += `<text x="${L}" y="${h - 6}" class="ax">${fmtX(x0)}</text><text x="${W - R}" y="${h - 6}" class="ax" text-anchor="end">${fmtX(x1)}</text>`;
  const id = 'stl' + ++stDiaNr;
  ST_DIA[id] = {serien, X, W, h, T, B, fmtY, fmtX, L, R, x0, x1, i: null};
  return `<div class="lc" id="${id}" tabindex="0" role="img" aria-label="${stEsc(label)}. Mit den Pfeiltasten Werte ablesen."><svg viewBox="0 0 ${W} ${h}" aria-hidden="true">${s}<line class="hx" y1="${T}" y2="${h - B}" x1="0" x2="0" visibility="hidden"/></svg><div class="tip" aria-live="polite" hidden></div></div>`;
}
function stLinieZeig(box, x) {
  const D = ST_DIA[box.id];
  if (!D) return;
  const tip = box.querySelector('.tip'),
    hx = box.querySelector('.hx');
  if (x == null) {
    tip.hidden = true;
    hx.setAttribute('visibility', 'hidden');
    return;
  }
  D.i = x;
  const nah = D.serien.map(r => r.pts.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a))),
    px = D.X(nah[0][0]);
  hx.setAttribute('x1', px);
  hx.setAttribute('x2', px);
  hx.setAttribute('visibility', 'visible');
  tip.hidden = false;
  tip.textContent = '';
  D.serien.forEach((r, i) => {
    const b = document.createElement('b');
    b.textContent = D.fmtY(nah[i][1]) + (D.serien.length > 1 ? ' ' + r.name : '');
    tip.append(b);
  });
  tip.append(nah[0][2] || D.fmtX(nah[0][0]));
  const w = box.clientWidth;
  tip.style.left = Math.min(w - tip.offsetWidth - 4, Math.max(4, (px / D.W) * w - tip.offsetWidth / 2)) + 'px';
  tip.style.top = '4px';
}
/* Wert über Flop, Turn, River: durchgezogen ich, hohler Punkt = Ziel der Lösung. reihen: [{name, cls, z: [z1,z2,z3]}] mit z = {n,o,g,go} */
function stStrassen(reihen, titel, tip) {
  const W = 360,
    h = 200,
    L = 40,
    T = 20,
    B = 28,
    X = i => L + 34 + i * ((W - L - 68) / 2),
    Y = w => T + (1 - w) * (h - T - B);
  let s = '';
  for (const v of [0, 0.5, 1]) s += `<line x1="${L}" x2="${W - 8}" y1="${Y(v)}" y2="${Y(v)}" class="g"/><text x="${L - 6}" y="${Y(v) + 4}" class="ax" text-anchor="end">${v * 100} %</text>`;
  ['Flop', 'Turn', 'River'].forEach((n, i) => (s += `<text x="${X(i)}" y="${h - 6}" class="ax" text-anchor="middle">${n}</text>`));
  let t = '';
  reihen.forEach((r, nr) => {
    /* beide Reihen leicht versetzt, damit sich Punkte nicht verdecken */
    const w = r.z.map(stW),
      ps = w.map((y, i) => (y.o >= 10 ? [X(i) + (nr ? 7 : -7), Y(y.w)] : null));
    for (let i = 0; i < 2; i++) if (ps[i] && ps[i + 1]) s += `<path d="M${ps[i]}L${ps[i + 1]}" class="ln ${r.cls}"/>`;
    ps.forEach((p, i) => {
      if (!p) return;
      const z = r.z[i],
        ziel = z.go >= 10 ? z.g / z.go : null,
        y = w[i];
      if (ziel != null) s += `<circle cx="${p[0]}" cy="${Y(ziel)}" r="5" class="ziel ${r.cls}"/>`;
      s += `<line x1="${p[0]}" x2="${p[0]}" y1="${Y(y.hi)}" y2="${Y(y.lo)}" class="ci ${r.cls}"/><circle cx="${p[0]}" cy="${p[1]}" r="5" class="pt ${r.cls}"/>`;
      t += `<button class="stpunkt" style="left:${(p[0] / W) * 100}%;top:${(p[1] / h) * 100}%" aria-label="${titel} ${['Flop', 'Turn', 'River'][i]} ${r.name}: ${stP(y.w)}"${tipA(tip[0], `${r.name} am ${['Flop', 'Turn', 'River'][i]}: ${stP(y.w)}${ziel != null ? ` · Ziel ${stP(ziel)}` : ' · noch kein GTO-Vergleich'}`, tip[1], `${y.n} von ${y.o} Gelegenheiten, wahrscheinlich ${stP(y.lo)} bis ${stP(y.hi)}`).replace(' tabindex="0"', '')}></button>`;
    });
  });
  const leer = reihen.every(r => r.z.every(z => z.o < 10));
  return leer
    ? `<p class="lbl">Ab 10 Gelegenheiten je Street. Bisher: ${reihen.map(r => `${r.name} ${r.z.map(z => z.o).join(' / ')}`).join(', ')}.</p>`
    : `<div class="lc ststr"><svg viewBox="0 0 ${W} ${h}" aria-hidden="true">${s}</svg>${t}</div>`;
}
const stLeg = (l) => `<div class="stleg">${l.map(([c, n]) => `<span><i class="${c}"></i>${n}</span>`).join('')}</div>`;
/* Anteile Raise | All-in | Call | Fold als Balken, überall in denselben Farben wie am Tisch */
const stAktBalken = c => {
  const t = [
    ['raise', c.r, 'Raise'],
    ['allin', c.ai, 'All-in'],
    ['call', c.c, 'Call'],
    ['fold', c.f, 'Fold']
  ];
  return `<span class="cbar big" role="img" aria-label="${t.map(y => `${y[2]} ${stP(c.n ? y[1] / c.n : 0)}`).join(', ')}">${t.map(([k, x]) => (x ? `<i style="width:${(x / c.n) * 100}%;background:var(--${k})"></i>` : '')).join('')}</span>`;
};
/* anklickbarer Pokertisch; werte: Position → {txt, cls, tip} */
function stTisch(ng, gew, werte) {
  const PS = TABLES[{2: 2, 5: 5, 6: 6, 9: 9}[ng]],
    n = PS.length;
  return `<div class="sttisch" role="group" aria-label="Position wählen"><div class="stfilz"></div>${PS.map((p, i) => {
    const w = (Math.PI * 2 * (i + 0.5)) / n + Math.PI / 2,
      y = werte[p] || {txt: '–', cls: ''};
    return `<button data-pos="${p}" class="${y.cls || ''}" aria-pressed="${gew.includes(p)}" style="left:${50 + 42 * Math.cos(w)}%;top:${50 + 38 * Math.sin(w)}%"${(y.tip || '').replace(' tabindex="0"', '')}><b>${p}</b><small>${y.txt}</small></button>`;
  }).join('')}</div>`;
}
