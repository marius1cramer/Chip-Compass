/* ---------- Drill ab dem Flop ---------- */
/* Flop-Textur: pro Gruppe genau eine Auswahl, die Gruppen werden kombiniert */
const TEXG = [
  [
    'hi',
    'Höhe',
    [
      ['any', 'Egal'],
      ['a', 'Ass-hoch'],
      ['k', 'K/Q/J-hoch'],
      ['low', 'Niedrig'],
      ['bway', 'Broadway-lastig']
    ]
  ],
  [
    'suit',
    'Farben',
    [
      ['any', 'Egal'],
      ['rain', 'Regenbogen'],
      ['two', 'Zwei einer Farbe'],
      ['mono', 'Monoton']
    ]
  ],
  [
    'struct',
    'Struktur',
    [
      ['any', 'Egal'],
      ['pair', 'Gepaart'],
      ['conn', 'Verbunden'],
      ['dry', 'Unverbunden']
    ]
  ]
];
function texSel() {
  const o = {};
  for (const [g] of TEXG) {
    const b = document.querySelector(`#d-tex [data-g="${g}"] [aria-pressed="true"]`);
    o[g] = b ? b.dataset.k : 'any';
  }
  return o;
}
function texOK(sel, f) {
  const r = f.map(c => c >> 2).sort((x, y) => y - x),
    su = new Set(f.map(c => c & 3)).size,
    [a, b, c] = r;
  const paired = a === b || b === c,
    trips = a === c,
    conn = !paired && (a - c <= 4 || (a === 12 && b <= 3));
  const hi =
    sel.hi === 'any' ||
    (sel.hi === 'a' ? a === 12 : sel.hi === 'k' ? a >= 9 && a <= 11 : sel.hi === 'low' ? a <= 8 : b >= 8);
  const suit = sel.suit === 'any' || su === (sel.suit === 'rain' ? 3 : sel.suit === 'two' ? 2 : 1);
  const st =
    sel.struct === 'any' ||
    (sel.struct === 'pair' ? paired && !trips : sel.struct === 'conn' ? conn : !paired && !conn);
  return hi && suit && st;
}
function genFlop(sel, used) {
  for (let t = 0; t < 40000; t++) {
    const f = [rnd(52), rnd(52), rnd(52)];
    if (f[0] === f[1] || f[0] === f[2] || f[1] === f[2] || used[f[0]] || used[f[1]] || used[f[2]]) continue;
    if (texOK(sel, f)) return f;
  }
  return null;
}
function pickCombo(range, used) {
  const cs = combosOf(range, used);
  let tot = 0;
  for (const c of cs) tot += c.w;
  if (tot <= 0) return null;
  let x = Math.random() * tot;
  for (const c of cs) {
    x -= c.w;
    if (x <= 0) return [c.a, c.b];
  }
  return [cs[cs.length - 1].a, cs[cs.length - 1].b];
}
/* fester Zufall je Spot: derselbe Startwert ergibt denselben Spot (für die Vorausrechnung) */
function seededRandom(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/* Wer gegen wen: du h, Gegner v, Eröffner o. Zieht nur Zufallszahlen und rechnet nichts; die Reihenfolge der Ziehungen muss für pf ohne vf
   gleich bleiben, sonst passen die Spots der Bibliothek nicht mehr zu ihren Lösungen */
function potPair(pt, pf) {
  let h, v;
  if (pt === 'srp') {
    /* einfach geraister Pot: du eröffnest und einer callt, oder du verteidigst den Big Blind */
    if ((pf === N - 1 || (pf < 0 && Math.random() < 0.4)) && N > 2) {
      v = rnd(N - 2);
      return {h: N - 1, v, o: v};
    }
    h = pf >= 0 && pf < N - 1 ? pf : rnd(N - 1);
    v = h < N - 3 && Math.random() < 0.3 ? N - 3 : N - 1;
    return {h, v, o: h};
  }
  /* 3-Bet- und 4-Bet-Pots: entweder hast du eröffnet (A) oder der Gegner (B) */
  const A = pf === N - 1 ? false : pf === 0 ? true : Math.random() < 0.5;
  if (A) {
    h = pf >= 0 ? pf : rnd(N - 1);
    v = h + 1 + rnd(N - 1 - h);
  } else {
    h = pf >= 0 ? pf : 1 + rnd(N - 1);
    v = rnd(h);
  }
  return {h, v, o: A ? h : v};
}
/* Paar mit gewähltem Gegner vf: wer zuerst dran ist, hat eröffnet. Ohne eigene Position alle anderen gleich oft */
function potPairVs(pf, vf) {
  const h = pf >= 0 ? pf : (vf + 1 + rnd(N - 1)) % N;
  return {h, v: vf, o: Math.min(h, vf)};
}
/* Bei kurzen Stacks callt z. B. der Small Blind gegen CO und BTN gar nicht: für so eine gewählte Paarung den Stack anheben, bis es Calls gibt */
function srpStack(e0, pf, vf) {
  if (pf < 0 || vf < 0) return e0;
  const o = Math.min(pf, vf),
    c = Math.max(pf, vf);
  return [e0, 25, 30, 40, 50].find(e => e >= e0 && at(e, () => baseOpen(c, o)).c.some(x => x > 0)) ?? e0;
}
/* Pot zu zweit am Flop: wer mit welcher Range und Größe dort ankommt. pt: srp, 3b, 4b; pf, vf: gewählte Positionen (-1 = egal) */
function potSpot(pt, e, pf, vf = -1) {
  const pair = vf >= 0 ? potPairVs(pf, vf) : potPair(pt, pf),
    h = pair.h;
  let v = pair.v,
    agg,
    hR,
    vR,
    put,
    line,
    seq;
  if (pt === 'srp') {
    const op = pair.o;
    if (op === v) {
      agg = 'vill';
      hR = at(e, () => baseOpen(h, v)).c;
      vR = at(e, () => baseRfi(v)).r;
    } else {
      agg = 'hero';
      hR = at(e, () => baseRfi(h)).r;
      vR = at(e, () => baseOpen(v, h)).c;
      if (vf < 0 && !vR.some(x => x > 0)) {
        v = N - 1;
        vR = at(e, () => baseOpen(v, h)).c;
      }
    }
    put = at(e, () => openSize(op));
    line = `${POS[op]} raist auf ${fmt(put)} bb, ${POS[op === h ? v : h]} callt.`;
    seq = [
      {p: op, to: put, text: `${POS[op]} raist auf ${fmt(put)} bb.`},
      {p: op === h ? v : h, to: put, text: `${POS[op === h ? v : h]} callt.`}
    ];
  } else {
    const A = pair.o === h;
    const o = A ? h : v,
      t3 = A ? v : h,
      os = o === N - 2 ? 3 : 2.5,
      tb = Math.min(e, t3 >= N - 2 ? 10 : 7.5),
      fb = Math.min(e, tb >= 10 ? 23 : 18);
    const oS = at(e, () => vsOpenSpot(t3, o)),
      tS = at(e, () => vs3betSpot(o, t3)),
      v4c = at(e, () => {
        const x = vs4Spot(t3, o);
        return x.callEq ? x.r : x.c;
      }),
      x4 = r => r.map((w, i) => w * v4c[i]);
    if (pt === '3b') {
      put = tb;
      agg = A ? 'vill' : 'hero';
      hR = A ? tS.c : oS.r;
      vR = A ? oS.r : tS.c;
      line = `${POS[o]} raist auf ${fmt(os)} bb, ${POS[t3]} 3-bettet auf ${fmt(tb)} bb, ${POS[o]} callt.`;
      seq = [
        {p: o, to: os, text: `${POS[o]} raist auf ${fmt(os)} bb.`},
        {p: t3, to: tb, text: `${POS[t3]} 3-bettet auf ${fmt(tb)} bb.`},
        {p: o, to: tb, text: `${POS[o]} callt.`}
      ];
    } else {
      put = fb;
      agg = A ? 'hero' : 'vill';
      hR = A ? tS.r : x4(oS.r);
      vR = A ? x4(oS.r) : tS.r;
      line = `${POS[o]} raist auf ${fmt(os)} bb, ${POS[t3]} 3-bettet auf ${fmt(tb)} bb, ${POS[o]} 4-bettet auf ${fmt(fb)} bb, ${POS[t3]} callt.`;
      seq = [
        {p: o, to: os, text: `${POS[o]} raist auf ${fmt(os)} bb.`},
        {p: t3, to: tb, text: `${POS[t3]} 3-bettet auf ${fmt(tb)} bb.`},
        {p: o, to: fb, text: `${POS[o]} 4-bettet auf ${fmt(fb)} bb.`},
        {p: t3, to: fb, text: `${POS[t3]} callt.`}
      ];
    }
  }
  return {h, v, agg, hR, vR, put, line, seq};
}
/* „CO raist …“ wird zu „Du raist …“, wenn CO du bist */
const toYou = (text, pos) =>
  text
    .replace(pos + ' ', 'Du ')
    .replace('Du callt', 'Du callst')
    .replace('Du 3-bettet', 'Du 3-bettest')
    .replace('Du 4-bettet', 'Du 4-bettest');
/* postflop() unsichtbar laufen lassen (Vorausrechnung): keine Ausgabe, keine Bewertung */
const dryCtx = () => {
  const nop = () => {};
  return {
    dry: true,
    acts: document.createElement('div'),
    fb: document.createElement('div'),
    alive: () => true,
    draw: nop,
    say: nop,
    plog: nop,
    record: nop
  };
};
/* postflop() im Drill-Bereich: Verlauf mitschreiben, Text zur Lage. Gezeigt wird nur die gewählte Street (und frühere); hist: schon gesagte Zeilen, skip davon ohne Anzeige */
const STREETS = ['Flop', 'Turn', 'River'];
const liveCtx = (my, street, hist, skip) => ({
  acts: Dv.acts,
  fb: Dv.fb,
  alive: () => my === drillId,
  plog: t => {
    hist.push(t);
    histNote('d', t);
  },
  say: t => {
    Dv.info.textContent = t.startsWith(STREETS[street])
      ? [...hist.slice(skip).filter(x => !x.startsWith(STREETS[street])), t].join(' ')
      : t;
  }
});
/* opt.linie: Züge vor der Entscheidung vorgeben, opt.meta bekommt Austeilung (D) und Züge (linie) eines Probelaufs (konzept-drill.js)
   opt.fest: gespeicherter Flop mit allen Karten (flops-rechnen.js), opt.alle: Lösung für alle Hände */
async function drillPost(my, street, e0, opt) {
  opt = opt || {};
  const dry = !!opt.dry;
  const seedOn = tr => {
      if (opt.seed != null) Math.random = seededRandom((opt.seed + tr * 7919) >>> 0);
    },
    seedOff = () => {
      Math.random = RANDOM0;
    };
  const X = opt.fest,
    full = SET.L.d.full,
    env = dry ? null : drillEnv(my);
  /* opt.filters: feste Erzeugungs-Filter (Spot-Bibliothek), sonst die aktuelle Auswahl */
  const F = opt.filters,
    sel = F ? F.sel : texSel(),
    pf = F ? F.pf : +$('#d-pos').value,
    vf = F ? (F.vf ?? -1) : drillVf();
  const pots = F ? F.pots : [...document.querySelectorAll('#d-pot [aria-pressed="true"]')].map(b => b.dataset.s);
  if (!dry) {
    Dv.fb.className = 'fb';
    Dv.fb.innerHTML = '';
    Dv.chart.innerHTML = '';
  }
  for (let tr = 0; tr < (X ? 1 : 60); tr++) {
    seedOn(tr);
    if (!dry) histReset('d');
    const pt = X ? X.pt : pots[rnd(pots.length)] || 'srp',
      e = X ? X.e : pt === 'srp' ? srpStack(e0, pf, vf) : Math.max(40, e0);
    if (pt === 'mw') {
      if (!window.ptNative || !SET.solver) {
        seedOff();
        if (pots.length === 1) break;
        continue;
      }
      const r3 = await drill3(my, street, e0, opt, seedOff);
      seedOff();
      if (dry) {
        if (r3 === 'prefetch') return 'prefetch';
        if (r3 === 'full') return 'none';
        continue;
      }
      if (my !== drillId || r3 === 'abort' || r3 === 'end') return;
      if (r3 && r3.r === 'done') return drillNext(my, r3.label);
      continue;
    }
    const {h, v, agg, hR, vR, put, line, seq} = potSpot(pt, e, X ? X.h : pf, X ? X.v : vf);
    const used = new Uint8Array(52),
      flop = X ? X.b.slice(0, 3) : genFlop(sel, used);
    if (!flop) continue;
    flop.forEach(c => (used[c] = 1));
    if (opt.meta) {
      opt.meta.pt = pt;
      opt.meta.h = h;
      opt.meta.flop = flop;
    }
    const hh = X ? X.hh : pickCombo(hR, used);
    if (!hh) continue;
    used[hh[0]] = used[hh[1]] = 1;
    if (!dry) {
      drillMeta = {hand: shortHand(hh), pos: POS[h], post: true};
      drillG = null;
    }
    const vh = X ? X.vh : pickCombo(vR, used);
    if (!vh) continue;
    used[vh[0]] = used[vh[1]] = 1;
    const d = [],
      hands = [];
    hands[h] = hh;
    hands[v] = vh;
    flop.forEach((c, i) => (d[2 * N + i] = c));
    for (let i = 3; i < 5;) {
      const c = X ? X.b[i] : rnd(52);
      if (X || !used[c]) {
        used[c] = 1;
        d[2 * N + i] = c;
        i++;
      }
    }
    if (opt.meta) Object.assign(opt.meta, {linie: [], D: {pt, h, v, e, b: [0, 1, 2, 3, 4].map(i => d[2 * N + i]), hh, vh}});
    const stk = POS.map(() => e),
      T = newTable(h, stk),
      inv = blindInv();
    inv[h] = inv[v] = put;
    T.seats.forEach((st, p) => {
      st.bet = 0;
      if (p !== h && p !== v) st.folded = true;
      else st.stack = e - put;
    });
    T.pot = inv.reduce((a, b) => a + b, 0);
    T.seats[h].cards = hh;
    T.seats[v].cards = 'back';
    if (!dry)
      drillSteps(
        h,
        v,
        stk,
        hh,
        seq.map(x => (x.p === h ? {...x, text: toYou(x.text, POS[h])} : x)),
        true
      );
    const base = {T, d, hi: h, v, hands, inv, hR, vR, agg, eff: e, stk, pt, drill: {street, full}, onDecision: seedOff, altMenue: opt.altMenue, probe: opt.probe, linie: opt.linie, alle: opt.alle};
    /* Bibliothek mit gewähltem Gegner: der Gegner ist dort nur aus dem Startwert geschätzt, am Spot selbst prüfen */
    if (opt.libVf >= 0) base.passt = () => v === opt.libVf;
    if (X) seedOn(0); /* derselbe Zufall ab dem Flop, egal was davor gezogen wurde */
    const r = dry
      ? await postflop({...base, ...dryCtx(), meta: opt.meta, finish: async () => 'abort'}).finally(seedOff)
      : await postflop({
          ...base,
          ...liveCtx(my, street, [line], 1),
          onPresent: () => setTimeout(prefetchFill, 100),
          finish: async (net, msg, reveal) => {
            if (reveal) T.seats[reveal.p].cards = reveal.h;
            renderTable(Dv.table, T);
            countHand(POS[h], clsName(cls(hh)), stk[h], net, 'd', {sf: 1, sd: reveal ? 1 : 0});
            Dv.info.textContent = `${msg} Ergebnis: ${signed(net)} bb.`;
            return env.end();
          },
          draw: () => renderTable(Dv.table, T),
          onRange: (cs, bd, st) => {
            if (my === drillId) Dv.chart.innerHTML = oppPostHTML(v, cs, bd, st);
          },
          record: (g, title, html) => {
            /* Bibliotheks-Spot: Bewertung der ersten Entscheidung melden; dreimal hintereinander sehr gut = Spot wird ersetzt */
            if (opt.libId && !opt.libSent) {
              opt.libSent = true;
              libApi('grade', {id: opt.libId, good: g === 'best'})
                .then(() => libCount())
                .catch(() => {});
            }
            drillRecord(g, title, html);
          }
        });
    seedOff();
    if (dry) {
      if (r === 'prefetch') return 'prefetch';
      continue;
    }
    if (my !== drillId) return;
    if (X && (r === 'skip' || r === 'abort')) return r;
    if (r === 'andere') return newDrill();
    if (r !== 'done' && r !== 'abort' && r !== 'skip') return;
    /* Bibliotheks-Spot ohne echten Fehler: aus der Bibliothek nehmen und den nächsten holen */
    if (r === 'skip' && opt.libId) {
      libApi('grade', {id: opt.libId, drop: true})
        .then(() => libCount())
        .catch(() => {});
      return newDrill();
    }
    if (r === 'done') {
      renderTable(Dv.table, T);
      return drillNext(my, `${shortHand(hh)} am ${POS[h]}, ${STREETS[street]}`);
    }
  }
  seedOff();
  if (dry) return 'none';
  Dv.info.textContent =
    'Für diese Auswahl habe ich keinen passenden Spot gefunden. Wähle eine andere Textur, Pot-Art oder Position.';
  Dv.acts.innerHTML = '';
  Dv.table.innerHTML = '';
}
