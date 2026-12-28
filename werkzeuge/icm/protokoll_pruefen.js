/* Prüft ein ICM-Prüfprotokoll aus der App: node werkzeuge/icm/protokoll_pruefen.js <protokoll.json>
   Rechnet jede Hand unabhängig nach: Kartendoppel, Ränge, Preisgeldwerte, Chips, Showdown, Preflop-EVs, Bewertung, Postflop-Zahlen. */
const fs = require('fs'),
  E = require('./laden.js'),
  D = require('../app.js').readData('icm-situationen');
const P = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')),
  bad = [],
  cnt = {},
  ok = (k, c, nr, info) => {
    (cnt[k] = cnt[k] || [0, 0])[c ? 0 : 1]++;
    if (!c) bad.push(`Eintrag ${nr + 1} ${k}: ${info}`);
  };
const near = (a, b, t) => Math.abs(a - b) <= t;
const payOf = d => {
  const a = [];
  for (const [n, v] of (d.pv || D.pays.find(p => p.k === d.pk)).p) for (let i = 0; i < n; i++) a.push(v);
  return a;
};
/* ICM exakt über alle Teilmengen (nur kleine Felder), unabhängig von der App */
function exact(st, pay, h) {
  const n = st.length,
    memo = new Map(),
    rec = (mask, tot, r) => {
      if (r >= pay.length && r >= n) return 0;
      const key = mask;
      if (memo.has(key)) return memo.get(key);
      let v = 0;
      for (let i = 0; i < n; i++)
        if (!((mask >> i) & 1) && st[i] > 0) {
          const p = st[i] / tot;
          v += p * (i === h ? pay[r] || 0 : rec(mask | (1 << i), tot - st[i], r + 1));
        }
      memo.set(key, v);
      return v;
    };
  return rec(
    0,
    st.reduce((a, b) => a + b, 0),
    0
  );
}
/* eigener 7-Karten-Vergleich (Karte = Rang*4+Farbe) */
function best(cs) {
  let b = null;
  const C = (a, k) => (k === 0 ? [[]] : a.flatMap((x, i) => C(a.slice(i + 1), k - 1).map(y => [x, ...y]))),
    gt = (a, b) => {
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
      return false;
    };
  for (const h of C(cs, 5)) {
    const r = h.map(c => c >> 2).sort((x, y) => y - x),
      m = {};
    r.forEach(x => (m[x] = (m[x] || 0) + 1));
    const g = Object.entries(m)
        .map(([x, c]) => [c, +x])
        .sort((x, y) => y[0] - x[0] || y[1] - x[1]),
      fl = h.every(c => (c & 3) === (h[0] & 3));
    let u = [...new Set(r)],
      s = u.length === 5 && u[0] - u[4] === 4 ? u[0] : u.join() === '12,3,2,1,0' ? 3 : -1;
    const k = g.map(x => x[1]),
      t =
        fl && s >= 0
          ? [8, s]
          : g[0][0] === 4
            ? [7, ...k]
            : g[0][0] === 3 && g[1][0] === 2
              ? [6, ...k]
              : fl
                ? [5, ...r]
                : s >= 0
                  ? [4, s]
                  : g[0][0] === 3
                    ? [3, ...k]
                    : g[0][0] === 2 && g[1][0] === 2
                      ? [2, ...k]
                      : g[0][0] === 2
                        ? [1, ...k]
                        : [0, ...r];
    while (t.length < 6) t.push(-1);
    if (!b || gt(t, b)) b = t;
  }
  return b;
}
const cmp = (a, b) => {
  for (let i = 0; i < 6; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
};
const dec = s => {
  const o = [];
  for (let i = 0; i < s.length;) {
    const v = (s.charCodeAt(i) - 65) / 20;
    i++;
    let d = '';
    while (i < s.length && s[i] >= '0' && s[i] <= '9') d += s[i++];
    for (let k = 0; k < (d ? +d : 1); k++) o.push(v);
  }
  return Float32Array.from(o);
};
const TR = new Map();
function load(id) {
  if (TR.has(id)) return TR.get(id);
  const d = D.sc[id],
    pay = payOf(d),
    tr = E.icmTree({n: d.st.length, st: d.st, field: d.field, pays: pay}),
    S = {},
    val = {};
  const get = k => {
    if (!S[k]) {
      const a = d.s[k].split(',').map(dec),
        f = new Float32Array(169).fill(1);
      for (const v of a) for (let i = 0; i < 169; i++) f[i] = Math.max(0, f[i] - v[i]);
      S[k] = [f, ...a];
    }
    return S[k];
  };
  E.icmPass(tr, get, (k, acts, u, den) => {
    val[k] = u.map(v => v.map((y, i) => (den ? (den[i] > 1e-12 ? y / den[i] : 0) : y)));
  });
  const x = {d, pay, tr, S, val};
  TR.set(id, x);
  return x;
}
P.haende.forEach((r, nr) => {
  if (r.err) {
    ok('Programmfehler', false, nr, r.err + ' ' + (r.stack || '').split('\n')[1]);
    return;
  }
  const d = D.sc[r.sc];
  if (!d) {
    ok('Situation bekannt', false, nr, r.sc);
    return;
  }
  const X = load(r.sc),
    n = d.st.length,
    h = r.h,
    all = d.st.concat(d.field),
    used = [];
  ok('Situation', r.st.join() === d.st.join() && r.left === all.length && r.paid === X.pay.length, nr, r.sc);
  ok(
    'Platz nach Chips',
    r.rk.every((x, p) => x === 1 + all.filter(y => y > d.st[p]).length),
    nr,
    r.rk.join()
  );
  ok('Durchschnitt', near(r.avg, all.reduce((a, b) => a + b, 0) / all.length, 1e-3), nr, r.avg);
  const v = st => (d.field.length ? X.tr.V(st)[h] : exact(st, X.pay, h));
  ok(
    d.field.length ? 'Preisgeld vorher' : 'Preisgeld vorher (exakt)',
    near(r.v0, v(d.st), 2e-3),
    nr,
    `${r.v0} statt ${v(d.st)}`
  );
  for (const c of r.hands) if (c) used.push(...c);
  if (r.rest) used.push(...r.rest);
  ok('Karten eindeutig', new Set(used).size === used.length && used.every(c => c >= 0 && c < 52), nr, used.join());
  for (const x of r.dec) {
    if (x.s === 'Preflop') {
      if (!X.val[x.key]) continue; /* nur mit ergänzten Aktionen erreichbar */
      const bb = E.icmBB(X.tr, h),
        u = X.val[x.key],
        s = X.S[x.key],
        da = j => j < s.length; /* ergänzte Aktionen (ab Version 149) stehen nicht in der Lösung und werden nicht nachgerechnet */
      ok('ICM-Wert von 1 bb', near(x.bb / bb, 1, 1e-3), nr, `${x.bb} statt ${bb}`);
      ok(
        'Preflop-Lösung',
        x.f.every((y, j) => !da(j) || near(y, s[j][x.cls], 1e-3)),
        nr,
        x.key + ' ' + x.f.join('/')
      );
      ok(
        'Preflop-EV',
        x.ev.every((y, j) => !da(j) || near(y, (u[j][x.cls] - u[0][x.cls]) / bb, 2e-3)),
        nr,
        `${x.key} ${x.ev.join('/')}`
      );
      const ev = x.opts.filter(o => da(x.acts.indexOf(o))).map(o => x.ev[x.acts.indexOf(o)]),
        c = x.acts.indexOf(x.ch),
        raw = Math.max(0, Math.max(...ev) - x.ev[c]),
        ls = x.f[c] >= 0.05 && raw <= 0.1 ? 0 : raw;
      ok('Preflop-Verlust', near(ls, x.loss, 2e-3), nr, `${x.loss} statt ${ls}`);
      ok(
        'Preflop-Note',
        x.q <= 1 === (ls <= 0.1 + 1e-3 || (x.f[c] >= Math.max(...x.f) - 1e-3 && raw <= 0.351)) || near(ls, 0.1, 2e-3),
        nr,
        `Note ${x.q}, Verlust ${ls}`
      );
    } else {
      const st = {Flop: 3, Turn: 4, River: 5}[x.s];
      ok('Board', x.board.length === st && x.board.every((c, i) => c === r.rest[i]), nr, x.board.join());
      ok(
        'Pot und Stacks',
        near(x.pot + x.stk[0] + x.stk[1], (r.sum = r.sum || x.pot + x.stk[0] + x.stk[1]), 0.02) &&
          x.stk.every(y => y >= -1e-6) &&
          x.pot > 0,
        nr,
        JSON.stringify([x.pot, x.stk])
      );
      if (r.pf && x.req != null) {
        const st = X.tr.sc.st.map((s, p) => s - (p === n - 1 ? 1 : 0) - r.pf.inv[p]),
          av = p => d.st[p] - (p === n - 1 ? 1 : 0),
          val = y => {
            const z = st.slice();
            z[h] = av(h) - r.pf.eff + y;
            z[r.end ? r.end.vil : r.vil] = av(r.end ? r.end.vil : r.vil) - r.pf.eff + r.pf.tot - y;
            return X.d.field.length
              ? X.tr.V(z)[h]
              : exact(
                  z.map(q => (q < 1e-6 ? 0 : q)),
                  X.pay,
                  h
                );
          };
        const c = Math.min(x.bet[1] - x.bet[0], x.stk[0]),
          l = val(x.stk[0] - c),
          w = val(x.stk[0] + x.pot);
        if (r.end && r.end.vil >= 0 && x.stk[0] - c > 0.01)
          ok(
            'Postflop: nötige Equity mit ICM',
            near((val(x.stk[0]) - l) / (w - l), x.req, 3e-3),
            nr,
            `${x.s} ${x.req} statt ${(val(x.stk[0]) - l) / (w - l)}`
          );
      }
      if (x.f) {
        ok(
          'Postflop-Häufigkeiten',
          near(
            x.f.reduce((a, b) => a + b, 0),
            1,
            0.02
          ),
          nr,
          x.f.join('/')
        );
        const raw = Math.max(0, Math.max(...x.ev) - x.ev[x.ch]),
          ls = x.f[x.ch] >= 0.15 ? 0 : raw;
        ok(
          'Postflop-Verlust',
          near(ls, x.loss, 0.01) || near(x.f[x.ch], 0.15, 1e-3),
          nr,
          `${x.s} ${x.loss} statt ${ls}`
        );
        if (x.opts[0] === 'Fold') ok('Fold hat EV 0', near(x.ev[0], 0, 0.02), nr, x.ev[0]);
      } else if (!x.auto) ok('Solver hat geantwortet', !P.einst.solver, nr, `${x.s}: nur Faustregel`);
    }
  }
  const e = r.end;
  if (!e) {
    if (r.m === 'spielen' && nr < P.haende.length - 1)
      (cnt['Hände nicht zu Ende gespielt'] = cnt['Hände nicht zu Ende gespielt'] || [0, 0])[0]++;
    return;
  }
  const sum = a => a.reduce((x, y) => x + y, 0);
  ok('Chips bleiben gleich', near(sum(e.fin), sum(d.st), 0.02) && e.fin.every(x => x > -0.01), nr, e.fin.join());
  ok('Ergebnis passt zum Stack', near(e.fin[h], d.st[h] + e.net, 0.011), nr, `${e.fin[h]} / ${e.net}`);
  const w = v(e.fin.map(x => (x < 0.01 ? 0 : x))),
    w2 = e.out ? X.pay[d.left - 1] || 0 : w;
  ok('Preisgeld nachher', near(e.v1, w2, 3e-3), nr, `${e.v1} statt ${w2}`);
  if (e.sd) {
    const bd = r.rest,
      c = cmp(best([...r.hands[h], ...bd]), best([...r.hands[e.vil], ...bd]));
    ok(
      'Showdown',
      c > 0 ? /Du gewinnst/.test(e.msg) : c < 0 ? /Du verlierst/.test(e.msg) : /Split/.test(e.msg),
      nr,
      e.msg
    );
    ok('Showdown-Vorzeichen', c > 0 ? e.net > 0 : c < 0 ? e.net < 0 : Math.abs(e.net) < 3, nr, `${c} ${e.net}`);
  } else ok('Ende ohne Showdown', /Du foldest/.test(e.msg) ? e.net <= 0 : e.net > 0, nr, `${e.msg} ${e.net}`);
});
console.log(`${P.app}, Version ${P.version}, ${P.haende.length} Einträge`);
for (const k in cnt)
  console.log(
    `${cnt[k][1] ? 'FEHLER' : 'ok    '} ${k}: ${cnt[k][0]} in Ordnung${cnt[k][1] ? `, ${cnt[k][1]} falsch` : ''}`
  );
bad.slice(0, 20).forEach(x => console.log('  ', x));
console.log(bad.length ? `${bad.length} Auffälligkeiten` : 'ALLES OK');
