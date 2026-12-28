/* Muster in den Fehlern: Einordnung, Ähnlichkeit der Karten, Rangfolge, Auswahl des nächsten Themas */
const A = require('./laden.js')(['stAusLog', 'kzOrdnen', 'kzProfil', 'kzListe', 'kzKarten', 'kzZiel', 'kzHandNah', 'kzNah', 'kzThema', 'KZ_M', 'KZ_T', 'KZ_ALLE']),
  T = require('./laden.js').test();
const p = (o = {}) => A.stAusLog(Object.assign({s: 'p', t: '3bet', p: 'CO', v: 'BTN', n: 9, m: 'd', q: 4, h: 'A4s', a: 'call', l: 1.5, ts: 1, e: 100, g: [0, 0], gs: 'N'}, o)),
  f = (o = {}) => A.stAusLog(Object.assign({s: 0, p: 'BB', n: 9, m: 'd', q: 4, h: 'A7o', a: 'Bet bis ½ Pot', l: 1, ts: 1, e: 100, g: [0, 1], gs: 'B', pt: 'srp', ip: 0, fb: 0, hs: 0, tx: ['a', 'two', 'dry']}, o)),
  k = x => A.kzOrdnen(x).map(y => y.join(':')).join(' ');
T.ok(A.KZ_ALLE.length === 2 * Object.keys(A.KZ_T).length && A.KZ_ALLE.every(id => A.KZ_T[A.kzThema(id)] && A.KZ_M[id].length === 2), 'jedes Thema hat zwei Seiten mit Name und Regel');
/* Einordnung */
T.ok(k(p()) === 'v3|0:1', 'Call statt Fold gegen 3-Bet', k(p()));
T.ok(k(p({t: '4bet', a: 'allin'})) === 'v3|0:1', 'All-in statt Fold gegen 4-Bet');
T.ok(k(p({a: 'fold', g: [0, 1]})) === 'v3|1:1', 'Fold statt Call');
T.ok(k(p({a: 'raise', g: [0, 1]})) === 'v3|1:0 v3r|0:1', 'Raise statt Call: weiterspielen war richtig', k(p({a: 'raise', g: [0, 1]})));
T.ok(k(p({a: 'fold', q: 0, l: 0, g: [0, 0]})) === 'v3|0:0', 'richtiger Fold ist eine Gelegenheit ohne Fehler');
T.ok(k(p({q: 2})) === 'v3|0:0.4', 'Ungenauigkeit zählt weniger');
T.ok(k(p({t: 'open', a: 'call', g: [0.8, 0]})) === 'vr|1:0 vrr|1:1', 'Call statt 3-Bet');
T.ok(k(p({t: 'open', li: 1})) === '' && k(p({gs: 'X'})) === '', 'Limp-Pots und Exploit-Drill zählen nicht');
T.ok(k(f()) === 'bs|0:1' && k(f({hs: 1})) === 'bm|0:1' && k(f({hs: 0, eq: 0.8})) === 'bs|0:1', 'Bet statt Check nach Handstärke', [k(f()), k(f({hs: 1}))]);
T.ok(k(f({a: 'Check', g: [1, 0], hs: 3})) === 'bg|1:1', 'starke Hand nicht gesetzt');
T.ok(k(f({a: 'Bet über ½ Pot', g: [1, 0], kd: 'Zu groß gesetzt'})) === 'gr|0:1', 'Einsatzgröße');
T.ok(k(f({fb: 1, a: 'Call', g: [0, 0]})) === 'pc|0:1' && k(f({fb: 1, a: 'Fold', g: [0, 1]})) === 'pc|1:1' && k(f({fb: 1, a: 'Raise', g: [0, 1]})) === 'pc|1:0 pr|0:1', 'gegen eine Bet');
/* Karten */
T.ok(A.kzHandNah('A4s', 'A9s') > 2 * A.kzHandNah('A4s', 'K9o') && A.kzHandNah('A4s', '77') < 0.1 && A.kzHandNah('A4s', 'A4s') === 1, 'ähnliche Starthände');
let rows = [...Array(3)].flatMap(() => ['A4s', 'A9s', 'AJs'].map(h => p({h}))).concat([...Array(12)].map(() => p({t: 'rfi', v: '', a: 'raise', q: 0, l: 0, g: [1, 0], h: 'AKo'}))),
  P = A.kzProfil(rows);
T.ok(A.kzListe(P)[0].id === 'v3|0' && P.nf === 9, 'wichtigstes Muster zuerst');
T.ok(A.kzKarten(P.K['v3|0'].E)[0].name === 'Suited Aces' && A.kzKarten(P.K['v3|0'].E)[0].n === 9, 'Handgruppe der Fehler');
const lage = {st: 0, t: '3bet', p: 'CO', v: 'BTN', n: 9, e: 100},
  E = P.K['v3|0'].E;
T.ok(A.kzNah({...lage, h: 'A5s'}, E).nah > 2 * A.kzNah({...lage, h: 'KJo'}, E).nah, 'Hände wie bei den Fehlern bevorzugt');
T.ok(A.kzNah({...lage, h: 'A5s'}, E).nah > A.kzNah({...lage, h: 'A5s', p: 'UTG', e: 40}, E).nah, 'ähnliche Lage bevorzugt');
/* Auswahl */
const zaehl = (P, darf = () => true, l0 = []) => {
  const c = {fehler: 0, gegen: 0, neu: 0, id: {}};
  for (let i = 0; i < 2000; i++) {
    const z = A.kzZiel(P, darf, l0);
    c[z.art]++;
    c.id[z.id] = (c.id[z.id] || 0) + 1;
  }
  return c;
};
let c = zaehl(P);
T.ok(c.fehler > 1000 && c.gegen > 350 && c.neu > 100 && c.neu < 350, 'Mischung aus Mustern, Gegenproben und Neuem', c);
T.ok(c.id['v3|0'] > 1000 && c.id['v3|1'] > 350, 'Gegenprobe ist die andere Seite', c.id);
c = zaehl(P, id => !A.KZ_T[A.kzThema(id)].post);
T.ok(Object.keys(c.id).every(id => !A.KZ_T[A.kzThema(id)].post), 'nur baubare Themen');
T.ok(zaehl(A.kzProfil([])).neu === 2000, 'ohne Fehler: alles zum Einschätzen');
/* besser geworden: das Muster verliert an Gewicht */
rows = rows.concat([...Array(25)].map(() => p({a: 'fold', q: 0, l: 0})));
const Q = A.kzProfil(rows);
T.ok(Q.K['v3|0'].p < P.K['v3|0'].p / 2, 'richtige Züge danach senken das Gewicht', [P.K['v3|0'].p, Q.K['v3|0'].p]);
T.ende();
