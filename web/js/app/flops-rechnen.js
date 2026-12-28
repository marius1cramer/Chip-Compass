/* ---------- Knopf „Flops rechnen“ (Version 164) ----------
   Rechnet auf Bestellung Flops zur gerade gewählten Auswahl und speichert sie, für Chip-EV und Turnier. Jeder Flop ist für alle Hände gelöst,
   der Drill gibt dir dazu jedes Mal eine andere Hand. Turn und River werden nicht gespeichert, die rechnet der Solver beim Spielen.
   Eine Bestellung (SET.flopA) merkt sich die Auswahl von damals und läuft nach einem Neustart weiter; mehrere kommen nacheinander dran.
   Turnier-Flops liegen bei den anderen (icm/flops.js, m.w = bestellt). Chip-EV: Tabelle spot_lib, gen = {m: Angaben zur Auswahl, D: Austeilung}.
   FLV erhöhen, wenn sich die Rechnung ändert. */
const FLV = 1,
  FL_SETT = ['cashflop', FLV, LIBV, RAISEMENU].join('|'),
  FL_ZAHL = [50, 100, 250, 500];
const FLA = {
  laeuft: false,
  da: false,
  list: [] /* gespeicherte Flops für Chip-EV: {id, uses, m} */,
  ms: [],
  meldung: '',
  liste: () => (Array.isArray(SET.flopA) ? SET.flopA : (SET.flopA = []))
};
async function flopLaden() {
  if (FLA.da) return;
  const o = await libApi('flops', {sett: FL_SETT});
  if (!o.ok || FLA.da) return;
  FLA.list = o.list;
  FLA.da = true;
}

/* ---------- Auswahl ---------- */
/* Die jetzige Auswahl für Chip-EV. Zu dritt geht es nicht: Diese Lösungen kann das Programm nicht speichern */
function flopWahl() {
  const L = SET.L.d;
  return {
    n: N,
    pots: [...document.querySelectorAll('#d-pot [aria-pressed="true"]')].map(b => b.dataset.s).filter(x => x !== 'mw'),
    pf: +$('#d-pos').value,
    vf: drillVf(),
    sel: texSel(),
    L: {rand: L.rand, stack: L.stack, hs: L.hs.slice()},
    pop: !!L.pop,
    q: SET.solverQ || 'normal',
    t: SET.solverT || 1
  };
}
const flopTisch = (C, pt, e0) => (pt === 'srp' ? srpStack(e0, C.pf, C.vf) : Math.max(40, e0));
/* gespeicherte Flops, die zur Auswahl passen und mindestens so genau gerechnet sind wie gerade eingestellt */
function flopPassend(C = flopWahl()) {
  const e0 = postStack(C.L),
    R = postRanges(C.L),
    soll = C.L.rand ? null : atN(C.n, () => Object.fromEntries(C.pots.map(p => [p, flopTisch(C, p, e0)])));
  return FLA.list.filter(
    ({m}) =>
      m.n === C.n &&
      C.pots.includes(m.pt) &&
      (C.pf < 0 || m.h === C.pf) &&
      (C.vf < 0 || m.v === C.vf) &&
      (soll ? m.e === soll[m.pt] : R.some(([a, b]) => m.e0 >= a && m.e0 <= b)) &&
      m.pop === C.pop &&
      (m.q === 'hoch' || C.q !== 'hoch') &&
      m.t >= C.t &&
      texOK(C.sel, m.f)
  );
}
/* genug, dass sich nichts schnell wiederholt: dann rechnet der Drill keine Flops mehr nebenher */
const flopGenug = () => FLA.da && !icmOn() && flopPassend().length >= 20;
const icmWahl = () => {
  const {ph, fn, pv, hs, hp, vp, ng} = ICMS();
  return JSON.parse(JSON.stringify({ph, fn, pv, hs, hp, vp, ng}));
};
/* Auswahl in Worten, für die Liste der Bestellungen */
function flopText() {
  if (icmOn()) {
    const streets = [...document.querySelectorAll('#d-icmsel [data-ik=st] [aria-pressed="true"]')].map(b => b.textContent).join(', '),
      t = $('#d-sel-sum').textContent.replace(/^Spots: /, '').split(' · ').filter(x => x !== streets && x !== 'alle Turnier-Spots');
    return ['Turnier', ...(t.length ? t : ['alle Lagen'])].join(' · ');
  }
  const C = flopWahl(),
    an = [...document.querySelectorAll('#d-pot [aria-pressed="true"]')].filter(b => b.dataset.s !== 'mw').map(b => b.textContent.trim()),
    tex = TEXG.flatMap(([g, , o]) => o.filter(([k]) => k !== 'any' && k === C.sel[g]).map(x => x[1]));
  return [
    an.join(', '),
    C.pf >= 0 ? 'du ' + POS[C.pf] : 'alle Positionen',
    C.vf >= 0 ? 'gegen ' + POS[C.vf] : '',
    C.L.rand ? C.L.hs.map(k => `${HSV[k][1]}–${HSV[k][2]}`).join(', ') + ' bb' : postStack(C.L) + ' bb',
    C.n + ' Spieler',
    ...tex,
    C.pop ? 'mit Population-Exploits' : ''
  ]
    .filter(Boolean)
    .join(' · ');
}

