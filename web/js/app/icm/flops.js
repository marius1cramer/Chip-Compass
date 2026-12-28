/* ---------- Turnier-Flops (Version 151) ----------
   Rechnet im Hintergrund eine feste Zahl Flops für den Drill „Turnier (ICM)“ vor, verteilt über alle Turniere, Phasen, Stacks, Positionen,
   Pot-Arten und Flop-Typen. Jeder Flop ist für alle Hände gelöst: Der Drill gibt dir jedes Mal eine andere, lehrreiche Hand.
   Gespeichert wie die Spot-Bibliothek (Tabelle spot_lib): gen = {m: Angaben zur Auswahl, D: Austeilung}, die Lösung liegt in solve_cache.
   Anhalten und Fortsetzen geht jederzeit, denn die Auswahl richtet sich nach dem, was schon da ist. ICMFV erhöhen, wenn sich die Rechnung ändert. */
const ICMFV = 1,
  ICMF_SETT = 'icmflop|' + ICMFV,
  ICMF_ZIELE = [1000, 2000, 5000];
const ICMF = {list: [], da: false, laeuft: false, ms: [], fehler: ''};
const icmFlopSet = () => {
  const x = SET.icmF || (SET.icmF = {});
  if (typeof x.on !== 'boolean') x.on = true;
  if (!ICMF_ZIELE.includes(x.ziel)) x.ziel = ICMF_ZIELE[0];
  return x;
};
const icmFlopKann = () => !!window.ptNative && !window.PTAndroid && !!SET.solver;
/* Wird gerade vorgerechnet? Dann ruht der Aufbau der Cash-Bibliothek */
const icmFlopLaeuft = () => ICMF.laeuft || FLA.laeuft;

/* ---------- Was ist da und noch gültig? ---------- */
/* Kennzeichen der Lösung einer Situation: Wird sie neu gerechnet oder das Turnier geändert, passen ihre Flops nicht mehr */
const ICMF_FP = new WeakMap();
function icmFlopFp(d) {
  let x = ICMF_FP.get(d);
  if (!x) {
    const s = JSON.stringify([d.st, d.field, (d.pv || ICMD.pays.find(p => p.k === d.pk)).p, d.s]);
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    ICMF_FP.set(d, (x = (h >>> 0).toString(36)));
  }
  return x;
}
const icmFlopGueltig = z => {
  const d = ICMD.sc[z.m.sc];
  return !!d && icmFlopFp(d) === z.m.fp;
};
async function icmFlopLaden() {
  if (ICMF.da) return;
  const o = await libApi('flops', {sett: ICMF_SETT});
  if (!o.ok || ICMF.da) return;
  ICMF.list = o.list;
  ICMF.da = true;
}
/* Flops passend zur Auswahl im Drill */
function icmFlopPassend(I = ICMS()) {
  const ids = new Set(Object.values(icmIds(I)).flatMap(g => Object.values(g).flat()));
  return ICMF.list.filter(
    ({m}) =>
      ids.has(m.sc) &&
      I.hs.includes(m.hr) &&
      (!I.hp.length || I.hp.includes(m.hp)) &&
      (!I.vp.length || I.vp.includes(m.vp))
  ).filter(icmFlopGueltig);
}
/* so viele passende, dass sich nichts schnell wiederholt: dann rechnet der Drill keine Flops mehr nebenher */
const icmFlopGenug = () => ICMF.da && icmFlopPassend().length >= 20;

