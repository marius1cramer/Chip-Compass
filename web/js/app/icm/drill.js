/*ICM-UI*/
/* ---------- „Turnier (ICM)“ im Drill (Version 126) und in „Spielen“ (Version 127): vorgerechnete Situationen ICMD, Werte je Hand rechnet icmPass beim Austeilen ---------- */
const ICMP = {ft: 'Final Table', itm: 'Im Geld', bub: 'Bubble', sat: 'Satellite'},
  ICM_KEEP = [];
const ICMS = () => {
  const x = SET.icm || (SET.icm = {on: false});
  if (!Array.isArray(x.ph) || !x.ph.length) x.ph = ['ft', 'itm', 'bub', 'sat'];
  if (!Array.isArray(x.st) || !x.st.length) x.st = ['pre'];
  if (!Array.isArray(x.t) || !x.t.length) x.t = ['rfi', 'open', '3bet', '4bet'];
  if (!Array.isArray(x.hs) || !x.hs.length) x.hs = ['b', 'm', 's'];
  if (!Array.isArray(x.fn) || !x.fn.length) x.fn = ['9', '8', '6', '4', '2'];
  if (!x.v134) {
    x.v134 = 1;
    if (!x.ph.includes('sat')) x.ph.push('sat');
    if (Array.isArray(x.pv) && x.pv.length) x.pv.push('zz');
  }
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
const icmPick = () => {
  const I = ICMS(),
    rn = a => a[rnd(a.length)],
    sc = ICMD.sc,
    ids = Object.keys(sc).filter(id => I.pv.includes(sc[id].pk) || sc[id].ph === 'sat'),
    ph = rn(I.ph),
    gr = ph === 'ft' ? rn(I.fn) : '';
  const c = ids.filter(id => sc[id].ph === ph && (!gr || icmFn(sc[id]) === gr)),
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
  icmPass(tr, get, (k, acts, u, den) => {
    val[k] = {acts, u: u.map(v => (den ? v.map((y, i) => (den[i] > 1e-12 ? y / den[i] : 0)) : Float64Array.from(v)))};
  });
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
    all,
    avg: all.reduce((a, b) => a + b, 0) / all.length,
    rank: p => 1 + all.filter(y => y > d.st[p]).length
  };
  ICM_KEEP.push(x);
  if (ICM_KEEP.length > 4) ICM_KEEP.shift();
  return x;
}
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
    sub = sat
      ? `${pay.length} Tickets, alle gleich viel wert`
      : d.ph === 'bub'
        ? `${pay.length} Plätze bezahlt`
        : 'alle im Geld';
  const nxt = sat
    ? `Ticket: ${icmX(pay[0])} Buy-in, noch ${L - pay.length} ${L - pay.length === 1 ? 'muss' : 'müssen'} raus`
    : d.ph === 'bub'
      ? `noch ${L - pay.length} bis zum Geld`
      : nx > 0
        ? `ab Platz ${nx}: ${icmX(pay[nx - 1])}`
        : '';
  return (
    `<div class="icmh"><div class="icmt"><b>${ICMP[d.ph]}</b><span>noch ${L} Spieler · ${sub}</span></div><div class="icmk">` +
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
const ICM_NM = {R: 'Raise', L: 'Limp', J: 'All-in', T: '3-Bet', C: 'Call', F: 'Fold'};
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
/* Eine Entscheidung mit ICM: Lagezeile, Knöpfe und Bewertung, gemeinsam für Drill und den Tab „ICM“. S = {t,key,o,k,a,x,acts}, T = Tisch vor der Entscheidung */
function icmNode(X, S, h, T) {
  const {n, d, tr, str, val} = X,
    PS = TABLES[n],
    st = d.st,
    {o, a, x, acts} = S,
    vil = S.t === 'rfi' ? -1 : h === o ? S.k : o,
    s = str[S.key],
    V = val[S.key],
    bb = icmBB(tr, h),
    cap = (p, to) => Math.min(to, st[p] - (p === n - 1 ? 1 : 0));
  const jam3 = S.t === '3bet' && S.key[0] === 'J',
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
      J: Math.min(eff, cap(h, 1e9)),
      C: pay
    },
    vsL = S.t === 'open' && a.a === 'L';
  const lab = q => (q === 'C' && vsL ? 'Check' : q === 'T' && vsL ? 'Raise' : ICM_NM[q]),
    UI = {
      F: ['fold', 'fold'],
      L: ['call', 'limp'],
      C: ['call', 'call'],
      R: ['raise', 'raise'],
      T: ['raise', 'raise'],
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
        sub: q === 'F' || q === 'L' || (q === 'C' && vsL) ? undefined : fmt(sz[q]) + ' bb'
      }))
      .filter(z => !(z.q === 'F' && vsL));
  const judge = (idx, c) => {
    /* Bewertung: Verlust in Preisgeld, umgerechnet in Big Blinds deines Stacks */
    const e = acts.map((_, j) => (V.u[j][idx] - V.u[0][idx]) / bb),
      f = s.map(v => v[idx]),
      best = Math.max(...opts.map(z => e[z.qi])),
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
    /* Anzeige: in sehr selten erreichten Spots ist die Mischung nicht ausgelernt; was dort über 0,35 bb kostet, geht zur besten Aktion */
    const sv = s.map(v => Float32Array.from(v));
    for (let i = 0; i < 169; i++) {
      let bi = opts[0].qi;
      for (const z of opts) if (V.u[z.qi][i] > V.u[bi][i]) bi = z.qi;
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
    const f2 = sign2;
    /* Wie teuer ist ein Bustout: nötige Equity für ein All-in um den kleineren Stack */
    const against =
        S.t === 'rfi' ? [...Array(n - 1 - h).keys()].map(y => h + 1 + y).sort((y, z) => st[z] - st[y])[0] : vil,
      bf = icmBF(tr, h, against),
      need = bf > 1e6 || !(bf > 0) ? 1 : bf / (1 + bf);
    let note = `<p>${allin && S.t !== 'rfi' && pay > 0 ? '' : `<b>ICM-Druck:</b> Gegen ${PS[against]} zählt ein verlorenes All-in um ${fmt(Math.min(st[h], st[against]))} bb ${bf > 30 || !(bf > 0) ? 'über 30' : fmt(bf)}-mal so viel wie ein gewonnenes. Du brauchst dafür ${pct(need)} Equity statt 50 %.`}</p>`;
    if (allin && S.t !== 'rfi') {
      const Vw = h === o ? x.AO[h] : x.AK[h],
        Vl = h === o ? x.AK[h] : x.AO[h],
        Vf = V.u[0][idx],
        nd = (Vf - Vl) / (Vw - Vl);
      note = `<p><b>ICM-Druck:</b> Für den Call brauchst du ${pct(nd)} Equity, in Chips wären es ${pct(pay / (potE + pay))}.</p>`;
    }
    const html =
      `<strong>${QN[q]}</strong><p>Lösung mit ICM für ${clsName(idx)}:</p>` +
      icmMix(sp, idx, nmL) +
      `<p class="lbl" style="margin-top:6px"><b>EV-Verlust: ${dec2(loss)} bb</b>${loss > 0 ? (d.ph === 'sat' ? ` (${(((loss * bb) / X.pay[0]) * 100).toFixed(1).replace('.', ',')} % von einem Ticket)` : ` (${(loss * bb).toFixed(2).replace('.', ',')} Buy-ins Preisgeld)`) : ''}</p>` +
      `<p class="lbl">EV gegenüber ${vsL ? 'Check' : 'Fold'}: ${opts
        .filter(z => z.qi !== (vsL ? 1 : 0))
        .map(z => `${z.label} ${f2(e[z.qi] - (vsL ? e[1] : 0))} bb`)
        .join(' · ')}</p>` +
      note;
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
  return {kind, eff, sit, opts, judge};
}
