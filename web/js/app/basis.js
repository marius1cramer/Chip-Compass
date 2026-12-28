/* ---------- Oberfläche ---------- */
const $ = s => document.querySelector(s);
/* Datei speichern: im Browser als Download, in der Android-App über den Speichern-Dialog (das WebView kennt keine Downloads) */
async function dateiSpeichern(name, blob) {
  if (window.PTAndroid && window.PTAndroid.saveFile) {
    const u = await new Promise((ok, weg) => {
      const r = new FileReader();
      r.onload = () => ok(r.result);
      r.onerror = () => weg(r.error);
      r.readAsDataURL(blob);
    });
    window.PTAndroid.saveFile(name, blob.type.split(';')[0], u.slice(u.indexOf(',') + 1));
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
/* „2026-12-27-0105“ für Dateinamen */
const dateiZeit = () => {
  const n = new Date(),
    z = x => String(x).padStart(2, '0');
  return `${n.getFullYear()}-${z(n.getMonth() + 1)}-${z(n.getDate())}-${z(n.getHours())}${z(n.getMinutes())}`;
};
let playId = 0;
let autoSkips = 0; /* „Ab dem Flop spielen“: neu ausgeteilte Hände in Folge */
const sleep = ms => {
  const id = playId;
  return new Promise(r =>
    setTimeout(
      () => {
        if (id === playId) r();
      },
      window.__fast ? 0 : ms
    )
  );
};
const STACKS = [200, 175, 150, 125, 100, 75, 50, 40, 30, 25, 20, 15, 12, 10, 8, 6, 5, 4, 3],
  STACKS_R = STACKS.filter(x => x <= 100), /* zufällige Stacks der Gegner */
  STACKS_T = STACKS.filter(x => x > 100);
/* Eigener Stack bei zufälligen Stacks: neun Bereiche [Name, von, bis, Größen], unten eng und nach oben immer breiter.
   Die Grenze bei 15 bb ist die von Push/Fold (PF), ab 125 bb gelten die tiefen Charts. */
const HSB = [
    ['3', 3, 5, [3, 4, 5]],
    ['6', 6, 9, [6, 7, 8, 9]],
    ['10', 10, 14, [10, 11, 12, 13, 14]],
    ['15', 15, 19, [15, 16, 17, 18, 19]],
    ['20', 20, 29, [20, 22, 25, 28]],
    ['30', 30, 49, [30, 35, 40, 45]],
    ['50', 50, 79, [50, 60, 70, 75]],
    ['80', 80, 124, [80, 90, 100, 110, 120]],
    ['125', 125, 200, [125, 150, 175, 200]]
  ],
  HSV = Object.fromEntries(HSB.map(b => [b[0], b])),
  /* bis Version 147: Short 3–20, Mid 20–50, Big 50–100 bb */
  HS_ALT = {s: ['3', '6', '10', '15'], m: ['20', '30'], b: ['50', '80']},
  hsNeu = hs => {
    const x = Array.isArray(hs) ? hs.flatMap(k => HS_ALT[k] || k) : [];
    return HSB.map(b => b[0]).filter(k => x.includes(k));
  };
let SET = {n: 9, nDef: 9, close: true, stack: 100, rand: false, solver: true, hs: ['s', 'm', 'b']}; /* hs: hsNeu macht daraus die Bereiche */
/* Handy-App: schlanke Ansicht mit Drill und Charts (in den Einstellungen abschaltbar) */
const LITE = () => !!window.PTAndroid && !SET.full;
const applyLite = () => document.documentElement.classList.toggle('lite', LITE());
const heroStack = L => {
  const c = HSV[L.hs[rnd(L.hs.length)]][3];
  return c[rnd(c.length)];
};
/* Zufälliger Stack eines Gegners. Hast du über 100 bb, ist etwa jeder zweite auch so tief, sonst käme dein Stack nie ins Spiel. */
const oppStack = (hero, min = 0) => {
  const c = (hero > 100 && Math.random() < 0.5 ? STACKS_T : STACKS_R).filter(x => x >= min);
  return c[rnd(c.length)];
};
/* Effektiver Stack im Postflop-Drill: dein Bereich, mindestens 20 bb (darunter gibt es kaum Spiel nach dem Flop) */
const postStack = L => Math.max(20, L.rand ? heroStack(L) : L.stack);
/* dieselben Bereiche als [von, bis] für die Suche in der Spot-Bibliothek */
const postRanges = L => (L.rand ? L.hs.map(k => [Math.max(20, HSV[k][1]), Math.max(20, HSV[k][2])]) : []);
try {
  const s = JSON.parse(localStorage.getItem('pokertrainer-set'));
  if (s && s.n >= 6 && TABLES[s.n]) Object.assign(SET, s);
} catch (e) {}
/* ab Version 91 ist 9 Spieler der Standard: einmalig umstellen */
if (SET.nDef !== 9) {
  SET.n = 9;
  SET.nDef = 9;
  try {
    localStorage.setItem('pokertrainer-set', JSON.stringify(SET));
  } catch (e) {}
}
delete SET.mine;
delete SET.pct;
if (!STACKS.includes(SET.stack)) SET.stack = 100;
if (!(SET.skipEq >= 0 && SET.skipEq <= 10)) SET.skipEq = 3;
/* eigene Einstellungen für Spielen (s) und Drill (d) */
{
  const mk = o => {
    o = o || {};
    const hs = [o.hs, SET.hs, ['s', 'm', 'b']].map(hsNeu).find(x => x.length);
    return {
      close: o.close !== undefined ? !!o.close : SET.close !== false,
      all: !!o.all /* alle Hände zufällig, so oft wie beim echten Austeilen */,
      rand: o.rand !== undefined ? !!o.rand : !!SET.rand,
      full: !!o.full,
      fl1: !!o.fl1 /* „Flops rechnen“ schon einmal benutzt */,
      blind: o.blind !== false,
      pop: !!o.pop,
      real: !!o.real,
      flop: !!o.flop,
      auto: o.auto !== false,
      hs,
      stack: STACKS.includes(o.stack) ? o.stack : SET.stack
    };
  };
  const old = SET.L || {};
  SET.L = {s: mk(old.s), d: mk(old.d)};
}
const ALLE_TXT =
  'Alle Hände zufällig: jede Hand so oft wie beim echten Austeilen, AKo so selten wie 72o, auch klare Folds. Gut, um in der Statistik deine Tendenzen zu sehen';
const saveSet = () => {
  try {
    localStorage.setItem('pokertrainer-set', JSON.stringify(SET));
  } catch (e) {}
};
const blindInv = () => POS.map((_, p) => (p === N - 2 ? 0.5 : p === N - 1 ? 1 : 0));
const fmt = n => (Math.round(n * 10) / 10).toString().replace('.', ',');
const pct = x => Math.round(x * 100) + ' %';
/* zwei Nachkommastellen mit Komma; sign2 mit Vorzeichen */
const dec2 = x => x.toFixed(2).replace('.', ',');
const sign2 = x => (x < 0 ? '−' : x > 0 ? '+' : '') + dec2(Math.abs(x));
const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));
const SUIT = ['♠', '♥', '♦', '♣'];
const card = (c, k) => `<span class="card s${c & 3} ${k || ''}">${'23456789TJQKA'[c >> 2]}<i>${SUIT[c & 3]}</i></span>`;
const PTS = {best: 1, ok: 0.6, bad: 0};

