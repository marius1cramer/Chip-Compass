/* ---------- Push/Fold selbst berechnet (Version 147), ohne Oberfläche ----------
   Small Blind geht All-in oder foldet, Big Blind callt oder foldet; alle anderen haben gefoldet. Heads-Up ist der Fall ohne weitere Spieler.
   Chip-EV rechnet in bb, ICM in Preisgeld (icmModel, Malmuth-Harville, dieselbe Formel wie im Turnier-Drill). Beides sind getrennte Rechnungen.
   Verfahren: CFR+ mit gewichtetem Durchschnitt. expl = was beide zusammen mit perfektem Gegenspiel noch gewinnen könnten (0 = exaktes Gleichgewicht).
   Vereinfachung: Unentschieden zählt als halb gewonnen; die Equity-Tabelle EQ ist auf 1/255 gerundet. */
function pfWerte({sb, bb, ante = 0, icm}) {
  /* bb zahlt die Ante für den Tisch (BB-Ante), sie liegt tot im Pot */
  const eff = Math.min(sb, bb - ante),
    st = {
      ff: [sb - 0.5, bb + 0.5],
      pf: [sb + 1 + ante, bb - 1 - ante],
      win: [sb + eff + ante, bb - ante - eff],
      los: [sb - eff, bb + eff]
    },
    o = {};
  if (!icm) for (const k in st) o[k] = [st[k][0] - sb, st[k][1] - bb];
  else {
    /* andere Spieler am Tisch oder im Turnier: feste Stacks */
    const V = icmModel(icm.andere || [], icm.preise, 2),
      v0 = V([sb, bb]);
    for (const k in st) {
      const v = V(st[k].map(x => Math.max(0, x)));
      o[k] = [v[0] - v0[0], v[1] - v0[1]];
    }
  }
  return o;
}
function pfLoesen(P, runden = 1500) {
  tables();
  const W = pfWerte(P),
    n = 169,
    /* Paarungen: Zahl der Kombinationen beider Hände zusammen */
    w = new Float64Array(n * n),
    e = new Float64Array(n * n);
  let ges = 0;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      w[i * n + j] = _pc169[i] * WM[i * n + j];
      e[i * n + j] = EQ[i * n + j] / 255;
      ges += w[i * n + j];
    }
  const wi = new Float64Array(n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) wi[i] += w[i * n + j];
  const s = [new Float64Array(n).fill(0.5), new Float64Array(n).fill(0.5)],
    rg = [0, 1, 2, 3].map(() => new Float64Array(n)),
    su = [new Float64Array(n), new Float64Array(n)];
  /* Vorteil All-in gegen Fold je SB-Hand und Call gegen Fold je BB-Hand (je Hand gewichtet mit der Häufigkeit) */
  const vort = (call, push) => {
    const a = new Float64Array(n),
      b = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let x = 0;
      const pi = push[i];
      for (let j = 0; j < n; j++) {
        const k = i * n + j,
          y = w[k],
          q = e[k];
        x += y * (call[j] * (q * W.win[0] + (1 - q) * W.los[0]) + (1 - call[j]) * W.pf[0]);
        b[j] += y * pi * (q * W.win[1] + (1 - q) * W.los[1] - W.pf[1]);
      }
      a[i] = x - wi[i] * W.ff[0];
    }
    return [a, b];
  };
  for (let t = 1; t <= runden; t++) {
    const d = vort(s[1], s[0]);
    for (let p = 0; p < 2; p++)
      for (let i = 0; i < n; i++) {
        const x = d[p][i],
          ev = s[p][i] * x;
        su[p][i] += t * t * s[p][i];
        const r1a = (rg[p * 2][i] = Math.max(0, rg[p * 2][i] + x - ev)),
          r0 = (rg[p * 2 + 1][i] = Math.max(0, rg[p * 2 + 1][i] - ev));
        s[p][i] = r1a + r0 > 0 ? r1a / (r1a + r0) : 0.5;
      }
  }
  const zt = (runden * (runden + 1) * (2 * runden + 1)) / 6,
    push = su[0].map(x => x / zt),
    call = su[1].map(x => x / zt),
    d = vort(call, push);
  let expl = 0;
  for (let i = 0; i < n; i++) expl += Math.max(0, d[0][i]) - push[i] * d[0][i] + Math.max(0, d[1][i]) - call[i] * d[1][i];
  /* EV je Hand gegenüber Fold; für den Call unter der Bedingung, dass der SB All-in ist */
  const evP = d[0].map((x, i) => x / wi[i]),
    evC = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    let z = 0;
    for (let i = 0; i < n; i++) z += w[i * n + j] * push[i];
    evC[j] = z ? d[1][j] / z : 0;
  }
  const anteil = v => v.reduce((x, y, i) => x + y * _pc169[i], 0) / 1326;
  return {push, call, evP, evC, expl: expl / ges, pPush: anteil(push), pCall: anteil(call), W, P};
}
const PF_MEM = new Map();
function pfHolen(P) {
  const k = JSON.stringify(P);
  let o = PF_MEM.get(k);
  if (!o) {
    o = pfLoesen(P);
    PF_MEM.set(k, o);
    if (PF_MEM.size > 40) PF_MEM.delete(PF_MEM.keys().next().value);
  }
  return o;
}