/* ---------- Nächster Flop für Chip-EV: füllt, was in der Auswahl am meisten fehlt ---------- */
const FL_W = {pt: {}, hp: {}, vp: {}, sb: {}, nd: ICMF_W.nd, hoch: ICMF_W.hoch, farbe: ICMF_W.farbe, form: ICMF_W.form},
  flopKennung = m => [m.pt, m.h, m.v, m.e, m.mu].join('|');
/* bis zu deiner Entscheidung durchspielen: probe = nur nachsehen, sonst die Rechnung starten. Der Teil bis dahin läuft ohne Warten, darum atN */
const flopSpiel = (P, x) =>
  atN(P.m.n, () => drillPost(null, 0, P.D.e, {fest: P.D, seed: P.seed, dry: true, alle: {q: P.m.q, t: P.m.t, pop: P.m.pop}, ...x}));
async function flopPlan(C, list, weg) {
  const Z = icmFlopZaehlen(list, FL_W),
    da = new Set([...list.map(z => flopKennung(z.m)), ...weg]);
  let best = null,
    bb = 1e9;
  for (let i = 0; i < 40; i++) {
    if (i % 10 === 0) await icmFlopPause();
    const g = Math.random;
    Math.random = RANDOM0;
    try {
      atN(C.n, () => {
        const pt = C.pots[rnd(C.pots.length)],
          e0 = postStack(C.L),
          e = flopTisch(C, pt, e0),
          s = potSpot(pt, e, C.pf, C.vf),
          f = genFlop(C.sel, new Uint8Array(52));
        if (!f) return;
        const m = {n: C.n, pt, h: s.h, v: s.v, e, e0, hp: POS[s.h], vp: POS[s.v], sb: icmFlopStack(e), f, mu: icmFlopMuster(f), ...icmFlopArt(f), pop: C.pop, q: C.q, t: C.t},
          b = icmFlopBedarf(Z, m, FL_W);
        if (b >= bb || da.has(flopKennung(m))) return;
        const used = new Uint8Array(52);
        f.forEach(c => (used[c] = 1));
        const hh = pickCombo(s.hR, used);
        if (!hh) return;
        used[hh[0]] = used[hh[1]] = 1;
        const vh = pickCombo(s.vR, used);
        if (!vh) return;
        [...hh, ...vh].forEach(c => (used[c] = 1));
        const rest = Array.from({length: 52}, (_, c) => c).filter(c => !used[c]);
        [bb, best] = [b, {m, D: {pt, h: s.h, v: s.v, e, b: [...f, rest[0], rest[1]], hh, vh}}];
      });
    } finally {
      Math.random = g;
    }
  }
  if (!best) return null;
  /* Startwert: davon hängt ab, ob der Gegner vor dir checkt oder setzt */
  let nb = 1e9;
  for (let i = 0; i < 6; i++) {
    const seed = (RANDOM0() * 2147483647) | 0,
      meta = {};
    if ((await flopSpiel({...best, seed}, {probe: true, meta})) !== 'prefetch' || !meta.sq) continue;
    const nd = meta.sq.bet[1] > 0 ? 'bet' : meta.sq.checked ? 'check' : 'erster',
      b = icmFlopBedarf(Z, {nd}, FL_W);
    if (b < nb) [nb, best.seed, best.m.nd] = [b, seed, nd];
  }
  return best.m.nd ? best : null;
}
/* wer mit welchem Vorteil am Flop ist, braucht die Auswahl lehrreicher Hände */
const flopAgg = D => potSpot(D.pt, D.e, D.h, D.v).agg;
async function flopRechne(P, weg) {
  const meta = {};
  if ((await flopSpiel(P, {meta})) !== 'prefetch' || !meta.job) return 'leer';
  const idp = meta.job.idp.catch(() => 0),
    r = await meta.job.settle(),
    id = await idp,
    {D, m} = P;
  if (!id) throw new Error('nicht gerechnet');
  /* zu ungenau oder keine lehrreiche Hand: nicht behalten */
  if (!r.evA || !(r.expl <= 5) || icmFlopHaende(r, meta.sq, meta.job.hands, atN(m.n, () => flopAgg(D)), D.vh).length < 10) {
    weg.add(flopKennung(m));
    return 'leer';
  }
  m.ex = Math.round(r.expl * 100) / 100;
  const o = await libApi('add', {sett: FL_SETT, street: 0, pt: m.pt, pos: m.h, tex: texBits(m.f), seed: P.seed, e0: m.e0, gen: {m, D}, job: id});
  if (!o.ok) throw new Error('nicht gespeichert');
  FLA.list.push({id: o.id, uses: 0, m});
  return 'ok';
}