let ST = {
  ph: 0,
  pbb: 0,
  pd: 0,
  pp: 0,
  dn: 0,
  dp: 0,
  ds: 0,
  db: 0,
  en: 0,
  el: 0,
  den: 0,
  del: 0,
  fn: 0,
  fl: 0,
  dfn: 0,
  dfl: 0,
  pn: 0,
  pl: 0,
  dpn: 0,
  dpl: 0,
  pr: [],
  dr: []
};
try {
  const s = JSON.parse(localStorage.getItem('pokertrainer-v1'));
  if (s) Object.assign(ST, s);
} catch (e) {}
const save = () => {
  try {
    localStorage.setItem('pokertrainer-v1', JSON.stringify(ST));
  } catch (e) {}
};
/* Bewertung des EV-Verlusts in Prozent vom Pot, gleiche Grenzen wie bei den Zügen */
const potGrade = x => (x <= 0.015 ? 0 : x <= 0.05 ? 1 : x <= 0.15 ? 2 : 3);
const PG = [
  ['Stark', 'var(--q0)'],
  ['Solide', 'var(--q1)'],
  ['Ungenau', 'var(--q2)'],
  ['Fehlerhaft', 'var(--q3)']
];
/* Werte je Street getrennt: m 'p' (Spielen) oder 'd' (Drill), st 0 Preflop, 1 Flop, 2 Turn, 3 River */
function stAdd(m, st, g, l, lp) {
  ST.sb = ST.sb || {};
  if (m === 'i')
    ST.is =
      g === 'bad'
        ? 0
        : (ST.is ?? ((ST.sb.i && ST.sb.i[0] && ST.sb.i[0].s) || 0)) + 1; /* Serie im Turnier-Drill über alle Streets */
  const M = (ST.sb[m] = ST.sb[m] || [{}, {}, {}, {}]),
    o = M[st] || (M[st] = {});
  o.n = (o.n || 0) + 1;
  o.p = (o.p || 0) + PTS[g];
  o.s = g === 'bad' ? 0 : (o.s || 0) + 1;
  o.r = Math.max(o.r || 0, o.s);
  if (l != null && isFinite(l)) {
    o.ln = (o.ln || 0) + 1;
    o.l = (o.l || 0) + l;
    const b = hbOf(m);
    b.n[st]++;
    b.l[st] += l;
  }
  if (lp != null && isFinite(lp)) {
    o.pn = (o.pn || 0) + 1;
    o.pl = (o.pl || 0) + lp;
  }
}
/* v123: Zeitraum der Tabelle „Je Street“: alle Entscheidungen (seit dem letzten Zurücksetzen) oder je Street die letzten 100/500,
   dann aus dem Entscheidungs-Log (LOG) gerechnet. Umschalten per Klick auf „Entscheidungen“. */
