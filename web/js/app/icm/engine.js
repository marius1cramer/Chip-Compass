/*ICM-BEGIN*/
/* ---------- ICM: Turnier-Preflop (Version 126) ----------
   werkzeuge/icm/rechnen.js rechnet mit genau dieser Datei die Situationen vor.
   Bewertet wird in Preisgeld statt Chips (Malmuth-Harville). Rechenweg: jeder Spieler scheidet nach einer exponentialverteilten
   Zeit mit Rate ~ Stack „fertig“ aus der Rangfolge, das ist dieselbe Annahme; das Integral über die Zeit läuft im Logarithmus.
   Spieler an anderen Tischen stecken einmalig in W, danach kostet eine Bewertung nur die Spieler am Tisch. */
const ICM_H = 0.4,
  ICM_X0 = -15,
  ICM_NQ = 70;
function icmModel(field, pays, n) {
  let tot = 0;
  for (const x of field) tot += x;
  const unit = 1 / Math.max(1, tot + n * 30),
    T = new Float64Array(ICM_NQ),
    W = new Float64Array(ICM_NQ * (n + 1)),
    L = field.length + n,
    pay = r => (r < pays.length ? pays[r] : 0);
  const F = new Float64Array(field.length + 1);
  for (let q = 0; q < ICM_NQ; q++) {
    const t = (T[q] = Math.exp(ICM_X0 + ICM_H * q) * unit);
    F.fill(0);
    F[0] = 1;
    let m = 0;
    for (const s of field) {
      const p = 1 - Math.exp(-s * t);
      m++;
      for (let c = m; c > 0; c--) F[c] = F[c] * (1 - p) + F[c - 1] * p;
      F[0] *= 1 - p;
    }
    for (let a = 0; a <= n; a++) {
      let v = 0;
      for (let c = 0; c <= field.length; c++) v += F[c] * pay(c + a);
      W[q * (n + 1) + a] = v;
    }
  }
  const A = new Float64Array(n + 1),
    P = new Float64Array(n),
    E = new Float64Array(n);
  /* Wert je Spieler am Tisch; wer 0 Chips hat, bekommt den Preis des letzten Platzes */
  return function value(st) {
    const out = new Float64Array(n);
    let bust = 0;
    for (let i = 0; i < n; i++) if (!(st[i] > 1e-9)) bust++;
    if (bust) {
      let v = 0;
      for (let b = 0; b < bust; b++) v += pay(L - 1 - b);
      v /= bust;
      for (let i = 0; i < n; i++) if (!(st[i] > 1e-9)) out[i] = v;
    }
    for (let q = 0; q < ICM_NQ; q++) {
      const t = T[q];
      for (let i = 0; i < n; i++) {
        E[i] = st[i] > 1e-9 ? Math.exp(-st[i] * t) : 1;
        P[i] = 1 - E[i];
      }
      for (let i = 0; i < n; i++) {
        if (!(st[i] > 1e-9)) continue;
        const w = ICM_H * st[i] * t * E[i];
        if (w < 1e-13) continue;
        for (let a = 0; a < n; a++) A[a] = W[q * (n + 1) + a];
        let m = n - 1;
        for (let j = 0; j < n; j++) {
          if (j === i) continue;
          const p = P[j];
          for (let a = 0; a < m; a++) A[a] += p * (A[a + 1] - A[a]);
          m--;
        }
        out[i] += w * A[0];
      }
    }
    return out;
  };
}
/* Potanteil nach dem Flop (Version 143), statt „Equity × geschätzte Realisierung“: aus vollständigen Flop-Lösungen in Turnier-Pots gemessen
   (werkzeuge/kalibrierung, Daten ICM_ANT aus tabelle_icm.py). Für eine Hand mit Equity e gegen die Range des Gegners ist der Anteil
   e + c + (e−½)·(g0 + g2·a + g4·v) + g1·(e−½)² + g3·a + g5·v;
   c hängt an der Hand, an ihrer Rolle (C/T = Pot ohne/mit 3-Bet, K/O = Antwortender/Eröffner, ip/oop) und am Verhältnis Stack zu Pot.
   Ranges: a = Schnitt-Equity der eigenen Range − ½, v = ln(Streuung der Equity in der eigenen Range / in der des Gegners). Eine Range mit
   sehr starken und schwachen Händen holt mehr aus dem Pot als eine, die nur aus mittelstarken besteht. */