/* ---------- Bestellungen abarbeiten ---------- */
const flopStopp = () =>
  fetch('/api/stop', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{"prefetch":true}'}).catch(() => {});
async function flopAuftrag(A) {
  const weg = new Set(),
    offen = n => FLA.liste()[0] === A && icmFlopKann() && A.da + n < A.n;
  FLA.ms = [];
  await Promise.all(
    Array.from(
      {length: ICMF_BAHNEN},
      icmFlopBahn(offen, {
        plan: x => (A.icm ? icmFlopPlan(icmFlopPassend(A.icm).concat(x), A.icm) : flopPlan(A.cash, flopPassend(A.cash).concat(x), weg)),
        rechne: P => (A.icm ? icmFlopRechne(P) : flopRechne(P, weg)),
        gueltig: P => !A.icm || icmFlopGueltig(P),
        leer: 40,
        fertig: ms => {
          FLA.ms = FLA.ms.concat(ms).slice(-30);
          A.da++;
          saveSet();
          flopUI();
        }
      })
    )
  );
}
async function flopFill() {
  if (FLA.laeuft || !icmFlopKann() || !FLA.liste().length) return;
  FLA.laeuft = true;
  flopUI();
  try {
    await Promise.all([flopLaden(), icmFlopLaden()]);
    if (!FLA.da || !ICMF.da) throw new Error('Datenbank');
    await flopKarte();
    for (let A; (A = FLA.liste()[0]) && icmFlopKann(); ) {
      let zu = '';
      try {
        await flopAuftrag(A);
      } catch (e) {
        if (e.message !== 'kein Spot gefunden') throw e;
        zu = `Zu dieser Auswahl finde ich keine weiteren Flops: ${A.da} von ${A.n} sind gerechnet und gespeichert (${A.txt}).`;
      }
      /* inzwischen abgebrochen: steht schon nicht mehr in der Liste */
      if (FLA.liste()[0] !== A) continue;
      if (!zu && A.da < A.n) break;
      FLA.liste().shift();
      saveSet();
      FLA.meldung = zu || `Fertig: ${A.n} Flops gespeichert (${A.txt}).`;
      flopUI();
    }
  } catch (e) {
    FLA.meldung = 'Die Rechnung ist unterbrochen. In einer Minute geht es von selbst weiter.';
  } finally {
    FLA.laeuft = false;
    flopUI();
    icmFlopUI();
    setTimeout(icmFlopFill, 1000);
  }
}

/* ---------- Drill ---------- */
/* Turn und River neu ziehen, passend zur neuen Hand: Der Flop kommt öfter dran, danach soll es jedes Mal anders weitergehen. ab = Stelle des Flops in d */
function flopNeueKarten(d, ab, hand) {
  const weg = [...hand, ...d.slice(ab, ab + 3)];
  for (const i of [3, 4]) {
    do d[ab + i] = (RANDOM0() * 52) | 0;
    while (weg.includes(d[ab + i]));
    weg.push(d[ab + i]);
  }
}
/* gespeicherten Flop nehmen, Hand dazu ziehen und spielen; 'leer' = nichts Passendes da, der Drill teilt selbst aus */
async function flopDrill(my) {
  if (!icmFlopKann()) return 'leer';
  try {
    await flopLaden();
  } catch (e) {}
  for (let t = 0; t < 12; t++) {
    if (my !== drillId) return;
    const L = flopPassend(),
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
      if (!D || (await flopSpiel({m: z.m, D, seed: o.seed}, {meta})) !== 'prefetch' || !meta.job) continue;
      const r = await meta.job.settle(),
        H = meta.job.hands,
        w = icmFlopHaende(r, meta.sq, H, flopAgg(D), D.vh);
      if (my !== drillId) return;
      if (!w.length) continue;
      let y = Math.random() * w.reduce((a, b) => a + b[1], 0);
      const [k] = w.find(x => (y -= x[1]) <= 0) || w[w.length - 1];
      D.hh = [H[k].a, H[k].b];
      flopNeueKarten(D.b, 0, D.hh);
      const e = await drillPost(my, 0, D.e, {fest: D, seed: o.seed, alle: {q: z.m.q, t: z.m.t, pop: z.m.pop}});
      if (my !== drillId || (e !== 'skip' && e !== 'abort')) return;
    } catch (e) {
      if (my !== drillId) return;
    }
  }
  return 'leer';
}

