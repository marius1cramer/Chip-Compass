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
   Druck eines Spielers = nötige Equity für ein All-in − ½ (0 = Chips). Ergebnis: Anteil = f[0] + f[1] × Anteil in Chips, ip = in Position.
   rolle: nur bei gecallten Raises und Limps, −1 = Eröffner, 1 = Antwortender. Diese Pots haben seit Version 153 eigene Werte (D.call), weil der
   Eröffner sonst im Schnitt zu wenig und der Antwortende zu viel bekam. Ohne rolle (3-Bet- und 4-Bet-Pots) gelten die gemeinsamen. */
const icmNeed = (F, p, win, lose) => (F.a[p] + F.b[p] / 2 - lose[p]) / (win[p] - lose[p]) - 0.5;
function icmPress(ip, me, op, spr, rolle) {
  const D = ICM_ANT.druck,
    W = rolle ? D.call : D,
    R = rolle ? W.rolle : [0, 0],
    y = Math.max(D.spr[0], Math.min(D.spr[1], spr)),
    x = Math.log(y / 3.3),
    h = Math.min(1, spr / 3),
    q = h * Math.max(0, Math.min(0.35, me)),
    r = h * Math.max(0, Math.min(0.35, op)),
    m = W.ich,
    v = W.gegner,
    z = ip ? 1 : -1,
    /* Steigung nie unter 0,15 (gemessen bei höchstem Druck im Satellite: 0,13), sonst wären schlechtere Hände mehr wert als bessere */
    k = Math.max(-0.85, q * (m[1] + x * m[3] + z * m[5]) + r * (v[1] + x * v[3] + z * v[5]));
  return [q * (m[0] + x * m[2] + z * m[4]) + r * (v[0] + x * v[2] + z * v[4]) + (rolle || 0) * (q * R[0] + r * R[1]) - k / 2, 1 + k];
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
  const tr = {sc, n, V, V0: V(S), walk: null, opens: [], res: null, flat: null};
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
  Object.assign(tr, {res, flat});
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
    /* rs auch für Raises, die erst icmZusatz() ergänzt */
    O.rs = rs;
    O.bau = A => {
      A.steal = res(o, -1, A.os, 0, o);
      A.k = [];
      for (let k = o + 1; k < n; k++) {
        const eff = Math.min(av(o), av(k)),
          kIP = !hu && (k < n - 2 || sb),
          nb = n - 1 - k,
          x = {k, eff, nb, kIP, wake: 0, sq: 0};
        A.k[k] = x;
        x.AO = res(o, k, eff, eff, o);
        x.AK = res(o, k, eff, eff, k);
        /* Aufwachen dahinter: All-in gegen m, die Chips von o liegen tot im Pot */
        if (nb) {
          x.auf = [];
          x.oft = [];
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
            x.auf[m] = [mk(k), mk(m)];
          }
          icmWach(x, n);
        }
        if (A.jam) {
          x.acts = ['F', 'C'];
          continue;
        }
        const tb = A.a === 'L' ? 3.5 : r5(A.os * (k === n - 1 ? (hu ? 3.2 : sb ? 3 : 4) : k === n - 2 ? 3.8 : 3));
        x.tb = tb;
        x.acts = ['F', 'C'];
        const mitT = tb <= 0.4 * eff && eff >= 20;
        if (mitT) x.acts.push('T');
        if (eff <= 40) x.acts.push('J');
        x.KW = res(o, k, A.os, live(k), k);
        x.C = flat(o, k, A.os);
        x.Sk = icmAnt('CK', kIP, x.C.spr);
        x.So = icmAnt('CO', !kIP, x.C.spr);
        const press = (F, call) => {
          const po = icmNeed(F, o, x.AO, x.AK),
            pk = icmNeed(F, k, x.AK, x.AO);
          F.fo = icmPress(!kIP, po, pk, F.spr, call && -1);
          F.fk = icmPress(kIP, pk, po, F.spr, call && 1);
        };
        press(x.C, true);
        x.press = press;
        if (nb) {
          const lo = c => {
            const s = base.slice();
            s[o] = av(o) - A.os;
            s[k] = av(k) - c;
            s[n - 1] += dead0 - live(o) - live(k) + A.os + c;
            return V(s)[k];
          };
          x.wC = lo(A.os);
          x.lo = lo;
        }
        /* 3-Bet auf t: eigene Funktion, weil icmZusatzDrei sie auch nachträglich braucht */
        x.bauT = t => {
          x.tb = t;
          if (nb) x.wT = x.lo(t);
          x.OT = res(o, k, A.os, t, o);
          x.T = flat(o, k, t);
          press(x.T);
          x.Sk3 = icmAnt('TK', kIP, x.T.spr);
          x.So3 = icmAnt('TO', !kIP, x.T.spr);
        };
        if (mitT) x.bauT(tb);
      }
      return A;
    };
    O.acts.forEach(O.bau);
  }
  return tr;
}
/* ---------- Aktionen, die nicht in der Lösung stehen, aber als Knopf angeboten werden (Version 149) ----------
   All-in über 25 bb beim Eröffnen und über 40 bb gegen einen Raise, kleiner Raise unter 8 bb. Häufigkeit 0. Für den EV stellen sich die Gegner
   auf die Hände ein, für die diese Aktion besser wäre als die beste Aktion der Lösung (kleines Gleichgewicht, der Rest der Lösung bleibt fest).
   Geprüft an Situationen, in denen das All-in in der Lösung steht: Abweichung im Median 0,003 bb, bei 90 % der knappen Hände unter 0,04 bb. */
