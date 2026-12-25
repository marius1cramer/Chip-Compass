/* leere HUD-Zähler; je Wert n = Treffer, o = Gelegenheiten; cb/fcb/ccb/rcb je Street (1 Flop, 2 Turn, 3 River) */
function hudEmpty() {
  const Z = () => ({n: 0, o: 0});
  return {
    hands: 0,
    vpip: Z(),
    pfr: Z(),
    ats: Z(),
    tb: Z(),
    f3: Z(),
    cb: [null, Z(), Z(), Z()],
    fcb: [null, Z(), Z(), Z()],
    ccb: [null, Z(), Z(), Z()],
    rcb: [null, Z(), Z(), Z()],
    wt: Z(),
    wsd: Z(),
    agg: 0,
    act: 0,
    pos: {}
  };
}
/* ---------- HUD-Werte wie im Poker-Client (aus den Hand-Historien im Review) ----------
   VPIP, PFR, ATS (Steal-Versuch aus CO/BTN/SB, wenn alle gefoldet haben), 3-Bet, C-Bet Flop/Turn mit Fold/Call/Raise
   gegen C-Bets, WTSD (Showdown, wenn Flop gesehen), W$SD (Showdown gewonnen), TAF (Bets+Raises / alle eigenen Aktionen ab dem Flop). */
function hudStats(hands) {
  const S = hudEmpty();
  for (const H of hands) {
    const hp = H.hero,
      P = rvPos(H),
      N0 = P.N,
      ps = P.pos[hp];
    S.hands++;
    const pl = (TABLES[N0] || TABLES[9])[ps] || '?',
      pp = S.pos[pl] || (S.pos[pl] = {hands: 0, vpip: 0, pfr: 0, tbn: 0, tbo: 0});
    pp.hands++;
    const A = H.a.filter(a => a[1] >= 0 || a[2] === 'st');
    /* Preflop */
    let raises = 0,
      limp = 0,
      first = true,
      vp = false,
      pr = false,
      pfa = -1,
      facing3 = false,
      opened = false;
    const folded = new Set();
    for (const a of A) {
      if (a[0] !== 0) continue;
      const [, p, t] = a;
      if (!['f', 'x', 'c', 'b', 'r'].includes(t)) continue;
      if (p === hp) {
        if (first) {
          if ((ps === N0 - 4 || ps === N0 - 3 || ps === N0 - 2) && raises === 0 && limp === 0) {
            S.ats.o++;
            if (t === 'r' || t === 'b') S.ats.n++;
          }
          if (raises === 1) {
            S.tb.o++;
            pp.tbo++;
            if (t === 'r') {
              S.tb.n++;
              pp.tbn++;
            }
          }
          if (raises === 0 && limp === 0 && (t === 'r' || t === 'b')) opened = true;
          first = false;
        } else if (opened && !facing3 && raises === 2) {
          S.f3.o++;
          if (t === 'f') S.f3.n++;
          facing3 = true;
        }
        if (t === 'c' || t === 'r' || t === 'b') vp = true;
        if (t === 'r' || t === 'b') pr = true;
      }
      if (t === 'f') folded.add(p);
      if (t === 'r' || t === 'b') {
        raises++;
        pfa = p;
      } else if (t === 'c' && raises === 0) limp++;
    }
    S.vpip.o++;
    S.pfr.o++;
    if (vp) {
      S.vpip.n++;
      pp.vpip++;
    }
    if (pr) {
      S.pfr.n++;
      pp.pfr++;
    }
    if (folded.has(hp)) continue;
    const sawFlop = A.some(a => a[0] === 1 && a[2] === 'st');
    if (!sawFlop) continue;
    /* ab dem Flop: C-Bets und Antworten */
    let aggr = pfa; /* wer eine C-Bet machen kann: Preflop-Aggressor, danach wer die vorige C-Bet gemacht hat */
    for (let st = 1; st <= 3; st++) {
      const SA = A.filter(a => a[0] === st && ['f', 'x', 'c', 'b', 'r'].includes(a[2]));
      if (!SA.length) break;
      let betBy = -1,
        raised = false,
        heroFirst = true,
        cbMade = false,
        heroFaced = false;
      for (const a of SA) {
        const [, p, t] = a;
        if (p === hp) {
          if (t === 'b' || t === 'r') S.agg++;
          S.act++;
          if (heroFirst && aggr === hp && betBy < 0 && st <= 2) {
            S.cb[st].o++;
            if (t === 'b') {
              S.cb[st].n++;
            }
          }
          if (!heroFaced && betBy >= 0 && betBy === aggr && aggr !== hp && !raised && st <= 2) {
            heroFaced = true;
            S.fcb[st].o++;
            S.ccb[st].o++;
            S.rcb[st].o++;
            if (t === 'f') S.fcb[st].n++;
            else if (t === 'c') S.ccb[st].n++;
            else if (t === 'r') S.rcb[st].n++;
          }
          heroFirst = false;
        }
        if (t === 'b' && betBy < 0) {
          betBy = p;
          if (p === aggr) cbMade = true;
        } else if (t === 'r') raised = true;
        if (t === 'f') folded.add(p);
      }
      aggr = cbMade ? aggr : -2; /* ohne C-Bet gibt es auf der nächsten Street keine C-Bet mehr */
      if (folded.has(hp)) break;
    }
    S.wt.o++;
    const alive = H.pl.map((_, i) => i).filter(i => !folded.has(i));
    if (!folded.has(hp) && alive.length >= 2) {
      S.wt.n++;
      S.wsd.o++;
      if ((H.won[hp] || 0) > 0) S.wsd.n++;
    }
  }
  return S;
}
/* HUD-Werte aus den eigenen Entscheidungen im Trainer (m: 's' Spielen, 'd' Drill). Preflop zählt die erste Entscheidung
   einer Hand (Open-Raise-Spot oder gegen eine Eröffnung); ab dem Flop zählen C-Bet-Spots (du Aggressor, niemand hat gesetzt)
   und Spots gegen eine Bet des Aggressors. Showdown-Werte kommen aus den gespielten Händen (ab Version 97 mitgeschrieben). */
