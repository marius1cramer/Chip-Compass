/* Fehler-Export: Züge aus Tischständen (handverlauf.js), importierte Hände mit richtigem Pot, Trennung von Chip-EV und ICM, ältere Fehler ohne Verlauf */
const fs = require('fs'),
  path = require('path');
const A = require('./laden.js')(['HAND', 'HV', 'HVS', 'hvNeu', 'hvStand', 'hvWahl', 'hvLoesung', 'hvBewertung', 'hvBauen', 'hvLeeren', 'stAusLog', 'feImport', 'feHand', 'feSammeln', 'feText', 'feAlt', 'feAnzahl', 'parseGG', 'rvPos', 'localStorage']),
  T = require('./laden.js').test();

/* --- Trainer: 6 Spieler, du am BTN raist, BB callt, Flop c-bet (Fehler), BB check-raist, du foldest --- */
const S = (...x) => ({hero: 3, icm: x[3], board: x[1], pot: x[2], seats: x[0].map(([stack, bet, folded], p) => ({stack, bet, folded, cards: p === 3 ? [48, 45] : null}))});
const voll = [[100, 0], [100, 0], [100, 0], [100, 0], [99.5, 0.5], [99, 1]],
  weg = s => s.map((x, p) => (p < 3 ? [x[0], 0, true] : x));
A.HAND.i = 'h1';
A.hvNeu('p');
A.hvStand('p', S(voll, [], 1.5));
A.hvStand('p', S(weg(voll), [], 1.5));
const o1 = [{a: 'fold', label: 'Fold'}, {a: 'raise', to: 2.5, label: 'Raise 2,5 bb'}];
A.hvWahl('p', o1, o1[1]);
A.hvBewertung({i: 'h1', q: 0, l: 0, gs: 'N', g: [1, 0]});
A.hvStand('p', S(weg([[100], [100], [100], [97.5, 2.5], [99.5, 0, true], [97.5, 2.5]]), [], 5.5));
const fl = [0, 5, 10];
A.hvStand('p', S(weg([[100], [100], [100], [97.5, 0], [99.5, 0, true], [97.5, 0]]), fl, 5.5));
const o2 = [{a: 'check', label: 'Check'}, {a: 'bet', label: 'Bet 4 bb'}];
A.hvWahl('p', o2, o2[1]);
A.hvLoesung([0.8, 0.2], [3, 2]);
T.ok(!A.HVS.map.size, 'ohne Fehler wird nichts gespeichert');
A.hvBewertung({i: 'h1', q: 3, l: 1, gs: 'B', g: [0.2, 0.8], kd: 'Bet statt Check'});
A.hvStand('p', S(weg([[100], [100], [100], [93.5, 4], [99.5, 0, true], [87.5, 10]]), fl, 19.5));
const o3 = [{a: 'fold', label: 'Fold'}, {a: 'call', label: 'Call'}];
A.hvWahl('p', o3, o3[0]);
A.hvBewertung({i: 'h1', q: 0, l: 0, gs: 'B', g: [0, 0]});
const H = A.HVS.map.get('h1');
T.ok(H && H.a.map(a => [a[0], a[1], a[2], a[3]].join(' ')).join('|') === '0 0 f 0|0 1 f 0|0 2 f 0|0 3 r 2.5|0 4 f 0|0 5 c 2.5|1 5 x 0|1 3 b 4|1 5 r 10|1 3 f 0', 'Züge aus Tischständen', H && H.a);
T.ok(H.d.map(d => d.a).join() === '3,7,9' && H.d[1].o[0].join() === 'Check,0.8,3', 'Bewertung am richtigen Zug', H.d);
T.ok(H.st.join() === '100,100,100,100,100,100', 'Startstacks', H.st);
T.ok(JSON.parse(A.localStorage.getItem('pokertrainer-hh1')).length === 1, 'gespeichert');

const log = o => A.stAusLog(Object.assign({s: 'p', t: 'rfi', p: 'CO', k: 2, n: 6, m: 's', q: 3, h: 'AKo', a: 'fold', l: 1, ts: Date.UTC(2026, 11, 26, 12), e: 100, g: [0.75, 0], gs: 'N', i: 'alt'}, o)),
  rows = [log({i: 'h1'}), log({}), log({gs: 'X', i: 'x'}), log({m: 'f', i: 'f'}), log({q: 2, i: 'q'}), log({m: 'i', gs: 'B', u: 0.01, l: 10, i: 'icm'})];
let R = A.feSammeln(rows, [], A.HVS.map),
  t = A.feText(R, 'Test', '156');
T.ok(R.T.length === 1 && R.alt.length === 2 && A.feAnzahl(R).fehler === 3, 'nur Fehler mit GTO-Vergleich', A.feAnzahl(R));
T.ok(t.startsWith('\ufeff') && !/[^\r]\n/.test(t), 'Zeichensatz und Zeilenenden für Windows');
for (const x of ['FLOP  2♠ 3♥ 4♦  (Pot 5,5 bb)', '>> FEHLER: Bet statt Check · Verlust 1 bb', 'Lösung (Berechnet): Check 80 % · Bet 4 bb 20 %', 'BB raist auf 10 bb', 'ÄLTERE HÄNDE, SOWEIT GESPEICHERT', ' · ICM · '])
  T.ok(t.includes(x), 'Text enthält: ' + x);
T.ok(!/Summe|insgesamt/.test(t) && /0,1 Buy-ins/.test(t.split('ÄLTERE HÄNDE,')[1]), 'ICM in Buy-ins, keine gemeinsame Summe');
T.ok(!/NaN|undefined|null|Infinity/.test(t), 'keine Lücken im Text', t);

