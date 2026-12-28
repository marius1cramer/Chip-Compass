/* ---------- Anbindung an den Solver: Programm (nativ) oder Ersatz-Solver im Browser ---------- */
/* Nativer Solver (PC-Programm): voller Spielbaum mit allen Turn- und River-Karten, alle Kombos mit echtem Gewicht */
const NBUDGET = [15000, 6000, 2000],
  NVBUDGET = [6000, 3500, 1500]; /* Gegner hat seit Version 107 dieselben Optionen wie du, daher etwas mehr Zeit */
/* Vorausrechnungen setzen beim Durchspielen einen festen Zufall. Während einer Wartezeit darf der nicht an anderen Abläufen
   (laufende Hand, aktueller Spot) hängen bleiben: beim Warten normaler Zufall, danach wieder der eigene. */
const RANDOM0 = Math.random;
const holdRnd = async p => {
  const g = Math.random;
  Math.random = RANDOM0;
  try {
    return await p;
  } finally {
    Math.random = g;
  }
};
/* Drill-Exploits postflop: wie preflop zählt nur, was die Population gegenüber GTO ändert. Aktionen, die der Solver
   gegen GTO-Gegner mit mindestens 5 % spielt, gelten dort als gleich gut (der Rest-Unterschied ist Rechenungenauigkeit);
   dazu kommt je Aktion der Gewinn gegen die Population (EV Population − EV GTO). */
