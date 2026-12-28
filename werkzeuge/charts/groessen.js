/* Charts für andere Größen des Open-Raise (Tab „Charts“), schreibt web/data/preflop-open.json.
   Aufruf: node werkzeuge/charts/groessen.js [Größe,Größe] [Stack,Stack]    ohne Angabe alles; mehrere Teile dürfen nacheinander laufen
   Wie breit eröffnet wird, steht in breiten.json: Verhältnis zur Breite bei 2,5 bb je Position (UTG, HJ, CO, BTN, SB am 6er-Tisch) bei 40 und 100 bb,
   ausgerechnet mit dem Preflop-Rechner (--open). wert = EV des Open-Raise je Hand bei 100 bb, Mittel über alle Größen. Frühere Positionen am 7er- bis 9er-Tisch bekommen den Wert von UTG, dazwischen liegende Stacks
   den Zwischenwert, tiefere den von 100 bb. Alles andere (Gegen Open, 3-Bet, 4-Bet) rechnet modell.js mit der neuen Größe. */
const fs = require('fs');
const path = require('path');
const {DATA, encode} = require('../app.js');
const {build} = require('./modell.js');
const B = JSON.parse(fs.readFileSync(path.join(__dirname, 'breiten.json'), 'utf8'));
const N = 9;
const [gr, st] = process.argv.slice(2).map(x => x.split(',').map(Number));

const WERT = Array.from({length: N - 1}, (_, p) => B.wert[Math.max(0, p - 3)]);
/* Faktor je Position am 9er-Tisch */
function breite(open, stack) {
  const t = Math.min(1, (stack - 40) / 60);
  return Array.from({length: N - 1}, (_, p) => {
    const i = Math.max(0, p - 3);
    return B[open][40][i] * (1 - t) + B[open][100][i] * t;
  });
}
const teil = r => {
  const p = {};
  for (const k in r.pair) {
    const x = r.pair[k];
    p[k] = [x.open.r, x.open.c, x.v3.r, x.v3.c, x.v4.r, x.v4.c, x.v5.c].map(y => encode(y, true)).join(',');
  }
  return p;
};
const datei = DATA('preflop-open');
const lies = () => (fs.existsSync(datei) ? JSON.parse(fs.readFileSync(datei, 'utf8')) : {kurz: {}, tief: {}});
const neu = {kurz: {}, tief: {}};
/* unter 40 bb ist 2 bb der Standard, die Open-Range dort ist der Chart für 40 bb */
for (const open of [2.2, 2.5, 3]) {
  const zwei = breite(2, 40),
    b = open === 2.5 ? zwei.map(x => 1 / x) : breite(open, 40).map((x, p) => x / zwei[p]);
  neu.kurz[open] = build(N, 40, {open, breite: b, wert: WERT, nurRfi: true}).rfi.map(x => encode(x, true));
}
for (const open of gr || [2, 2.2, 3, 4])
  for (const stack of st || [40, 50, 75, 100, 125, 150, 175, 200]) {
    const r = build(N, stack, {open, breite: breite(open, stack), wert: WERT});
    (neu.tief[open] = neu.tief[open] || {})[stack] = {f: r.rfi.map(x => encode(x, true)), p: teil(r)};
    console.log(open, 'bb Open,', stack, 'bb');
  }
const alt = lies();
for (const o in neu.tief) alt.tief[o] = {...alt.tief[o], ...neu.tief[o]};
fs.writeFileSync(datei, JSON.stringify({kurz: neu.kurz, tief: alt.tief}) + '\n');
