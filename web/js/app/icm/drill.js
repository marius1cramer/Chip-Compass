/*ICM-UI*/
/* ---------- „Turnier (ICM)“ im Drill (Version 126) und in „Spielen“ (Version 127): vorgerechnete Situationen ICMD, Werte je Hand rechnet icmPass beim Austeilen ---------- */
const ICMP = {ft: 'Final Table', itm: 'Im Geld', bub: 'Bubble', pbub: 'Pre-Bubble', sat: 'Satellite'},
  ICM_KEEP = [];
const ICMS = () => {
  const x = SET.icm || (SET.icm = {on: false});
  if (!Array.isArray(x.ph) || !x.ph.length) x.ph = ['ft', 'itm', 'bub', 'pbub', 'sat'];
  if (!Array.isArray(x.st) || !x.st.length) x.st = ['pre'];
  if (!Array.isArray(x.t) || !x.t.length) x.t = ['rfi', 'open', '3bet', '4bet'];
  if (!Array.isArray(x.hs) || !x.hs.length) x.hs = ['b', 'm', 's'];
  if (!Array.isArray(x.fn) || !x.fn.length) x.fn = ['9', '8', '6', '4', '2'];
  if (!x.v134) {
    x.v134 = 1;
    if (!x.ph.includes('sat')) x.ph.push('sat');
    if (Array.isArray(x.pv) && x.pv.length) x.pv.push('zz');
  }
  if (!x.v140) {
    x.v140 = 1;
    if (!x.ph.includes('pbub')) x.ph.push('pbub');
  }
  for (const k of ['hp', 'vp'])
    x[k] = Array.isArray(x[k]) ? x[k].filter(p => TABLES[9].includes(p)) : []; /* leer = alle */
  const pv = ['zz', ...ICMD.pays.map(p => p.k)];
  x.pv = Array.isArray(x.pv) ? x.pv.filter(k => pv.includes(k)) : [];
  if (!x.pv.length) x.pv = pv;
  return x;
};
/* Turnier gibt es nur am PC: nicht in der Android-App und nicht im schmalen Fenster (Wunsch des Nutzers) */
const ICM_W = matchMedia('(min-width:1000px)'),
  icmPC = () => ICM_W.matches && !window.PTAndroid;
const icmOn = () => icmPC() && !!(SET.icm && SET.icm.on),
  icmPOn = () => icmPC(); /* Drill nach Auswahl; der Tab „ICM“ (bis v132 „Spielen“) spielt am PC immer Turnier */