function hudFromLog(m) {
  const S = hudEmpty();
  S.unit = m === 'd' ? 'Spots' : 'Hände';
  S.dec = [0, 0, 0, 0];
  const R = LOG.filter(r => r.m === m && szOk(r.n)),
    steal = new Set(['CO', 'BTN', 'SB']),
    RA = a => a === 'raise' || a === 'allin' || a === 'raise3';
  for (const r of R) {
    if (r.s === 'p') {
      const pp = S.pos[r.p] || (S.pos[r.p] = {hands: 0, vpip: 0, pfr: 0, tbn: 0, tbo: 0});
      if (r.t === 'rfi' || r.t === 'open') {
        S.hands++;
        pp.hands++;
        S.vpip.o++;
        S.pfr.o++;
        if (r.a !== 'fold' && r.a !== 'check') {
          S.vpip.n++;
          pp.vpip++;
        }
        if (RA(r.a)) {
          S.pfr.n++;
          pp.pfr++;
        }
        if (r.t === 'rfi' && steal.has(r.p)) {
          S.ats.o++;
          if (RA(r.a)) S.ats.n++;
        }
        if (r.t === 'open') {
          S.tb.o++;
          pp.tbo++;
          if (RA(r.a)) {
            S.tb.n++;
            pp.tbn++;
          }
        }
      } else if (r.t === '3bet') {
        S.f3.o++;
        if (r.a === 'fold') S.f3.n++;
      }
    } else if (typeof r.s === 'number' && r.a) {
      const st = r.s + 1,
        bet = /^(Bet|Overbet)/.test(r.a);
      S.act++;
      S.dec[st]++;
      if (bet || r.a === 'Raise') S.agg++;
      /* Aggressor der Vor-Street (ab Version 114 mitgeschrieben; ältere Einträge: Preflop-Aggressor) */
      const la = r.la !== undefined ? r.la : r.ag;
      if (st <= 2 && la === 1 && r.fb === 0) {
        S.cb[st].o++;
        if (bet) S.cb[st].n++;
      }
      if (st <= 2 && la === 0 && r.fb === 1 && r.pt !== 'mw') {
        S.fcb[st].o++;
        S.ccb[st].o++;
        S.rcb[st].o++;
        if (r.a === 'Fold') S.fcb[st].n++;
        else if (r.a === 'Call') S.ccb[st].n++;
        else if (r.a === 'Raise') S.rcb[st].n++;
      }
    } else if (r.s === 'h' && r.sf != null) {
      if (r.sf) {
        S.wt.o++;
        if (r.sd) {
          S.wt.n++;
          S.wsd.o++;
          if (r.net > 0) S.wsd.n++;
        }
      }
    }
  }
  return S;
}
const SZLEER = '<p class="info" style="margin-top:14px">Mit dieser Spielerzahl gibt es hier noch keine Daten.</p>';
function statsHUD() {
  const src = SV.hsrc || 'r';
  let h = `<div class="chips" style="margin-top:12px" id="s-hsrc" role="group" aria-label="Woher die Hände kommen">${[['r', 'Hand-Historien (Review)'], ...(icmPC() ? [['t', 'ICM']] : []), ['s', 'Spielen'], ['d', 'Drill']].map(([k, l]) => `<button class="chip" data-v="${k}" aria-pressed="${src === k}">${l}</button>`).join('')}</div>`;
  if (src !== 'r') {
    const S = hudFromLog(src);
    if (!S.hands && !S.act && SV.sz !== 'all') return h + SZLEER;
    if (!S.hands && !S.act)
      return (
        h +
        `<p class="info" style="margin-top:14px">Noch keine ${src === 'd' ? 'Drill-Spots' : 'gespielten Hände'}. Sobald du ${src === 'd' ? 'im Drill übst' : src === 't' ? 'unter „ICM“ Hände spielst' : 'unter „Spielen“ Hände spielst'}, stehen hier VPIP, PFR, 3-Bet, C-Bets und mehr.</p>`
      );
    return (
      h +
      scard('Je Street', hudTable(src === 's' ? 'p' : src, SV.sz === 'all' ? null : r => szOk(r.n), true), 'hudst') +
      hudRender(
        S,
        src === 'd'
          ? `Aus deinen Drill-Spots: ${fmt(S.hands)} Preflop-Spots, ${fmt(S.act)} Entscheidungen ab dem Flop. Achtung: Der Drill zeigt ausgewählte Spots, die Werte zeigen, wie du dort spielst, nicht dein Gesamtbild am Tisch.`
          : `Aus ${fmt(S.hands)} Händen unter „${src === 't' ? 'ICM' : 'Spielen'}“ (${fmt(S.act)} Entscheidungen ab dem Flop). Kleine Zahl rechts = wie oft die Situation vorkam.`
      )
    );
  }
  const hands = [];
  if (typeof RV !== 'undefined') for (const k in RV.t) for (const H of RV.t[k].hands) hands.push(H);
  if (!hands.length)
    return (
      h +
      '<p class="info" style="margin-top:14px">Die HUD-Werte kommen aus deinen Hand-Historien. Lade sie unter „Review“ (GGPoker-Dateien), dann stehen hier VPIP, PFR, 3-Bet, C-Bets und mehr.</p>'
    );
  const hz = hands.filter(H => szOk(H.pl.length));
  if (!hz.length) return h + SZLEER;
  const S = hudStats(hz);
  return (
    h +
    hudRender(
      S,
      `Aus ${fmt(S.hands)} Händen deiner Hand-Historien (Review). Kleine Zahl rechts = wie oft die Situation vorkam.`
    )
  );
}
function hudRender(S, intro) {
  const P = x => (x.o ? Math.round((x.n / x.o) * 100) + ' %' : '–'),
    W = x => (x.o && x.n ? Math.max(2, (x.n / x.o) * 100) : 0);
  const ring = (l, x, sub) =>
    `<div class="hudk"><b>${P(x)}</b><span>${l}</span><small>${x.n}/${x.o}${sub ? ' · ' + sub : ''}</small></div>`;
  const bar = (l, x, tip) =>
    `<div class="hudb" title="${tip}"><span>${l}</span><i><em style="width:${W(x)}%"></em></i><b>${P(x)}</b><small>${x.o}</small></div>`;
  let h = `<p class="lbl" style="margin-top:12px">${intro}</p>`;
  h +=
    '<div class="kpis hudkpis">' +
    ring('VPIP', S.vpip, 'freiwillig gespielt') +
    ring('PFR', S.pfr, 'preflop geraist') +
    ring('ATS', S.ats, 'Steal aus CO/BTN/SB') +
    ring('3-Bet', S.tb, 'gegen einen Raise') +
    '</div>';
  h += '<div class="sgrid hudgrid">';
  const st = (i, n) =>
    scard(
      n,
      bar('C-Bet', S.cb[i], 'Du warst Aggressor der Vor-Street und konntest als Erster setzen') +
        bar('Fold vs C-Bet', S.fcb[i], 'Gegner hat c-gebettet') +
        bar('Call vs C-Bet', S.ccb[i], '') +
        bar('Raise vs C-Bet', S.rcb[i], '')
    );
  h += st(1, 'Flop') + st(2, 'Turn');
  /* v118: Showdowns gibt es im Drill nicht (Spots enden nach der Entscheidung), Fold vs 3-Bet nur mit Spots „Gegen 3-Bet“:
     leere Werte erklären statt leere Balken zeigen */
  const dr = S.unit === 'Spots',
    miss = [];
  let rs = '';
  rs +=
    bar(
      'WTSD',
      S.wt,
      'Showdown erreicht, wenn du den Flop gesehen hast' + (dr ? ' (im Drill: zu Ende gespielte Hände)' : '')
    ) + bar('W$SD', S.wsd, 'Showdown gewonnen');
  rs += bar(
    'TAF',
    {n: S.agg, o: S.act},
    'Anteil deiner Aktionen ab dem Flop, die Bets oder Raises sind (Checks, Calls und Folds zählen mit)'
  );
  if (S.f3.o || !dr) rs += bar('Fold vs 3-Bet', S.f3, 'Du hast eröffnet, jemand hat 3-gebettet');
  else miss.push('Fold vs 3-Bet zählt im Drill nur bei Preflop-Spots „Gegen 3-Bet“.');
  if (miss.length)
    rs += `<p class="hudn">${miss.join(' ')} Weil der Drill Spots gezielt auswählt, sind HUD-Werte dort ohnehin nur bedingt aussagekräftig. Dein echtes Bild zeigt „Spielen“.</p>`;
  h += scard('River und Showdown', rs);
  /* nach Position */
  const ORD = TABLES[9],
    ks = Object.keys(S.pos).sort((a, b) => ORD.indexOf(a) - ORD.indexOf(b));
  h += scard(
    'Nach Position',
    '<table class="sytab hudtab"><thead><tr><th>Position</th><th>VPIP</th><th>PFR</th><th>3-Bet</th><th>' +
      (S.unit || 'Hände') +
      '</th></tr></thead><tbody>' +
      ks
        .map(k => {
          const x = S.pos[k],
            q = (a, b) => (b ? Math.round((a / b) * 100) + ' %' : '–');
          return `<tr${x.hands < 30 ? ' class="low"' : ''}><td><b>${k}</b></td><td>${q(x.vpip, x.hands)}</td><td>${q(x.pfr, x.hands)}</td><td>${q(x.tbn, x.tbo)}</td><td>${x.hands}</td></tr>`;
        })
        .join('') +
      '</tbody></table>'
  );
  h +=
    '</div><p class="lbl">Zählweise wie bei HUDs üblich (PokerTracker/GGPoker): ATS = Raise, wenn bis CO, BTN oder SB alle gefoldet haben. 3-Bet = Reraise gegen genau einen Raise. C-Bet = Bet als Aggressor der Vor-Street, wenn vor dir niemand gesetzt hat. Turn-C-Bet nur nach einer Flop-C-Bet. TAF = Anteil deiner Aktionen ab dem Flop, die Bets oder Raises sind. Andere Programme zählen teils leicht anders, kleine Abweichungen sind normal.</p>';
  return h;
}
function statsOverview(D) {
  const all = stCnt(D.pre.concat(D.post)),
    hs = D.hands,
    net = hs.reduce((x, r) => x + r.net, 0);
  if (!all.n && !hs.length)
    return '<p class="info" style="margin-top:14px">Für diese Auswahl gibt es noch keine Daten. Spiele ein paar Hände oder Drill-Spots.</p>';
  let h = '<div class="kpis">';
  h += kpi(hs.length ? fmt(hs.length) : '–', 'Hände gespielt', SV.src === 'd' ? 'Drill-Hände, zu Ende gespielt' : '');
  h += kpi(
    hs.length ? signed(Math.round(net * 10) / 10) + ' bb' : '–',
    'Bilanz',
    '',
    hs.length ? (net >= 0 ? 'pos' : 'neg') : ''
  );
  h += kpi(
    all.ln ? fmt(Math.round((all.l / all.ln) * 1000) / 10) + ' bb' : '–',
    'EV-Verlust pro 100 Entscheidungen',
    all.ln && all.ln < 300 ? 'schwankt noch stark unter 300 Entscheidungen' : ''
  );
  h += kpi(all.n ? fmt(all.n) : '–', 'Entscheidungen');
  h += kpi(all.n ? Math.round(stAcc(all)) + ' %' : '–', 'Genauigkeit');
  h += kpi(all.ln ? stBB(all.l / all.ln) : '–', 'Ø EV-Verlust je Entscheidung');
  h += '</div>';
  if (ST.ph + (ST.fh || 0) > LOG.filter(r => r.s === 'h').length + 5 && SV.src !== 'd')
    h += '<p class="lbl">Hände aus Versionen vor 73 stehen nur im Kopf des Spielen-Tabs, nicht hier.</p>';
  h += '<div class="sgrid">';
  /* Bilanz-Verlauf */
  {
    let c = 0;
    const pts = hs.map((r, i) => [i + 1, (c += r.net)]);
    h += scard(
      'Bilanz-Verlauf',
      hs.length >= 2
        ? lineChart('lc-bil', pts, {
            fmtY: v => signed(Math.round(v)),
            fmtX: x => 'Hand ' + fmt(x),
            zero: true,
            label: 'Bilanz in bb nach Händen'
          }) +
            '<p class="lbl">Summe in bb nach jeder Hand. Kurzfristig bestimmt vor allem das Kartenglück die Kurve.</p>'
        : '<p class="lbl">Die Kurve erscheint ab 2 gespielten Händen.</p>',
      'wide'
    );
  }
  /* Nach Street */
  {
    const rows = [['Preflop', D.pre], ...SNAME.map((n, i) => [n, D.post.filter(r => r.s === i)])].filter(
      x => x[1].length
    );
    h += scard(
      'Nach Street',
      `<div class="br hd"><b></b><span></span><span>Genauigkeit · Fehler · Ø Verlust · Anzahl</span></div>` +
        rows
          .map(([n, rs]) => {
            const a = stCnt(rs);
            return `<div class="br${a.n < 10 ? ' low' : ''}"><b>${n}</b>${stBar(a)}<span>${Math.round(stAcc(a))} % · ${pct(stErr(a))} · ${a.ln ? stBB(a.l / a.ln) : '–'} · ${a.n}</span></div>`;
          })
          .join('')
    );
  }
  /* Leaks */
  h += scard('Deine größten Leaks', leakList(leaksPre(D.pre).concat(leaksPost(D.post)), 4));
  /* Trend */
  h += trendCard(D.pre.concat(D.post).sort((a, b) => (a.ts || 0) - (b.ts || 0)));
  /* Ergebnis je Quelle und Position */
  if (hs.length) {
    const bySrc = stGroup(hs, r => r.m),
      SL = {s: 'Spielen', t: 'ICM', i: 'Drill ICM', d: 'Drill (zu Ende gespielt)', f: 'Freizeit-Tisch', r: 'Review'};
    const tbl = (m, labels) =>
      [...m]
        .sort((x, y) => y[1].length - x[1].length)
        .map(([k, rs]) => {
          const n = rs.reduce((x, r) => x + r.net, 0);
          return `<div class="sr${rs.length < 30 ? ' low' : ''}"><b>${labels ? labels[k] || k : k}</b><span>${rs.length} Hände</span><span>${signed(Math.round(n * 10) / 10)} bb · ${signed(Math.round((n / rs.length) * 100))} / 100</span></div>`;
        })
        .join('');
    h += scard('Ergebnis nach Quelle', tbl(bySrc, SL));
    h += scard(
      'Ergebnis nach Position',
      tbl(stGroup(hs, r => r.p)) + '<p class="lbl">Blasse Zeilen: unter 30 Hände.</p>'
    );
  }
  return h + '</div>';
}
function trendCard(rows) {
  const bl = accBlocks(rows);
  return scard(
    'Trend der Genauigkeit',
    bl.length >= 2
      ? lineChart('lc-acc', bl, {
          fmtY: v => Math.round(v) + ' %',
          fmtX: x => 'Entscheidung ' + fmt(x),
          yMin: Math.min(50, Math.floor(Math.min(...bl.map(p => p[1])) / 10) * 10),
          yMax: 100,
          label: 'Genauigkeit je 25 Entscheidungen'
        }) + trendText(rows)
      : '<p class="lbl">Der Trend erscheint ab 50 Entscheidungen.</p>',
    'wide'
  );
}
function trendText(rows) {
  if (rows.length < 100) return '';
  const a = stAcc(stCnt(rows.slice(-50))),
    b = stAcc(stCnt(rows.slice(-250, -50)));
  return `<p class="lbl">Letzte 50 Entscheidungen: ${Math.round(a)} % Genauigkeit, davor ${Math.round(b)} %.${a > b + 3 ? ' Du wirst besser.' : a < b - 3 ? ' Zuletzt schwächer als vorher.' : ' Etwa gleich geblieben.'}</p>`;
}