const DECR = [0, 100, 500];
function sbRecent(m, N, f) {
  const lm = m === 'p' ? 's' : m,
    t0 = (ST.rsT && ST.rsT[m]) || 0,
    M = [[], [], [], []],
    fz = m === 'd' && window.__dFreeze,
    t1 = (fz && fz.t) || Infinity;
  for (const r of LOG) {
    if (m !== 'p' && String(r.tr || '').startsWith('kz|') !== !!(SET.train && SET.train.kz)) continue; /* „Meine Fehler üben“ zählt für sich */
    if ((r.ts || 0) >= t1 || r.m !== lm || r.q == null || (r.ts || 0) < t0 || (f && !f(r))) continue;
    const st = r.s === 'p' ? 0 : typeof r.s === 'number' ? r.s + 1 : -1;
    if (st >= 0 && st < 4) M[st].push(r);
  }
  return M.map(a => {
    const o = {n: 0, p: 0, s: 0, r: 0, ln: 0, l: 0, pn: 0, pl: 0};
    for (const r of a.slice(-N)) {
      const g = r.q <= 1 ? 'best' : r.q === 2 ? 'ok' : 'bad';
      o.n++;
      o.p += PTS[g];
      o.s = g === 'bad' ? 0 : o.s + 1;
      o.r = Math.max(o.r, o.s);
      if (r.l != null && isFinite(r.l)) {
        o.ln++;
        o.l += r.l;
      }
      if (r.lp != null && isFinite(r.lp)) {
        o.pn++;
        o.pl += r.lp;
      }
    }
    return o;
  });
}
/* v132: über der Tabelle wählbar, für welche Tischgröße sie gilt (SET.decN); in der Statistik kommt der Filter f von dort */
const SZL = [
  ['all', 'Alle'],
  ['9', '9'],
  ['8', '8–6'],
  ['5', '5–3'],
  ['2', '2']
];
function hudTable(m, f, plain) {
  const own = !plain,
    dn = SET.decN || 'all';
  if (own && dn !== 'all') f = r => szOf(r.n) === dn;
  const R = SET.decR || 0,
    fz = m === 'd' && window.__dFreeze,
    M =
      R || f
        ? sbRecent(m, R || Infinity, f)
        : (fz && fz.sb ? JSON.parse(fz.sb) : ST.sb && ST.sb[m]) || [{}, {}, {}, {}],
    f2 = x => dec2(Math.round(x * 100) / 100),
    f3 = x => (Math.abs(x) < 1 ? (Math.round(x * 1000) / 1000).toFixed(3).replace('.', ',') : f2(x)),
    /* gleiche Ziffern wie Ø, nur das Komma verschoben: 0,838 → 83,8 und 1,26 → 126 */
    f100 = x =>
      (Math.abs(x) < 1 ? (Math.round(x * 1000) / 10).toFixed(1) : String(Math.round(x * 100))).replace('.', ',');
  const rows = [
    [
      `<button class="linkbtn decr" title="Zeitraum umschalten: alle Entscheidungen, letzte 100, letzte 500 (je Street)">${R ? `Entscheidungen<br><small>letzte ${R} je Street</small>` : 'Entscheidungen<br><small>alle</small>'}</button>`,
      o => o.n || 0
    ],
    ['Trefferquote', o => (o.n ? pct(o.p / o.n) : '–')],
    ['Serie (Rekord)', o => (o.n ? `${o.s || 0} (${o.r || 0})` : '–')],
    [
      'vom Pot verloren',
      (o, i) =>
        i === 0
          ? '<span class="na" title="Preflop wird in bb gemessen">–</span>'
          : o.pn
            ? `<span style="color:${PG[potGrade(o.pl / o.pn)][1]}" title="${PG[potGrade(o.pl / o.pn)][0]}">${fmt(Math.round((o.pl / o.pn) * 1000) / 10)} %</span>`
            : '–'
    ],
    SET.lossU === 'h'
      ? [
          '<button class="linkbtn lossu" title="Umschalten: Ø je Entscheidung">bb verloren / 100 Entscheidungen</button>',
          o =>
            o.ln ? `<span title="${f2(o.l)} bb Verlust in ${o.ln} Entscheidungen">${f100(o.l / o.ln)} bb</span>` : '–'
        ]
      : [
          '<button class="linkbtn lossu" title="Umschalten: pro 100 Entscheidungen">Ø bb verloren</button>',
          o => (o.ln ? f3(o.l / o.ln) + ' bb' : '–')
        ]
  ];
  const nl = M.reduce((x, o) => x + ((o && o.ln) || 0), 0),
    nn = M.reduce((x, o) => x + ((o && o.n) || 0), 0);
  const foot =
    SET.lossU !== 'h'
      ? ''
      : `<tfoot><tr><td colspan="5">Pro 100 Entscheidungen = Ø je Entscheidung × 100.${nl && nl < 300 ? ` Grundlage erst ${nl} Entscheidungen, der Wert schwankt noch stark.` : ''}${nn > nl ? ` ${nn - nl} ${nn - nl === 1 ? 'Entscheidung' : 'Entscheidungen'} ohne EV-Berechnung (z. B. Limps) zählen nicht mit.` : ''}</td></tr></tfoot>`;
  const seg = own
    ? `<div class="szseg" role="group" aria-label="Spieler am Tisch"><span>Spieler</span>${SZL.map(([v, l]) => `<button class="chip" data-decn="${v}" aria-pressed="${v === dn}">${l}</button>`).join('')}</div>`
    : '';
  return (
    seg +
    `<table class="hudt"><thead><tr><th></th><th>Preflop</th><th>Flop</th><th>Turn</th><th>River</th></tr></thead><tbody>` +
    rows
      .map(([l, fn]) => `<tr><th>${l}</th>${[0, 1, 2, 3].map(i => `<td>${fn(M[i] || {}, i)}</td>`).join('')}</tr>`)
      .join('') +
    '</tbody>' +
    foot +
    '</table>'
  );
}
/* v115: über dem Tisch nur eine schmale Zeile; die Tabelle je Street ist eingeklappt (Zustand wird gemerkt) */
function sumSb(m) {
  const M = (ST.sb && ST.sb[m]) || [];
  return M.reduce(
    (x, o) => {
      o = o || {};
      x.n += o.n || 0;
      x.p += o.p || 0;
      x.ln += o.ln || 0;
      x.l += o.l || 0;
      return x;
    },
    {n: 0, p: 0, ln: 0, l: 0}
  );
}
function lossTile(a) {
  const f2 = x => dec2(Math.round(x * 100) / 100);
  if (!a.ln)
    return `<div><b>–</b><span>${SET.lossU === 'h' ? 'bb verloren / 100 Entsch.' : 'Ø bb verloren'}</span></div>`;
  return SET.lossU === 'h'
    ? `<div title="${f2(a.l)} bb Verlust in ${a.ln} Entscheidungen"><b>${fmt(Math.round((a.l / a.ln) * 1000) / 10)} bb</b><span>verloren / 100 Entsch.</span></div>`
    : `<div title="${f2(a.l)} bb Verlust in ${a.ln} Entscheidungen"><b>${f2(a.l / a.ln)} bb</b><span>Ø verloren je Entsch.</span></div>`;
}
function streetBox(m) {
  const open = SET.stOpen && SET.stOpen[m];
  return `<details class="stdet" data-m="${m}"${open ? ' open' : ''}><summary>Je Street</summary>${hudTable(m)}</details>`;
}
/* Nachfrage vor dem Löschen eigener Daten */
const sicher = text => confirm(text);
const DESK = matchMedia('(min-width:1000px)');
DESK.addEventListener('change', () => stats());
function stats() {
  const t = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
  const im = icmOn(),
    dm = im ? 'i' : 'd',
    pt = icmPOn(),
    pm = pt ? 't' : 'p',
    ap = sumSb(pm),
    ad = sumSb(dm),
    is = (im && ST.sb && ST.sb.i && ST.sb.i[0]) || {},
    dN = im ? ad.n : ST.dn,
    dS = im ? (ST.is ?? (is.s || 0)) : ST.ds || 0;
  $('#p-stats').className = 'stats hud';
  /* v125: am PC steht die Tabelle „Je Street“ in der Seitenspalte statt über dem Tisch */
  const side = DESK.matches && !LITE();
  $('#p-stats').innerHTML =
    t(pt ? ST.th || 0 : ST.ph, 'Hände') +
    t(signed(Math.round((pt ? ST.tbb || 0 : ST.pbb) * 10) / 10) + ' bb', 'Bilanz') +
    t(ap.n ? pct(ap.p / ap.n) : '–', 'Trefferquote') +
    lossTile(ap) +
    (side ? '' : streetBox(pm));
  $('#p-stbox').innerHTML = side ? streetBox(pm) : '';
  $('#d-stats').className = 'stats hud';
  if (window.__dFreeze) {
  } /* v121: während einer Hand mit „Bewertung am Ende“ bleibt die Zeile auf dem Stand vom Handbeginn */
  else if (LITE()) {
    const M = (ST.sb && ST.sb[dm]) || [],
      a = M.reduce(
        (x, o) => {
          o = o || {};
          x.n += o.n || 0;
          x.p += o.p || 0;
          return x;
        },
        {n: 0, p: 0}
      );
    $('#d-stats').innerHTML =
      t(dN, 'Spots') + t(a.n ? pct(a.p / a.n) : '–', 'Treffer') + t(dS, 'Serie') + (im ? '' : streetBox('d'));
    $('#d-stbox').innerHTML = '';
  } else {
    $('#d-stats').innerHTML =
      t(dN, 'Spots') +
      t(ad.n ? pct(ad.p / ad.n) : '–', 'Trefferquote') +
      t(dS, 'Serie') +
      lossTile(ad) +
      (side || im ? '' : streetBox('d'));
    $('#d-stbox').innerHTML = side ? streetBox(dm) : '';
  }
  if (typeof fzStats === 'function') fzStats();
}