/* Spieler am Final Table in Gruppen; gezogen wird erst die Phase, dann die Gruppe, dann die Situation, damit keine Phase überwiegt */
const icmFn = d => (d.left > 8 ? '9' : d.left > 6 ? '8' : d.left > 4 ? '6' : d.left > 2 ? '4' : '2');
let icmLast = ''; /* Bei jedem Spot eine andere Auszahlung als beim letzten (Wunsch des Nutzers) */
const icmPk = id => {
  const d = ICMD.sc[id];
  return JSON.stringify((d.pv || ICMD.pays.find(p => p.k === d.pk)).p);
};
/* Situationen nach Phase und (am Final Table) Spielerzahl, passend zur Auswahl; need(n) prüft zusätzlich die Tischgröße */
const icmIds = (I, need) => {
  const by = {},
    eigene = I.pv.every(k => ICMD.pays.some(p => p.k === k && p.eigen)); /* nur eigene Turniere: ohne die mitgelieferten Satellites */
  for (const [id, d] of Object.entries(ICMD.sc)) {
    const gr = d.ph === 'ft' ? icmFn(d) : '';
    if (!I.ph.includes(d.ph) || (gr && !I.fn.includes(gr)) || (d.pk === 'sa' ? eigene : !I.pv.includes(d.pk))) continue;
    if (need && !need(d.st.length)) continue;
    if (I.ng && stNG(d.st.length) !== I.ng) continue; /* nur beim gezielten Training */
    const g = (by[d.ph] = by[d.ph] || {});
    (g[gr] = g[gr] || []).push(id);
  }
  return by;
};
/* Situation ziehen; '' = keine passt */
const icmPick = (need, I = ICMS()) => {
  const rn = a => a[rnd(a.length)],
    by = icmIds(I, need),
    ph = rn(Object.keys(by));
  if (!ph) return '';
  const c = by[ph][rn(Object.keys(by[ph]))],
    o = c.filter(id => icmPk(id) !== icmLast),
    id = rn(o.length ? o : c);
  icmLast = icmPk(id);
  return id;
};
const icmRole = (X, p) => {
  const r = X.d.st.filter(y => y > X.d.st[p]).length / (X.n - 1);
  return r <= 0.25 ? 'b' : r < 0.7 ? 'm' : 's';
};
/* Vielfaches vom Buy-in, wie in der Auszahlungstabelle */
const icmX = v => fmt(v >= 20 ? Math.round(v) : v >= 3 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100) + 'x';
/* am Tisch der Situation zeichnen: Spielerzahl nur für diesen Aufruf umstellen, „Spielen“ läuft mit seiner eigenen weiter */
const atN = (n, f) => {
  const o = N;
  if (o === n) return f();
  setPlayers(n);
  try {
    return f();
  } finally {
    setPlayers(o);
  }
};
function icmLoad(id) {
  let x = ICM_KEEP.find(y => y.id === id);
  if (x) return x;
  const d = ICMD.sc[id],
    n = d.st.length,
    pv = d.pv || ICMD.pays.find(p => p.k === d.pk),
    pay = [];
  for (const [c, v] of pv.p) for (let i = 0; i < c; i++) pay.push(v);
  const tr = icmTree({n, st: d.st, field: d.field, pays: pay}),
    str = {},
    val = {};
  const get = (k, acts) => {
    let s = str[k];
    if (!s) {
      const a = d.s[k].split(',').map(preDec),
        f = new Float32Array(169).fill(1);
      for (const v of a) for (let i = 0; i < 169; i++) f[i] = Math.max(0, f[i] - v[i]);
      s = str[k] = [f, ...a];
      s.acts = acts;
    }
    return s;
  };
  const vier = {}, /* ergänzte kleine 4-Bets, siehe icmZusatzVier */
    iso = {}; /* Raise und All-in gegen ein All-in, siehe icmIso */
  const werte = only => {
    icmPass(
      tr,
      get,
      (k, acts, u, den) => {
        val[k] = {acts, u: u.map(v => (den ? v.map((y, i) => (den[i] > 1e-12 ? y / den[i] : 0)) : Float64Array.from(v)))};
      },
      only
    );
    icmVierWerte(vier, k => val[k], (k, u) => (val[k] = {acts: ['F', 'C'], u}));
    icmIsoWerte(iso, k => val[k].u);
  };
  werte();
  const all = d.st.concat(d.field).sort((a, b) => b - a);
  x = {
    id,
    d,
    n,
    pv,
    pay,
    tr,
    str,
    val,
    werte,
    zus: [] /* ergänzte Aktionen: {key, q, o, k}, siehe icmErweitern */,
    zusR: {},
    vier,
    iso,
    all,
    avg: all.reduce((a, b) => a + b, 0) / all.length,
    rank: p => 1 + all.filter(y => y > d.st[p]).length
  };
  ICM_KEEP.push(x);
  if (ICM_KEEP.length > 4) ICM_KEEP.shift();
  return x;
}
/* Werte der kleinen 4-Bets anhängen (ein Durchgang durch den Baum kennt sie nicht); W = deine Antwort auf das All-in dagegen */
function icmVierWerte(vier, get, set) {
  for (const key in vier) {
    const v = get('T' + key);
    (v.u || v)[3] = vier[key].u;
    set('W' + key, vier[key].w);
  }
}
/* Raise und All-in gegen ein All-in: Call der Lösung plus Unterschied zum Call (icmIso) */
function icmIsoWerte(iso, get) {
  for (const key in iso) {
    const u = get('B' + key);
    for (const z of Object.values(iso[key].w)) u[z.j] = u[1].map((v, i) => v + z.d[i]);
  }
}
/* Situation mit All-in von o und dir dahinter: Raise I und All-in J berechnen */
function icmIsoNeu(X, S, neu) {
  const {tr, str} = X,
    r = icmEigen(X, S.o, S.a),
    [F, C] = X.val[S.key].u,
    c = icmIso(tr, S.o, S.a, S.k, r, S.a.os, str[S.key][1], null),
    gr = icmIsoGr(tr, S.a, S.k),
    w = {};
  for (const q of neu) {
    const z = icmIso(tr, S.o, S.a, S.k, r, gr[q], null, c.u.map((v, i) => Math.max(v, v + F[i] - C[i])));
    w[q] = {z: gr[q], R: z.R, fold: z.fold, d: z.u.map((v, i) => v - c.u[i]), j: S.x.acts.length};
    S.x.acts.push(q);
    str[S.key].push(new Float32Array(169));
    X.zus.push({key: S.key, q, o: S.o, k: S.k, a: S.a.a});
  }
  S.acts = S.x.acts;
  X.iso[S.key.slice(1)] = {C: c.R, fold: c.fold, w};
  X.chips = null;
  X.werte({o: S.o});
}
const icmIstZus = (X, key, q) => X.zus.some(z => z.key === key && z.q === q);
/* Werte je Aktion, nur mit den Aktionen der Lösung */
const icmWerte = (X, S) => X.val[S.key].u.filter((_, j) => !icmIstZus(X, S.key, S.acts[j]));
/* Raise und All-in sollen immer zur Wahl stehen (Wunsch des Nutzers), auch wo die Lösung sie nicht kennt: ergänzen und bewerten */
function icmErweitern(X, S) {
  const {tr, str} = X,
    leer = () => new Float32Array(169);
  if (S.t === 'open' && S.a.jam) {
    const neu = icmFehlt(tr, S);
    if (neu.length) icmIsoNeu(X, S, neu);
    return;
  }
  for (const q of icmFehlt(tr, S)) {
    const u = X.val[S.key].u,
      best = Float64Array.from(u[0], (_, i) => Math.max(...icmWerte(X, S).map(v => v[i])));
    if (S.t === 'rfi') {
      const L = icmZusatzOpen(tr, S.o, icmZusatzAst(tr, S.o, q), best);
      for (const k in L) if (k[0] !== 'A') str[k] = L[k].s;
      S.acts = ['F', ...tr.opens[S.o].acts.map(z => z.a)];
    } else if (q === 'Q') {
      const key = S.key.slice(1),
        i3 = S.x.acts.indexOf('T'),
        v = icmZusatzVier(tr, S.x, S.o, S.k, icmVierGr(S.a, S.x), str['B' + key][i3], null, best);
      X.vier[key] = v;
      str['W' + key] = [v.R.c.map(y => 1 - y), v.R.c];
      S.acts = [...S.acts, 'Q'];
    } else {
      const key = S.key.slice(1),
        r = icmEigen(X, S.o, S.a);
      if (q === 'T') {
        S.x.bauT(icmDreiGr(S.a, S.x));
        const L = icmZusatzDrei(tr, S.a, S.k, S.o, r, best);
        str['T' + key] = L.T;
        str['D' + key] = L.D;
      } else str['J' + key] = icmZusatzJam(S.x, S.k, S.o, r, best);
      S.x.acts.push(q);
      S.acts = S.x.acts;
    }
    str[S.key].push(leer());
    X.zus.push({key: S.key, q, o: S.o, k: S.k, a: S.a && S.a.a});
    X.chips = null;
    X.werte({o: S.o});
    if (q !== 'J' || S.t === 'rfi') {
      /* Range für das Spiel danach: je weniger die Hand gegenüber der besten Aktion verliert, desto öfter */
      const v = X.val[S.key].u[S.acts.indexOf(q)],
        bb = icmBB(tr, S.t === 'open' ? S.k : S.o);
      X.zusR[(S.t === 'rfi' ? S.o : S.key) + q] = Float32Array.from(best, (b, i) => Math.exp(-Math.max(0, b - v[i]) / bb / 0.3));
    }
  }
  if (S.t === 'rfi') S.acts = ['F', ...tr.opens[S.o].acts.map(z => z.a)];
  if (icmIstZus(X, S.key, 'Q') && !S.acts.includes('Q')) S.acts = [...S.acts, 'Q'];
}
/* Range von k mit der Antwort q auf die Eröffnung */
const icmAntwR = (X, key, x, q) => X.zusR['B' + key + q] || X.str['B' + key][x.acts.indexOf(q)];
/* Range des Eröffners o mit der Aktion a */
const icmEigen = (X, o, a) => X.zusR[o + a.a] || X.str['A' + o][1 + X.tr.opens[o].acts.indexOf(a)];
const _pc169 = Array.from({length: 169}, (_, i) => {
  const a = (i / 13) | 0,
    b = i % 13;
  return a === b ? 6 : a < b ? 4 : 12;
});
/* Ab dem Flop: Wert des Endstacks y (0 … tot) für Spieler h gegen v, in bb seines Stacks. Die übrigen Stacks stehen fest,
   xh und xv sind Chips hinter dem effektiven Stack. Der Solver rechnet damit alle Endpunkte in Preisgeld. */