/* --- ältere Hände: eine Hand mit zwei Entscheidungen, Reihenfolge und Größen wie am Tisch --- */
const post = o => A.stAusLog(Object.assign({s: 0, m: 'd', pt: 'srp', ip: 0, ag: 0, fb: 1, tx: ['k', 'two', 'dry'], hs: 1, q: 4, l: 1.32, lp: 0.24, h: 'JTo', p: 'BB', e: 100, a: 'Fold', g: [0.71, 0.29], gs: 'B', ts: 2000, i: 'z', kd: 'Zu tight gefoldet'}, o));
R = A.feSammeln([post({}), log({m: 'd', t: 'open', p: 'BB', h: 'JTo', v: 'CO', a: 'call', q: 0, l: 0, n: 9, ts: 1000, i: 'z'})], [], new Map());
t = A.feText(R, 'Test', '160').replace(/\r/g, '');
T.ok(R.altH.length === 1 && R.alt.length === 1 && t.includes('1 ältere Hand '), 'eine Hand, ein Fehler', R);
T.ok(t.includes('PREFLOP\n  CO raist auf 2,5 bb\n  Du callst\n     Bester Zug\n\nFLOP\n  Flop-Karten: höchste Karte König, Dame oder Bube, zwei Farben, nicht verbunden'), 'Reihenfolge', t);
T.ok(t.includes('Pot vor deiner Entscheidung: etwa 5,5 bb\n  Der Gegner setzt\n  Du foldest\n  >> PATZER: Zu tight gefoldet · Verlust 1,32 bb\n     Lösung (Berechnet): Bet/Raise 71 % · Check/Call 29 %'), 'Pot und Lösung', t);
const lin = o => A.feAlt([log(Object.assign({m: 'd', n: 9, i: ''}, o))]).join('|');
T.ok(lin({t: '3bet', p: 'SB', v: 'BB'}).includes('Du raist auf 3 bb|  BB 3-bettet auf 10 bb|  Du foldest'), 'gegen 3-Bet');
T.ok(lin({t: '4bet', p: 'CO', v: 'UTG'}).includes('UTG raist auf 2,5 bb|  Du 3-bettest auf 7,5 bb|  UTG 4-bettet auf 18 bb'), 'gegen 4-Bet');
T.ok(/UTG raist\|/.test(lin({t: 'open', p: 'CO', v: 'UTG', e: 25})), 'keine Größe, wo sie nicht feststeht');

/* --- Import: Pot je Street muss zur Original-Datei passen --- */
const txt = fs.readFileSync(path.join(__dirname, '../daten/haende.txt'), 'utf8'),
  HH = A.parseGG(txt),
  roh = Object.fromEntries(txt.split(/(?=Poker Hand #)/).map(b => [(b.match(/^Poker Hand #(\w+)/) || [])[1], b]));
let mitPot = 0;
const imp = HH.map(h => {
  const k = h.a.findIndex(a => a[1] === h.hero && 'fxcbr'.includes(a[2]));
  return {H: h, pos: A.rvPos(h), res: k < 0 ? null : {net: 1.5, d: {[k]: {g: 'bad', q: 4, t: 'Zu loose', loss: 2, st: h.a[k][0], fr: [0, 0.2], e: 20}}}};
});
for (const {H: h, pos, res} of imp) {
  const E = A.feImport(h, pos, res),
    z = A.feHand(E, 'Import').join('\n'),
    pots = [...z.matchAll(/\(Pot ([\d,]+) bb\)/g)].map(m => +m[1].replace(',', '.'));
  T.ok(!/NaN|undefined|null|Infinity/.test(z), 'Import ohne Lücken', z);
  T.ok(E.a.length === h.a.filter(a => a[0] >= 0 && 'fxcbr'.includes(a[2])).length, 'alle Züge da');
  /* wer bis zuletzt setzt: letzter Pot + Einsätze am River = Total pot (die Probedaten zählen auch den nicht bezahlten Teil mit) */
  const tp = (roh[h.id] || '').match(/Total pot ([\d,.]+)/);
  if (tp && pots.length) {
    const e = {},
      je = s => {
        const x = {};
        for (const y of E.a) if (y[0] === s && y[3]) x[y[1]] = y[3];
        return Object.values(x).sort((a, b) => b - a);
      },
      zuviel = [1, 2].reduce((x, s) => x + (je(s)[0] || 0) - (je(s)[1] || 0), 0); /* nicht bezahlter Teil vor dem River */
    je(3).forEach((x, i) => (e[i] = x));
    const soll = +tp[1].replace(/,/g, '') / h.bb;
    if (pots.length === 3) {
      mitPot++;
      T.ok(Math.abs(pots[2] + Object.values(e).reduce((x, y) => x + y, 0) + zuviel - soll) < 0.05, 'Pot wie im Original', [h.id, pots, soll]);
    }
  }
}
T.ok(mitPot >= 5, 'genug Hände bis zum River', mitPot);
const ids = HH.map(h => ({o: 'i', i: h.id}));
R = A.feSammeln([...rows, ...ids], imp, A.HVS.map);
t = A.feText(R, 'Alles', '156');
T.ok(R.I.length === imp.filter(x => x.res).length && t.includes('IMPORTIERTE HÄNDE') && t.includes('bewertet mit Chip-EV, ohne ICM'), 'Turnierhände gekennzeichnet');
T.ok(A.feSammeln(rows, imp, A.HVS.map).I.length === 0, 'Auswahl ohne Import enthält keine importierten Hände');
if (process.argv[2]) fs.writeFileSync(process.argv[2], t);
A.hvLeeren();
T.ok(A.HVS.map.size === 0 && !A.localStorage.getItem('pokertrainer-hh1'), 'Zurücksetzen löscht die Hände');
T.ende();