function statsDetail(post, data, hands) {
  if (!data.length)
    return `<p class="info" style="margin-top:14px">Für diese Auswahl gibt es noch keine Daten. ${post ? 'Spiele Hände bis zum Flop oder übe im Drill Flop, Turn und River.' : 'Spiele ein paar Hände oder Drill-Spots.'}</p>`;
  const all = stCnt(data);
  const row = (l, a) =>
    `<div class="br${a.n < 10 ? ' low' : ''}"><b>${l}</b>${stBar(a)}<span>${pct(stErr(a))}${post && a.pn ? ' · ' + stPP(a) : ''} · ${a.n}</span></div>`;
  const head = `<div class="br hd"><b></b><span></span><span>Fehlerquote${post ? ' · Ø Verlust vom Pot' : ''} · Anzahl</span></div>`;
  const brk = (title, key, labels) => {
    const m = stGroup(data, key);
    if (!m.size) return '';
    const keys = labels
      ? labels.filter(x => m.has(x[0]))
      : [...m.keys()]
          .sort((x, y) => m.get(y).length - m.get(x).length)
          .slice(0, 14)
          .map(k => [k, k]);
    return keys.length ? scard(title, head + keys.map(([k, l]) => row(l, stCnt(m.get(k)))).join('')) : '';
  };
  let h = '<div class="kpis">';
  h +=
    kpi(fmt(all.n), 'Entscheidungen') +
    kpi(Math.round(stAcc(all)) + ' %', 'Genauigkeit') +
    kpi(pct(stErr(all)), 'Fehler und Patzer');
  if (post && all.pn) {
    const g = potGrade(all.p / all.pn);
    h += kpi(stPP(all), 'vom Pot verloren je Entscheidung', PG[g][0], g <= 1 ? 'pos' : g >= 3 ? 'neg' : '');
  }
  h += kpi(all.ln ? stBB(all.l / all.ln) : '–', 'Ø EV-Verlust je Entscheidung');
  h += '</div><div class="sgrid">';
  h += scard(
    'Deine Züge',
    stBar(all, true) +
      QN.map(
        (nm, i) =>
          `<div class="br"><b style="display:flex;align-items:center;gap:6px"><i class="dot" style="background:${QC[i]}"></i>${nm}</b><span></span><span>${pct(all.c[i] / all.n)} · ${all.c[i]}</span></div>`
      ).join('') +
      (post
        ? '<p class="lbl">Ab dem Flop zählt der Verlust in Prozent vom Pot: bis 1,5 % stark, bis 5 % solide, bis 15 % ungenau, darüber fehlerhaft.</p>'
        : '')
  );
  h += scard('Deine größten Leaks', leakList(post ? leaksPost(data) : leaksPre(data), 3));
  h += trendCard(data);
  const SRC = [
      ['s', 'Spielen'],
      ['t', 'ICM'],
      ['d', 'Drill'],
      ['i', 'Drill ICM'],
      ['f', 'Freizeit-Tisch']
    ],
    STK = [
      [0, 'Short (unter 20 bb)'],
      [1, 'Mid (20 bis 50 bb)'],
      [2, 'Big (ab 50 bb)']
    ];
  if (!post) {
    h += brk('Nach Situation', r => r.t, Object.entries(TYPE_L));
    h += brk(
      'Nach Position',
      r => r.p,
      POS_ALL.map(x => [x, x])
    );
    h += brk('Nach Situation und Position', r => (TYPE_L[r.t] || r.t) + ', ' + r.p);
    h += brk('Nach Stack-Größe', r => r.k, STK);
    h += brk('Knappe und klare Hände', r => r.c, [
      [0, 'Klare Hände'],
      [1, 'Knappe Hände']
    ]);
    h += brk(
      'Nach Spielerzahl',
      r => r.n,
      [2, 3, 4, 5, 6, 7, 8, 9].map(x => [x, x + ' Spieler'])
    );
    h += brk('Nach gewählter Aktion', r => r.a, [
      ['fold', 'Fold'],
      ['limp', 'Limp'],
      ['call', 'Call'],
      ['raise', 'Raise'],
      ['raise3', 'Kleiner 3-Bet'],
      ['allin', 'All-in']
    ]);
    h += brk('Nach richtiger Aktion', r => r.b, [
      ['fold', 'Fold wäre richtig'],
      ['call', 'Call wäre richtig'],
      ['raise', 'Raise wäre richtig']
    ]);
    h += brk('Nach Quelle', r => r.m, SRC);
    const wrong = data.filter(r => r.q >= 2 && r.d >= 0);
    if (wrong.length)
      h += scard(
        'Art der Abweichung',
        Object.keys(DIR_L)
          .map((k, i) => {
            const c = wrong.filter(r => r.d === i).length;
            return `<div class="sr"><b>${DIR_L[k]}</b><span class="bar"><i style="width:${(c / wrong.length) * 100}%"></i></span><span>${c} (${pct(c / wrong.length)})</span></div>`;
          })
          .join('')
      );
    const hm = stGroup(
        data.filter(r => r.q >= 3),
        r => [r.t, r.p, r.h, r.a, r.b].join('|')
      ),
      top = [...hm].sort((x, y) => y[1].length - x[1].length).slice(0, 12);
    const actL = (t, a) => (a === 'raise' ? RAISE_L[t] || 'Raise' : a === 'call' ? 'Call' : 'Fold');
    if (top.length)
      h += scard(
        'Hände, die du am häufigsten falsch spielst',
        '<ol class="log">' +
          top
            .map(([k, rows]) => {
              const [t, pos, hand, act, best] = k.split('|');
              return `<li class="h"><i class="bad"></i><span><b>${hand}</b> am ${pos}, ${TYPE_L[t] || t}: ${actL(t, act)} statt ${actL(t, best)} (${rows.length}×)</span></li>`;
            })
            .join('') +
          '</ol>'
      );
  } else {
    h += brk('Nach Street', r => r.s, [
      [0, 'Flop'],
      [1, 'Turn'],
      [2, 'River']
    ]);
    h += brk('Nach Pot-Art', r => r.pt || 'srp', [
      ['srp', 'Einfach geraist'],
      ['3b', '3-Bet-Pot'],
      ['4b', '4-Bet-Pot'],
      ['mw', '3-Wege-Pot'],
      ['fz', 'Freizeit-Tisch (Multiway)']
    ]);
    h += brk('Nach Fehlerart', r => (r.q >= 2 ? r.kd : ''), null);
    h += brk('In und ohne Position', r => r.ip, [
      [1, 'In Position'],
      [0, 'Ohne Position']
    ]);
    h += brk('Nach Rolle', r => r.ag, [
      [1, 'Als Preflop-Aggressor'],
      [0, 'Als Caller']
    ]);
    h += brk('Nach Spielsituation', r => r.fb, [
      [0, 'Erste Aktion oder Check zu dir'],
      [1, 'Gegen eine Bet']
    ]);
    h += brk(
      'Nach gewählter Aktion',
      r => r.a,
      ['Check', 'Bet bis ½ Pot', 'Bet über ½ Pot', 'Overbet über Pot', 'Fold', 'Call', 'Raise'].map(x => [x, x])
    );
    h += brk(
      'Nach Handstärke',
      r => r.hs,
      [
        'High Card',
        'Ein Paar',
        'Zwei Paare',
        'Drilling',
        'Straße',
        'Flush',
        'Full House',
        'Vierling',
        'Straight Flush'
      ].map((x, i) => [i, x])
    );
    h += brk('Nach Flop-Höhe', r => r.tx && r.tx[0], [
      ['a', 'Ass-hoch'],
      ['k', 'K/Q/J-hoch'],
      ['low', 'Niedrig']
    ]);
    h += brk('Nach Flop-Farben', r => r.tx && r.tx[1], [
      ['rain', 'Regenbogen'],
      ['two', 'Zwei einer Farbe'],
      ['mono', 'Monoton']
    ]);
    h += brk('Nach Flop-Struktur', r => r.tx && r.tx[2], [
      ['pair', 'Gepaart'],
      ['conn', 'Verbunden'],
      ['dry', 'Unverbunden']
    ]);
    h += brk('Nach Stack im Verhältnis zum Pot', r => r.sp, [
      [0, 'Stack unter 2 Pots'],
      [1, 'Stack 2 bis 6 Pots'],
      [2, 'Stack über 6 Pots']
    ]);
    h += brk('Nach Stack-Größe', r => r.k, STK);
    h += brk('Nach Quelle', r => r.m, SRC);
  }
  h +=
    '</div><p class="lbl" style="margin-top:14px">Blasse Zeilen haben weniger als 10 Entscheidungen und sagen noch wenig aus.</p>';
  return h;
}

for (const [id, k] of [
  ['#s-tab', 'tab'],
  ['#s-range', 'range'],
  ['#s-src', 'src'],
  ['#s-sz', 'sz']
])
  $(id).onclick = e => {
    const b = e.target.closest('.chip');
    if (!b) return;
    SV[k] = k === 'range' ? +b.dataset.v : b.dataset.v;
    renderStats();
  };
$('#s-reset').onclick = () => {
  if (!sicher('Die gesamte Statistik löschen? Das lässt sich nicht rückgängig machen.')) return;
  ER = ER0();
  saveER();
  LOG = [];
  saveLOG(true);
  renderStats();
};

/*REVIEW-START*/