/* ---------- Auswahl: der nächste Flop füllt, was bisher am meisten fehlt ---------- */
const icmFlopStack = e => (e < 10 ? 'bis 10' : e < 15 ? '10–15' : e < 20 ? '15–20' : e < 30 ? '20–30' : e < 45 ? '30–45' : 'ab 45');
/* gewünschte Anteile je Merkmal; was nicht genannt ist, zählt 1 */
const ICMF_W = {
  tur: {},
  ph: {},
  sb: {'bis 10': 0.7, '10–15': 1.3, '15–20': 1.5, '20–30': 1.5, '30–45': 1.2, 'ab 45': 0.8},
  pot: {raise: 6, limp: 2, '3bet': 2},
  hr: {b: 3, m: 4, s: 3},
  ip: {ja: 6, nein: 4} /* in Position? Dort gibt es zwei Lagen: nach Check und gegen Bet */,
  hp: {BB: 4, BTN: 3, SB: 2, CO: 2},
  vp: {BB: 4, BTN: 3, SB: 2, CO: 2},
  nd: {erster: 3, check: 3, bet: 4},
  hoch: {A: 2, K: 2, Q: 1.5, JT: 2, klein: 2.5},
  farbe: {3: 4.5, 2: 4.5, 1: 1},
  form: {paar: 2, verbunden: 3, trocken: 5}
};
const icmFlopArt = f => {
  const [a, b, c] = f.map(x => x >> 2).sort((x, y) => y - x);
  return {
    hoch: a === 12 ? 'A' : a === 11 ? 'K' : a === 10 ? 'Q' : a >= 8 ? 'JT' : 'klein',
    farbe: String(new Set(f.map(x => x & 3)).size),
    form: a === b || b === c ? 'paar' : a - c <= 4 || (a === 12 && b <= 3) ? 'verbunden' : 'trocken'
  };
};
/* gleiches Board bis auf vertauschte Farben */
const icmFlopMuster = f => {
  const s = [...f].sort((x, y) => (y >> 2) - (x >> 2) || (x & 3) - (y & 3));
  let best = '';
  for (const p of ['0123', '0132', '0213', '0231', '0312', '0321', '1023', '1032', '1203', '1230', '1302', '1320', '2013', '2031', '2103', '2130', '2301', '2310', '3012', '3021', '3102', '3120', '3201', '3210']) {
    const t = s.map(c => String.fromCharCode(97 + (c >> 2)) + p[c & 3]).sort().join('');
    if (!best || t < best) best = t;
  }
  return best;
};
/* Zähler über alle vorhandenen Flops */
function icmFlopZaehlen(list, W = ICMF_W) {
  const Z = {n: list.length, sc: {}, mu: {}};
  for (const k in W) Z[k] = {};
  const plus = (o, v) => (o[v] = (o[v] || 0) + 1);
  for (const {m} of list) {
    for (const k in W) plus(Z[k], m[k]);
    plus(Z.sc, m.sc);
    plus(Z.mu, m.mu);
  }
  return Z;
}
/* Je kleiner, desto mehr fehlt es */
function icmFlopBedarf(Z, m, W = ICMF_W) {
  let s = 0;
  for (const k in W) if (m[k] !== undefined) s += ((Z[k][m[k]] || 0) + 1) / (W[k][m[k]] || icmFlopEigen(k, m[k]));
  return s;
}
/* deine eigenen Turniere zählen dreifach */
const icmFlopEigen = (k, v) => (k === 'tur' && ICMD.pays.some(p => p.k === v && p.eigen) ? 3 : 1);
const icmFlopPause = () =>
  new Promise(r => {
    const c = new MessageChannel(); /* anders als setTimeout auch bei minimiertem Fenster nicht gebremst */
    c.port1.onmessage = () => {
      c.port1.close();
      r();
    };
    c.port2.postMessage(0);
  });
