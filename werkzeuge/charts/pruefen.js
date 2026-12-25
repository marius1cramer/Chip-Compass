const {build, pct} = require('./modell.js');
const {violations} = require('./dominanz.js');
const add = (a, b) => a.map((v, i) => v + b[i]);
const P9 = ['UTG', 'UTG1', 'UTG2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
const verbose = process.argv.includes('-v');
let tot = 0;
for (const S of process.argv[2] ? [+process.argv[2]] : [100, 40])
  for (const N of [9, 6]) {
    const r = build(N, S),
      P = P9.slice(9 - N);
    let n = 0;
    const rep = (lbl, v) => {
      n += v.length;
      if (verbose && v.length)
        console.log(
          ' ',
          lbl,
          v
            .slice(0, 12)
            .map(x => `${x[0]}<${x[1]}(${x[2].toFixed(2)}/${x[3].toFixed(2)})`)
            .join(' ')
        );
    };
    r.rfi.forEach((x, p) => rep('RFI ' + P[p], violations(x)));
    for (let p = 1; p < r.rfi.length - 1; p++) {
      const a = r.rfi[p],
        b = r.rfi[p - 1];
      let c = 0;
      const bad = [];
      for (let i = 0; i < 169; i++) if (b[i] - a[i] > 0.15) bad.push(i);
      if (bad.length) {
        n += bad.length;
        if (verbose) console.log('  Position', P[p], 'enger als', P[p - 1], bad.length);
      }
    }
    for (const k in r.pair) {
      const q = r.pair[k],
        [o, kk] = k.split('-').map(Number),
        W = r.rfi[o];
      rep(`${P[kk]} vs ${P[o]} open`, violations(add(q.open.r, q.open.c)));
      rep(`${P[o]} vs ${P[kk]} 3bet`, violations(add(q.v3.r, q.v3.c), W));
      const R3 = q.open.r;
      rep(`${P[kk]} vs 4bet`, violations(add(q.v4.r, q.v4.c), R3));
    }
    console.log(`N=${N} S=${S}: ${n} Verstöße`);
    tot += n;
  }
console.log('gesamt', tot);