/* Was fehlt? Beim Eröffnen J oder R, gegen einen Raise J. Ein Raise unter zwei Raise-Größen Stack wäre praktisch schon das All-in. */
function icmFehlt(tr, S) {
  if (S.t === 'rfi') {
    const O = tr.opens[S.o],
      da = q => O.acts.some(z => z.a === q);
    return ['R', 'J'].filter(q => !da(q) && (q === 'J' || O.e1 >= 2 * O.rs));
  }
  if (S.t === 'open' && S.a.jam) return Object.keys(icmIsoGr(tr, S.a, S.k)).filter(q => !S.x.acts.includes(q));
  if (S.t === 'open') return ['T', 'J'].filter(q => !S.x.acts.includes(q) && (q === 'J' || icmDreiGr(S.a, S.x)));
  return S.key[0] === 'T' && S.t === '3bet' && !S.acts.includes('Q') && icmVierGr(S.a, S.x) ? ['Q'] : [];
}
/* Größe einer ergänzten 3-Bet bzw. 4-Bet: höchstens der halbe Stack, mindestens der kleinste erlaubte Raise; 0 = geht nur als All-in */
const icmHalb = e => Math.floor(e) / 2,
  icmDreiGr = (a, x) => {
    const t = Math.min(x.tb, icmHalb(x.eff));
    return t >= 2 * a.os ? t : 0;
  },
  icmVierGr = (a, x) => {
    const t = Math.min(Math.round(2.3 * x.tb * 2) / 2, icmHalb(x.eff));
    return t >= 2 * x.tb - a.os ? t : 0;
  };
/* Eröffnen mit q (R oder J) in den Baum setzen; Rückgabe: die Aktion */
function icmZusatzAst(tr, o, q) {
  const O = tr.opens[o],
    A = O.bau(q === 'J' ? {a: 'J', os: O.e1, jam: true} : {a: 'R', os: O.rs});
  O.acts.push(A);
  return A;
}
/* Antworten auf diese Eröffnung: {Entscheidung: {acts, s}}, dazu unter A+o die Range, die so eröffnen würde.
   statt = Wert je Hand, wenn der Eröffner etwas anderes tut */