function popRes(r) {
  if (!r || !r.pop || !r.evG || !r.freqG || !r.ev) return r;
  const n = r.ev.length;
  let ref = -1e9;
  for (let k = 0; k < n; k++) if (r.freqG[k] >= 0.05) ref = Math.max(ref, r.evG[k]);
  if (ref < -1e8) ref = Math.max(...r.evG);
  const gain = r.ev.map((x, k) => x - r.evG[k]),
    E = r.evG.map((x, k) => (r.freqG[k] >= 0.05 ? ref : Math.min(x, ref)) + gain[k]);
  const best = Math.max(...E),
    top = E.map(x => x >= best - 0.01),
    nt = top.filter(Boolean).length;
  return Object.assign({}, r, {ev: E, evP: r.ev, gain, freq: top.map(t => (t ? 1 / nt : 0))});
}
function startSolveNative(q) {
  const ha = Math.min(q.hero[0], q.hero[1]),
    hb = Math.max(q.hero[0], q.hero[1]);
  const pick = (list, force) => {
    let mx = 0;
    for (const c of list) if (c.w > mx) mx = c.w;
    const out = [];
    for (const c of list) {
      if (c.w < mx * 0.003) continue;
      if (force && c.a === force[0] && c.b === force[1]) continue;
      out.push({a: c.a, b: c.b, w: c.w, src: c});
    }
    if (force) {
      const own = list.find(c => c.a === force[0] && c.b === force[1]);
      out.unshift({a: force[0], b: force[1], w: Math.max(own ? own.w : 0, mx * 0.05), src: own || null});
    }
    return out;
  };
  const H0 = pick(q.hC, q.all ? null : [ha, hb]),
    H1 = pick(q.vC, null);
  if (H1.length < 2 || !H0.length) return null;
  const st = q.street,
    body = {
      board: q.board,
      pot: q.pot,
      stack: q.stack,
      bet: q.bet,
      raises: q.raises,
      heroIP: q.heroIP,
      checked: !!q.checked,
      opts: q.opts.map(o => ({a: o.a, amt: o.amt, to: o.to})),
      H0: H0.map(c => [c.a, c.b, c.w]),
      H1: H1.map(c => [c.a, c.b, c.w]),
      hero: [ha, hb],
      budgetMs: q.budgetMs || NBUDGET[st] * (SET.solverT || 1),
      quality: SET.solverQ || 'normal'
    };
  /* für alle Hände: die Anfrage hängt nicht an deiner Hand, feste Rechenzeit und Genauigkeit, damit die Lösung wiedergefunden wird */
  if (q.all) {
    delete body.hero;
    Object.assign(body, {all: true, budgetMs: NBUDGET[st] * (q.all.t || 1), quality: q.all.q || 'normal'});
  }
  if (q.icm) body.icm = q.icm;
  if (q.prefetch) body.prefetch = true;
  if (SET.gpu === false) body.gpu = false; /* Einstellung „Prozessor“; gehört nicht zum Cache-Schlüssel */
  if (q.pop) body.pop = q.pop; /* Drill-Exploits: "h" du bist am Zug, "v" der Gegner */
  const H = {'Content-Type': 'application/json'},
    job = {done: false, native: true};
  let id = null;
  job.hands = H0;
  const own = H0.findIndex(c => c.a === ha && c.b === hb),
    mine = r => {
      if (!q.all || own < 0 || !r.evA) return r;
      const col = z => z && z.map(x => x[own]);
      return Object.assign({}, r, {freq: col(r.strat), ev: col(r.evA)}, r.evGA && {evG: col(r.evGA), freqG: col(r.strat)}, r.evCA && {evC: col(r.evCA), fold: col(r.foldA), eqC: col(r.eqCA)});
    };
  const p = fetch('/api/solve', {method: 'POST', headers: H, body: JSON.stringify(body)})
    .then(r => r.json())
    .then(d => {
      if (d.error) throw new Error(d.error);
      id = d.id;
      job.info = d;
      return d;
    });
  job.idp = p.then(() => id);
  const get = (mode, wait) =>
    p
      .then(() => fetch(`/api/result?id=${id}&mode=${mode}&wait=${wait || 0}`))
      .then(r => r.json())
      .then(r => {
        if (r.error) throw new Error(r.error);
        /* von einer anderen Rechnung verdrängt: leer oder unfertig, der Aufrufer rechnet dann neu */
        if (!r.ev || (r.pr && mode === 'final')) throw new Error('Rechnung abgebrochen');
        if (r.done) job.done = true;
        return popRes(mine(r));
      });
  /* Gegner-Rechnungen (eigenes Zeitbudget): gleich das fertige Ergebnis, damit er nicht nach einer unfertigen Lösung handelt */
  job.ready = q.budgetMs ? () => get('final') : ms => new Promise(r => setTimeout(r, ms || 0)).then(() => get('now'));
  job.settle = () => get('final'); /* fertige Lösung (Ziel-Genauigkeit oder Zeitbudget) */
  job.stop = () => {
    p.then(() => fetch('/api/stop', {method: 'POST', headers: H, body: JSON.stringify({id})})).catch(() => {});
  };
  job.finish = async ci => {
    const res = await get('final'),
      rs = res.strat && res.strat[ci];
    if (rs)
      H0.forEach((c, i) => {
        if (c.src) c.src.w *= Math.max(0.02, rs[i]);
      });
    return res;
  };
  return job;
}
function startSolve(q) {
  if (window.ptNative) {
    try {
      return startSolveNative(q);
    } catch (e) {}
  }
  try {
    const fast = !!window.__fast,
      cap = fast ? 60 : q.cap ? q.cap[q.street] : q.street === 2 ? 300 : q.street === 1 ? 170 : 160;
    const ha = Math.min(q.hero[0], q.hero[1]),
      hb = Math.max(q.hero[0], q.hero[1]);
    const H0 = sampleRange(q.hC, cap, [ha, hb]),
      H1 = sampleRange(q.vC, cap, null);
    if (H1.length < 2) return null;
    const sv = makeSolver({
      board: q.board,
      street: q.street,
      pot: q.pot,
      stack: q.stack,
      bet: q.bet,
      raises: q.raises,
      heroIP: q.heroIP,
      icm: q.icm,
      opts: q.opts.map(o => ({a: o.a, amt: o.amt, to: o.to})),
      H0,
      H1,
      rivers: fast ? 6 : 16,
      runs: fast ? 10 : 40,
      turns: fast ? 3 : 8,
      rivers2: fast ? 3 : 6,
      detTurns: true
    });
    const lim = fast
      ? {min: 3, max: 6, ms: 200}
      : q.street === 2
        ? {min: 120, max: 400, ms: 2500}
        : q.street === 1
          ? {min: 35, max: 140, ms: 5000}
          : {min: 45, max: 160, ms: 4500};
    if (q.minIt && !fast) lim.min = q.minIt[q.street];
    const job = {done: false};
    let stop = false,
      readyRes = null,
      readyMs = 0;
    const run = (async () => {
      const t0 = performance.now();
      for (;;) {
        const c0 = performance.now();
        do {
          sv.iter(1);
        } while (performance.now() - c0 < 25 && sv.t < lim.max);
        if (readyRes && sv.t >= lim.min && performance.now() - t0 >= readyMs) {
          readyRes(sv.result(0));
          readyRes = null;
        }
        if (sv.t >= lim.max || (sv.t >= lim.min && (stop || performance.now() - t0 > lim.ms))) break;
        await new Promise(r => setTimeout(r, 0));
      }
      job.done = true;
      if (readyRes) {
        readyRes(sv.result(0));
        readyRes = null;
      }
    })();
    /* vor der Entscheidung: nach kurzer Rechenzeit ein vorläufiges Ergebnis */
    job.ready = ms =>
      job.done
        ? Promise.resolve(sv.result(0))
        : new Promise(r => {
            readyMs = ms;
            readyRes = r;
          });
    job.stop = () => {
      stop = true;
    };
    /* nach der Entscheidung: fertig rechnen, Heros Range mit der Lösung eingrenzen */
    job.finish = async ci => {
      stop = true;
      await run;
      const res = sv.result(0),
        rs = sv.rootStrategy()[ci],
        done = new Set(),
        avg = new Map();
      H0.forEach((c, i) => {
        if (c.src) {
          c.src.w *= Math.max(0.02, rs[i]);
          done.add(c.src);
        }
        if (c.grp) {
          const a = avg.get(c.grp) || [0, 0];
          a[0] += rs[i];
          a[1]++;
          avg.set(c.grp, a);
        }
      });
      /* nicht berechnete Kombos derselben Handklasse wie den Durchschnitt ihrer Klasse eingrenzen */
      for (const [g, a] of avg) for (const c of g.cs) if (!done.has(c)) c.w *= Math.max(0.02, a[0] / a[1]);
      return res;
    };
    return job;
  } catch (e) {
    return null;
  }
}