/* Übliche Werte [a, v] in den Messungen. Bei sehr kleinen Ranges (unter etwa 24 Kombos, gab es in den Messungen nicht) zählen sie statt der eigenen:
   Sonst hinge der Wert eines Calls davon ab, ob gerade eine einzelne Hand callt, und die Lösung käme nicht zur Ruhe. */
const ICM_TYP = {CKip: [0, -0.7], CKoop: [-0.035, -0.4], COip: [0.035, 0.4], COoop: [0, 0.7], TKip: [0, 1.25], TKoop: [0.02, 1.35], TOip: [-0.015, -1.35], TOoop: [0, -1.25]},
  icmTeil = n => (n * n) / (n * n + 576),
  /* Welchen Teil des Rests bis zum ganzen Pot die erste Seite bekommt: normal die Hälfte, bei sehr kleiner Range fast nichts */
  icmRest = (me, op) => {
    const a = icmTeil(me[3]),
      b = icmTeil(op[3]);
    return a + b > 1e-12 ? a / (a + b) : 0.5;
  };
function icmAnt(kind, ip, spr) {
  const M = ICM_ANT[kind + (ip ? 'ip' : 'oop')],
    x = Math.log(Math.max(M.spr[0], Math.min(M.spr[1], spr)) / 3.3),
    f = Math.min(1, spr / M.spr[0]) /* sehr kurz: der Rest geht fast immer rein, der Anteil wird zur Equity */,
    g = M.g;
  return {
    typ: ICM_TYP[kind + (ip ? 'ip' : 'oop')],
    c: Float64Array.from(M.c, (v, i) => f * (v + x * M.s[i])),
    g: [g[0] + x * g[1], g[2], g[3], g[4], g[5], g[6] + x * g[7]].map(v => f * v)
  };
}
/* Range r (Gewicht je Hand) gegen eine andere, M/E = Gewicht/Gewicht × Equity je Hand: [Gewicht, Schnitt der Equity, Streuung, Kombos] */
function icmMoments(r, M, E) {
  let w = 0,
    s = 0,
    q = 0,
    n = 0;
  for (let i = 0; i < 169; i++) {
    const p = ICM_NC[i] * r[i];
    n += p;
    if (!(M[i] > 0)) continue;
    w += p * M[i];
    s += p * E[i];
    q += (p * E[i] * E[i]) / M[i];
  }
  return w > 1e-12 ? [w, s / w, Math.sqrt(Math.max(0, q / w - (s / w) ** 2)), n] : [0, 0.5, 0.1, 0];
}
/* Anteil je Hand × Gewicht M; me, op = icmMoments der eigenen Range und der des Gegners */
function icmShare(T, M, E, me, op) {
  const o = new Float64Array(169),
    tm = icmTeil(me[3]),
    tv = tm * icmTeil(op[3]),
    a = tm * (me[1] - 0.5) + (1 - tm) * T.typ[0],
    v = tv * Math.max(-2, Math.min(2, Math.log((me[2] + 0.005) / (op[2] + 0.005)))) + (1 - tv) * T.typ[1],
    g = T.g,
    c = 0.5 + g[3] * a + g[5] * v,
    k = 1 + g[0] + g[2] * a + g[4] * v;
  for (let i = 0; i < 169; i++) {
    if (!(M[i] > 0)) continue;
    const e = E[i] / M[i] - 0.5;
    o[i] = M[i] * Math.max(0.01, Math.min(2, c + T.c[i] + e * (k + g[1] * e)));
  }
  return o;
}
/* ICM-Druck ab dem Flop: Der gemessene Anteil gilt für Chips. Wer viel zu verlieren hat, foldet ab dem Flop öfter und holt weniger heraus, der
   Gegner blufft mehr. Gemessen mit dem Solver in Chips und in Preisgeld auf denselben Flops (tabelle_icm.py, ICM_ANT.druck).
   Druck eines Spielers = nötige Equity für ein All-in − ½ (0 = Chips). Ergebnis: Anteil = f[0] + f[1] × Anteil in Chips, ip = in Position. */