function icmZusatzOpen(tr, o, A, statt, bis) {
  const L = icmLoeser(
    Object.assign({}, tr, {
      statt,
      opens: tr.opens.map(O => ({o: O.o, e1: O.e1, acts: O.o === o ? [A] : []}))
    })
  );
  L.lauf(bis || 150);
  return L.loesung();
}
/* Spieler k 3-bettet gegen die Eröffnung r von o, wo die Lösung das nicht vorsieht: {T, D, B} = Antwort von o [F, C, J], von k auf das
   4-Bet-All-in [F, C] und Range von k [F, C, T]. statt = Wert der besten anderen Aktion je Hand */
function icmZusatzDrei(tr, A, k, o, r, statt) {
  const x = Object.assign({}, A.k[k], {acts: ['F', 'C', 'T'], statt}),
    ks = [];
  ks[k] = x;
  const A2 = Object.assign({}, A, {k: ks}),
    t2 = Object.assign({}, tr, {opens: tr.opens.map(O => ({o: O.o, e1: O.e1, acts: O.o === o ? [A2] : []}))}),
    L = icmLoeser(t2, {['A' + o]: [r.map(y => 1 - y), r]}, {o, k});
  L.lauf(400); /* 150 sind zu wenig: 0,29 bb Abweichung im Median, mit 600 noch 0,04 */
  const s = L.loesung(),
    key = o + A.a + k;
  return {T: s['T' + key].s, D: s['D' + key].s, B: s['B' + key].s};
}
/* Kleine 4-Bet von o auf z gegen die 3-Bet-Range t von k (die Lösung kennt dort nur Fold, Call und All-in).
   R = {q: Range von o, k: Antwort von k [F, C, J], c: Call von o gegen dessen All-in}. Ohne R wird es gelöst (statt = Wert der besten
   anderen Aktion von o je Hand), mit R nur bewertet, z. B. in Chips. Der Call wird mit den Anteilen aus 3-Bet-Pots gerechnet.
   Rückgabe: R, u = Wert der 4-Bet je Hand, w = Wert von [Fold, Call] gegen das All-in, rj = All-in-Range von k */
