/* ---------- Postflop-Solver: CFR+ auf einem kleinen Setzbaum, Range gegen Range ---------- */
/* Wert eines Endstacks y aus einer Tabelle mit gleichmäßigen Stützstellen von 0 bis tot (Turnier) */
function icmAt(U, y, tot) {
  const m = U.length - 1,
    x = Math.max(0, Math.min(1, y / tot)) * m,
    i = Math.min(x | 0, m - 1);
  return U[i] + (x - i) * (U[i + 1] - U[i]);
}
/* Equity, die ein Call von c in den Pot braucht, wenn danach nichts mehr passiert; mit Tabelle U in Preisgeld statt Chips */
function callReq(c, pot, stack, U, tot) {
  if (!U) return c / (pot + c);
  const l = icmAt(U, stack - c, tot),
    w = icmAt(U, stack + pot, tot);
  return (icmAt(U, stack, tot) - l) / Math.max(1e-9, w - l);
}
function makeSolver(sp) {
  /* sp: board, street (0 Flop, 1 Turn, 2 River), pot, stack [Hero, Gegner], bet [Hero, Gegner] auf dieser Street,
     raises, heroIP, opts (Heros Optionen), H0/H1 (Kombos {a,b,w}), rivers (Anzahl River-Karten am Turn), runs (Runouts am Flop) */
  const H = [sp.H0, sp.H1],
    n = [H[0].length, H[1].length],
    P = sp.pot,
    S0 = sp.stack.slice(),
    IP = sp.heroIP ? 0 : 1,
    OOP = 1 - IP;
  /* ICM: sp.icm=[Tabelle Hero, Tabelle Gegner], Wert des Endstacks; ohne ICM zählt die Chip-Änderung selbst */
  const V = (p, x) =>
    sp.icm ? icmAt(sp.icm[p], S0[p] + x, S0[0] + S0[1] + P) - icmAt(sp.icm[p], S0[p], S0[0] + S0[1] + P) : x;
  const CA = [0, 1].map(p => Uint8Array.from(H[p], c => c.a)),
    CB = [0, 1].map(p => Uint8Array.from(H[p], c => c.b));
  const same = [new Int32Array(n[0]).fill(-1), new Int32Array(n[1]).fill(-1)];
  {
    const m = new Map();
    H[1].forEach((c, i) => m.set(c.a * 52 + c.b, i));
    H[0].forEach((c, i) => {
      const j = m.get(c.a * 52 + c.b);
      if (j !== undefined) {
        same[0][i] = j;
        same[1][j] = i;
      }
    });
  }
  const blk = [0, 1].map(p => {
    const b = Array.from({length: 52}, () => []);
    for (let i = 0; i < n[p]; i++) {
      b[CA[p][i]].push(i);
      b[CB[p][i]].push(i);
    }
    return b;
  });
  const onBoard = new Uint8Array(52);
  sp.board.forEach(c => (onBoard[c] = 1));
  const free = [];
  for (let c = 0; c < 52; c++) if (!onBoard[c]) free.push(c);
  /* Kartenentfernung: von den freien Karten sind vier in den beiden Händen */
  const F = free.length,
    K3 = F / (F - 4),
    K4 = (F * (F - 1)) / ((F - 4) * (F - 5));
  const shuffled = free.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const rivers = sp.detTurns
    ? spread(free, Math.min(sp.rivers || free.length, free.length), (Math.random() * 4) | 0)
    : shuffled.slice(0, Math.min(sp.rivers || free.length, free.length));
  /* geschichtete Auswahl: Karten möglichst gleichmäßig über Ränge und Farben verteilt, damit die Lösung weniger vom Zufall abhängt */
  function spread(pool, k, off) {
    if (k >= pool.length) return pool.slice();
    const byR = Array.from({length: 13}, () => []);
    for (const c of pool) byR[c >> 2].push(c);
    const ranks = [];
    for (let r = 12; r >= 0; r--) if (byR[r].length) ranks.push(r);
    const out = [];
    let j = off || 0;
    for (let i = 0; i < k; i++) {
      const r = ranks[Math.floor(((i + 0.5) * ranks.length) / k) % ranks.length],
        g = byR[r];
      out.push(g[j++ % g.length]);
    }
    return [...new Set(out)];
  }
  const turns = sp.detTurns
      ? spread(free, Math.min(sp.turns || 8, free.length), (Math.random() * 4) | 0)
      : shuffled.slice(0, Math.min(sp.turns || 8, free.length)),
    rvCache = new Map();
  const riversFor = tc => {
    let r = rvCache.get(tc);
    if (!r) {
      const pool = free.filter(c => c !== tc);
      if (sp.detTurns) r = spread(pool, sp.rivers2 || 6, (tc * 7) & 3);
      else {
        for (let i = pool.length - 1; i > 0; i--) {
          const j = (Math.random() * (i + 1)) | 0;
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        r = pool.slice(0, sp.rivers2 || 6);
      }
      rvCache.set(tc, r);
    }
    return r;
  };
  const runs = [];
  for (let k = 0; k < (sp.runs || 40); k++) {
    const i = (Math.random() * free.length) | 0;
    let j = (Math.random() * (free.length - 1)) | 0;
    if (j >= i) j++;
    runs.push([free[i], free[j]]);
  }
  const sdCache = new Map();
  function sdData(board) {
    const key = board.join(',');
    let o = sdCache.get(key);
    if (o) return o;
    const used = new Uint8Array(52);
    board.forEach(c => (used[c] = 1));
    o = {str: [], ord: []};
    for (let p = 0; p < 2; p++) {
      const str = new Int32Array(n[p]),
        idx = [];
      for (let i = 0; i < n[p]; i++) {
        const a = CA[p][i],
          b = CB[p][i];
        if (used[a] || used[b]) str[i] = -1;
        else {
          str[i] = evalHand([a, b, board[0], board[1], board[2], board[3], board[4]]);
          idx.push(i);
        }
      }
      idx.sort((x, y) => str[x] - str[y]);
      o.str[p] = str;
      o.ord[p] = Int32Array.from(idx);
    }
    sdCache.set(key, o);
    return o;
  }
  let nodes = 0;
  const contrib = st => [S0[0] - st.stack[0], S0[1] - st.stack[1]];
  function build(st, rootOpts) {
    const p = st.p,
      o = 1 - p,
      toCall = st.bet[o] - st.bet[p];
    let acts;
    if (rootOpts) acts = rootOpts.map(x => ({a: x.a, amt: x.amt, to: x.to}));
    else if (toCall > 1e-9) {
      acts = [{a: 'fold'}, {a: 'call'}];
      const cap = st.bet[p] + st.stack[p],
        to = st.raises < 2 ? Math.min(st.bet[o] * 2.5, cap) : cap; /* nach zwei Raises nur noch All-in */
      if (
        (st.raises < 2 || sp.raises >= 1) &&
        st.street === sp.street &&
        st.stack[p] > toCall + 1e-9 &&
        st.stack[o] > 1e-9 &&
        to > st.bet[o] + 1e-9
      )
        acts.push({a: 'raise', to});
    } else {
      acts = [{a: 'check'}];
      if (st.stack[p] > 1e-9 && st.stack[o] > 1e-9) {
        let last = 0;
        for (const f of st.street === sp.street ? [0.33, 0.75] : [0.66]) {
          const am = Math.min(st.stack[p], st.pot * f);
          if (am > last + 1e-9) {
            last = am;
            acts.push({a: 'bet', amt: am});
          }
        }
      }
    }
    const node = {
      t: 0,
      p,
      nA: acts.length,
      acts,
      ch: [],
      reg: new Float32Array(acts.length * n[p]),
      sum: new Float32Array(acts.length * n[p])
    };
    nodes++;
    for (const a of acts) node.ch.push(next(st, a));
    return node;
  }
  const clone = st => ({
    pot: st.pot,
    bet: st.bet.slice(),
    stack: st.stack.slice(),
    p: st.p,
    raises: st.raises,
    street: st.street,
    board: st.board
  });
  function next(st, act) {
    const p = st.p,
      o = 1 - p,
      ns = clone(st);
    if (act.a === 'fold') return {t: 1, folder: p, c: contrib(st)};
    if (act.a === 'check') {
      if (p === IP) return close(st);
      ns.p = IP;
      return build(ns);
    }
    if (act.a === 'bet') {
      ns.stack[p] -= act.amt;
      ns.bet[p] += act.amt;
      ns.pot += act.amt;
      ns.p = o;
      return build(ns);
    }
    if (act.a === 'call') {
      const x = Math.min(st.bet[o] - st.bet[p], st.stack[p]);
      ns.stack[p] -= x;
      ns.bet[p] += x;
      ns.pot += x;
      return close(ns);
    }
    const add = act.to - st.bet[p];
    ns.stack[p] -= add;
    ns.pot += add;
    ns.bet[p] = act.to;
    ns.raises++;
    ns.p = o;
    return build(ns);
  }
  function close(st) {
    const c = contrib(st),
      allin = st.stack[0] <= 1e-9 || st.stack[1] <= 1e-9;
    if (st.street === 2) return {t: 2, sd: sdData(st.board), c};
    if (st.street === 1) {
      if (sp.street === 1) {
        const ch = [];
        for (const card of rivers) {
          const b2 = st.board.concat(card);
          ch.push({
            card,
            node: allin
              ? {t: 2, sd: sdData(b2), c}
              : build({pot: st.pot, bet: [0, 0], stack: st.stack.slice(), p: OOP, raises: 0, street: 2, board: b2})
          });
        }
        return {t: 3, ch, k: K3 / ch.length};
      }
      /* Turn innerhalb einer Flop-Lösung: ausgewählte River-Karten, wahlweise mit einer Setzrunde */
      const rv = riversFor(st.board[3]),
        F1 = F - 1;
      if (sp.riverBet && !allin) {
        const ch = [];
        for (const card of rv) {
          const b2 = st.board.concat(card);
          ch.push({
            card,
            node: build({pot: st.pot, bet: [0, 0], stack: st.stack.slice(), p: OOP, raises: 0, street: 2, board: b2})
          });
        }
        return {t: 3, ch, k: F1 / (F1 - 4) / ch.length};
      }
      return {t: 4, sds: rv.map(r => sdData(st.board.concat(r))), c, k: F1 / (F1 - 4) / rv.length};
    }
    if (allin) return {t: 4, sds: runs.map(r => sdData(st.board.concat(r))), c, k: K4 / runs.length};
    /* Flop: ausgewählte Turn-Karten, jeweils mit einer Setzrunde */
    const ch = [];
    for (const card of turns)
      ch.push({
        card,
        node: build({
          pot: st.pot,
          bet: [0, 0],
          stack: st.stack.slice(),
          p: OOP,
          raises: 0,
          street: 1,
          board: st.board.concat(card)
        })
      });
    return {t: 3, ch, k: K3 / ch.length};
  }
  const ct = new Float64Array(52);
  function foldVal(u, tr, ro) {
    const op = 1 - tr,
      a = CA[op],
      b = CB[op],
      out = new Float32Array(n[tr]);
    let tot = 0;
    ct.fill(0);
    for (let j = 0; j < n[op]; j++) {
      const w = ro[j];
      if (w > 0) {
        tot += w;
        ct[a[j]] += w;
        ct[b[j]] += w;
      }
    }
    const ta = CA[tr],
      tb = CB[tr],
      sm = same[tr];
    for (let i = 0; i < n[tr]; i++) out[i] = u * (tot - ct[ta[i]] - ct[tb[i]] + (sm[i] >= 0 ? ro[sm[i]] : 0));
    return out;
  }
  function sdVal(sd, c, tr, ro, out, scale) {
    const op = 1 - tr,
      W = V(tr, P + c[op]),
      L = -V(tr, -c[tr]),
      T = V(tr, (P + c[0] + c[1]) / 2 - c[tr]),
      oT = sd.ord[tr],
      oO = sd.ord[op],
      sT = sd.str[tr],
      sO = sd.str[op];
    const a = CA[op],
      b = CB[op],
      ta = CA[tr],
      tb = CB[tr],
      sm = same[tr],
      nT = oT.length,
      nO = oO.length;
    let j = 0,
      sum = 0;
    ct.fill(0);
    for (let k = 0; k < nT; k++) {
      const i = oT[k],
        s = sT[i];
      while (j < nO && sO[oO[j]] < s) {
        const x = oO[j],
          w = ro[x];
        if (w > 0) {
          sum += w;
          ct[a[x]] += w;
          ct[b[x]] += w;
        }
        j++;
      }
      out[i] += scale * (W - T) * (sum - ct[ta[i]] - ct[tb[i]]);
    }
    j = nO - 1;
    sum = 0;
    ct.fill(0);
    for (let k = nT - 1; k >= 0; k--) {
      const i = oT[k],
        s = sT[i];
      while (j >= 0 && sO[oO[j]] > s) {
        const x = oO[j],
          w = ro[x];
        if (w > 0) {
          sum += w;
          ct[a[x]] += w;
          ct[b[x]] += w;
        }
        j--;
      }
      out[i] -= scale * (L + T) * (sum - ct[ta[i]] - ct[tb[i]]);
    }
    sum = 0;
    ct.fill(0);
    for (let k = 0; k < nO; k++) {
      const x = oO[k],
        w = ro[x];
      if (w > 0) {
        sum += w;
        ct[a[x]] += w;
        ct[b[x]] += w;
      }
    }
    for (let k = 0; k < nT; k++) {
      const i = oT[k];
      out[i] += scale * T * (sum - ct[ta[i]] - ct[tb[i]] + (sm[i] >= 0 && sO[sm[i]] >= 0 ? ro[sm[i]] : 0));
    }
  }
  function strat(node, avg) {
    const nA = node.nA,
      np = n[node.p],
      src = avg ? node.sum : node.reg,
      s = new Float32Array(nA * np);
    for (let i = 0; i < np; i++) {
      let tot = 0;
      for (let a = 0; a < nA; a++) {
        const x = src[a * np + i];
        if (x > 0) tot += x;
      }
      if (tot > 0)
        for (let a = 0; a < nA; a++) {
          const x = src[a * np + i];
          s[a * np + i] = x > 0 ? x / tot : 0;
        }
      else for (let a = 0; a < nA; a++) s[a * np + i] = 1 / nA;
    }
    return s;
  }
  /* upd: Regrets aktualisieren (Training). Sonst Auswertung mit der Durchschnittsstrategie. */
  function cfr(node, r0, r1, tr, upd, w) {
    if (node.t === 1)
      return foldVal(V(tr, node.folder === tr ? -node.c[tr] : P + node.c[node.folder]), tr, tr ? r0 : r1);
    if (node.t === 2) {
      const out = new Float32Array(n[tr]);
      sdVal(node.sd, node.c, tr, tr ? r0 : r1, out, 1);
      return out;
    }
    if (node.t === 4) {
      const out = new Float32Array(n[tr]),
        ro = tr ? r0 : r1,
        k = node.k;
      for (const sd of node.sds) sdVal(sd, node.c, tr, ro, out, k);
      return out;
    }
    if (node.t === 3) {
      const out = new Float32Array(n[tr]),
        k = node.k;
      for (const c of node.ch) {
        const a0 = r0.slice(),
          a1 = r1.slice();
        for (const i of blk[0][c.card]) a0[i] = 0;
        for (const i of blk[1][c.card]) a1[i] = 0;
        const v = cfr(c.node, a0, a1, tr, upd, w);
        for (const i of blk[tr][c.card]) v[i] = 0;
        for (let i = 0; i < out.length; i++) out[i] += k * v[i];
      }
      return out;
    }
    const p = node.p,
      np = n[p],
      nA = node.nA,
      rp = p ? r1 : r0,
      s = strat(node, !upd);
    if (p === tr) {
      const v = new Float32Array(np),
        vals = [];
      for (let a = 0; a < nA; a++) {
        const nr = new Float32Array(np),
          o = a * np;
        for (let i = 0; i < np; i++) nr[i] = rp[i] * s[o + i];
        const cv = cfr(node.ch[a], p ? r0 : nr, p ? nr : r1, tr, upd, w);
        vals.push(cv);
        for (let i = 0; i < np; i++) v[i] += s[o + i] * cv[i];
      }
      if (upd) {
        const reg = node.reg,
          sum = node.sum;
        for (let a = 0; a < nA; a++) {
          const o = a * np,
            cv = vals[a];
          for (let i = 0; i < np; i++) {
            const x = reg[o + i] + cv[i] - v[i];
            reg[o + i] = x > 0 ? x : 0;
            sum[o + i] += w * rp[i] * s[o + i];
          }
        }
      }
      return v;
    }
    const v = new Float32Array(n[tr]);
    for (let a = 0; a < nA; a++) {
      const nr = new Float32Array(np),
        o = a * np;
      let any = 0;
      for (let i = 0; i < np; i++) {
        nr[i] = rp[i] * s[o + i];
        any += nr[i];
      }
      if (any <= 0) continue;
      const cv = cfr(node.ch[a], p ? r0 : nr, p ? nr : r1, tr, upd, w);
      for (let i = 0; i < v.length; i++) v[i] += cv[i];
    }
    return v;
  }
  const w0 = Float32Array.from(H[0], c => c.w),
    w1 = Float32Array.from(H[1], c => c.w);
  const root = build(
    {pot: P, bet: sp.bet.slice(), stack: S0.slice(), p: 0, raises: sp.raises || 0, street: sp.street, board: sp.board},
    sp.opts
  );
  /* Für „Warum?“ im Turnier: EV in Chips gegen denselben Gegner, je Bet/Raise seine Folds und die Hände, mit denen er weiterspielt */
  function why(i, comp) {
    const U = sp.icm,
      hc = H[0][i],
      evC = [],
      fold = [],
      cont = [];
    sp.icm = null;
    for (const nd of root.ch) {
      evC.push(comp > 0 ? cfr(nd, w0, w1, 0, false, 0)[i] / comp : 0);
      if (nd.t !== 0 || nd.p !== 1 || nd.acts[0].a !== 'fold') {
        fold.push(null);
        cont.push([]);
        continue;
      }
      const s = strat(nd, true),
        go = H[1].map((c, j) => ({
          a: c.a,
          b: c.b,
          w: c.a === hc.a || c.a === hc.b || c.b === hc.a || c.b === hc.b ? 0 : c.w * (1 - s[j])
        }));
      fold.push(comp > 0 ? Math.max(0, 1 - go.reduce((x, y) => x + y.w, 0) / comp) : null);
      cont.push(go);
    }
    sp.icm = U;
    return {evC, fold, cont};
  }
  const sv = {
    t: 0,
    nodes,
    n,
    iter(k) {
      for (let x = 0; x < k; x++) {
        sv.t++;
        cfr(root, w0, w1, 0, true, sv.t);
        cfr(root, w0, w1, 1, true, sv.t);
      }
    },
    /* Durchschnittsstrategie am Root: [Aktion][Kombo] */
    rootStrategy() {
      const s = strat(root, true),
        o = [];
      for (let a = 0; a < root.nA; a++) o.push(s.subarray(a * n[0], (a + 1) * n[0]));
      return o;
    },
    /* Häufigkeit und EV (in bb ab jetzt) jeder Aktion für eine Kombo */
    result(i) {
      const s = strat(root, true),
        comp = foldVal(1, 0, w1)[i],
        freq = [],
        ev = [];
      for (let a = 0; a < root.nA; a++) {
        freq.push(s[a * n[0] + i]);
        const v = cfr(root.ch[a], w0, w1, 0, false, 0)[i];
        ev.push(comp > 0 ? v / comp : 0);
      }
      return sp.icm ? {freq, ev, ...why(i, comp)} : {freq, ev};
    },
    villainCallFreq(a) {
      /* nur zum Testen: wie oft callt der Gegner nach Aktion a */
      const nd = root.ch[a];
      if (nd.t !== 0) return null;
      const s = strat(nd, true);
      let c = 0,
        t = 0;
      const ci = nd.acts.findIndex(x => x.a === 'call');
      for (let j = 0; j < n[1]; j++) {
        c += w1[j] * s[ci * n[1] + j];
        t += w1[j];
      }
      return c / t;
    }
  };
  return sv;
}

/* Range für den Solver verkleinern: jede Handklasse bleibt mit ihrem Gesamtgewicht erhalten, verteilt auf einige Kombos */
function sampleRange(list, cap, force) {
  let mx = 0;
  for (const c of list) if (c.w > mx) mx = c.w;
  const groups = new Map();
  for (const c of list) {
    if (c.w < mx * 0.01) continue;
    if (force && c.a === force[0] && c.b === force[1]) continue;
    const k = cls([c.a, c.b]);
    let g = groups.get(k);
    if (!g) {
      g = {w: 0, cs: []};
      groups.set(k, g);
    }
    g.w += c.w;
    g.cs.push(c);
  }
  const gs = [...groups.values()],
    room = Math.max(gs.length, cap - (force ? 1 : 0));
  let tot = 0;
  for (const g of gs) tot += g.w;
  const out = [];
  for (const g of gs) {
    let k = Math.max(1, Math.round((room * g.w) / tot));
    k = Math.min(k, g.cs.length);
    const cs = g.cs.slice();
    for (let i = cs.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [cs[i], cs[j]] = [cs[j], cs[i]];
    }
    for (let i = 0; i < k; i++) out.push({a: cs[i].a, b: cs[i].b, w: g.w / k, src: cs[i], grp: g});
  }
  if (force) {
    const own = list.find(c => c.a === force[0] && c.b === force[1]);
    out.unshift({a: force[0], b: force[1], w: Math.max(own ? own.w : 0, mx * 0.25), src: own || null});
  }
  return out;
}
