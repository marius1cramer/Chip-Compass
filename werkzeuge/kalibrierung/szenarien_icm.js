/* Erzeugt die Szenarien für messen_icm.cpp aus den ICM-Lösungen: daten_icm/<Name>.json (Pot, Stack, Ranges, Flops).
   22 typische Spot-Arten (Liste S) und zufällig gezogene echte Spots (Z…). Achtung: überschreibt die Szenarien, zu denen die Messwerte gehören;
   die mitgelieferten entstanden aus den Lösungen von Version 142. */
const fs = require('fs'),
  path = require('path'),
  E = require('../icm/laden.js'),
  {readData, decode} = require('../app.js');
const D = readData('icm-situationen'),
  OUT = path.join(__dirname, 'daten_icm');
const pays = c => (c.pv || D.pays.find(x => x.k === c.pk)).p.flatMap(([n, v]) => Array(n).fill(v));
E.icmTree({n: 2, st: [20, 20], pays: [1]});
const NC = E.ICM_NCf(),
  combos = r => r.reduce((a, v, i) => a + v * NC[i], 0);
const loadSc = id => {
  const c = D.sc[id],
    tr = E.icmTree({n: c.st.length, st: c.st, field: c.field, pays: pays(c)}),
    s = {};
  for (const k in c.s) {
    const a = c.s[k].split(',').map(decode);
    s[k] = [a[0].map((_, i) => Math.max(0, 1 - a.reduce((x, y) => x + y[i], 0))), ...a];
  }
  return {c, tr, s};
};
/* alle Pots zu zweit ab dem Flop: C = Call gegen Open/Limp, T = Call gegen 3-Bet; w = wie oft */
const X = [];
for (const id in D.sc) {
  const {tr, s} = loadSc(id),
    n = tr.n;
  let reach = 1;
  for (let o = 0; o < n - 1; o++) {
    tr.opens[o].acts.forEach((a, ai) => {
      if (a.a === 'J') return;
      const r = s['A' + o][ai + 1],
        p = combos(r) / 1326;
      let q = reach * p;
      for (let k = o + 1; k < n; k++) {
        const x = a.k[k],
          B = s['B' + o + a.a + k],
          role = (n === 2 ? 'hu' : o === n - 2 ? 'bvb' : k === n - 1 ? 'bb' : k === n - 2 ? 'sb' : 'ip') + (a.a === 'L' ? 'L' : ''),
          add = (t, F, R, w) => X.push({id, o, k, a: a.a, role, t, spr: F.spr, P: F.P, w, R, ro: combos(R[0]) / 1326, kIP: role === 'ip' || role.startsWith('bvb')});
        add('C', x.C, [r, B[x.acts.indexOf('C')]], (q * combos(B[x.acts.indexOf('C')])) / 1326);
        if (x.acts.includes('T')) {
          const b = B[x.acts.indexOf('T')],
            r2 = r.map((v, i) => v * s['T' + o + a.a + k][1][i]);
          add('T', x.T, [r2, b], (((q * combos(b)) / 1326) * combos(r2)) / (combos(r) || 1));
        }
        q *= combos(B[0]) / 1326;
      }
    });
    reach *= combos(s['A' + o][0]) / 1326;
  }
}
/* Flops: alle 1755 Klassen nach Textur und Höhe geordnet, n davon gleichmäßig nach Gewicht gezogen, Anfang off (0..1) */
const perms = [];
(function rec(a, r) {
  if (!r.length) perms.push(a);
  r.forEach((x, i) => rec([...a, x], r.filter((_, j) => j !== i)));
})([], [0, 1, 2, 3]);
const canon = c => perms.map(p => c.map(x => (x >> 2) * 4 + p[x & 3]).sort((a, b) => a - b).join()).reduce((a, b) => (a < b ? a : b));
const M = new Map();
for (let a = 0; a < 52; a++)
  for (let b = a + 1; b < 52; b++)
    for (let c = b + 1; c < 52; c++) {
      const k = canon([a, b, c]);
      if (M.has(k)) M.get(k)[1]++;
      else M.set(k, [[a, b, c], 1]);
    }