function icmZusatzVier(tr, x, o, k, z, t, R, statt) {
  const Vz = () => new Float64Array(169),
    mv = v => [icmMV(ICM_WF, v, Vz()), icmMV(ICM_WE, v, Vz())],
    rt = Float64Array.from(t, y => y + ICM_TREM),
    [Mt] = mv(rt),
    F = tr.flat(o, k, z),
    So = icmAnt('TO', !x.kIP, F.spr),
    Sk = icmAnt('TK', x.kIP, F.spr),
    los = tr.res(o, k, z, x.eff, k),
    neu = !R;
  x.press(F);
  if (neu) R = {q: Vz().fill(0.3), k: [Vz().fill(0.4), Vz().fill(0.3), Vz().fill(0.3)], c: Vz().fill(0.5)};
  const u = Vz(),
    w = [Vz(), Vz()];
  let rj;
  const T = neu ? 150 : 0;
  for (let n = 0; n <= T; n++) {
    const g = 2 / (n + 2),
      rq = R.q.map(y => y + ICM_TREM),
      rc = rt.map((y, j) => y * R.k[1][j]);
    rj = rt.map((y, j) => y * R.k[2][j] + 1e-7);
    const [Mq, Eq] = mv(rq),
      [Mc, Ec] = mv(rc),
      [Mj, Ej] = mv(rj),
      [M2, E2] = mv(rq.map((y, i) => y * R.c[i])),
      qo = icmMoments(rq, Mc, Ec),
      qk = icmMoments(rc, Mq, Eq),
      so = icmShare(So, Mc, Ec, qo, qk),
      sk = icmShare(Sk, Mq, Eq, qk, qo);
    let a = 0,
      b = 0;
    for (let i = 0; i < 169; i++) {
      a += ICM_NC[i] * rq[i] * so[i];
      b += ICM_NC[i] * rc[i] * sk[i];
    }
    const rest = qo[0] > 1e-12 ? (qo[0] - a - b) / qo[0] : 0,
      dO = rest * icmRest(qo, qk),
      dk = rest - dO,
      {fo, fk} = F;
    for (let i = 0; i < 169; i++) {
      w[0][i] = Mj[i] * los[o];
      w[1][i] = Mj[i] * x.AK[o] + Ej[i] * (x.AO[o] - x.AK[o]);
      u[i] =
        (Mt[i] - Mc[i] - Mj[i]) * x.OT[o] +
        Mc[i] * (F.a[o] + (fo[0] + fo[1] * dO) * F.b[o]) +
        fo[1] * so[i] * F.b[o] +
        (1 - R.c[i]) * w[0][i] +
        R.c[i] * w[1][i];
    }
    if (n === T) break;
    for (let j = 0; j < 169; j++) {
      const e = [
          Mq[j] * x.OT[k],
          Mq[j] * (F.a[k] + F.b[k] - (fk[0] + fk[1] * dk) * F.b[k]) - fk[1] * sk[j] * F.b[k],
          (Mq[j] - M2[j]) * los[k] + M2[j] * x.AO[k] + E2[j] * (x.AK[k] - x.AO[k])
        ],
        m = e.indexOf(Math.max(...e));
      for (let y = 0; y < 3; y++) R.k[y][j] += g * ((y === m ? 1 : 0) - R.k[y][j]);
    }
    for (let i = 0; i < 169; i++) {
      R.q[i] += g * ((u[i] > Mt[i] * statt[i] ? 1 : 0) - R.q[i]);
      R.c[i] += g * ((w[1][i] > w[0][i] ? 1 : 0) - R.c[i]);
    }
  }
  const nj = icmMV(ICM_WF, rj, Vz());
  return {R, z, rj, u: u.map((v, i) => v / Mt[i]), w: w.map(v => v.map((y, i) => y / nj[i]))};
}
/* Spieler k geht über die Eröffnung r von o All-in: Antwort von o [Fold, Call]. statt = Wert der besten anderen Aktion je Hand */
function icmZusatzJam(x, k, o, r, statt) {
  const Vz = () => new Float64Array(169),
    mv = v => [icmMV(ICM_WF, v, Vz()), icmMV(ICM_WE, v, Vz())],
    rr = Float64Array.from(r, y => y + ICM_TREM),
    [M0, E0] = mv(rr),
    rj = Vz().fill(0.2),
    c = Vz().fill(0.5);
  for (let t = 0; t < 150; t++) {
    const w = 2 / (t + 2),
      [M2, E2] = mv(rr.map((y, i) => y * c[i])),
      [Mj, Ej] = mv(rj.map(y => y + ICM_TREM));
    for (let i = 0; i < 169; i++) {
      let v = (M0[i] - M2[i]) * x.KW[k] + M2[i] * x.AO[k] + E2[i] * (x.AK[k] - x.AO[k]);
      if (x.nb) v = (1 - x.wake) * v + x.wake * M0[i] * (x.wl + ICM_EW[i] * (x.ww - x.wl));
      const call = Mj[i] * x.AK[o] + Ej[i] * (x.AO[o] - x.AK[o]);
      rj[i] += w * ((v > M0[i] * statt[i] ? 1 : 0) - rj[i]);
      c[i] += w * ((call > Mj[i] * x.KW[o] ? 1 : 0) - c[i]);
    }
  }
  return [c.map(y => 1 - y), c];
}
/* ---------- Gegen ein All-in selbst raisen oder All-in gehen, während noch Spieler hinter k sind (Version 152) ----------
   Die Lösung kennt dort nur Fold und Call. icmIso bewertet den Einsatz z von k in einem kleinen Spiel: Jeder Spieler m dahinter foldet, callt
   mit (C) oder geht All-in (J), k antwortet darauf mit Fold oder Call. Auf den Call der Lösung angewendet (z = All-in des Eröffners) kommt der
   Vergleichswert heraus: Als EV zählt der Call der Lösung plus der Unterschied zwischen beiden. */
