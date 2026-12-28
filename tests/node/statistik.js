/* Datenmodell: Trennung, Filter, Dubletten, Quoten aus Gelegenheiten, Leaks nur mit Stichprobe, Lösungs-Import */
const fs = require('fs'),
  path = require('path');
const A = require('./laden.js')(['stAusLog', 'stAusHand', 'stPasst', 'stFiltern', 'stAnteil', 'stQual', 'stHud', 'stLeaks', 'stRat', 'stMatrix', 'stGruppen', 'stHG', 'stIdx', 'stTrend', 'stSpruenge', 'stMuster', 'stVerlust', 'stVergleich', 'lsLesen', 'lsAufnehmen', 'lsPasst', 'parseGG', 'rvPos', 'clsName']),
  T = require('./laden.js').test();
const p = (o = {}) => Object.assign({s: 'p', t: 'rfi', p: 'CO', k: 2, n: 9, m: 'd', q: 0, d: -1, h: 'AKo', a: 'raise', b: 'raise', l: 0, ts: 1, e: 100, g: [1, 0], gs: 'N', i: 'x'}, o);
const L = a => a.map(A.stAusLog);

/* --- Merkmale --- */
let x = A.stAusLog(p({m: 'i', u: 0.5, l: 2, gs: 'B'}));
T.ok(x.ev === 'icm' && x.f === 'mtt' && !x.unk, 'ICM-Drill ist MTT mit ICM', x);
T.ok(A.stVerlust(x) === 1, 'ICM-Verlust in Preisgeld (Buy-ins)', A.stVerlust(x));
T.ok(A.stVerlust(A.stAusLog(p({m: 't', l: 2}))) === null, 'alter ICM-Eintrag ohne Preisgeld-Wert bekommt keinen erfundenen');
x = A.stAusLog(p({l: 0.4}));
T.ok(x.ev === 'chip' && x.f === 'cash' && A.stVerlust(x) === 0.4, 'Cash ist Chip-EV in bb');
T.ok(A.stAusLog(p({n: 9, nz: 1})).n === 0, 'vermutete Spielerzahl zählt als nicht zugeordnet');
x = A.stAusLog(p({e: undefined, k: 0, gs: undefined, g: undefined}));
T.ok(x.sg.join() === '0,1' && x.gs === 'N', 'alter Eintrag kennt nur die grobe Stackgruppe', x.sg);
T.ok(A.stAusLog(p({m: 'f', q: 4, l: 3})).q === null, 'Freizeit-Tisch ohne GTO-Vergleich');
T.ok(A.stAusLog(p({gs: 'X', q: 4, l: 3})).gs === '', 'Exploit-Drill ohne GTO-Vergleich');
T.ok(A.stAusLog(p({m: 'r'})) === null, 'alte Import-Einträge im Verlauf zählen nicht (sonst doppelt)');

/* --- Trennung und Filter --- */
const alle = L([p(), p({n: 6}), p({m: 'i', gs: 'B'}), p({m: 't', gs: 'B', s: 'h', net: 5}), p({e: 8}), p({e: undefined, k: 0}), p({z: 1, m: 's'})]);
const F = (o = {}) => Object.assign({o: 't', ev: 'chip'}, o);
T.ok(A.stFiltern(alle, F()).every(y => y.ev === 'chip') && A.stFiltern(alle, F()).length === 5, 'Chip-EV ohne ICM');
T.ok(A.stFiltern(alle, F({ev: 'icm'})).every(y => y.ev === 'icm') && A.stFiltern(alle, F({ev: 'icm'})).length === 2, 'ICM ohne Chip-EV');
T.ok(A.stFiltern(alle, F({o: 'i'})).length === 0, 'Import getrennt vom Trainer');
T.ok(A.stFiltern(alle, F({ng: ['6']})).length === 1, 'Spielerzahl');
T.ok(A.stFiltern(alle, F({sg: [0]})).length === 1, 'grobe Stackgruppe zählt nicht als „unter 10“');
T.ok(A.stFiltern(alle, F({sg: [0, 1]})).length === 2, 'grobe Stackgruppe zählt, wenn beide Teile gewählt sind');
T.ok(A.stFiltern(alle, F({z: 1})).length === 1 && A.stFiltern(alle, F({m: ['s']})).length === 1, 'zufällig ausgeteilt und Quelle');
T.ok(A.stFiltern(alle, F({tage: 7}), 1e12).length === 0, 'Zeitraum');
for (const k of A.stLeaks(alle)) T.ok(k.k.startsWith('chip|') || k.k.startsWith('icm|'), 'Leak gehört zu genau einer Bewertung');