const texture = f => {
  const r = f.map(c => c >> 2).sort((a, b) => b - a);
  return [new Set(r).size < 3 ? 0 : 1, new Set(f.map(c => c & 3)).size, ...r].map(x => String(x).padStart(2, '0')).join();
};
const FL = [...M.values()].map(x => [...x, texture(x[0])]).sort((a, b) => (a[2] < b[2] ? -1 : 1));
function flops(n, off) {
  const st = 22100 / n,
    o = [];
  let pos = off * st,
    acc = 0;
  for (const [f, w] of FL) {
    while (acc <= pos && pos < acc + w && o.length < n) {
      o.push([...f, 1]);
      pos += st;
    }
    acc += w;
  }
  return o;
}
fs.mkdirSync(OUT, {recursive: true});
function write(nm, y, spr, R, n, off) {
  const o = R.map(r => r.map(v => (v > 0 ? +v.toFixed(3) : 0))),
    range = y.kIP ? o : [o[1], o[0]];
  const j = {nm, t: y.t, role: y.role, k: y.kIP ? 1 : 0, spr, pot: y.P, stack: spr * y.P, range, E: [0, 1].map(p => Array.from(E.eqVs(range[1 - p]), v => +v.toFixed(4)))};
  fs.writeFileSync(path.join(OUT, nm + '.json'), JSON.stringify({...j, iters: 40, min: 40, target: 0.5, bundleRiver: true, thinRiver: true, flops: flops(n, off)}));
  console.log(nm, y.id, 'SPR', spr.toFixed(2), 'Kombos', R.map(r => combos(r).toFixed(0)).join('/'));
}
/* Name, Pot-Art, Rolle des Antwortenden, SPR, Breite des Eröffners, Flops */
const S = [
  ['ip_2', 'C', 'ip', 2.0, 0.2, 20],
  ['ip_36', 'C', 'ip', 3.6, 0.2, 20],
  ['ip_36w', 'C', 'ip', 3.6, 0.38, 16],
  ['ip_58', 'C', 'ip', 5.8, 0.22, 20],
  ['bb_15', 'C', 'bb', 1.5, 0.2, 16],
  ['bb_33', 'C', 'bb', 3.3, 0.15, 16],
  ['bb_33w', 'C', 'bb', 3.3, 0.4, 12],
  ['bb_6', 'C', 'bb', 6, 0.25, 16],
  ['sb_4', 'C', 'sb', 4, 0.28, 20],
  ['bvb_4', 'C', 'bvb', 4.1, 0.4, 12],
  ['bvbL_4', 'C', 'bvbL', 4, 0.5, 12],
  ['bvbL_65', 'C', 'bvbL', 6.5, 0.5, 12],
  ['bvbL_10', 'C', 'bvbL', 10, 0.55, 12],
  ['huL_5', 'C', 'huL', 5, 0.7, 12],
  ['huL_10', 'C', 'huL', 11, 0.7, 12],
  ['hu_65', 'C', 'hu', 6.5, 0.35, 12],
  ['Tip_13', 'T', 'ip', 1.3, 0.05, 20],
  ['Tip_25', 'T', 'ip', 2.5, 0.06, 20],
  ['Tbb_09', 'T', 'bb', 1.0, 0.05, 16],
  ['Tsb_17', 'T', 'sb', 1.7, 0.06, 16],
  ['TbvbL_3', 'T', 'bvbL', 3, 0.14, 16],
  ['ThuL_4', 'T', 'huL', 4.2, 0.25, 16]
];
S.forEach(([nm, t, role, spr, wo, n], si) => {
  const far = y => Math.abs(Math.log(y.spr / spr)) * 2 + Math.abs(Math.log(y.ro / wo)),
    c = X.filter(y => y.t === t && y.role === role && y.w > (t === 'T' ? 1e-4 : 1e-3)).sort((a, b) => far(a) - far(b));
  /* Mittel aus drei ähnlichen Spots; Hände, die in ähnlichen Spots vorkommen, mit kleinem Gewicht dazu, damit auch sie gemessen werden */
  const avg = (l, p, i) => l.reduce((a, y) => a + y.R[p][i], 0) / l.length,
    R = [0, 1].map(p => {
      const near = Array.from({length: 169}, (_, i) => avg(c.slice(0, 25), p, i)),
        r = near.map((u, i) => (avg(c.slice(0, 3), p, i) > 0.01 ? avg(c.slice(0, 3), p, i) : u > 0.02 ? 0.006 : 0));
      const small = r.reduce((a, v, i) => a + (v > 0 ? NC[i] : 0), 0) < 600;
      return small ? r.map((v, i) => v || (near[i] > 0.002 ? 0.006 : 0)) : r;
    });
  write(nm, c[0], spr, R, n, (((si * 0.382) % 1) + 0.02) * 0.96);
});
let sd = 7,
  nr = 0;