const icmFlopAlles = () => ({
  ph: Object.keys(ICMP),
  fn: ['9', '8', '6', '4', '2'],
  pv: ['zz', ...ICMD.pays.map(p => p.k)],
  hs: ['b', 'm', 's'],
  hp: [],
  vp: []
});
/* wahl: nur aus dieser Auswahl (Knopf „Flops rechnen“), sonst quer durch alle Turniere */
async function icmFlopPlan(list, wahl) {
  const Z = icmFlopZaehlen(list),
    I = wahl || icmFlopAlles(),
    nr = k => (Z[k] && Object.keys(Z[k]).length) || 1;
  const wenig = k => Object.keys(ICMF_W[k]).sort((a, b) => icmFlopBedarf(Z, {[k]: a}) - icmFlopBedarf(Z, {[k]: b}))[0];
  let D = null,
    m = null,
    best = 1e9;
  for (let i = 0; i < 10; i++) {
    await icmFlopPause();
    /* zwei von drei Austeilungen aus Turnier, Phase und Stack-Rang, die am meisten fehlen */
    const J = {...I};
    if (!wahl && i % 3) {
      const alle = Object.values(ICMD.sc).map(d => ({tur: d.pk, ph: d.ph})),
        z = alle.map(x => icmFlopBedarf(Z, x) + Math.random() * 1e-3),
        x = alle[z.indexOf(Math.min(...z))];
      J.ph = [x.ph];
      J.hs = [wenig('hr')];
      if (x.tur !== 'sa') J.pv = [x.tur];
    }
    const g = Math.random;
    Math.random = RANDOM0;
    let d;
    try {
      d = icmDeal(J);
    } finally {
      Math.random = g;
    }
    if (!d) continue;
    const X = icmLoad(d.id),
      PS = TABLES[X.n],
      q = {
        sc: d.id,
        fp: icmFlopFp(X.d),
        ph: X.d.ph,
        tur: X.d.pk,
        eff: Math.round(d.eff * 10) / 10,
        sb: icmFlopStack(d.eff),
        pot: d.pt === '3b' ? '3bet' : d.lp ? 'limp' : 'raise',
        hp: PS[d.h],
        vp: PS[d.v],
        hr: icmRole(X, d.h),
        ip: (X.n === 2 ? d.h === 0 : (d.h + 2) % X.n > (d.v + 2) % X.n) ? 'ja' : 'nein'
      },
      b = icmFlopBedarf(Z, q) + ((Z.sc[d.id] || 0) * 6) / nr('tur');
    if (b < best) [best, D, m] = [b, d, q];
  }
  if (!D) return null;
  /* Flop: kommt am seltensten vor, noch nicht dasselbe Board; Karten der beiden Spieler bleiben, die Boardkarten tauschen den Platz */
  const n = icmLoad(D.id).n,
    weg = [...D.hands[D.h], ...D.hands[D.v]];
  let F = null,
    fb = 1e9;
  for (let i = 0; i < 60; i++) {
    const f = deck()
      .filter(c => !weg.includes(c))
      .slice(0, 3),
      a = {...icmFlopArt(f), mu: icmFlopMuster(f)},
      b = icmFlopBedarf(Z, a) + (Z.mu[a.mu] || 0) * 1e3;
    if (b < fb) [fb, F] = [b, {f, a}];
  }
  F.f.forEach((c, i) => {
    const j = D.d.indexOf(c);
    [D.d[2 * n + i], D.d[j]] = [D.d[j], D.d[2 * n + i]];
  });
  Object.assign(m, F.a, {f: F.f}, wahl && {w: 1});
  /* gerundet und nur, was gebraucht wird: So wird der Spot später genau wieder dieselbe Anfrage */
  const rd = a => a.map(x => Math.round(x * 1000) / 1000);
  D = JSON.parse(JSON.stringify({...D, hands: D.hands.map((z, p) => (p === D.h || p === D.v ? z : null)), hR: rd(D.hR), vR: rd(D.vR)}));
  /* Startwert: davon hängt ab, ob der Gegner vor dir checkt oder setzt */
  let seed = 0,
    nb = 1e9;
  for (let i = 0; i < 6; i++) {
    const s = (RANDOM0() * 2147483647) | 0,
      meta = {};
    if ((await icmDrillPost(null, 0, D, s, true, {alle: true, probe: true, meta})) !== 'prefetch' || !meta.sq) continue;
    const nd = meta.sq.bet[1] > 0 ? 'bet' : meta.sq.checked ? 'check' : 'erster',
      b = icmFlopBedarf(Z, {nd});
    if (b < nb) [nb, seed, m.nd] = [b, s, nd];
  }
  return m.nd ? {D, m, seed} : null;
}