function icmUtil(X, rest, h, v, xh, xv, tot) {
  const m = 128,
    o = [],
    bb = icmBB(X.tr, h);
  for (let i = 0; i <= m; i++) {
    const y = (tot * i) / m,
      s = rest.slice();
    s[h] = xh + y;
    s[v] = xv + tot - y;
    o.push(Math.round((X.tr.V(s)[h] / bb) * 1e5) / 1e5);
  }
  return o;
}
const icmFreq = (v, w) => {
  let s = 0,
    t = 0;
  for (let i = 0; i < 169; i++) {
    const c = _pc169[i] * (w ? w[i] : 1);
    s += c * v[i];
    t += c;
  }
  return t > 0 ? s / t : 0;
};
/* Entscheidungen des Spielers h, gewichtet damit, wie oft sie wirklich vorkommen */
function icmSpots(X, h, types) {
  const out = [],
    {n, tr, str} = X;
  let r0 = 1;
  for (let o = 0; o < n - 1 && o <= h; o++) {
    const O = tr.opens[o],
      A = str['A' + o];
    if (o === h && types.includes('rfi'))
      out.push({t: 'rfi', key: 'A' + o, o, k: -1, w: r0, acts: ['F', ...O.acts.map(x => x.a)]});
    O.acts.forEach((a, ai) => {
      const f = icmFreq(A[ai + 1]);
      if (f < 0.01) return;
      let r = r0 * f;
      for (let k = o + 1; k < n; k++) {
        const key = o + a.a + k,
          B = str['B' + key],
          x = a.k[k];
        if (k === h && types.includes('open')) out.push({t: 'open', key: 'B' + key, o, k, a, x, w: r, acts: x.acts});
        if (!a.jam)
          x.acts.forEach((q, qi) => {
            if (q !== 'T' && q !== 'J') return;
            const fq = icmFreq(B[qi]);
            if (fq < 0.005) return;
            if (o === h && types.includes('3bet'))
              out.push({
                t: '3bet',
                key: q + key,
                o,
                k,
                a,
                x,
                w: r * fq,
                acts: q === 'T' ? ['F', 'C', 'J'] : ['F', 'C']
              });
            if (q === 'T' && k === h && types.includes('4bet')) {
              const f4 = icmFreq(str['T' + key][2], A[ai + 1]);
              if (f4 >= 0.01) out.push({t: '4bet', key: 'D' + key, o, k, a, x, w: r * fq * f4, acts: ['F', 'C']});
            }
          });
        r *= B[0].reduce((s, v, i) => s + v * _pc169[i], 0) / 1326;
      }
    });
    r0 *= icmFreq(A[0]);
  }
  return out;
}
/* Kopf über dem Tisch: Phase, Platz nach Chips, eigener Stack gegen Durchschnitt, Preise */
/* gestartete Spieler: aus der Situation, sonst aus dem Namen der Preisverteilung */
const icmStart = X =>
  X.d.ent || X.pv.ent || +((X.pv.nm.match(/([\d.]+) Spieler/) || [])[1] || '0').replace(/\./g, '') || X.d.left;