/* --- Quoten aus Gelegenheiten --- */
let S = A.stHud(L([p({t: 'open', a: 'raise'}), p({t: 'open', a: 'call'}), p({t: 'open', a: 'fold'}), p({t: 'open', a: 'fold'}), p({a: 'raise'}), p({a: 'fold'})]));
T.ok(S.tb.n === 1 && S.tb.o === 4, '3-Bet = 3-Bets / mögliche 3-Bets', S.tb);
T.ok(S.rfi.n === 1 && S.rfi.o === 2, 'RFI nur, wenn alle vor dir gefoldet haben; 3-Bets zählen dort nicht mit', S.rfi);
T.ok(S.vpip.n === 3 && S.vpip.o === 6 && S.pfr.n === 2, 'VPIP und PFR', [S.vpip, S.pfr]);
const f = (o = {}) => Object.assign({s: 0, pt: 'srp', ip: 1, ag: 1, la: 1, fb: 0, a: 'Bet bis ½ Pot', m: 's', n: 9, q: 0, l: 0, ts: 1}, o);
S = A.stHud(L([f(), f({a: 'Check'}), f({s: 1, la: -1}), f({ag: 0, la: 0, fb: 1, a: 'Fold', ip: 0}), f({ag: 0, la: 0, fb: 1, a: 'Call', rf: 1}), f({ag: 0, la: -1, fb: 1, a: 'Fold'})]));
T.ok(S.str[1].cb.alle.n === 1 && S.str[1].cb.alle.o === 2, 'C-Bet nur als Aggressor ohne Bet vor dir', S.str[1].cb);
T.ok(S.str[2].cb.alle.o === 0, 'Turn-C-Bet nur nach Flop-Bet');
T.ok(S.str[1].fcb.alle.o === 1 && S.str[1].fcb.oop.n === 1, 'Fold gegen C-Bet nur gegen eine C-Bet, nicht gegen einen Raise', S.str[1].fcb);
const w = A.stAnteil(5, 10);
T.ok(w.lo > 0.23 && w.lo < 0.24 && w.hi > 0.76 && w.hi < 0.77, 'Wilson-Intervall', w);

/* --- Leaks --- */
const viele = (n, o, falsch) => L(Array.from({length: n}, (_, i) => p(Object.assign({ts: i, i: 'h' + i}, o, i % 10 < falsch ? {a: 'fold', q: 3, d: 0, l: 0.6} : {}))));
T.ok(!A.stLeaks(viele(20, {}, 9))[0].ist, 'kleine Stichprobe ist nie ein Leak');
let K = A.stLeaks(viele(200, {}, 3).concat(viele(60, {p: 'SB'}, 5)));
T.ok(K[0].ist && K[0].pos === 'CO' && Math.abs(K[0].kosten - 36) < 1e-9, 'Rang nach Gesamtkosten = Verlust × Häufigkeit', K.map(y => [y.k, y.kosten]));
T.ok(K[0].dir === 'tight' && K[0].abw && K[0].abw.a !== 'call', 'Richtung und Zielwert', K[0].abw);
T.ok(K[0].sicher === 1, 'Näherung wird nie „hoch“ eingestuft', K[0].sicher);
T.ok(/weniger/.test(A.stRat(K[0])), 'Korrektur als Satz', A.stRat(K[0]));
T.ok(!A.stLeaks(viele(300, {}, 0))[0].ist, 'fehlerfrei ist kein Leak');

/* --- Matrix und Handgruppen --- */
const M = A.stMatrix(viele(20, {}, 5).concat(L([{s: 'h', m: 'd', i: 'h1', h: 'AKo', net: 4, n: 9, e: 100, ts: 1}, {s: 'h', m: 'd', i: 'fremd', h: 'AKo', net: 9, n: 9, e: 100, ts: 1}])), 'rfi', ['CO'])[A.stIdx('AKo')];
T.ok(M.n === 20 && M.r === 10 && M.f === 10 && M.hn === 1 && M.net === 4, 'Matrixfeld', M);
const z = {};
for (let i = 0; i < 169; i++) z[A.stHG(A.clsName(i))] = (z[A.stHG(A.clsName(i))] || 0) + 1;
T.ok(z.hp === 5 && z.kp === 8 && z.sa === 12 && z.sc === 6, 'Handgruppen', z);
const G = A.stGruppen(viele(60, {h: '55'}, 9).concat(viele(60, {h: '55', p: 'BTN'}, 2)), 'rfi');
T.ok(/Kleine Paare .* am CO deutlich passiver als am BTN/.test(G.satz), 'Satz zu Handgruppen', G.satz);
T.ok(A.stGruppen(viele(10, {h: '55'}, 9).concat(viele(10, {h: '55', p: 'BTN'}, 0)), 'rfi').satz === '', 'kein Satz bei wenig Daten');

/* --- Fortschritt --- */
T.ok(A.stTrend(viele(60, {}, 3)) === null, 'kein Trend bei kleiner Stichprobe');
const lern = viele(100, {}, 5).concat(viele(100, {}, 1).map(y => Object.assign(y, {ts: y.ts + 1000})));
T.ok(A.stTrend(lern).sicher && A.stTrend(lern).d > 0 && A.stSpruenge(lern).auf && !A.stSpruenge(lern).ab, 'Verbesserung erkannt');

/* --- Import --- */
const txt = fs.readFileSync(path.join(__dirname, '../daten/haende.txt'), 'utf8'),
  H = A.parseGG(txt);