/* Größen, die zur Wahl stehen: I = Raise, höchstens der halbe Stack; J = All-in */
function icmIsoGr(tr, A, k) {
  const {n, sc} = tr,
    av = p => sc.st[p] - (p === n - 1 ? (sc.ante == null ? 1 : sc.ante) : 0),
    os = A.os,
    e = Math.min(av(k), Math.max(0, ...Array.from({length: n - 1 - k}, (_, i) => av(k + 1 + i)))),
    z = Math.max(2 * os - 1, Math.round(2.2 * os * 2) / 2),
    o = {};
  if (e > os + 1e-9) {
    if (z <= e / 2) o.I = z;
    o.J = e;
  }
  return o;
}
/* Wer hat von dreien die beste Hand? Aus den Equitys zu zweit: [a, b, c] */
const icmDrei = (ab, ac, bc) => {
  const x = ab * ac,
    y = (1 - ab) * bc,
    z = (1 - ac) * (1 - bc),
    s = x + y + z || 1;
  return [x / s, y / s, z / s];
};
/* Wahrscheinlichkeiten der Ausgänge [k vorn, o vor k, o vor m, m vor k, m vor o] aus den Equitys zu zweit */
const icmAus = (ko, km, om) => {
  const [k, o, m] = icmDrei(ko, km, om),
    a = o > 1e-9 ? Math.max(0, Math.min(1, (km - k) / o)) : 0,
    b = m > 1e-9 ? Math.max(0, Math.min(1, (ko - k) / m)) : 0;
  return [k, o * a, o * (1 - a), m * b, m * (1 - b)];
};
/* r = All-in-Range von o, t = Range von k mit diesem Einsatz (null: wird gesucht, gut = Wert der besten anderen Aktion je Hand).
   R = fertige Strategien, dann wird nur bewertet. Rückgabe: {R, u = Wert je Hand, fold = Anteil, zu dem alle dahinter folden} */