/* ---------- Rechnen ---------- */
/* Hände, an denen man etwas lernt: [Nummer, Gewicht] */
function icmFlopHaende(r, sq, H, agg, dead) {
  const out = [],
    cb = sq.heroIP && agg === 'hero';
  H.forEach((c, i) => {
    if (dead.includes(c.a) || dead.includes(c.b)) return;
    let x = {freq: r.strat.map(z => z[i]), ev: r.evA.map(z => z[i]), expl: r.expl};
    if (r.evGA) x = popRes({...x, pop: true, evG: r.evGA.map(z => z[i]), freqG: x.freq});
    if (x.ev.every(Number.isFinite) && !spotLangweilig(x, sq.opts, 0, sq.pot, cb, true)) out.push([i, c.w]);
  });
  return out;
}
async function icmFlopRechne(P) {
  const meta = {},
    r0 = await icmDrillPost(null, 0, P.D, P.seed, true, {alle: true, meta});
  if (r0 !== 'prefetch' || !meta.job) return 'leer';
  const idp = meta.job.idp.catch(() => 0) /* gleich abfangen: Wird die App beendet, scheitern beide zugleich */,
    r = await meta.job.settle(),
    id = await idp;
  if (!id) throw new Error('nicht gerechnet');
  /* zu ungenau oder keine lehrreiche Hand: nicht behalten */
  if (!r.evA || !(r.expl <= 3) || icmFlopHaende(r, meta.sq, meta.job.hands, P.D.agg, P.D.hands[P.D.v]).length < 10) return 'leer';
  const m = {...P.m, ex: Math.round(r.expl * 100) / 100},
    o = await libApi('add', {
      sett: ICMF_SETT,
      street: 0,
      pt: P.D.pt,
      pos: P.D.h,
      tex: 0,
      seed: P.seed,
      e0: P.m.eff,
      gen: {m, D: P.D},
      job: id
    });
  if (!o.ok) throw new Error('nicht gespeichert');
  ICMF.list.push({id: o.id, uses: 0, m});
  return 'ok';
}
/* w: mit dem Knopf bestellte Flops zählen nicht zu den 1000 quer durch alle Turniere */
const icmFlopStand = () => ICMF.list.filter(z => !z.m.w && icmFlopGueltig(z));
/* auch „Meine Fehler üben“ hat Vorrang, solange sein Vorrat klein ist */
const icmFlopWarten = () => (kzAn() ? KZ.busy && KZ.q.length < 2 : icmOn() ? ICMP_Q.busy && ICMP_Q.q.length < 2 : PREF.busy && PREF.q.length < 2);
/* So viele Flops sind gleichzeitig in Auftrag. Das Programm rechnet sie nacheinander, hat aber immer schon den nächsten da:
   Sonst steht die Grafikkarte still, während der fertige geprüft und gespeichert und der nächste ausgesucht wird */