/* Farbe nach Abstand zur Bubble, gemessen am ganzen Feld: 0 % rot, 5 % gelb, ab 10 % grün; im Geld ist die Bubble vorbei, also grün */
const icmHeat = (left, paid, start) => (left <= paid ? 1 : Math.min(1, (left - paid) / start / 0.1));
const icmHeatCss = q => `hsl(${Math.round(2 + 133 * q)} ${Math.round(82 - 34 * q)}% ${Math.round(66 - 8 * q)}%)`;
function icmHead(X, h) {
  const d = X.d,
    L = d.left,
    pay = X.pay,
    s = d.st[h],
    rk = X.rank(h),
    safe = L <= pay.length ? pay[L - 1] : 0;
  let nx = L - 1;
  while (nx > 0 && (pay[nx - 1] || 0) <= safe) nx--; /* nächster Platz mit mehr Geld */
  const q = s / X.avg,
    mx = X.all[0],
    cl = q >= 1.25 ? 'up' : q <= 0.75 ? 'dn' : '',
    sat = d.ph === 'sat',
    N0 = icmStart(X),
    weg = L - pay.length,
    q0 = icmHeat(L, pay.length, N0),
    ziel = sat ? 'bis zu den Tickets' : 'bis zum Geld',
    rel = `${fmt(Math.max(0.1, Math.round((weg / N0) * 1000) / 10))} %`,
    sub =
      weg > 0
        ? `noch ${weg} ${ziel} (${rel} der ${fmtN(N0)} Starter) · ${pay.length} ${sat ? 'Tickets' : 'bezahlt'}`
        : `alle im Geld · ${pay.length} von ${fmtN(N0)} bezahlt`;
  const nxt = sat ? `Ticket: ${icmX(pay[0])} Buy-in` : nx > 0 ? `ab Platz ${nx}: ${icmX(pay[nx - 1])}` : '';
  return (
    `<div class="icmh"><div class="icmt"><b>${ICMP[d.ph]}</b><strong class="icmn" style="background:${icmHeatCss(q0)}" title="Farbe: Abstand zur Bubble im Verhältnis zum Feld, rot = direkt davor, grün = ab 10 % des Felds entfernt oder schon im Geld">${L}<small>Spieler übrig</small></strong><span title="${sub}">${sub}</span></div><div class="icmk">` +
    `<div class="big"><span>Dein Platz</span><b>${rk}. <small>von ${L}</small></b></div>` +
    `<div class="${cl}"><span>Dein Stack</span><b>${fmt(s)} bb</b></div>` +
    `<div><span>Durchschnitt</span><b>${fmt(X.avg)} bb</b></div>` +
    (sat
      ? `<div><span>Dein Ticket sicher zu</span><b>${pct(X.tr.V0[h] / pay[0])}</b><i>${nxt}</i></div></div>`
      : `<div><span>Preis sicher</span><b>${safe ? icmX(safe) : '0x'} <small>Buy-in</small></b><i>${nxt}</i></div></div>`) +
    `<div class="icmb" title="Dein Stack im Vergleich: Durchschnitt ${fmt(X.avg)} bb, Chipleader ${fmt(mx)} bb"><em class="${cl}" style="width:${((s / mx) * 100).toFixed(1)}%"></em><u style="left:${((X.avg / mx) * 100).toFixed(1)}%"></u></div>` +
    `<div class="icml"><span>Dein Stack ist ${fmt(q)}-mal der Durchschnitt (Strich)</span><span>Chipleader ${fmt(mx)} bb</span></div></div>`
  );
}
/* Auszahlungstabelle: Plätze und Preis als Vielfaches vom Buy-in; vergeben = schon ausgeschieden, jetzt = Preis, den du sicher hast */
function icmPay(X) {
  const P = X.pv,
    L = X.d.left;
  let a = 1;
  const row = P.p.map(([c, v]) => {
      const z = a + c - 1,
        r = `<div class="${a > L ? 'gone' : L <= z ? 'now' : ''}"><span>${c > 1 ? a + '–' + z : a}</span><b>${icmX(v)}</b></div>`;
      a = z + 1;
      return r;
    }),
    sp = row.length > 12 ? 3 : row.length > 1 ? 2 : 1,
    m = Math.ceil(row.length / sp),
    head = '<div class="ph"><span>Platz</span><b>Preis</b></div>';
  return (
    `<div class="ptt"><b>Auszahlung</b><span>${P.nm} · ${P.sub}</span></div><div class="ptg${sp > 2 ? ' ptg3' : ''}">${[...Array(sp).keys()].map(i => `<div>${head + row.slice(i * m, i * m + m).join('')}</div>`).join('')}</div>` +
    `<p>${L > X.pay.length ? `Noch ${L - X.pay.length} Spieler bis ${X.d.ph === 'sat' ? 'zu den Tickets' : 'zum Geld'}.` : 'Grün hast du schon sicher.'} Preise in Buy-ins (75x = 75 Buy-ins). ${P.src}.</p>`
  );
}
const ICM_NM = {R: 'Raise', L: 'Limp', J: 'All-in', T: '3-Bet', Q: '4-Bet', I: 'Raise', C: 'Call', F: 'Fold'};
function icmMix(sp, i, lab) {
  const p = [
    ['r', 'raise', 'var(--raise)'],
    ['a', 'allin', 'var(--allin)'],
    ['c', 'call', 'var(--call)'],
    ['f', 'fold', 'var(--fold)']
  ]
    .map(([k, l, c]) => [sp[k] ? sp[k][i] : 0, lab[l], c])
    .filter(x => x[0] > 0.001);
  return `<div class="mix">${p.map(x => `<span style="width:${x[0] * 100}%;background:${x[2]}"></span>`).join('')}</div><div class="key">${p.map(x => `<span style="--c:${x[2]}">${x[1]} ${pct(x[0])}</span>`).join('')}</div>`;
}
/* Spot-Auswahl im Drill nach Positionen: Paare [du, Gegner] am Tisch mit n Spielern. what: 'post' oder die gewählten Preflop-Spots.
   Beim Eröffnen gibt es noch keinen Gegner, außer im Small Blind (nur noch der Big Blind). */