function icmIso(tr, o, A, k, r, z, t, gut, R) {
  const {n, sc, V} = tr,
    ante = sc.ante == null ? 1 : sc.ante,
    live = p => (p === n - 2 ? 0.5 : p === n - 1 ? 1 : 0),
    av = p => sc.st[p] - (p === n - 1 ? ante : 0),
    base = sc.st.map((s, p) => s - live(p) - (p === n - 1 ? ante : 0)),
    Vz = () => new Float64Array(169),
    /* Equity je Hand gegen eine Range: [Gewicht, Equity] */
    ge = v => {
      const M = icmMV(ICM_WF, v, Vz()),
        E = icmMV(ICM_WE, v, Vz());
      return [M, E.map((x, i) => (M[i] > 1e-12 ? x / M[i] : 0.5))];
    },
    mean = (v, M, x) => {
      let a = 0,
        b = 0;
      for (let i = 0; i < 169; i++) {
        const w = ICM_NC[i] * v[i] * M[i];
        a += w * x[i];
        b += w;
      }
      return b > 1e-12 ? a / b : 0.5;
    },
    /* Endstände: c = Einsätze [[Spieler, Betrag], …], rang = Reihenfolge am Showdown (wer gefoldet hat, fehlt) */
    ende = (c, rang) => {
      const s = base.slice();
      let dead = ante + 1.5;
      for (const [p, x] of c) {
        s[p] = av(p) - x;
        dead -= live(p);
      }
      let vor = 0;
      for (const l of [...new Set(c.map(x => x[1]))].sort((x, y) => x - y)) {
        const topf = c.reduce((w, x) => w + Math.max(0, Math.min(x[1], l) - vor), dead),
          g = rang.find(p => c.find(x => x[0] === p)[1] >= l - 1e-9);
        s[g === undefined ? c.find(x => x[1] >= l - 1e-9)[0] : g] += topf;
        dead = 0;
        vor = l;
      }
      return V(s);
    },
    os = A.os,
    bb = icmBB(tr, k),
    allin = z >= av(k) - 1e-9 || z >= Math.max(...Array.from({length: n - 1 - k}, (_, i) => av(k + 1 + i))) - 1e-9,
    drei = (zk, m, zm) => {
      const c = [
        [o, os],
        [k, zk],
        [m, zm]
      ];
      return [[k, o, m], [o, k, m], [o, m, k], [m, k, o], [m, o, k]].map(x => ende(c, x));
    },
    zu2 = [ende([[o, os], [k, z]], [k, o]), ende([[o, os], [k, z]], [o, k])],
    ms = [];
  for (let m = k + 1; m < n; m++) {
    const x = {m, C: drei(z, m, Math.min(z, av(m)))};
    if (!allin && av(m) > z + 1e-9) {
      const e = Math.min(av(k), av(m));
      x.J = drei(e, m, e);
      x.F = [[m, o], [o, m]].map(g => ende([[o, os], [k, z], [m, av(m)]], g));
    }
    ms.push(x);
  }
  const rr = Float64Array.from(r, y => y + ICM_TREM),
    [M0, e0] = ge(rr) /* jede Hand gegen die Range von o */,
    neu = !R,
    u = Vz(),
    T = neu ? 80 : 0;
  let fold = 1;
  if (neu)
    R = {
      t: t ? Float64Array.from(t) : Vz().fill(0.3),
      m: ms.map(x => ({C: Vz().fill(0.1), J: Vz().fill(x.J ? 0.05 : 0), c: Vz().fill(0.5)}))
    };
  for (let it = 0; it <= T; it++) {
    const g = 2 / (it + 2),
      rt = R.t.map(y => y + ICM_TREM),
      [Mt, et] = ge(rt),
      ko = mean(rt, M0, e0),
      none = Vz().fill(1),
      neuM = [];
    u.fill(0);
    fold = 1;
    ms.forEach((x, y) => {
      const s = R.m[y],
        m = x.m,
        [Mc, ec] = ge(s.C),
        omC = 1 - mean(s.C, M0, e0),
        J = x.J && ge(s.J),
        omJ = J ? 1 - mean(s.J, M0, e0) : 0,
        best = J && Vz();
      for (let i = 0; i < 169; i++) {
        const w = icmAus(e0[i], ec[i], omC);
        let v = 0;
        for (let q = 0; q < 5; q++) v += w[q] * x.C[q][k];
        v *= Mc[i];
        if (J) {
          const p = icmAus(e0[i], J[1][i], omJ),
            f = (1 - omJ) * x.F[0][k] + omJ * x.F[1][k];
          let c = 0;
          for (let q = 0; q < 5; q++) c += p[q] * x.J[q][k];
          best[i] = c > f ? 1 : 0;
          v += J[0][i] * (s.c[i] * c + (1 - s.c[i]) * f);
        }
        u[i] += none[i] * v;
        none[i] *= Math.max(0, 1 - Mc[i] - (J ? J[0][i] : 0));
      }
      if (it === T) {
        fold *= 1 - icmFreq169(s.C) - icmFreq169(s.J);
        return;
      }
      /* Antwort von m */
      const rc = J && rt.map((v, i) => v * s.c[i]),
        [Mr, er] = J ? ge(rc) : [],
        koJ = J ? mean(rc, M0, e0) : 0,
        a = [Vz(), Vz(), Vz()],
        vf = ko * zu2[0][m] + (1 - ko) * zu2[1][m];
      for (let j = 0; j < 169; j++) {
        const w = icmAus(ko, 1 - et[j], 1 - e0[j]);
        let c = 0,
          v = -1e9;
        for (let q = 0; q < 5; q++) c += w[q] * x.C[q][m];
        if (J) {
          const pc = Mt[j] > 1e-12 ? Mr[j] / Mt[j] : 0,
            p = icmAus(koJ, 1 - er[j], 1 - e0[j]);
          v = 0;
          for (let q = 0; q < 5; q++) v += p[q] * x.J[q][m];
          v = pc * v + (1 - pc) * (e0[j] * x.F[0][m] + (1 - e0[j]) * x.F[1][m]);
        }
        a[v > c && v > vf ? 2 : c > vf ? 1 : 0][j] = 1;
      }
      neuM.push([a[1], a[2], best]);
    });
    for (let i = 0; i < 169; i++) u[i] += none[i] * (e0[i] * zu2[0][k] + (1 - e0[i]) * zu2[1][k]);
    if (it === T) break;
    neuM.forEach(([c, j, b], y) => {
      const s = R.m[y];
      for (let i = 0; i < 169; i++) {
        s.C[i] += g * (c[i] - s.C[i]);
        s.J[i] += g * (j[i] - s.J[i]);
        if (b) s.c[i] += g * (b[i] - s.c[i]);
      }
    });
    /* weiche Grenze (0,15 bb): Auch wenn der Einsatz nie der beste Zug ist, rechnen die anderen mit den Händen, die am wenigsten verlieren */
    if (!t) for (let i = 0; i < 169; i++) R.t[i] += g * (Math.min(1, Math.exp((u[i] - gut[i]) / bb / 0.15)) - R.t[i]);
  }
  return {R, z, u, fold};
}
const icmFreq169 = v => v.reduce((s, x, i) => s + x * ICM_NC[i], 0) / 1326;
/* Heads-up (n=2): der SB ist der Dealer, eröffnet preflop und ist ab dem Flop in Position. */
/* Strategien: s.A[o][a], s.B[o|a|k][F,C,T,J], s.T (o gegen 3-Bet) [F,C,J], s.J (o gegen All-in) [F,C], s.D (k gegen 4-Bet-All-in) [F,C] */
/* Risiko, dass hinter x.k noch jemand aufwacht: höchstens ICM_WAKE je Spieler (gegen Raise und Call ICM_SQ), aber nie öfter, als er in der
   Lösung selbst gegen den Eröffner callt oder raist (oft(m); seit Version 153). Kurz vor den Tickets eines Satellites folden Spieler dahinter fast
   alles, mit festen 3 % callten Short Stacks dort zu selten. Setzt wake, sq und die Werte ww/wl (gewonnen/verloren), je Durchgang neu. */
