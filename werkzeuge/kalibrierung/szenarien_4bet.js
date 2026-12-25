// Kalibrier-Szenarien für 4-Bet-Pots (Version 109): Realisierung bei wenig Geld hinter dem Pot (SPR ~0,85 bis ~2,2)
const {build} = require('../charts/modell.js');
const fs = require('fs');
const R = '23456789TJQKA',
  S = 'cdhs',
  c = s => R.indexOf(s[0]) * 4 + S.indexOf(s[1]);
const F = s => [c(s.slice(0, 2)), c(s.slice(2, 4)), c(s.slice(4, 6))];
const flops = [
  ['As7d2c', 1],
  ['Kh8s3d', 1],
  ['QsJd4c', 1],
  ['9c6d2h', 1],
  ['Th7s4d', 1],
  ['Ah9h4c', 1.2],
  ['KsTs6d', 1.2],
  ['Jd8d3c', 1.2],
  ['7c6c2h', 1.2],
  ['Ks8s4s', 0.6],
  ['8h8d3c', 1],
  ['KcKd5s', 0.8],
  ['9h8d7c', 1],
  ['6s5d4h', 0.9],
  ['QhTc9h', 1.1],
  ['5c3d2s', 0.8]
].map(([s, w]) => [...F(s), w]);
const mul = (a, b) => Array.from(a, (v, i) => v * b[i]);
const out = {};
const ONLY = process.env.P4_STACKS ? process.env.P4_STACKS.split(',').map(Number) : [100, 50];
for (const S0 of ONLY) {
  const N = 9,
    r = build(N, S0),
    B = N - 3,
    BB = N - 1,
    CO = N - 4;
  // CO eröffnet, BTN 3-bettet auf 7,5, CO 4-bettet auf 18, BTN callt (Caller in Position)
  const x = r.pair[`${CO}-${B}`];
  out[`p4_co_btn_${S0}`] = {
    pot: 37.5,
    stack: S0 - 18,
    range: [mul(r.rfi[CO], x.v3.r), mul(x.open.r, x.v4.c)],
    oop: '4bettor',
    ip: 'caller'
  };
  // BTN eröffnet, BB 3-bettet auf 10, BTN 4-bettet auf 23, BB callt (Caller ohne Position); bei 50 bb ist die 4-Bet All-in
  if (S0 >= 100) {
    const y = r.pair[`${B}-${BB}`];
    out[`p4_btn_bb_${S0}`] = {
      pot: 46.5,
      stack: S0 - 23,
      range: [mul(y.open.r, y.v4.c), mul(r.rfi[B], y.v3.r)],
      oop: 'caller',
      ip: '4bettor'
    };
  }
}
const F80 = process.env.P4_F80 ? JSON.parse(fs.readFileSync(__dirname + '/daten/flops80.json')) : null;
for (const k in out) {
  Object.assign(out[k], {flops: F80 || flops, iters: 80, target: 1.0});
  const nm = F80 ? k + '_f80' : k;
  fs.writeFileSync(`${__dirname}/daten/${nm}.json`, JSON.stringify(out[k]));
}
console.log(
  Object.keys(out)
    .map(
      k =>
        k +
        ' OOP ' +
        out[k].range[0].filter(x => x > 0).length +
        ' IP ' +
        out[k].range[1].filter(x => x > 0).length +
        ' SPR ' +
        (out[k].stack / out[k].pot).toFixed(2)
    )
    .join('\n')
);
