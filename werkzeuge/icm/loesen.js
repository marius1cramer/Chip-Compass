/* nur für die Werkzeuge: komplette Lösung einer ICM-Situation und EV einer Entscheidung */
function icmSolve(tr, iters) {
  const N0 = new Map(),
    get = (key, acts) => {
      let x = N0.get(key);
      if (!x) {
        const m = acts.length;
        x = {
          acts,
          reg: acts.map(() => new Float64Array(169)),
          sum: acts.map(() => new Float64Array(169)),
          s: acts.map(() => new Float64Array(169).fill(1 / m))
        };
        N0.set(key, x);
      }
      return x.s;
    };
  for (let t = 1; t <= iters; t++) {
    const w = (t * t) / iters / iters;
    icmPass(tr, get, (key, acts, u, den, own) => {
      const x = N0.get(key),
        m = acts.length;
      for (let i = 0; i < 169; i++) {
        const g = w * ((own ? own[i] : 1) + 1e-4);
        let ev = 0;
        for (let a = 0; a < m; a++) {
          x.sum[a][i] += g * x.s[a][i];
          ev += x.s[a][i] * u[a][i];
        }
        let z = 0;
        for (let a = 0; a < m; a++) {
          const v = Math.max(0, x.reg[a][i] + u[a][i] - ev);
          x.reg[a][i] = v;
          z += v;
        }
        x.next = x.next || acts.map(() => new Float64Array(169));
        for (let a = 0; a < m; a++) x.next[a][i] = z > 1e-15 ? x.reg[a][i] / z : 1 / m;
      }
    });
    for (const x of N0.values()) {
      const y = x.s;
      x.s = x.next;
      x.next = y;
    }
  }
  const out = {};
  for (const [k, x] of N0) {
    const m = x.acts.length;
    out[k] = {acts: x.acts, s: x.sum.map(() => new Float64Array(169))};
    for (let i = 0; i < 169; i++) {
      let z = 0;
      for (let a = 0; a < m; a++) z += x.sum[a][i];
      for (let a = 0; a < m; a++) out[k].s[a][i] = z > 0 ? x.sum[a][i] / z : 1 / m;
    }
  }
  return out;
}
/* Werte einer Entscheidung für alle Hände, in bb gemessen am ICM-Wert eines Big Blinds deines Stacks */
function icmEV(tr, str, key, only) {
  let r = null;
  icmPass(
    tr,
    k => str[k].s,
    (k, acts, u, den) => {
      if (k === key)
        r = {acts, u: u.map(v => (den ? v.map((y, i) => (den[i] > 1e-12 ? y / den[i] : 0)) : Float64Array.from(v)))};
    },
    only
  );
  return r;
}