const icmNeed = (F, p, win, lose) => (F.a[p] + F.b[p] / 2 - lose[p]) / (win[p] - lose[p]) - 0.5;
function icmPress(ip, me, op, spr) {
  const D = ICM_ANT.druck,
    y = Math.max(D.spr[0], Math.min(D.spr[1], spr)),
    x = Math.log(y / 3.3),
    h = Math.min(1, spr / 3),
    q = h * Math.max(0, Math.min(0.35, me)),
    r = h * Math.max(0, Math.min(0.35, op)),
    m = D.ich,
    v = D.gegner,
    z = ip ? 1 : -1,
    /* Steigung nie unter 0,15 (gemessen bei höchstem Druck im Satellite: 0,13), sonst wären schlechtere Hände mehr wert als bessere */
    k = Math.max(-0.85, q * (m[1] + x * m[3] + z * m[5]) + r * (v[1] + x * v[3] + z * v[5]));
  return [q * (m[0] + x * m[2] + z * m[4]) + r * (v[0] + x * v[2] + z * v[4]) - k / 2, 1 + k];
}
let ICM_WE = null,
  ICM_WF = null,
  ICM_NC = null,
  ICM_EW = null;
function icmTables() {
  if (ICM_WE) return;
  tables();
  ICM_WE = new Float32Array(28561);
  ICM_WF = new Float32Array(28561);
  ICM_NC = new Float64Array(169);
  for (let i = 0; i < 28561; i++) {
    ICM_WF[i] = WM[i] / 1225;
    ICM_WE[i] = (WM[i] * EQ[i]) / 255 / 1225;
  }
  for (let i = 0; i < 169; i++) {
    const a = (i / 13) | 0,
      b = i % 13;
    ICM_NC[i] = a === b ? 6 : a < b ? 4 : 12;
  }
  /* Equity gegen eine Hand, mit der ein Spieler dahinter noch aufwacht (JJ+, AK) */
  const wk = parseRange('JJ+,AKs,AKo');
  ICM_EW = eqVs(wk);
}
const ICM_WAKE = 0.03,
  ICM_SQ = 0.09,
  ICM_TREM = 0.0005;
/* Spielbaum einer Situation. sc={n, st:[Stacks in bb vor den Blinds, Reihenfolge UTG…BB], field:[…], pays:[…], ante}
   Alle folden bis zum Eröffner o; er raist (R), geht All-in (J) oder limpt als SB (L). Genau ein Spieler k antwortet: Call (C), 3-Bet (T),
   All-in (J). o antwortet auf T mit Fold/Call/All-in und auf J mit Fold/Call, k auf das 4-Bet-All-in mit Fold/Call. */
