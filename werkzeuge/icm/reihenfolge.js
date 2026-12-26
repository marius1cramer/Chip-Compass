/* Prüft die ICM-Lösungen auf unlogische Reihenfolgen: Eine klar schlechtere Hand (Regeln aus charts/dominanz.js, z. B. 44 gegen 55) darf nicht
   öfter gespielt werden und keinen höheren EV haben als die bessere.  Aufruf: node werkzeuge/icm/reihenfolge.js [nur diese, z. B. pb13,f59] */
const E = require('./laden.js'),
  {readData, decode} = require('../app.js'),
  {PAIRS, nm} = require('../charts/dominanz.js');
const D = readData('icm-situationen'),
  only = process.argv[2] && process.argv[2].split(',');
const pays = c => (c.pv || D.pays.find(x => x.k === c.pk)).p.flatMap(([n, v]) => Array(n).fill(v));
const sum = {};
for (const id of only || Object.keys(D.sc)) {
  const c = D.sc[id],
    tr = E.icmTree({n: c.st.length, st: c.st, field: c.field, pays: pays(c)}),
    s = {};
  for (const k in c.s) {
    const a = c.s[k].split(',').map(decode);
    s[k] = [a[0].map((_, i) => Math.max(0, 1 - a.reduce((x, y) => x + y[i], 0))), ...a];
  }
  E.icmPass(
    tr,
    k => s[k],
    (k, acts, u, den) => {
      const t = k[0];
      if (t !== 'A' && t !== 'B') return;
      const p = t === 'A' ? +k.slice(1) : +k.match(/^B\d+[A-Z](\d+)$/)[1],
        bb = E.icmBB(tr, p),
        z = (sum[t] = sum[t] || {knoten: 0, paare: 0, ofter: 0, ev: 0, max: 0, bsp: ''}),
        ev = i => (Math.max(...u.map(v => v[i])) - u[0][i]) / (den ? den[i] : 1) / bb;
      z.knoten++;
      for (const [a, b] of PAIRS) {
        const d = ev(b) - ev(a);
        if (!(ev(b) > 0.005) && s[k][0][b] > 0.95) continue;
        z.paare++;
        if (s[k][0][a] - s[k][0][b] > 0.15) z.ofter++;
        if (d > 0.02) {
          z.ev++;
          if (d > z.max) {
            z.max = d;
            z.bsp = `${id} ${k}: ${nm(b)} ${ev(b).toFixed(2)} statt ${nm(a)} ${ev(a).toFixed(2)} bb`;
          }
        }
      }
    }
  );
}
for (const t in sum) {
  const z = sum[t];
  console.log(
    `${t === 'A' ? 'Eröffnen' : 'Antwort'}: ${z.knoten} Entscheidungen, ${z.paare} Handpaare; schlechtere Hand öfter gespielt ${((100 * z.ofter) / z.paare).toFixed(2)} %, mit über 0,02 bb höherem EV ${((100 * z.ev) / z.paare).toFixed(2)} %; größter Fall ${z.bsp}`
  );
}
