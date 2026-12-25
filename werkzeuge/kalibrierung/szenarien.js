// Erzeugt die Kalibrier-Szenarien (Ranges aus den aktuellen Charts) als JSON für messen.cpp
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
const out = {};
const mul = (a, b) => Array.from(a, (v, i) => v * b[i]);
for (const [S0, N] of [
  [100, 9],
  [40, 9]
]) {
  const r = build(N, S0),
    B = N - 3,
    BB = N - 1,
    CO = N - 4,
    LJ = N - 6;
  const st = x => S0 - x;
  const sc = {
    srp_bb_btn: {
      pot: 5.5,
      stack: st(2.5),
      range: [Array.from(r.pair[`${B}-${BB}`].open.c), Array.from(r.rfi[B])],
      oop: 'bb',
      ip: 'btn'
    },
    srp_lj_btn: {
      pot: 6.5,
      stack: st(2.5),
      range: [Array.from(r.rfi[LJ]), Array.from(r.pair[`${LJ}-${B}`].open.c)],
      oop: 'opener',
      ip: 'caller'
    },
    p3_bb_btn: {
      pot: 20.5,
      stack: st(10),
      range: [Array.from(r.pair[`${B}-${BB}`].open.r), mul(r.rfi[B], r.pair[`${B}-${BB}`].v3.c)],
      oop: '3bettor',
      ip: 'caller'
    },
    p3_co_btn: {
      pot: 16.5,
      stack: st(7.5),
      range: [mul(r.rfi[CO], r.pair[`${CO}-${B}`].v3.c), Array.from(r.pair[`${CO}-${B}`].open.r)],
      oop: 'caller',
      ip: '3bettor'
    }
  };
  for (const k in sc) {
    if (S0 === 40 && !k.startsWith('srp_bb')) continue;
    out[k + '_' + S0] = Object.assign(sc[k], {flops, iters: 80, target: 1.0});
  }
}
for (const k in out) fs.writeFileSync(`${__dirname}/daten/${k}.json`, JSON.stringify(out[k]));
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
        (out[k].stack / out[k].pot).toFixed(1)
    )
    .join('\n')
);