let n = 0;
for (const h of H) {
  const D = A.stAusHand(h, A.rvPos(h), null),
    e = D[D.length - 1];
  n += D.length - 1;
  T.ok(e.hand === 1 && D.every(y => y.o === 'i' && y.ev === 'icm' && y.unk && !y.gs && y.q == null), 'Turnierhand: ICM unbekannt, nicht gewertet');
  T.ok(D.length - 1 === h.a.filter(a => a[1] === h.hero && ['f', 'x', 'c', 'b', 'r'].includes(a[2])).length, 'jede eigene Aktion einmal');
  /* Summe aller Ergebnisse am Tisch = 0 (ohne Rake im Turnier) */
  const s = h.pl.map((_, i) => { const y = A.stAusHand(Object.assign({}, h, {hero: i, hc: h.hc}), A.rvPos(h), null); return y[y.length - 1].net; }).reduce((a, b) => a + b, 0);
  T.ok(Math.abs(s) < 0.1, 'Bilanz am Tisch', [h.id, s]);
}
console.log(H.length, 'Hände,', n, 'Entscheidungen');
const cash = `Poker Hand #RC1: Hold'em No Limit ($0.05/$0.10) - 2026/12/01 10:00:00
Table 'Test' 6-max Seat #1 is the button
Seat 1: Hero ($1.20 in chips)
Seat 2: a ($1.20 in chips)
a: posts big blind $0.10
Hero: posts small blind $0.05
*** HOLE CARDS ***
Dealt to Hero [7h 2d]
Hero: raises $1.10 to $1.20 and is all-in
a: folds
Uncalled bet ($1.10) returned to Hero
Hero collected $0.20 from pot
*** SUMMARY ***`;
const c = A.parseGG(cash)[0],
  D = A.stAusHand(c, A.rvPos(c), null);
T.ok(D[0].f === 'cash' && D[0].ev === 'chip' && D[0].p === 'SB' && D[0].a === 'allin' && D[0].e === 12 && D[1].net === 1, 'Cash-Hand', D);
const B = A.stVergleich(D[0]);
T.ok(B.gs === 'B' && B.q >= 1 && B.l > 0, 'Heads-Up Push/Fold wird selbst berechnet', B);
T.ok(A.stVergleich(A.stAusHand(H[0], A.rvPos(H[0]), null)[0]).gs === '', 'Turnierhand bleibt ohne Vergleich');

/* --- Lösungs-Import --- */
const kopf = 'format;spieler;position;gegner;stack;aktionsfolge;ante;rake;groessen;bewertung;hand;aktion;frequenz;ev;quelle;version';
let R = A.lsLesen(`${kopf}\ncash;9;CO;;100;open;0;;2,5x;chip;AKo;raise;75%;1,2;Testsolver;1\ncash;9;CO;;100;open;0;;2,5x;chip;AKo;fold;0,25;0;Testsolver;1`);
T.ok(R.sets.length === 1 && !R.fehler.length && R.sets[0].h.AKo.raise[0] === 0.75 && R.sets[0].h.AKo.raise[1] === 1.2, 'CSV', R);
A.lsAufnehmen(R.sets);
A.lsAufnehmen(R.sets);
const y = A.stVergleich(A.stAusLog(p({a: 'fold', q: 0, l: 0})));
T.ok(y.gs === 'I' && Math.abs(y.l - 1.2) < 1e-9 && y.g[0] === 0.75 && /Testsolver/.test(y.quelle), 'importierte Lösung ersetzt die Näherung', y);
T.ok(A.stVergleich(A.stAusLog(p({e: 80}))).gs === 'N' && A.stVergleich(A.stAusLog(p({n: 6}))).gs === 'N', 'falscher Stack oder Tisch passt nicht');
T.ok(A.stVergleich(A.stAusLog(p({m: 'i', gs: 'N'}))).gs === 'N', 'Chip-EV-Lösung nie für ICM-Hände');
for (const [t, was] of [
  [`${kopf}\ncash;9;CO;;100;open;0;;;chip;AKo;raise;1;1;;`, 'ohne Quelle'],
  [`${kopf}\ncash;9;CO;;100;open;0;;;icm;AKo;raise;1;1;Q;1`, 'Cash mit ICM'],
  [`${kopf}\nmtt;9;CO;;20;open;1;;;icm;AKo;raise;1;1;Q;1`, 'ICM ohne Stacks'],
  [`${kopf}\ncash;9;CO;;100;open;0;;;chip;AKo;raise;0,5;1;Q;1`, 'Summe nicht 100 %'],
  ['{kaputt', 'kaputte Datei']
]) {
  R = A.lsLesen(t);
  T.ok(!R.sets.length && R.fehler.length, was + ' wird abgelehnt', R);
}
R = A.lsLesen(JSON.stringify([{format: 'cash', spieler: 6, position: 'BTN', stack: 40, aktionsfolge: 'open', bewertung: 'chip', hand: 'TT', aktion: 'raise', frequenz: 1, ev: null, quelle: 'Q', version: 2}]));
T.ok(R.sets.length === 1, 'JSON', R);
T.ende();