const ICMF_BAHNEN = 3;
/* Woher eine Bahn ihre Flops nimmt; der Knopf „Flops rechnen“ (flops-rechnen.js) hat eine eigene */
const ICMF_QUELLE = {
  plan: offen => icmFlopPlan(icmFlopStand().concat(offen)),
  rechne: P => icmFlopRechne(P),
  gueltig: P => icmFlopGueltig(P),
  fertig: ms => {
    ICMF.ms = ICMF.ms.concat(ms).slice(-30);
    icmFlopUI();
  }
};
/* Eine Bahn: aussuchen, rechnen lassen, speichern, von vorn. Alle Bahnen teilen sich, was hier außen steht */
function icmFlopBahn(weiter, Q = ICMF_QUELLE) {
  const offen = new Set() /* ausgesucht, aber noch nicht gespeichert */,
    nochmal = [];
  let planen = Promise.resolve(),
    pech = 0,
    leer = 0,
    ende = null,
    zuletzt = performance.now();
  /* nacheinander aussuchen, damit jeder Plan die anderen kennt */
  const naechster = () =>
    (planen = planen.then(async () => {
      if (ende || !weiter(offen.size)) return null;
      const P = nochmal.pop() || (await Q.plan([...offen]));
      if (P) offen.add(P);
      return P || 'leer';
    }));
  const bahn = async () => {
    while (!ende) {
      /* erst der Vorrat für deine gerade gewählten Spots, der hat Vorrang */
      for (let i = 0; i < 30 && icmFlopWarten(); i++) await new Promise(r => setTimeout(r, 1000));
      const P = await naechster();
      if (!P) return;
      if (P === 'leer') {
        if (++pech > 9) throw new Error('kein Spot gefunden');
        continue;
      }
      let r = 'aus';
      try {
        if (weiter(0)) r = await Q.rechne(P);
      } catch (e) {
        /* z. B. abgebrochen, weil du im Drill die Auswahl geändert hast: noch einmal */
        if (++pech > 9 * ICMF_BAHNEN) throw e;
        await new Promise(z => setTimeout(z, 2000));
        if (Q.gueltig(P)) nochmal.push(P);
      } finally {
        offen.delete(P);
      }
      if (r === 'leer' && Q.leer && ++leer > Q.leer) throw new Error('kein Spot gefunden');
      if (r !== 'ok') continue;
      pech = leer = 0;
      Q.fertig(performance.now() - zuletzt);
      zuletzt = performance.now();
    }
  };
  /* scheitert eine Bahn, hören alle auf; der Fehler kommt erst, wenn nichts mehr läuft */
  let laufen = ICMF_BAHNEN;
  return () =>
    bahn()
      .catch(e => (ende = e))
      .then(() => {
        if (!--laufen && ende) throw ende;
      });
}
/* die Suche nach der Grafikkarte abwarten, sonst rechnet der erste Flop gröber */
async function flopKarte() {
  for (let i = 0; i < 60; i++) {
    const x = await (await fetch('/api/info', {cache: 'no-store'})).json();
    if (x.gpu || x.gpuWhy !== 'wird gesucht') break;
    await new Promise(r => setTimeout(r, 1000));
  }
}
async function icmFlopFill() {
  if (ICMF.laeuft || !icmFlopKann() || FLA.liste().length) return;
  const S = icmFlopSet(),
    weiter = offen => ICMF.da && !FLA.liste().length && icmFlopSet().on && icmFlopKann() && icmFlopStand().length + offen < S.ziel;
  ICMF.laeuft = true;
  ICMF.fehler = '';
  try {
    await icmFlopLaden();
    await flopKarte();
    await Promise.all(Array.from({length: ICMF_BAHNEN}, icmFlopBahn(weiter)));
  } catch (e) {
    ICMF.fehler = 'Die Rechnung ist unterbrochen. In einer Minute geht es von selbst weiter.';
  } finally {
    ICMF.laeuft = false;
    icmFlopUI();
  }
}