/* ---------- Anzeige im Fenster „Drill einstellen“ ---------- */
const flopVoll = () => !!(icmOn() ? ICMS().full : SET.L.d.full);
function flopUI() {
  const el = $('#d-fl');
  el.hidden = !icmFlopKann();
  if (el.hidden) return;
  const icm = icmOn(),
    zahl = FL_ZAHL.includes(SET.flopZ) ? SET.flopZ : 100,
    geht = icm || flopWahl().pots.length > 0,
    A = FLA.liste(),
    los = $('#d-fl-los'),
    ms = FLA.ms.reduce((a, b) => a + b, 0) / (FLA.ms.length || 1);
  $('#d-fl-w').textContent = geht ? flopText() : 'Flops für 3-Wege-Pots lassen sich nicht speichern. Wähle oben eine andere Pot-Art dazu.';
  los.textContent = `${zahl} Flops rechnen`;
  los.disabled = !geht;
  for (const b of document.querySelectorAll('#d-fl-z .chip')) b.setAttribute('aria-pressed', +b.dataset.z === zahl);
  $('#d-fl-voll').checked = flopVoll();
  $('#d-fl-l').replaceChildren(
    ...A.map((a, i) => {
      const z = document.createElement('div'),
        min = (ms * (a.n - a.da)) / 60000,
        rest = i ? ', wartet' : !FLA.ms.length ? ', rechnet' : min < 90 ? `, noch etwa ${Math.max(1, Math.round(min))} Min.` : `, noch etwa ${fmt(min / 60)} Std.`;
      z.className = 'flr-a';
      z.innerHTML =
        '<p class="icmf-z"><span><b></b> <span class="lbl"></span></span><button class="chip">Abbrechen</button></p><div class="tbalken"><i></i></div>';
      z.querySelector('b').textContent = `${a.da} von ${a.n} Flops${rest}`;
      z.querySelector('.lbl').textContent = a.txt;
      z.querySelector('i').style.width = (100 * a.da) / a.n + '%';
      z.querySelector('button').onclick = () => {
        SET.flopA = FLA.liste().filter(x => x !== a);
        saveSet();
        FLA.meldung = a.da ? `Abgebrochen. Die ${a.da} fertigen Flops bleiben gespeichert.` : '';
        if (!i) flopStopp();
        flopUI();
      };
      return z;
    })
  );
  const da = icm ? ICMF.da : FLA.da,
    n = !da || !geht ? 0 : (icm ? icmFlopPassend() : flopPassend()).length,
    flopAn = icm ? ICMS().st.includes('0') : drillStreets().includes('0');
  $('#d-fl-t').textContent = [
    FLA.meldung,
    n ? `${n === 1 ? 'Ein gespeicherter Flop passt' : fmtN(n) + ' gespeicherte Flops passen'} zu dieser Auswahl.` : '',
    n || A.length ? (flopAn ? 'Der Drill zeigt sie ohne Wartezeit, jedes Mal mit einer anderen Hand.' : 'Zum Üben oben bei „Street“ den Flop dazuwählen.') : ''
  ]
    .filter(Boolean)
    .join(' ');
}
$('#d-fl-z').onclick = e => {
  const b = e.target.closest('.chip');
  if (!b) return;
  SET.flopZ = +b.dataset.z;
  saveSet();
  flopUI();
};
$('#d-fl-voll').onchange = e => {
  (icmOn() ? ICMS() : SET.L.d).full = e.target.checked;
  saveSet();
  syncSetUI();
  newDrill();
};
$('#d-fl-los').onclick = e => {
  const n = parseInt(e.target.textContent, 10);
  FLA.liste().push({n, da: 0, txt: flopText(), ...(icmOn() ? {icm: icmWahl()} : {cash: flopWahl()})});
  /* beim ersten Mal gleich so, wie der Knopf gedacht ist: Turn und River spielst du weiter, abschaltbar im Feld darunter */
  const S = icmOn() ? ICMS() : SET.L.d;
  if (!S.fl1) S.fl1 = S.full = true;
  FLA.meldung = '';
  saveSet();
  syncSetUI();
  icmFlopUI();
  flopFill();
};
if (icmFlopKann()) {
  setTimeout(() => icmFlopLaden().then(icmFlopUI, () => {}), 800);
  setTimeout(() => flopLaden().then(flopUI, () => {}), 800);
  setTimeout(flopFill, 3500);
  setTimeout(icmFlopFill, 4000);
  setInterval(flopFill, 60000);
  setInterval(icmFlopFill, 60000);
}
icmFlopUI();