const rnd = () => (sd = (sd * 1103515245 + 12345) % 2147483648) / 2147483648;
for (const [t, role, k] of [
  ['C', 'ip', 6],
  ['C', 'sb', 3],
  ['C', 'bb', 7],
  ['C', 'bvb', 2],
  ['C', 'bvbL', 3],
  ['T', 'ip', 3],
  ['T', 'bb', 2],
  ['T', 'sb', 1],
  ['T', 'bvbL', 1],
  ['C', 'huL', 1]
]) {
  const c = X.filter(y => y.t === t && y.role === role && y.w > 3e-4).sort((a, b) => a.spr - b.spr),
    W = c.reduce((a, y) => a + Math.sqrt(y.w), 0);
  for (let q = 0; q < k; q++) {
    let r = ((q + rnd()) / k) * W,
      i = 0;
    while (i < c.length - 1 && (r -= Math.sqrt(c[i].w)) > 0) i++;
    write(`Z${String(nr).padStart(2, '0')}${t}${role}`, c[i], c[i].spr, c[i].R.map(z => z.map(v => (v >= 0.045 ? v : 0))), 12, ((nr * 0.618) % 1) * 0.98 + 0.005);
    nr++;
  }
}

/* ICM-Druck ab dem Flop: echte Spots, dieselben Flops einmal in Chips (c_) und einmal mit Preisgeld-Tabelle (u_) */
fs.mkdirSync(path.join(OUT, 'druck'), {recursive: true});
nr = 0;
for (const [t, role, ph, k] of [
  ['C', 'ip', 'ft', 3],
  ['C', 'ip', 'bub', 3],
  ['C', 'ip', 'pbub', 1],
  ['C', 'ip', 'sat', 1],
  ['C', 'sb', '', 2],
  ['C', 'bb', 'ft', 3],
  ['C', 'bb', 'bub', 3],
  ['C', 'bb', 'itm', 2],
  ['C', 'bb', 'pbub', 2],
  ['C', 'bb', 'sat', 3],
  ['C', 'bvbL', '', 5],
  ['C', 'bvb', '', 2],
  ['T', 'ip', '', 3],
  ['T', 'bb', '', 2],
  ['T', 'sb', '', 1],
  ['T', 'bvbL', '', 1]
]) {
  const c = X.filter(y => y.t === t && y.role === role && y.w > 3e-4 && (!ph || D.sc[y.id].ph === ph)).sort((a, b) => a.spr - b.spr),
    W = c.reduce((a, y) => a + Math.sqrt(y.w), 0);
  for (let q = 0; q < k; q++) {
    let r = ((q + rnd()) / k) * W,
      i = 0;
    while (i < c.length - 1 && (r -= Math.sqrt(c[i].w)) > 0) i++;
    const y = c[i],
      {tr} = loadSc(y.id),
      A = tr.opens[y.o].acts.find(z => z.a === y.a),
      x = A.k[y.k],
      F = x[t],
      n = tr.n,
      st = tr.sc.st,
      blind = p => (p === n - 2 ? 0.5 : p === n - 1 ? 2 : 0) /* mit Ante */,
      base = st.map((v, p) => v - blind(p)),
      left = p => st[p] - (p === n - 1 ? 1 : 0) - (t === 'C' ? A.os : x.tb),
      K = [y.o, y.k],
      tot = left(y.o) + left(y.k) + F.P,
      bb = K.map(p => E.icmBB(tr, p));
    const util = q => {
      const [me, op] = q ? [y.k, y.o] : [y.o, y.k];
      return Array.from({length: 129}, (_, i) => {
        const s = base.slice();
        s[me] = (tot * i) / 128;
        s[op] = tot - s[me];
        return tr.V(s)[me] / bb[q];
      });
    };
    const U = [util(0), util(1)],
      at = (u, v) => {
        const f = (v / tot) * 128,
          i = Math.min(127, Math.floor(f));
        return u[i] + (u[i + 1] - u[i]) * (f - i);
      },
      R = y.R.map(z => z.map(v => (v >= 0.045 ? +v.toFixed(3) : 0))),
      ord = y.kIP ? [0, 1] : [1, 0],
      j = {nm: `${y.id}_${t}${role}`, pot: F.P, stack: Math.min(...K.map(left)), range: ord.map(q => R[q]), flops: flops(8, ((nr * 0.618) % 1) * 0.98 + 0.005), iters: 40, min: 40, target: 0.3, bundleRiver: true, thinRiver: true};
    j.info = {spr: F.spr, kIP: y.kIP, a_: K.map((p, q) => F.a[p] / bb[q]), b_: K.map((p, q) => F.b[p] / bb[q]), now: K.map((p, q) => at(U[q], left(p))), druck: [E.icmNeed(F, y.o, x.AO, x.AK), E.icmNeed(F, y.k, x.AK, x.AO)]};
    fs.writeFileSync(path.join(OUT, 'druck', `c_${nr}.json`), JSON.stringify(j));
    fs.writeFileSync(path.join(OUT, 'druck', `u_${nr}.json`), JSON.stringify({...j, util: ord.map(q => U[q]), stacks: ord.map(q => left(K[q]))}));
    nr++;
  }
}