function icmPairs(I, n, what) {
  const PS = TABLES[n],
    out = [];
  for (let h = 0; h < n; h++) {
    if (I.hp.length && !I.hp.includes(PS[h])) continue;
    for (let v = 0; v < n; v++) {
      if (v === h || (I.vp.length && !I.vp.includes(PS[v]))) continue;
      const ok =
        what === 'post' ||
        what.some(t =>
          t === 'rfi' ? h < n - 1 && (!I.vp.length || h === n - 2) && v > h : t === '3bet' ? v > h : v < h
        );
      if (ok) out.push([h, v]);
    }
  }
  return out;
}
/* Gibt es mit dieser Auswahl überhaupt passende Spots? */
const icmFits = I => {
  const pre = I.st.includes('pre'),
    post = I.st.some(x => x !== 'pre');
  return (
    Object.keys(icmIds(I, n => (pre && icmPairs(I, n, I.t).length) || (post && icmPairs(I, n, 'post').length))).length >
    0
  );
};
/* Legende zur Lösung: Häufigkeit je Aktion und Anteil gespielter Hände */
const icmKey = (sp, lab, weg) =>
  chartKey(
    [
      ['r', 'raise'],
      ['a', 'allin'],
      ['c', 'call'],
      ['f', 'fold']
    ].map(([k, l]) => [sp[k], lab[l], `var(--${l})`]),
    weg
  );