function icmTree(sc) {
  icmTables();
  const n = sc.n,
    S = sc.st,
    ante = sc.ante == null ? 1 : sc.ante,
    V = sc.chips
      ? s => Float64Array.from(s)
      : icmModel(sc.field || [], sc.pays, n); /* chips: Werte in Chips, für „Warum?“ */
  const live = p => (p === n - 2 ? 0.5 : p === n - 1 ? 1 : 0),
    av = p => S[p] - (p === n - 1 ? ante : 0),
    dead0 = ante + 1.5,
    base = S.map((s, p) => s - live(p) - (p === n - 1 ? ante : 0));
  const r5 = x => Math.round(x * 2) / 2;
  /* d: Änderungen gegenüber „Blinds gesetzt“ */
  const res = (o, k, co, ck, win) => {
    const s = base.slice();
    s[o] = av(o) - co;
    if (k >= 0) s[k] = av(k) - ck;
    const pot = dead0 - live(o) - (k >= 0 ? live(k) : 0) + co + (k >= 0 ? ck : 0);
    s[win] += pot;
    return V(s);
  };
  const tr = {sc, n, V, V0: V(S), walk: null, opens: []};
  {
    const s = base.slice();
    s[n - 1] += dead0;
    tr.walk = V(s);
  }
  const flat = (o, k, c, share, p3) => {
    /* gecallter Pot: Chips im Schnitt = Potanteil, dazu Streuung durch weitere Einsätze ab dem Flop */
    const P = 2 * c + dead0 - live(o) - live(k),
      eb = Math.min(av(o), av(k)) - c,
      W = [
        [0.5, 0],
        [0.35, 0.5 * P],
        [0.15, Math.min(2 * P, eb)]
      ],
      a = new Float64Array(n),
      b = new Float64Array(n);
    for (const [w, e0] of W) {
      const e = Math.max(0, Math.min(e0, eb)),
        vo = res(o, k, c + e, c + e, o),
        vk = res(o, k, c + e, c + e, k);
      for (let p = 0; p < n; p++) {
        const d = vo[p] - vk[p];
        b[p] += (w * d * P) / (P + 2 * e);
        a[p] += w * (vk[p] + (d * e) / (P + 2 * e));
      }
    }
    return {a, b, P, spr: eb / P};
  }; /* Wert für p = a + b × Potanteil des Eröffners */
  for (let o = 0; o < n - 1; o++) {
    let e1 = 0;
    for (let q = o + 1; q < n; q++) e1 = Math.max(e1, av(q));
    e1 = Math.min(e1, av(o));
    const sb = o === n - 2,
      O = {o, e1, acts: []};
    tr.opens.push(O);
    const hu = n === 2,
      rs = hu ? (e1 >= 25 ? 2.2 : 2) : sb ? (e1 >= 25 ? 3 : 2.5) : e1 >= 25 ? 2.2 : 2;
    if (sb && e1 >= 8) O.acts.push({a: 'L', os: 1});
    if (e1 >= 8) O.acts.push({a: 'R', os: rs});
    if (e1 <= 25) O.acts.push({a: 'J', os: e1, jam: true});
    for (const A of O.acts) {
      A.steal = res(o, -1, A.os, 0, o);
      A.k = [];
      for (let k = o + 1; k < n; k++) {
        const eff = Math.min(av(o), av(k)),
          kIP = !hu && (k < n - 2 || sb),
          nb = n - 1 - k,
          x = {k, eff, nb, wake: 1 - Math.pow(1 - ICM_WAKE, nb), sq: 1 - Math.pow(1 - ICM_SQ, nb)};
        A.k[k] = x;
        x.AO = res(o, k, eff, eff, o);
        x.AK = res(o, k, eff, eff, k);
        /* Aufwachen dahinter: All-in gegen m, die Chips von o liegen tot im Pot */
        if (nb) {
          let w = 0,
            l = 0;
          const co = A.jam ? eff : A.os;
          for (let m = k + 1; m < n; m++) {
            const c = Math.min(av(k), av(m)),
              mk = win => {
                const s = base.slice();
                s[o] = av(o) - co;
                s[k] = av(k) - c;
                s[m] = av(m) - c;
                s[win] += dead0 - live(o) - live(k) - live(m) + co + 2 * c;
                return V(s)[k];
              };
            w += mk(k);
            l += mk(m);
          }
          x.ww = w / nb;
          x.wl = l / nb;
        }
        if (A.jam) {
          x.acts = ['F', 'C'];
          continue;
        }
        const tb = A.a === 'L' ? 3.5 : r5(A.os * (k === n - 1 ? (hu ? 3.2 : sb ? 3 : 4) : k === n - 2 ? 3.8 : 3));
        x.tb = tb;
        x.acts = ['F', 'C'];
        if (tb <= 0.4 * eff && eff >= 20) x.acts.push('T');
        if (eff <= 40) x.acts.push('J');
        x.KW = res(o, k, A.os, live(k), k);
        x.C = flat(o, k, A.os);
        x.Sk = icmAnt('CK', kIP, x.C.spr);
        x.So = icmAnt('CO', !kIP, x.C.spr);
        const press = F => {
          const po = icmNeed(F, o, x.AO, x.AK),
            pk = icmNeed(F, k, x.AK, x.AO);
          F.fo = icmPress(!kIP, po, pk, F.spr);
          F.fk = icmPress(kIP, pk, po, F.spr);
        };
        press(x.C);
        if (nb) {
          const lo = c => {
            const s = base.slice();
            s[o] = av(o) - A.os;
            s[k] = av(k) - c;
            s[n - 1] += dead0 - live(o) - live(k) + A.os + c;
            return V(s)[k];
          };
          x.wC = lo(A.os);
          if (x.acts.includes('T')) x.wT = lo(tb);
        }
        if (x.acts.includes('T')) {
          x.OT = res(o, k, A.os, tb, o);
          x.T = flat(o, k, tb);
          press(x.T);
          x.Sk3 = icmAnt('TK', kIP, x.T.spr);
          x.So3 = icmAnt('TO', !kIP, x.T.spr);
        }
      }
    }
  }
  return tr;
}
/* Heads-up (n=2): der SB ist der Dealer, eröffnet preflop und ist ab dem Flop in Position. */
/* Strategien: s.A[o][a], s.B[o|a|k][F,C,T,J], s.T (o gegen 3-Bet) [F,C,J], s.J (o gegen All-in) [F,C], s.D (k gegen 4-Bet-All-in) [F,C] */
const icmMV = (M, r, out) => {
  out.fill(0);
  for (let j = 0; j < 169; j++) {
    const w = r[j];
    if (w <= 0) continue;
    for (let i = 0, b = j; i < 169; i++, b += 169) out[i] += M[b] * w;
  }
  return out;
};
/* Anteil des Eröffners (so von insgesamt w), wie er für Spieler p zählt: für die beiden im Pot mit ICM-Druck, für Zuschauer in Chips */
const icmPart = (p, o, k, w, so, fo, fk) =>
  p === o ? w * fo[0] + fo[1] * so : p === k ? w - (w * fk[0] + fk[1] * (w - so)) : so;