/* ---------- Drill: fertigen Flop nehmen, Hand dazu ziehen ---------- */
/* 'leer' = nichts Passendes da, der Drill teilt selbst aus */
async function icmFlopDrill(my) {
  if (!icmFlopKann()) return 'leer';
  for (let t = 0; t < 12; t++) {
    try {
      await icmFlopLaden();
    } catch (e) {}
    if (my !== drillId) return;
    const L = icmFlopPassend(),
      u = Math.min(...L.map(z => z.uses)),
      c = L.filter(z => z.uses === u);
    if (!c.length || (u > 0 && L.length < 8)) return 'leer';
    const z = c[rnd(c.length)];
    z.uses++;
    try {
      const o = await libApi('get', {id: z.id}),
        D = o.gen && o.gen.D,
        meta = {};
      if (my !== drillId) return;
      if (!D || (await icmDrillPost(null, 0, D, o.seed, true, {alle: true, meta})) !== 'prefetch' || !meta.job) continue;
      const r = await meta.job.settle(),
        H = meta.job.hands,
        w = icmFlopHaende(r, meta.sq, H, D.agg, D.hands[D.v]);
      if (my !== drillId) return;
      if (!w.length) continue;
      let y = Math.random() * w.reduce((a, b) => a + b[1], 0),
        k = w[w.length - 1][0];
      for (const [i, g] of w)
        if ((y -= g) <= 0) {
          k = i;
          break;
        }
      D.hands[D.h] = [H[k].a, H[k].b];
      flopNeueKarten(D.d, 2 * icmLoad(D.id).n, D.hands[D.h]);
      const e = await icmDrillPost(my, 0, D, o.seed, false, {alle: true});
      if (my !== drillId) return;
      if (e === 'done') return drillNext(my, `${shortHand(D.hands[D.h])} am ${drillMeta.pos}, Flop`);
    } catch (e) {
      icmLogErr(e);
    }
  }
  return 'leer';
}

/* ---------- Anzeige im Fenster „Drill einstellen“ ---------- */
function icmFlopUI() {
  const el = $('#d-icmf');
  if (!el) return;
  el.hidden = !icmFlopKann();
  if (el.hidden) return;
  const S = icmFlopSet(),
    n = icmFlopStand().length,
    fertig = n >= S.ziel,
    ms = ICMF.ms.reduce((a, b) => a + b, 0) / (ICMF.ms.length || 1),
    h = (ms * (S.ziel - n)) / 3600000,
    rest = !ICMF.ms.length ? '' : h < 1 ? `, noch etwa ${Math.max(1, Math.round(h * 60))} Minuten` : `, noch etwa ${fmt(h)} Stunden`;
  $('#d-icmf-n').textContent = `${fmtN(n)} von ${fmtN(S.ziel)} Flops fertig${fertig || !S.on ? '' : rest}`;
  $('#d-icmf-b').style.width = Math.min(100, (100 * n) / S.ziel) + '%';
  $('#d-icmf-t').textContent =
    ICMF.fehler ||
    (fertig
      ? 'Alle Flops sind gerechnet. Der Drill zeigt sie ohne Wartezeit, jedes Mal mit einer anderen Hand.'
      : S.on
        ? FLA.liste().length
          ? 'Wartet, bis die Flops zu deiner Auswahl fertig sind (weiter unten).'
          : 'Rechnet im Hintergrund, solange die App offen ist. Du kannst dabei spielen, dein Spot hat Vorrang. Nach dem Schließen geht es beim nächsten Start weiter.'
        : 'Angehalten. Die fertigen Flops kannst du schon üben.');
  $('#d-icmf-an').hidden = fertig;
  $('#d-icmf-an').textContent = S.on ? 'Anhalten' : 'Weiterrechnen';
  for (const b of document.querySelectorAll('#d-icmf-z .chip')) b.setAttribute('aria-pressed', +b.dataset.z === S.ziel);
}
$('#d-icmf-an').onclick = () => {
  const S = icmFlopSet();
  S.on = !S.on;
  saveSet();
  if (!S.on) fetch('/api/stop', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{"prefetch":true}'}).catch(() => {});
  icmFlopUI();
  icmFlopFill();
};
$('#d-icmf-z').onclick = e => {
  const b = e.target.closest('.chip');
  if (!b) return;
  icmFlopSet().ziel = +b.dataset.z;
  saveSet();
  icmFlopUI();
  icmFlopFill();
};