/* Knappe Hände (Version 153): Die zwei besten Aktionen der Lösung liegen höchstens ICM_KNAPP bb auseinander, es ist fast egal, welche man nimmt.
   Ohne den Hinweis sah das Chart dort wie ein klares Ja oder Nein aus (44 All-in, 66 Fold bei 0,06 bb Unterschied). */
const ICM_KNAPP = 0.05;
function icmKnapp(nd) {
  const o = new Set(),
    kern = nd.opts.filter(z => !z.zus);
  if (kern.length > 1)
    for (let i = 0; i < 169; i++) {
      if (nd.weg && !(nd.weg[i] > 0.001)) continue;
      const e = nd.ev(i),
        [a, b] = kern.map(z => e[z.qi]).sort((x, y) => y - x);
      if (a - b <= ICM_KNAPP) o.add(i);
    }
  return o;
}
const icmKnappTxt = K =>
  K.size ? `<p class="lbl knapptxt">Punkt = fast egal: Die zwei besten Züge liegen höchstens ${dec2(ICM_KNAPP)} bb auseinander.</p>` : '';
/* Chart der Lösung (ohne Überschrift, Wunsch des Nutzers): Lösung für alle Hände, deine ist markiert */
function icmSolHTML(nd, idx, ps, c) {
  const {sp, lab} = nd.sol(),
    K = icmKnapp(nd);
  return (
    `<div class="icmsol"><p class="sub solwo">${ps} · ${nd.kind}</p>` +
    icmKey(sp, lab, nd.weg) +
    `<div class="grid"${bwIcm(nd, c)}>${chartHTML(sp, idx, 'Raise', K)}</div>${icmKnappTxt(K)}${bwHinweis}</div>`
  );
}
/* Range des Gegners zu einer Preflop-Entscheidung; beim Eröffnen gibt es keine */
const icmOppHTML = (X, S, vil) =>
  S.t === 'rfi'
    ? ''
    : oppRangeHTML(
        TABLES[X.n][vil],
        Array.from(icmVillRange(X, S)),
        [],
        `${TABLES[X.n][vil]} (${fmt(X.d.st[vil])} bb, Platz ${X.rank(vil)}) spielt so mit diesen Händen.`,
        icmOppStatt(X, S)
      );
/* Hände, mit denen der Gegner an derselben Stelle stattdessen All-in geht (oder raist, wenn er gerade All-in ist). Ohne sie sieht seine Range
   löchrig aus: K9s raist, KQs fehlt, weil er damit direkt All-in geht. */
function icmOppStatt(X, S) {
  const key = S.t === 'open' ? 'A' + S.o : S.t === '3bet' && S.key[0] !== 'W' ? 'B' + S.key.slice(1) : '',
    s = key && X.str[key];
  if (!s) return null;
  const A = S.t === 'open' ? ['F', ...X.tr.opens[S.o].acts.map(x => x.a)] : S.x.acts,
    allin = S.t === 'open' ? S.a.jam : S.key[0] === 'J',
    w = new Float64Array(169);
  A.forEach((q, j) => {
    if (s[j] && (allin ? q === 'R' || q === 'T' : q === 'J')) for (let i = 0; i < 169; i++) w[i] += s[j][i];
  });
  return {w, allin: !allin, txt: allin ? (S.t === 'open' ? 'raist er nur' : '3-bettet er kleiner') : 'geht er direkt All-in'};
}
/* … und ab dem Flop */
const icmOppPost = (X, v, cs, bd, s) =>
  oppRangeHTML(
    TABLES[X.n][v],
    cs,
    bd,
    `So spielt ${TABLES[X.n][v]} (${fmt(X.d.st[v])} bb, Platz ${X.rank(v)}) an deiner Entscheidung am ${STREETS[s]}: Range nach dem Preflop mit ICM und den bisherigen Aktionen laut Solver.`
  );
