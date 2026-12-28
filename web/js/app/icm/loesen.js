/* ---------- ICM-Situation vor dem Flop lösen (Version 144, vorher nur in werkzeuge/icm) ----------
   Rechnet mit engine.js; dieselbe Datei nutzen die Werkzeuge, der Rechner für „Eigenes Turnier“ in der App (Web Worker) und die Batch-Datei.
   Verfahren: CFR+ mit Durchschnitt, spätere Durchgänge zählen mehr. lauf() kann beliebig oft weiterrechnen. */
/* fest: Strategien, die nicht mitgelernt werden; only wie in icmPass */
function icmLoeser(tr, fest, only) {
  const K = new Map();
  let t = 0;
  const get = (key, acts) => {
    if (fest && fest[key]) return fest[key];
    let x = K.get(key);
    if (!x) {
      const leer = () => acts.map(() => new Float64Array(169));
      x = {
        acts,
        reg: leer(),
        sum: leer(),
        next: leer(),
        s: acts.map(() => new Float64Array(169).fill(1 / acts.length))
      };
      K.set(key, x);
    }
    return x.s;
  };
  return {
    durchgaenge: () => t,
    lauf(bis) {
      while (t < bis) {
        t++;
        const w = t * t;
        tr.mittel = 3 / (t + 2);
        icmPass(tr, get, (key, acts, u, den, own) => {
          const x = K.get(key);
          if (!x) return;
          const m = acts.length;
          for (let i = 0; i < 169; i++) {
            const g = w * ((own ? own[i] : 1) + 1e-4);
            let ev = 0,
              z = 0;
            for (let a = 0; a < m; a++) {
              x.sum[a][i] += g * x.s[a][i];
              ev += x.s[a][i] * u[a][i];
            }
            for (let a = 0; a < m; a++) {
              const v = Math.max(0, x.reg[a][i] + u[a][i] - ev);
              x.reg[a][i] = v;
              z += v;
            }
            for (let a = 0; a < m; a++) x.next[a][i] = z > 1e-15 ? x.reg[a][i] / z : 1 / m;
          }
        }, only);
        for (const x of K.values()) [x.s, x.next] = [x.next, x.s];
      }
      tr.mittel = 0;
    },
    /* Durchschnitt über alle Durchgänge: {Entscheidung: {acts, s: [Häufigkeit je Hand, je Aktion]}} */
    loesung() {
      const out = {};
      for (const [k, x] of K) {
        const m = x.acts.length,
          s = x.acts.map(() => new Float64Array(169));
        for (let i = 0; i < 169; i++) {
          let z = 0;
          for (let a = 0; a < m; a++) z += x.sum[a][i];
          for (let a = 0; a < m; a++) s[a][i] = z > 0 ? x.sum[a][i] / z : 1 / m;
        }
        out[k] = {acts: x.acts, s};
      }
      return out;
    }
  };
}
/* Anteil der Hände (Eröffnen und Antwort auf Raise/Limp), bei denen die Lösung noch über 0,05 bb verschenkt */
function icmOffen(tr, str) {
  let n = 0,
    x = 0;
  icmPass(
    tr,
    k => str[k].s,
    (k, acts, u, den) => {
      if (!/^(A|B\d+[RL])/.test(k)) return;
      const bb = icmBB(tr, +k.match(/(\d+)$/)[1]);
      for (let i = 0; i < 169; i++) {
        let m = -1e9,
          e = 0;
        for (let a = 0; a < acts.length; a++) {
          m = Math.max(m, u[a][i]);
          e += str[k].s[a][i] * u[a][i];
        }
        n++;
        if ((m - e) / (den ? den[i] : 1) / bb > 0.05) x++;
      }
    }
  );
  return x / n;
}
/* Häufigkeiten in 5-%-Schritten als Buchstaben A–U, gleiche Nachbarn zusammengefasst (Gegenstück: preDec) */
const icmKurz = v =>
  Array.from(v, f => String.fromCharCode(65 + Math.round(Math.max(0, Math.min(1, f)) * 20)))
    .join('')
    .replace(/(.)\1{2,}/g, (m, c) => c + m.length);
/* Eine Situation rechnen: c = {st, field}, preise = Preis je Platz, ab = Durchgänge mindestens. Manche Situationen pendeln und brauchen mehr
   (höchstens 20.000). melden(Durchgänge, Ziel) zwischendurch. Fold wird nicht gespeichert, es ergibt sich aus dem Rest. */
function icmRechne(c, preise, ab, melden) {
  const tr = icmTree({n: c.st.length, st: c.st, field: c.field, pays: preise}),
    L = icmLoeser(tr);
  let ziel = ab || 2500,
    str,
    offen;
  for (;;) {
    while (L.durchgaenge() < ziel) {
      L.lauf(Math.min(ziel, L.durchgaenge() + 50));
      if (melden) melden(L.durchgaenge(), ziel);
    }
    str = L.loesung();
    offen = icmOffen(tr, str);
    if (ziel >= 20000 || offen <= 0.01) break;
    ziel = Math.min(20000, ziel * 3);
  }
  const s = {};
  for (const k in str) s[k] = str[k].s.slice(1).map(icmKurz).join(',');
  return {s, n: ziel, offen, tr, str};
}
/*ICM-SOLVE-END*/