function icmWach(x, n, oft) {
  let a = 1,
    b = 1,
    z = 0,
    w = 0,
    l = 0;
  for (let m = x.k + 1; m < n; m++) {
    const f = oft ? oft(m) : 1,
      /* nie ganz 0, damit ww/wl bestimmt sind */
      p = Math.max(1e-6, Math.min(ICM_WAKE, f));
    a *= 1 - p;
    b *= 1 - Math.min(ICM_SQ, f);
    z += p;
    w += p * x.auf[m][0];
    l += p * x.auf[m][1];
  }
  x.wake = 1 - a;
  x.sq = 1 - b;
  x.ww = w / z;
  x.wl = l / z;
}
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
      for (let i = 0; i < 169; i++) uA[0][i] = tr.statt ? tr.statt[i] : v; /* statt: siehe icmZusatzOpen */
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
        if (only && only.k > 0 && k !== only.k) continue;
        const x = A.k[k],
          key = o + A.a + k,
          sB = get('B' + key, x.acts),
          uB = x.acts.map(() => Vz()),
          by = new Float64Array(n);
        /* im Teilbaum nur mit k (icmZusatzDrei) bleiben die Werte aus dem letzten ganzen Durchgang */
        if (x.nb && A.k[k + 1])
          icmWach(x, n, m => {
            const sm = get('B' + o + A.a + m, A.k[m].acts);
            if (!sm) return 1;
            /* gegen ein All-in zählen Calls, gegen Raise und Limp nur 3-Bets und All-ins */
            let f = 0;
            for (let a = A.jam ? 1 : 2; a < sm.length; a++) f += icmFreq169(sm[a]);
            /* beim Lösen das Mittel über die Durchgänge (tr.mittel = Gewicht des neuen), sonst pendeln manche Satellites */
            if (tr.mittel) f = x.oft[m] = (x.oft[m] || 0) * (1 - tr.mittel) + f * tr.mittel;
            return f;
          });
        const wk = x.wake;
        let pin = 0;
        const io = Vz(),
          pi = Vz();
        {
          const v = X[k];
          for (let j = 0; j < 169; j++) uB[0][j] = M0[j] * (x.statt ? x.statt[j] : v);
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
        if (!stk[k]) continue;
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