/* Eine Entscheidung mit ICM: Lagezeile, Knöpfe und Bewertung, gemeinsam für Drill und den Tab „ICM“. S = {t,key,o,k,a,x,acts}, T = Tisch vor der Entscheidung */
function icmNode(X, S, h, T) {
  icmErweitern(X, S);
  const {n, d, tr, str, val} = X,
    PS = TABLES[n],
    st = d.st,
    {o, a, x, acts} = S,
    vil = S.t === 'rfi' ? -1 : h === o ? S.k : o,
    s = str[S.key],
    V = val[S.key],
    bb = icmBB(tr, h),
    iso = S.t === 'open' && a.jam && X.iso[S.key.slice(1)],
    cap = (p, to) => Math.min(to, st[p] - (p === n - 1 ? 1 : 0));
  const jam3 = S.t === '3bet' && 'JW'.includes(S.key[0]),
    stake = S.t === 'rfi' ? 0 : S.t === 'open' ? (a.jam ? x.eff : a.os) : S.t === '3bet' && !jam3 ? x.tb : x.eff,
    kind =
      S.t === 'rfi'
        ? o === 0
          ? 'Du bist als Erster dran'
          : 'Alle vor dir gefoldet'
        : S.t === 'open'
          ? `Gegen ${a.jam ? 'All-in' : a.a === 'L' ? 'Limp' : 'Raise'} von ${PS[o]}`
          : S.t === '3bet' && !jam3
            ? `Gegen 3-Bet von ${PS[S.k]}`
            : `Gegen All-in von ${PS[vil]}`;
  const pay = S.t === 'rfi' ? 0 : Math.max(0, stake - T.seats[h].bet),
    eff = S.t === 'rfi' ? tr.opens[o].e1 : x.eff,
    beh = S.t === 'rfi' ? n - 1 - h : S.t === 'open' ? n - 1 - S.k : 0,
    allin = /All-in/.test(kind);
  /* Pot, um den es wirklich geht: was der Gegner über den kleineren Stack hinaus setzt, geht zurück */
  const potE = T.pot - (S.t === 'rfi' ? 0 : Math.max(0, T.seats[vil].bet - (allin ? eff : T.seats[vil].bet)));
  const sit =
    `<span class="sc pos">Du: ${PS[h]}</span><span class="sc ${S.t === 'rfi' ? 'open' : 'vs' + (allin ? ' allin' : '')}">${kind}</span>` +
    (beh ? `<span class="sc">noch ${beh} hinter dir</span>` : '') +
    `<span class="sc">eff. <b>${fmt(eff)} bb</b></span>` +
    (pay > 0
      ? `<span class="sc">Call ${fmt(pay)} bb <small>in Chips ${pct(pay / (potE + pay))} Equity nötig</small></span>`
      : '');
  const sz = {
      R: S.t === 'rfi' && (tr.opens[o].acts.find(z => z.a === 'R') || {}).os,
      T: x && x.tb,
      Q: X.vier[S.key.slice(1)] && X.vier[S.key.slice(1)].z,
      I: iso && iso.w.I && iso.w.I.z,
      J: iso ? iso.w.J.z : Math.min(eff, cap(h, 1e9)),
      C: pay
    },
    vsL = S.t === 'open' && a.a === 'L';
  const lab = q => (q === 'C' && vsL ? 'Check' : q === 'T' && vsL ? 'Raise' : q === 'Q' && a.a === 'L' ? '3-Bet' : ICM_NM[q]),
    UI = {
      F: ['fold', 'fold'],
      L: ['call', 'limp'],
      C: ['call', 'call'],
      R: ['raise', 'raise'],
      T: ['raise', 'raise'],
      Q: ['raise', 'raise'],
      I: ['raise', 'raise'],
      J: ['raise allin', 'allin']
    };
  const call = q => (q === 'J' && allin ? 'All-in' : lab(q)),
    opts = acts
      .map((q, qi) => ({
        q,
        qi,
        k: UI[q][0],
        a: UI[q][1],
        label: call(q),
        sub: q === 'F' || q === 'L' || (q === 'C' && vsL) ? undefined : fmt(sz[q]) + ' bb',
        zus: icmIstZus(X, S.key, q)
      }))
      .filter(z => !(z.q === 'F' && vsL))
      .sort((y, z) => 'FLCRTQIJ'.indexOf(y.q) - 'FLCRTQIJ'.indexOf(z.q)),
    kern = opts.filter(z => !z.zus);
  /* Lösung für alle Hände, unabhängig von deiner Wahl */
  const sol = () => {
    /* Anzeige: in sehr selten erreichten Spots ist die Mischung nicht ausgelernt; was dort über 0,35 bb kostet, geht zur besten Aktion */
    const sv = s.map(v => Float32Array.from(v));
    for (let i = 0; i < 169; i++) {
      let bi = kern[0].qi;
      for (const z of kern) if (V.u[z.qi][i] > V.u[bi][i]) bi = z.qi;
      for (let j = 0; j < acts.length; j++)
        if (j !== bi && (V.u[bi][i] - V.u[j][i]) / bb > 0.35) {
          sv[bi][i] += sv[j][i];
          sv[j][i] = 0;
        }
    }
    const sp = {r: ZERO, a: ZERO, c: ZERO, f: sv[0]};
    acts.forEach((z, j) => {
      if (z === 'R' || z === 'T') sp.r = sv[j];
      else if (z === 'J') sp.a = sv[j];
      else if (z === 'C' || z === 'L') sp.c = sv[j];
    });
    const nmL = {
      raise: S.t === 'rfi' || vsL ? 'Raise' : '3-Bet',
      allin: 'All-in',
      call: S.t === 'rfi' ? 'Limp' : vsL ? 'Check' : 'Call',
      fold: 'Fold'
    };
    return {sp, sv, lab: nmL};
  };
  /* EV je Aktion gegenüber Fold: Preisgeld, umgerechnet in Big Blinds deines Stacks */
  const ev = idx => acts.map((_, j) => (V.u[j][idx] - V.u[0][idx]) / bb);
  const judge = (idx, c) => {
    const e = ev(idx),
      f = s.map(v => v[idx]),
      best = Math.max(...kern.map(z => e[z.qi])),
      fx = Math.max(...f),
      raw = Math.max(0, best - e[c.qi]);
    const loss = f[c.qi] >= 0.05 && raw <= 0.1 ? 0 : raw,
      q =
        f[c.qi] >= fx - 1e-6 && raw <= 0.35
          ? 0
          : loss <= LOSSQ[0]
            ? 1
            : loss <= LOSSQ[1]
              ? 2
              : loss <= LOSSQ[2]
                ? 3
                : 4,
      g = q <= 1 ? 'best' : q === 2 ? 'ok' : 'bad';
    const {sp, sv, lab: nmL} = sol();
    const f2 = sign2;
    const against =
        S.t === 'rfi' ? [...Array(n - 1 - h).keys()].map(y => h + 1 + y).sort((y, z) => st[z] - st[y])[0] : vil,
      why = icmWhyPre({
        X,
        S,
        h,
        idx,
        opts,
        e,
        f: sv.map(v => v[idx]),
        ch: c,
        vil: against,
        allin,
        chipReq: pay / (potE + pay)
      });
    const html =
      `<strong>${QN[q]}</strong><p>Lösung mit ICM für ${clsName(idx)}:</p>` +
      icmMix(sp, idx, nmL) +
      `<p class="lbl" style="margin-top:6px"><b>EV-Verlust: ${dec2(loss)} bb</b> mit ICM${loss > 0 ? (d.ph === 'sat' ? ` (${(((loss * bb) / X.pay[0]) * 100).toFixed(1).replace('.', ',')} % von einem Ticket)` : ` (${(loss * bb).toFixed(2).replace('.', ',')} Buy-ins Preisgeld)`) : ''}</p>` +
      `<p class="lbl">EV gegenüber ${vsL ? 'Check' : 'Fold'}: ${opts
        .filter(z => z.qi !== (vsL ? 1 : 0))
        .map(z => `${z.label} ${f2(e[z.qi] - (vsL ? e[1] : 0))} bb`)
        .join(' · ')}</p>` +
      (c.zus
        ? `<p class="lbl">${c.label} ist hier nicht Teil der Lösung. Der EV ist dafür extra gerechnet und eine Näherung.</p>`
        : '') +
      why;
    return {
      q,
      g,
      loss,
      sp,
      html,
      dbg: {f, ev: e, raw, bb},
      close: fx < 0.95,
      fr: {raise: sp.r[idx] + sp.a[idx], call: sp.c[idx], fold: sp.f[idx]}
    };
  };
  /* Anteil je Hand, mit dem du überhaupt an dieser Stelle bist: gegen eine 3-Bet deine Eröffnung, gegen eine 4-Bet deine 3-Bet */
  const weg =
    S.key[0] === 'W'
      ? X.vier[S.key.slice(1)].R.q
      : S.t === '3bet'
      ? icmEigen(X, o, tr.opens[o].acts.find(z => z.a === a.a))
      : S.t === '4bet'
        ? icmAntwR(X, S.key.slice(1), x, 'T')
        : null;
  return {kind, eff, sit, opts, judge, sol, ev, weg};
}
