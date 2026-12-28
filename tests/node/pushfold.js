/* Push/Fold: Gleichgewicht, Chip-EV und ICM getrennt gerechnet */
const A = require('./laden.js')(['pfLoesen', 'pfWerte', 'icmModel', 'clsName', 'stIdx', 'STACK']),
  T = require('./laden.js').test();
const i = A.stIdx;
for (const S of [2, 5, 10, 15]) {
  const R = A.pfLoesen({sb: S, bb: S});
  console.log(`${S} bb: Push ${(R.pPush * 100).toFixed(1)} %, Call ${(R.pCall * 100).toFixed(1)} %, Rest ${R.expl.toFixed(5)} bb`);
  T.ok(R.expl >= -1e-9 && R.expl < 0.002, 'Gleichgewicht ' + S, R.expl);
  T.ok(R.push[i('AA')] > 0.99 && R.call[i('AA')] > 0.99, 'AA geht immer rein');
  /* kein Zug, der klar Geld kostet, wird nennenswert gespielt */
  for (let k = 0; k < 169; k++) {
    T.ok(!(R.evP[k] < -0.03 && R.push[k] > 0.05), 'schlechter Push', [S, A.clsName(k), R.evP[k], R.push[k]]);
    T.ok(!(R.evP[k] > 0.03 && R.push[k] < 0.95), 'guter Push fehlt', [S, A.clsName(k), R.evP[k], R.push[k]]);
    T.ok(!(R.evC[k] < -0.05 && R.call[k] > 0.05), 'schlechter Call', [S, A.clsName(k), R.evC[k], R.call[k]]);
  }
}
/* kürzere Stacks: weiter pushen und weiter callen */
const K = A.pfLoesen({sb: 4, bb: 4}),
  L = A.pfLoesen({sb: 12, bb: 12});
T.ok(K.pPush > L.pPush && K.pCall > L.pCall, 'Ranges werden mit dem Stack enger', [K.pPush, L.pPush]);
/* Ante macht die Push-Range weiter */
T.ok(A.pfLoesen({sb: 10, bb: 10, ante: 1}).pPush > A.pfLoesen({sb: 10, bb: 10}).pPush, 'Ante');
/* Heads-Up um Platz 1 und 2 ist ICM linear in Chips: gleiche Strategie, aber Werte in Preisgeld */
const C = A.pfLoesen({sb: 8, bb: 12}),
  I = A.pfLoesen({sb: 8, bb: 12, icm: {preise: [70, 30]}});
let d = 0;
for (let k = 0; k < 169; k++) d = Math.max(d, Math.abs(C.evP[k] * (40 / 20) - I.evP[k]));
T.ok(Math.abs(C.pPush - I.pPush) < 0.01 && Math.abs(C.pCall - I.pCall) < 0.01, 'Heads-Up: ICM wie Chips', [C.pPush, I.pPush]);
T.ok(d < 0.05, 'Heads-Up: Preisgeld = Chips × 2 Buy-ins je bb', d);
/* auf der Bubble mit kurzem dritten Spieler callt man mit ICM deutlich enger */
const B = A.pfLoesen({sb: 10, bb: 10, icm: {andere: [2], preise: [50, 50]}}),
  N = A.pfLoesen({sb: 10, bb: 10});
console.log(`Bubble 10/10/2, zwei gleiche Preise: Call ${(B.pCall * 100).toFixed(1)} % statt ${(N.pCall * 100).toFixed(1)} %`);
T.ok(B.pCall < N.pCall * 0.6, 'Bubble: enger callen', [B.pCall, N.pCall]);
const V = A.pfWerte({sb: 10, bb: 10, icm: {andere: [2], preise: [50, 50]}});
T.ok(V.los[0] === -A.icmModel([2], [50, 50], 2)([10, 10])[0], 'raus = kein Preis', V);
T.ende();
