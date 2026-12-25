/* Rechnet die Preflop-Charts neu und schreibt sie nach web/data/preflop-charts.json.
   Aufruf: node werkzeuge/charts/rechnen.js [Stacks] [Spieler]     z. B. „100,75“ „9“; ohne Angabe alles (~8 min)
   Mit --pruefen wird nichts geschrieben, sondern nur mit den vorhandenen Charts verglichen. */
const fs = require('fs');
const {DATA, readData, encode} = require('../app.js');
const {build} = require('./modell.js');

const args = process.argv.slice(2).filter(a => !a.startsWith('--')),
  list = (a, all) => (a ? a.split(',').map(Number) : all),
  check = process.argv.includes('--pruefen');
const done = {};
let different = 0;
for (const stack of list(args[0], [100, 75, 60, 50, 40, 125, 150, 175, 200]))
  for (const players of list(args[1], [6, 7, 8, 9])) {
    const t0 = Date.now(),
      key = players + '|' + stack,
      r = build(players, stack),
      out = {f: r.rfi.map(x => encode(x, true)), p: {}};
    for (const k in r.pair) {
      const p = r.pair[k];
      out.p[k] = [p.open.r, p.open.c, p.v3.r, p.v3.c, p.v4.r, p.v4.c, p.v5.c].map(x => encode(x, true)).join(',');
    }
    done[key] = out;
    const same = JSON.stringify(readData('preflop-charts')[key]) === JSON.stringify(out);
    different += !same;
    console.log(players, 'Spieler', stack, 'bb', Date.now() - t0, 'ms', same ? 'unverändert' : 'geändert');
  }
if (check) process.exit(different ? 1 : 0);
fs.writeFileSync(DATA('preflop-charts'), JSON.stringify({...readData('preflop-charts'), ...done}) + '\n');