/* einmal durch den Baum: visit(key, Aktionen, Werte je Aktion und Hand (mit Gegner-Reichweite gewichtet), Gewicht, eigene Reichweite)
   only: {o,a?,k?} rechnet nur, was für diese Entscheidung nötig ist */
function icmPass(tr, get, visit, only) {
  const n = tr.n,
    NCc = ICM_NC,
    Vz = () => new Float64Array(169),
    mv = r => [icmMV(ICM_WF, r, Vz()), icmMV(ICM_WE, r, Vz())];
  const avg = (r, x) => {
    let s = 0;
    for (let i = 0; i < 169; i++) s += NCc[i] * r[i] * x[i];
    return s;
  };
  let Y = tr.walk;
  const add = (X, f, A) => {
    for (let p = 0; p < n; p++) X[p] += f * A[p];
  };
  for (let o = n - 2; o >= 0; o--) {
    if (only && o < only.o) break;
    const O = tr.opens[o],
      acts = ['F', ...O.acts.map(x => x.a)],
      sA = get('A' + o, acts),
      uA = acts.map(() => Vz());
    {
      const v = Y[o];
      for (let i = 0; i < 169; i++) uA[0][i] = v;
    }
    const Yn = new Float64Array(n);
    let pf = 0;
    for (let i = 0; i < 169; i++) pf += NCc[i] * sA[0][i];
    pf /= 1326;
    add(Yn, pf, Y);
    O.acts.forEach((A, ai) => {
      const r = Float64Array.from(sA[ai + 1], x => x + ICM_TREM);
      let rs = 0;
      for (let i = 0; i < 169; i++) rs += NCc[i] * r[i];
      const [M0, E0] = mv(r),
        X = Float64Array.from(A.steal),
        U = uA[ai + 1],
        stk = [];
      /* von hinten: X = Wert je Zuschauer, wenn bis hinter k alle folden */
      for (let k = n - 1; k > o; k--) {
        const x = A.k[k],
          key = o + A.a + k,
          sB = get('B' + key, x.acts),
          uB = x.acts.map(() => Vz()),
          by = new Float64Array(n),
          wk = x.wake;
        let pin = 0;
        const io = Vz(),
          pi = Vz();
        {
          const v = X[k];
          for (let j = 0; j < 169; j++) uB[0][j] = M0[j] * v;
        }
        const EV = (M, E, a, b, m) => {
          for (let i = 0; i < 169; i++) m[i] += M[i] * a + E[i] * b;
        };
        const rc = sB[1],
          [Mc, Ec] = mv(rc),
          pc = avg(r, Mc) / rs;
        if (A.jam) {
          const al = x.AO[k],
            aw = x.AK[k] - al;
          for (let j = 0; j < 169; j++) {
            let v = M0[j] * al + E0[j] * aw;
            if (wk) v = (1 - wk) * v + wk * M0[j] * (x.wl + ICM_EW[j] * (x.ww - x.wl));
            uB[1][j] = v;
          }
          EV(Mc, Ec, x.AK[o], x.AO[o] - x.AK[o], io);
          for (let i = 0; i < 169; i++) pi[i] += Mc[i];
          pin += pc;
          const w = avg(r, Ec) / rs;
          for (let p = 0; p < n; p++) by[p] += (pc - w) * x.AK[p] + w * x.AO[p];
        } else {
          /* Call: gemessene Anteile beider Seiten; der kleine Rest bis zum ganzen Pot wird geteilt (dk, dO) */
          const {fo, fk} = x.C,
            qk = icmMoments(rc, M0, E0),
            qo = icmMoments(r, Mc, Ec),
            sk = icmShare(x.Sk, M0, E0, qk, qo),
            so = icmShare(x.So, Mc, Ec, qo, qk);
          let mk = avg(rc, sk) / rs;
          const rest = pc > 1e-12 ? (pc - mk - avg(r, so) / rs) / pc : 0,
            dk = rest * icmRest(qk, qo),
            dO = rest - dk;
          mk += dk * pc;
          {
            const a = x.C.a[k] + x.C.b[k],
              b = -x.C.b[k];
            for (let j = 0; j < 169; j++) {
              let v = M0[j] * (a + (fk[0] + fk[1] * dk) * b) + fk[1] * sk[j] * b;
              if (wk) v = (1 - x.sq) * v + x.sq * M0[j] * x.wC;
              uB[1][j] = v;
            }
          }
          {
            const a = x.C.a[o],
              b = x.C.b[o];
            for (let i = 0; i < 169; i++) io[i] += Mc[i] * (a + (fo[0] + fo[1] * dO) * b) + fo[1] * so[i] * b;
          }
          for (let i = 0; i < 169; i++) pi[i] += Mc[i];
          pin += pc;
          for (let p = 0; p < n; p++) by[p] += pc * x.C.a[p] + icmPart(p, o, k, pc, pc - mk, fo, fk) * x.C.b[p];
          x.acts.forEach((q, qi) => {
            if (q === 'T') {
              const rt = Float64Array.from(sB[qi], y => y + ICM_TREM),
                sT = get('T' + key, ['F', 'C', 'J']),
                sD = get('D' + key, ['F', 'C']),
                rd = rt.map((y, j) => y * sD[1][j]);
              const [Mt, Et] = mv(rt),
                [Md, Ed] = mv(rd),
                r2 = r.map((y, i) => y * sT[1][i]),
                r3 = r.map((y, i) => y * sT[2][i]),
                [M2, E2] = mv(r2),
                [M3, E3] = mv(r3);
              const uT = [Vz(), Vz(), Vz()],
                pt = avg(r, Mt) / rs;
              const {fo: go, fk: gk} = x.T,
                qo = icmMoments(r2, Mt, Et),
                qk = icmMoments(rt, M2, E2),
                w2 = qo[0],
                s3 = icmShare(x.So3, Mt, Et, qo, qk),
                sk = icmShare(x.Sk3, M2, E2, qk, qo);
              let so = avg(r2, s3);
              const rest = w2 > 1e-12 ? (w2 - so - avg(rt, sk)) / w2 : 0,
                dO = rest * icmRest(qo, qk),
                dk = rest - dO;
              so += dO * w2;
              for (let i = 0; i < 169; i++) {
                uT[0][i] = Mt[i] * x.KW[o];
                uT[1][i] = Mt[i] * (x.T.a[o] + (go[0] + go[1] * dO) * x.T.b[o]) + go[1] * s3[i] * x.T.b[o];
                uT[2][i] = (Mt[i] - Md[i]) * x.OT[o] + Md[i] * x.AK[o] + Ed[i] * (x.AO[o] - x.AK[o]);
                io[i] += sT[0][i] * uT[0][i] + sT[1][i] * uT[1][i] + sT[2][i] * uT[2][i];
                pi[i] += Mt[i];
              }
              visit('T' + key, ['F', 'C', 'J'], uT, Mt, r);
              const uD = [Vz(), Vz()],
                a = x.T.a[k] + x.T.b[k],
                b = -x.T.b[k];
              for (let j = 0; j < 169; j++) {
                uD[0][j] = M3[j] * x.OT[k];
                uD[1][j] = M3[j] * x.AO[k] + E3[j] * (x.AK[k] - x.AO[k]);
                let v =
                  (M0[j] - M2[j] - M3[j]) * x.KW[k] +
                  M2[j] * (a + (gk[0] + gk[1] * dk) * b) +
                  gk[1] * sk[j] * b +
                  sD[0][j] * uD[0][j] +
                  sD[1][j] * uD[1][j];
                if (wk) v = (1 - wk) * v + wk * M0[j] * x.wT;
                uB[qi][j] = v;
              }
              visit('D' + key, ['F', 'C'], uD, M3, rt);
              const p2 = w2 / rs,
                p3 = avg(r3, Mt) / rs,
                pd = avg(r3, Md) / rs,
                wd = avg(r3, Ed) / rs;
              so /= rs;
              pin += pt;
              for (let p = 0; p < n; p++)
                by[p] +=
                  (pt - p2 - p3) * x.KW[p] +
                  p2 * x.T.a[p] +
                  icmPart(p, o, k, p2, so, go, gk) * x.T.b[p] +
                  (p3 - pd) * x.OT[p] +
                  (pd - wd) * x.AK[p] +
                  wd * x.AO[p];
            } else if (q === 'J') {
              const rj = Float64Array.from(sB[qi], y => y + ICM_TREM),
                sJ = get('J' + key, ['F', 'C']),
                [Mj, Ej] = mv(rj),
                r2 = r.map((y, i) => y * sJ[1][i]),
                [M2, E2] = mv(r2),
                uJ = [Vz(), Vz()],
                pj = avg(r, Mj) / rs;
              for (let i = 0; i < 169; i++) {
                uJ[0][i] = Mj[i] * x.KW[o];
                uJ[1][i] = Mj[i] * x.AK[o] + Ej[i] * (x.AO[o] - x.AK[o]);
                io[i] += sJ[0][i] * uJ[0][i] + sJ[1][i] * uJ[1][i];
                pi[i] += Mj[i];
              }
              visit('J' + key, ['F', 'C'], uJ, Mj, r);
              for (let j = 0; j < 169; j++) {
                let v = (M0[j] - M2[j]) * x.KW[k] + M2[j] * x.AO[k] + E2[j] * (x.AK[k] - x.AO[k]);
                if (wk) v = (1 - wk) * v + wk * M0[j] * (x.wl + ICM_EW[j] * (x.ww - x.wl));
                uB[qi][j] = v;
              }
              const p2 = avg(r2, Mj) / rs,
                w2 = avg(r2, Ej) / rs;
              pin += pj;
              for (let p = 0; p < n; p++) by[p] += (pj - p2) * x.KW[p] + (p2 - w2) * x.AK[p] + w2 * x.AO[p];
            }
          });
        }
        visit('B' + key, x.acts, uB, M0, null);
        for (let p = 0; p < n; p++) X[p] = by[p] + Math.max(0, 1 - pin) * X[p];
        stk[k] = [io, pi];
      }
      /* Eröffner: der Reihe nach, bis jemand antwortet */
      const none = new Float64Array(169).fill(1);
      for (let k = o + 1; k < n; k++) {
        const [io, pi] = stk[k];
        for (let i = 0; i < 169; i++) {
          U[i] += none[i] * io[i];
          none[i] *= Math.max(0, 1 - pi[i]);
        }
      }
      for (let i = 0; i < 169; i++) U[i] += none[i] * A.steal[o];
      let fr = 0;
      for (let i = 0; i < 169; i++) fr += NCc[i] * sA[ai + 1][i];
      add(Yn, fr / 1326, X);
    });
    visit('A' + o, acts, uA, null, null);
    Y = Yn;
  }
}
/* Satellite (alle Preise gleich): Ein großer Stack hat sein Ticket fast sicher, ein Big Blind mehr ist ihm nichts wert. Maß ist dort der
   Durchschnittswert eines Big Blinds im Turnier. */
const icmFlat = P => P.length > 1 && P.every(x => x === P[0]);
function icmBB(tr, p) {
  const P = tr.sc.pays;
  if (icmFlat(P)) return (P[0] * P.length) / tr.sc.st.concat(tr.sc.field || []).reduce((x, y) => x + y, 0);
  const a = tr.sc.st.slice(),
    b = tr.sc.st.slice();
  a[p] += 1;
  b[p] -= 1;
  return (tr.V(a)[p] - tr.V(b)[p]) / 2;
}
/* Bubble-Faktor h gegen v bei All-in um den kleineren Stack: Verlust / Gewinn in Preisgeld */
function icmBF(tr, h, v) {
  const S = tr.sc.st,
    e = Math.min(S[h], S[v]),
    w = S.slice(),
    l = S.slice();
  w[h] += e;
  w[v] -= e;
  l[h] -= e;
  l[v] += e;
  const V0 = tr.V0[h];
  return (V0 - tr.V(l)[h]) / (tr.V(w)[h] - V0);
}
/*ICM-ENGINE-END*/
