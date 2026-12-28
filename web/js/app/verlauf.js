/* ---------- Verlauf einer Hand: mit Pfeilen oder Pfeiltasten zurückblättern ---------- */
const HIST = {};
/* vergangene Spots und Hände: Tisch-Schritte, Bewertung und Chart */
const ARCHS = {d: [], p: []},
  ARCH = ARCHS.d,
  ARCHMAX = 16,
  STRIP_N = 16; /* Drill: je 16 Preflop- und Postflop-Spots, für Chip-EV und ICM getrennt */
const liveFbA = {d: null, p: null},
  VW = a => (a === 'd' ? Dv : P);
/* Kurzname einer Hand für Leisten: Ränge, „s“ wenn suited (ohne Kartensymbole) */
const shortHand = cards => clsName(cls(cards)).replace(/o$/, '');
const histArea = el => (el.id === 'p-table' ? 'p' : el.id === 'd-table' ? 'd' : null);
function histReset(a) {
  HIST[a] = {snaps: [], idx: -1, arch: -1, aidx: 0};
  hvNeu(a);
  liveFbA[a] = null;
  const el = $('#' + a + '-table');
  if (el) el.classList.remove('past');
  histUI(a);
}
function histLeaveArch(a) {
  const H = HIST[a];
  if (!H) return;
  H.arch = -1;
  const L = liveFbA[a],
    V = VW(a);
  if (L) {
    V.fb.className = L.cls;
    V.fb.innerHTML = L.html;
    V.chart.innerHTML = L.chart;
    V.pay.innerHTML = L.pay;
    liveFbA[a] = null;
  }
}
function histPush(el, html, sit) {
  const a = histArea(el);
  if (!a) {
    el.innerHTML = html;
    return;
  }
  const H = HIST[a] || (histReset(a), HIST[a]);
  const cur = $('#' + a + '-info').textContent,
    info = H.pend || cur;
  H.pend = null;
  if (!H.snaps.length || H.snaps[H.snaps.length - 1].html !== html) H.snaps.push({html, info, at: cur, sit});
  else if (sit) H.snaps[H.snaps.length - 1].sit = sit;
  H.idx = H.snaps.length - 1;
  /* wer gerade einen vergangenen Spot ansieht, bleibt dort; die laufende Hand wird im Hintergrund weiter aufgezeichnet */
  if (H.arch >= 0) {
    histUI(a);
    return;
  }
  el.innerHTML = html;
  el.classList.remove('past');
  histUI(a);
}
/* Text für den nächsten Schritt vormerken (Aktionen, die nicht im Infotext stehen) */
function histNote(a, t) {
  const H = HIST[a];
  if (H) H.pend = t;
}
const histPast = a => {
  const H = HIST[a];
  return !!H && (H.arch >= 0 || H.idx < H.snaps.length - 1);
};
function histUI(a) {
  const H = HIST[a],
    nav = $('#' + a + '-nav'),
    cap = $('#' + a + '-cap');
  if (!nav) return;
  const n = H ? H.snaps.length : 0,
    AR = ARCHS[a],
    inA = H && H.arch >= 0,
    live = !H || (!inA && H.idx === n - 1);
  nav.hidden = !inA && n < 2;
  if (!nav.hidden) {
    const an = inA ? AR[H.arch].snaps.length : 0;
    nav.querySelector('.hpos').textContent = inA
      ? `${a === 'd' ? 'Vergangener Spot' : 'Vergangene Hand'} · ${H.aidx + 1}/${an}`
      : live
        ? `Aktuell (${n}/${n})`
        : `Schritt ${H.idx + 1} von ${n}`;
    const atStart = inA ? H.aidx === 0 : H.idx <= 0,
      atEnd = inA ? H.aidx >= an - 1 : live;
    nav.querySelectorAll('.hb').forEach(b => {
      const g = b.dataset.go;
      b.disabled = g === 'first' || g === '-1' ? atStart : g === '1' ? atEnd : live;
    });
  }
  /* Rückblick: unten steht die damalige Lage mit den damaligen Knöpfen, deine Wahl ist markiert */
  const lock = $('#' + a + '-lock'),
    past = histPast(a);
  if (a === 'd') $('#v-drill').classList.toggle('rueck', !!inA);
  if (lock) {
    lock.hidden = !past;
    if (past)
      lock.querySelector('span').textContent = inA
        ? `Rückblick: ${AR[H.arch].label}`
        : 'Rückblick auf eine frühere Situation';
  }
  cap.hidden = true;
  syncDec(a);
  stripUI(a);
}
const liveDec = {},
  lastDec = {};
function markDec(a, g) {
  if (lastDec[a]) lastDec[a].g = g;
  if (a === 'd') lastDec.neu = true;
  if (a === 'p') handG = gWorse(handG, g);
}
/* Bewertung und Chart zu deiner letzten Drill-Entscheidung merken, bevor die nächste sie ersetzt (für „Letzte Spots“) */
function decGrab() {
  const d = lastDec.d;
  if (!lastDec.neu || !d) return;
  lastDec.neu = false;
  bwZu(Dv.chart);
  bwZu(Dv.fb);
  const L = liveFbA.d; /* gerade im Rückblick: dort liegt der Stand der laufenden Hand */
  if (!d.html) d.html = L ? L.html : Dv.fb.innerHTML;
  d.chart = L ? L.chart : Dv.chart.innerHTML;
}
/* Entscheidungen einer Hand mit Bewertung, getrennt in vor und ab dem Flop: {pre: [{i: Schritt, d}], post: […]} */
function decTeile(snaps) {
  const o = {pre: [], post: []};
  snaps.forEach((s, i) => {
    if (s.dec && s.dec.g) o[(s.html.match(/class="card ph"/g) || []).length === 5 ? 'pre' : 'post'].push({i, d: s.dec});
  });
  return o;
}
function syncDec(a) {
  const H = HIST[a],
    sitEl = $('#' + a + '-sit'),
    info = $('#' + a + '-info'),
    acts = $('#' + a + '-acts');
  if (!H || !acts) return;
  if (histPast(a)) {
    if (!liveDec[a])
      liveDec[a] = {
        sit: sitEl.innerHTML,
        sitHidden: sitEl.hidden,
        info: info.textContent,
        acts: acts.innerHTML,
        n: acts.style.getPropertyValue('--n')
      };
    const sn = H.arch >= 0 ? ARCHS[a][H.arch].snaps[H.aidx] : H.snaps[H.idx];
    sitEl.innerHTML = sn.sit || '';
    sitEl.hidden = !sn.sit;
    info.textContent = sn.info || '';
    const d = sn.dec;
    if (d) {
      acts.style.setProperty('--n', d.opts.length > 6 ? 4 : d.opts.length > 4 ? 3 : d.opts.length);
      acts.innerHTML = d.opts
        .map(
          (o, i) =>
            `<button class="act ${o.k}${i === d.ci ? ' picked g-' + (d.g || 'none') : ' dim'}" disabled>${i === d.ci ? '<em class="pick">Deine Wahl</em>' : ''}<span>${o.label}</span>${o.sub ? `<small>${o.sub}</small>` : ''}</button>`
        )
        .join('');
    } else {
      acts.style.setProperty('--n', 1);
      acts.innerHTML = '<p class="lbl" style="margin:0;text-align:center">Hier war ein Gegner am Zug.</p>';
    }
  } else if (liveDec[a]) {
    const L = liveDec[a];
    liveDec[a] = null;
    sitEl.innerHTML = L.sit;
    sitEl.hidden = L.sitHidden;
    info.textContent = L.info;
    acts.innerHTML = L.acts;
    acts.style.setProperty('--n', L.n);
  }
}
function stripUI(a) {
  a = a || 'd';
  const AR = ARCHS[a],
    el = $('#' + a + '-strip');
  if (!el) return;
  /* Drill: nur Spots der gewählten Spielart, Chip-EV und ICM stehen nie zusammen in der Liste */
  const icm = a === 'd' && icmOn(),
    da = a === 'd' ? AR.filter(A => !!A.icm === icm) : AR;
  el.hidden = a === 'd' && !da.length;
  if (a === 'd') el.querySelector('.striph span').textContent = 'Letzte Spots' + (icmPC() ? (icm ? ' · ICM' : ' · Chip-EV') : '');
  const H = HIST[a],
    cur = H ? H.arch : -1,
    GN = {best: 'richtig', ok: 'Ungenauigkeit', bad: 'Fehler', none: 'ohne Bewertung'};
  let h = '';
  const box = i => {
    const A = AR[i];
    return A
      ? `<button class="sbox ${A.g}" data-i="${i}" aria-pressed="${i === cur}" title="${A.label}: ${GN[A.g]}">${A.hand}<small>${A.pos}</small></button>`
      : '<span class="sbox empty" aria-hidden="true"></span>';
  };
  if (a === 'd') {
    /* Drill: getrennt nach Preflop und Postflop, je die letzten 16; der neueste Spot steht ganz links, ältere folgen nach rechts */
    for (const [post, lbl] of [
      [false, 'Preflop'],
      [true, 'Postflop']
    ]) {
      /* Turnier: „Postflop“ nur, wenn solche Spots gewählt oder schon gespielt sind (spart Höhe) */
      if (post && icm && !da.some(A => A.post) && !ICMS().st.some(x => x !== 'pre')) continue;
      const idx = AR.map((A, i) => (!!A.icm === icm && !!A.post === post ? i : -1))
        .filter(i => i >= 0)
        .slice(-STRIP_N)
        .reverse();
      h += `<div class="srl">${lbl}</div><div class="srow">`;
      for (let k = 0; k < STRIP_N; k++) h += k < idx.length ? box(idx[k]) : box(-1);
      h += '</div>';
    }
  } else {
    const idx = AR.map((A, i) => i)
      .slice(-ARCHMAX)
      .reverse();
    for (let k = 0; k < ARCHMAX; k++) h += k < idx.length ? box(idx[k]) : box(-1);
  } /* neueste Hand ganz links */
  $('#' + a + '-srow').innerHTML = h;
  $('#' + a + '-strip-now').disabled = cur < 0 && !histPast(a);
}
function histShow(a) {
  const H = HIST[a],
    el = $('#' + a + '-table');
  if (H.arch >= 0) {
    const A = ARCHS[a][H.arch],
      V = VW(a);
    el.innerHTML = A.snaps[H.aidx].html;
    el.classList.add('past');
    if (!liveFbA[a])
      liveFbA[a] = {cls: V.fb.className, html: V.fb.innerHTML, chart: V.chart.innerHTML, pay: V.pay.innerHTML};
    V.fb.className = A.cls;
    V.fb.innerHTML = A.fb;
    V.chart.innerHTML = A.chart;
    V.pay.innerHTML = A.pay;
  } else {
    histLeaveArch(a);
    el.innerHTML = H.snaps[H.idx].html;
    el.classList.toggle('past', H.idx < H.snaps.length - 1);
  }
  histUI(a);
}
function histGo(a, go) {
  const H = HIST[a];
  if (!H) return;
  const arch = ARCHS[a].length,
    n = H.snaps.length;
  if (n < 2 && !arch) return;
  if (go === 'last') {
    if (H.arch < 0 && H.idx === n - 1) return;
    H.arch = -1;
    H.idx = n - 1;
    return histShow(a);
  }
  if (typeof go === 'object') {
    H.arch = go.spot;
    const A = ARCHS[a][go.spot];
    H.aidx = A.start != null ? A.start : A.snaps.length - 1;
    return histShow(a);
  }
  if (H.arch < 0) {
    if (go === '-1') {
      if (H.idx > 0) H.idx--;
      else return;
    } else if (go === '1') {
      if (H.idx < n - 1) H.idx++;
      else return;
    } else if (go === 'first') {
      if (H.idx > 0) H.idx = 0;
      else return;
    }
  } else {
    const A = ARCHS[a][H.arch];
    if (go === '-1') {
      if (H.aidx > 0) H.aidx--;
      else return;
    } else if (go === '1') {
      if (H.aidx < A.snaps.length - 1) H.aidx++;
      else return;
    } else if (go === 'first') {
      if (H.aidx > 0) H.aidx = 0;
      else return;
    }
  }
  histShow(a);
}
function ovlAny() {
  return !!document.querySelector('.ovl:not([hidden])');
} /* ein Einstellungs-Fenster ist offen */
/* Für welchen Bereich gilt ein Tastendruck? p = Spielen, d = Drill, null = keiner (Eingabefeld, offenes Fenster, Tastenkürzel des Browsers) */
function keyArea(e) {
  if (e.altKey || e.ctrlKey || e.metaKey || ovlAny()) return null;
  const tg = e.target;
  if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'SELECT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable))
    return null;
  return !$('#v-spielen').hidden ? 'p' : !$('#v-drill').hidden ? 'd' : null;
}
/* Tastatur: 1 bis 7 wählt eine Aktion, Eingabe oder Leertaste geht zur nächsten Hand */
document.addEventListener('keydown', e => {
  const a = keyArea(e);
  if (!a) return;
  const bs = [...document.querySelectorAll('#' + a + '-acts button')];
  if (!bs.length) return;
  let b = null;
  if (/^[1-9]$/.test(e.key)) b = bs.find(x => x.dataset.key === e.key);
  else if ((e.key === 'Enter' || e.key === ' ') && !['BUTTON', 'A', 'SUMMARY'].includes(e.target.tagName))
    b = bs.length === 1 && bs[0].classList.contains('next') ? bs[0] : null;
  if (b) {
    e.preventDefault();
    b.click();
  }
});
/* Text zur aktuellen Situation nachtragen, wenn er nach dem Zeichnen gesetzt wird */
for (const a of ['p', 'd'])
  new MutationObserver(() => {
    const H = HIST[a];
    if (!H || !H.snaps.length || histPast(a)) return;
    const l = H.snaps[H.snaps.length - 1],
      cur = $('#' + a + '-info').textContent;
    if (cur !== l.at) {
      l.info = cur;
      l.at = cur;
    }
  }).observe($('#' + a + '-info'), {childList: true, characterData: true, subtree: true});
for (const a of ['d', 'p']) {
  $('#' + a + '-srow').onclick = e => {
    const b = e.target.closest('.sbox[data-i]');
    if (!b) return;
    const i = +b.dataset.i;
    if (HIST[a] && HIST[a].arch === i) return histGo(a, 'last');
    histGo(a, {spot: i});
  };
  $('#' + a + '-strip-now').onclick = () => histGo(a, 'last');
}
for (const a of ['p', 'd']) $('#' + a + '-lock button').onclick = () => histGo(a, 'last');
for (const a of ['p', 'd'])
  $('#' + a + '-nav').onclick = e => {
    const b = e.target.closest('.hb');
    if (b) histGo(a, b.dataset.go);
  };
document.addEventListener('keydown', e => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const a = keyArea(e);
  if (!a) return;
  const H = HIST[a];
  if (!H || (H.snaps.length < 2 && H.arch < 0)) return;
  e.preventDefault();
  histGo(a, e.key === 'ArrowLeft' ? '-1' : e.key === 'ArrowRight' ? '1' : e.key === 'Home' ? 'first' : 'last');
});

function renderTable(el, T) {
  if (histArea(el)) hvStand(histArea(el), T);
  const N = T.seats.length,
    POS = TABLES[N]; /* Tischgröße dieser Hand (Turniertische haben eine eigene) */
  let h =
    (T.icm || '') +
    '<div class="felt' +
    (N >= 8 ? ' crowd' : '') +
    '"><div class="center"><div class="pot">Pot ' +
    fmt(T.pot) +
    ' bb</div><div class="board">';
  for (let i = 0; i < 5; i++) h += i < T.board.length ? card(T.board[i]) : '<span class="card ph"></span>';
  h += '</div></div>';
  const S = sitOf(T);
  for (let k = 0; k < N; k++) {
    const p = (T.hero + k) % N,
      s = T.seats[p],
      th = (2 * Math.PI * k) / N;
    /* du sitzt unten am Rand, die anderen etwas innerhalb der Bande, damit nichts über den Tischrand hinausragt */
    const x = k === 0 ? 50 : 50 - 41 * Math.sin(th),
      y = k === 0 ? 100 : 50 + 45 * Math.cos(th);
    const bc =
      k === 0 || y > 80
        ? 'bU'
        : y < 20
          ? Math.abs(x - 50) < 12
            ? 'bR'
            : 'bD'
          : N >= 8 && y < 36
            ? x < 50
              ? 'bDr'
              : 'bDl'
            : x < 50
              ? 'bR'
              : 'bL'; /* volle Tische: Einsätze der oberen Plätze schräg darunter, sonst überdecken sie den Pot */
    h += `<div class="seat${s.folded ? ' out' : ''}${k === 0 ? ' me' : ''}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%">`;
    if (s.cards === 'back')
      h += '<div class="hole"><span class="card sm back"></span><span class="card sm back"></span></div>';
    else if (s.cards)
      h += `<div class="hole">${card(s.cards[0], k === 0 ? 'lg' : 'sm')}${card(s.cards[1], k === 0 ? 'lg' : 'sm')}</div>`;
    const ai = !s.folded && s.stack <= 1e-9 && (s.bet > 0 || !!s.cards),
      sf = s.folded && !!T.rk; /* Turnier: Stack bleibt auch nach dem Fold sichtbar, der Sitz wird dunkel */
    const sk = s.stack + (s.bet || 0),
      scl = s.folded || ai ? '' : ' ' + stackCls(sk);
    h += `<div class="pill${ai ? ' ai' : ''}${scl}" ${(s.folded && !sf) || ai ? '' : `title="${sf ? 'Gefoldet, ' : ''}Stack: ${fmt(sk)} bb"`}>${POS[p]}${k === 0 ? ' (du)' : ''}${T.rk ? `<em class="rk" title="Platz ${T.rk[p]} nach Chips im Turnier">${T.rk[p]}.</em>` : ''}${T.tags && T.tags[p] && FZT[T.tags[p]] ? `<em class="ptag ${T.tags[p]}">${FZT[T.tags[p]]}</em>` : ''}${s.folded && !sf ? '<span class="ft">Fold</span>' : ai ? '<small>All-in</small>' : `<small>${fmt(s.stack)} bb</small>`}${p === (N === 2 ? 0 : N - 3) ? '<span class="dealer">D</span>' : ''}</div>`;
    if (s.bet > 0 && !s.folded) h += `<div class="bet ${bc}${ai ? ' ai' : ''}">${fmt(s.bet)}</div>`;
    h += '</div>';
  }
  const sitH = sitHTML(T, S);
  histPush(el, h + '</div>', sitH);
  const a = histArea(el);
  if (a && !histPast(a)) $('#' + a + '-sit').innerHTML = sitH;
}
/* Lage am Tisch als Daten: effektiver Stack, Preis, Gegner, Spot-Art */
function sitOf(T) {
  const me = T.seats[T.hero],
    tot = s => s.stack + s.bet,
    opp = [];
  T.seats.forEach((s, p) => {
    if (p !== T.hero && !s.folded) opp.push({s, p});
  });
  let maxBet = me.bet,
    ag = null;
  for (const o of opp)
    if (o.s.bet > maxBet) {
      maxBet = o.s.bet;
      ag = o;
    }
  /* effektiv: gegen den Spieler, der gesetzt hat; sonst gegen den größten Stack, der noch spielen kann */
  let big = ag;
  if (!big) for (const o of opp) if (!big || tot(o.s) > tot(big.s)) big = o;
  const eff = big ? Math.min(tot(me), tot(big.s)) : tot(me);
  const effSeat = big && tot(big.s) < tot(me) ? big.p : -1;
  const behind = T.board.length ? 0 : opp.filter(o => o.p > T.hero && o.s.stack > 0 && o.s.bet <= 1).length;
  return {
    me,
    opp,
    maxBet,
    ag,
    eff,
    effSeat,
    toCall: Math.max(0, maxBet - me.bet),
    behind,
    street: T.board.length === 0 ? 0 : T.board.length - 2
  };
}
function sitHTML(T, S) {
  if (T.icmSit) return T.icmSit;
  const POS = TABLES[T.seats.length];
  const {me, ag, eff, toCall, behind} = S,
    pre = !T.board.length;
  const depth = eff < 15 ? 's' : eff < 40 ? 'm' : 'd',
    DL = {s: 'Short', m: 'Mid', d: 'Deep'};
  let h = `<span class="sc pos">Du: ${POS[T.hero]}</span>`;
  if (pre) {
    if (!ag || ag.s.bet <= 1) h += `<span class="sc open">Open-Raise · alle vor dir gefoldet</span>`;
    else {
      const allin = ag.s.stack <= 0,
        kind = allin ? 'All-in' : me.bet > 1 ? (ag.s.bet >= 15 ? '4-Bet' : '3-Bet') : 'Raise';
      h += `<span class="sc vs${allin ? ' allin' : ''}">Gegen ${kind} von ${POS[ag.p]} · ${fmt(ag.s.bet)} bb</span>`;
    }
    if (behind) h += `<span class="sc">noch ${behind} hinter dir</span>`;
  } else {
    const NM = ['Flop', 'Turn', 'River'][T.board.length - 3];
    h += ag
      ? `<span class="sc vs${ag.s.stack <= 0 ? ' allin' : ''}">${NM}: ${POS[ag.p]} ${ag.s.stack <= 0 ? 'geht All-in' : me.bet > 0 ? 'raist auf' : 'setzt'} ${fmt(me.bet > 0 || ag.s.stack <= 0 ? ag.s.bet : toCall)} bb</span>`
      : `<span class="sc chk">${NM}: du kannst checken</span>`;
    h += `<span class="sc">SPR <b>${fmt(Math.round((eff / T.pot) * 10) / 10)}</b></span>`;
  }
  if (!pre && T.pt) {
    const kind = T.pt === '4b' ? '4-Bet-Pot' : T.pt === '3b' ? '3-Bet-Pot' : T.pagg < 0 ? 'Limp-Pot' : 'Open-Raise-Pot';
    h += `<span class="sc">${kind}${T.pagg >= 0 ? ` <small>Aggressor: ${T.pagg === T.hero ? 'du' : POS[T.pagg]}</small>` : ''}</span>`;
  }
  h += `<span class="sc eff">eff. <b>${fmt(eff)} bb</b>${S.effSeat >= 0 ? `<small>${POS[S.effSeat]} hat weniger</small>` : ''}<span class="meter" title="${DL[depth]}"><i class="${depth}" style="width:${Math.min(100, eff)}%"></i></span></span>`;
  if (toCall > 0)
    h += `<span class="sc">Call ${fmt(Math.min(toCall, me.stack))} bb <small>${T.icmU ? 'mit ICM ' : ''}braucht ${pct(T.icmU ? callReq(Math.min(toCall, me.stack), T.pot, T.icmU.s(me), T.icmU.u, T.icmU.tot) : Math.min(toCall, me.stack) / (T.pot + Math.min(toCall, me.stack)))} Equity</small></span>`;
  return h;
}
/* Stack-Farbstufen in bb (Stack + Einsatz): blau < 20, grün 20–50, gelb 50–100, rot über 100; je 3 Stufen hell → dunkel */
const stackCls = b => {
  const band = (lo, hi, k) => 's' + k + (1 + Math.min(2, Math.floor(((b - lo) / (hi - lo)) * 3)));
  return b < 20
    ? band(0, 20, 'b')
    : b < 50
      ? band(20, 50, 'g')
      : b <= 100
        ? band(50, 100.001, 'y')
        : band(100, 200, 'r');
};
function newTable(hero, stk) {
  return {
    hero,
    board: [],
    pot: 1.5,
    seats: POS.map((_, p) => ({
      folded: false,
      bet: p === N - 2 ? 0.5 : p === N - 1 ? 1 : 0,
      stack: (stk ? stk[p] : STACK) - (p === N - 2 ? 0.5 : p === N - 1 ? 1 : 0),
      cards: null
    }))
  };
}
function ask(el, opts) {
  return new Promise(res => {
    const a = el.id === 'p-acts' ? 'p' : el.id === 'd-acts' ? 'd' : null;
    if (a) histGo(a, 'last');
    if (a && opts.length === 1 && opts[0].k === 'next') hvEnde(a, $('#' + a + '-info').textContent);
    if (a) $('#' + a + '-sit').hidden = opts.length === 1 && opts[0].k === 'next';
    let lage = '';
    if (a === 'd') {
      decGrab();
      blindGrab();
      if (!(opts.length === 1 && opts[0].k === 'next')) {
        const st = blindStreet(),
          t = $('#d-info').textContent.trim();
        BLIND.at = lage = t.startsWith(st) ? t : st + ': ' + t;
      }
    }
    el.style.setProperty(
      '--n',
      el.closest('.play.icm') && opts.length < 8 ? opts.length : opts.length > 6 ? 4 : opts.length > 4 ? 3 : opts.length
    ); /* Turnier (nur PC): eine Reihe, der Kopf braucht den Platz */
    el.innerHTML = opts
      .map(
        (o, i) =>
          `<button class="act ${o.k}" data-i="${i}" data-key="${o.k === 'next' ? '↵' : i + 1}"><span>${o.label}</span>${o.sub ? `<small>${o.sub}</small>` : ''}</button>`
      )
      .join('');
    el.onclick = e => {
      const b = e.target.closest('button');
      if (!b || b.disabled || (a && histPast(a))) return;
      el.onclick = null;
      if (a && !(opts.length === 1 && opts[0].k === 'next')) {
        const H = HIST[a],
          sn = H && H.snaps[H.snaps.length - 1];
        if (sn) {
          sn.dec = {opts: opts.map(o => ({k: o.k, label: o.label, sub: o.sub})), ci: +b.dataset.i, lage};
          sn.sit = $('#' + a + '-sit').innerHTML;
          sn.info = $('#' + a + '-info').textContent;
          sn.at = sn.info;
          lastDec[a] = sn.dec;
        }
        hvWahl(a, opts, opts[+b.dataset.i]);
      }
      el.innerHTML = '';
      res(opts[+b.dataset.i]);
    };
  });
}
/* Gegen einen kurzen All-in, hinter dir sitzen noch Spieler: Call, Raise und All-in rechnet gegenJam (engine/kurzstack.js) einzeln.
   Den Raise (2,5-faches des All-ins) gibt es nur, wenn du danach nicht festgelegt bist: Maßstab ist die Equity, die du nach deinem Raise gegen
   einen All-in von hinten zum Callen brauchst (Version 111). Unter 25 % ist das All-in selbst der Isolations-Raise. */
const isoSize = (os, stk) => Math.min(stk, Math.round(os * 2.5 * 2) / 2);
const isoNeed = (os, stk) => {
  const z = isoSize(os, stk);
  return (stk - z) / (os + 2 * stk);
};
const isoCommit = (os, stk) => isoNeed(os, stk) < 0.25;
/* Lösung für h gegen den All-in von v. iso = Raise oder All-in möglich (hinten sitzt jemand mit mehr Chips als der All-in),
   commit = nur All-in, isz = Größe des Raises */
function jamSpot(v, h, stk, os) {
  const tief = Math.max(0, ...stk.slice(h + 1)),
    z = isoSize(os, stk[h]),
    commit = isoCommit(os, stk[h]) || tief <= z,
    sp = gegenJam(v, h, stk, commit ? 0 : z);
  return {sp, iso: !!sp.ev.raise, commit, isz: z};
}
/* Was hinter dir passiert, steckt in jedem EV: hier in Worten */
function jamNote(w, {commit}) {
  const n = {call: 'Call', raise: commit ? 'All-in' : 'Raise', allin: 'All-in'},
    p = x => (x > 0 && x < 0.005 ? 'unter 1 %' : pct(x)),
    T = Object.keys(w).map(a => `nach ${n[a]} ${p(w[a])}`);
  return `<p>Die Spieler hinter dir sind eingerechnet. So oft geht dort noch jemand mit oder über dich All-in: ${T.join(', ')}.${T.length > 1 ? ' Liegen die EVs fast gleichauf, gleicht sich das aus: Ein Raise vertreibt mehr Hände, kostet aber mehr, wenn doch jemand stark ist.' : ''}</p>`;
}
function extraNote(act, q, ext) {
  /* nur gegen die Population, sonst steht die 5-Bet im Chart */
  if (act === 'raise5' && ext && ext.k5)
    return q <= 1
      ? '<p>Die Charts gehen gegen eine 4-Bet nur All-in, callen oder folden. Die kleinere 5-Bet ist mit dieser Hand nach EV (Näherung) etwa gleich gut.</p>'
      : '<p>Die Charts gehen gegen eine 4-Bet nur All-in, callen oder folden. Die kleinere 5-Bet bringt mit dieser Hand weniger (EV als Näherung).</p>';
  if (act === 'raise2')
    return q <= 1
      ? '<p>Unter 15 bb geht die Lösung nur All-in oder foldet. Ein kleiner Raise ist mit dieser Hand nach EV (Näherung) etwa gleich gut.</p>'
      : '<p>Unter 15 bb geht die Lösung nur All-in oder foldet. Ein kleiner Raise bringt mit dieser Hand weniger (EV als Näherung).</p>';
  if (act === 'limp')
    return q <= 2 && ext && ext.sbLimp
      ? '<p>Limpen im Small Blind spielen manche Solver; diese Charts spielen dort nur Raise oder Fold.</p>'
      : '<p>Limpen kommt in diesen Charts nicht vor: Spiel die Hand mit einem Raise oder folde sie.</p>';
  if (ext && ext.jam) return jamNote(ext.jam, ext);
  if (act === 'allin')
    return q <= 1 && ext && ext.pushOK
      ? '<p>Bei diesem Stack liegt die Hand in der Push-Range, ein All-in ist eine gute Alternative.</p>'
      : '<p>Ein All-in ist hier zu groß: Die Charts spielen eine normale Raise-Größe.</p>';
  return '';
}
function evLine(res, rl) {
  if (res.loss == null && !res.evv) return '';
  const f2 = sign2,
    RL2 = rl === 'Iso' ? 'Raise' : rl || 'Raise';
  const nm = {fold: 'Fold', call: 'Call', raise: RL2, allin: 'All-in', raise3: '3-Bet', raise2: 'kleiner Raise', raise5: '5-Bet'},
    e = res.evv || {};
  const ks = Object.keys(e).filter(
    k => !(k === 'allin' && e.raise != null && Math.abs(e.allin - e.raise) < 0.005 && /All-in/.test(RL2))
  );
  return (
    `<p class="lbl" style="margin-top:6px">${res.loss == null ? '<b>EV-Verlust: nicht berechnet</b> (für diese Aktion gibt es kein EV-Modell, bewertet wird nach Häufigkeit)' : `<b>EV-Verlust: ${res.loss.toFixed(2).replace('.', ',')} bb</b>${res.loss > 0 ? ' gegenüber der besten Aktion der Lösung' : ''}`}</p>` +
    (ks.length ? `<p class="lbl">EV gegenüber Fold: ${ks.map(k => `${nm[k]} ${f2(e[k])} bb`).join(' · ')}</p>` : '') +
    (res.wid
      ? `<p class="lbl ev-wid"><b>Chart und EV widersprechen sich hier:</b> Nach EV wäre ${nm[res.wid.a]} um ${f2(res.wid.d).replace('+', '')} bb besser als die Lösung. Beide Werte sind Näherungen aus getrennten Rechnungen, die Hand ist also unsicher. Bewertet wird nach dem Chart, die Aktion mit dem besseren EV zählt nicht als Fehler.</p>`
      : '')
  );
}
/* Farbe des Raises: „All-in“ und „Raise auf 30 bb (LJ All-in)“ sind All-ins */
const rlFarbe = rl => (/All-in/.test(rl) ? 'var(--allin)' : 'var(--raise)');
/* Name des kleinen Raises, wenn das Chart zwei Größen hat (sp.k bzw. fr.k); beim Eröffnen (rl = Raise) ist die große das All-in */
const klName = (rl, kl) => (kl === 'raise5' ? '5-Bet' : kl === 'raise3' ? '3-Bet' : rl);
const grName = (rl, kl) => (kl ? rl : 'All-in');
/* Beide Raise-Größen als [Anteil, Name, Farbe], die kleine zuerst. Gegen einen All-in ist sp.k das All-in und der Rest der kleine Raise (kl = allin) */
const zweiRaises = (alle, k, rl, kl, minus) =>
  kl === 'allin'
    ? [
        [minus(alle, k), rl, 'var(--raise)'],
        [k, 'All-in', 'var(--allin)']
      ]
    : [
        [k, klName(rl, kl), 'var(--raise)'],
        [minus(alle, k), grName(rl, kl), 'var(--allin)']
      ];
function mixHTML(fr, rl, kl) {
  if (rl === 'Iso') rl = 'Raise';
  const zwei = fr.k != null,
    parts = [
      ...(zwei ? zweiRaises(fr.raise, fr.k, rl, kl, (x, y) => x - y) : [[fr.raise, rl, rlFarbe(rl)]]),
      [fr.call, 'Call', 'var(--call)'],
      [fr.fold, 'Fold', 'var(--fold)']
    ].filter(x => x[0] > 0.001);
  return (
    `<div class="mix">${parts.map(x => `<span style="width:${x[0] * 100}%;background:${x[2]}"></span>`).join('')}</div><div class="key">` +
    parts.map(x => `<span style="--c:${x[2]}">${x[1]} ${pct(x[0])}</span>`).join('') +
    '</div>'
  );
}
/* Legende über einem Chart: wie oft jede Aktion insgesamt gespielt wird und wie viele Hände überhaupt.
   w = Anteil je Hand, mit dem du an dieser Stelle noch dabei bist (null: jede Hand, false: unbekannt, dann nur die Namen).
   Ein Paar zählt 6 Kombinationen, suited 4, offsuit 12. */
const anteil = x => (x > 0.0001 && x < 0.005 ? 'unter 1 %' : x > 0.995 && x < 0.9999 ? 'über 99 %' : pct(x));
function chartKey(teile, w) {
  const z = teile.map(([v, name, farbe]) => [icmFreq(v, w), name, farbe]).filter((x, i) => teile[i][0].some(y => y > 0.001)),
    fold = z.find(x => x[1] === 'Fold');
  return (
    `<div class="key">${z.map(x => `<span style="--c:${x[2]}">${x[1]}${w === false ? '' : ' ' + anteil(x[0])}</span>`).join('')}` +
    (fold && z.length > 1 && w !== false
      ? `<b title="${w ? 'Anteil der Hände, mit denen du bis hierher gespielt hast' : 'Anteil aller Starthände'}, mit denen du nicht foldest">Gespielt: ${anteil(1 - fold[0])} der Hände</b>`
      : '') +
    '</div>'
  );
}
/* … für die Charts im Cash Game: sp hat keine eigene Fold-Reihe */
const chartKeySp = (sp, rl, w) =>
  chartKey(
    [
      ...(sp.k
        ? zweiRaises(sp.r, sp.k, rl, sp.kl, (x, y) => x.map((z, i) => z - y[i]))
        : [[sp.r, rl, rlFarbe(rl)]]),
      [sp.a || ZERO, 'All-in', 'var(--allin)'],
      [sp.c, 'Call', 'var(--call)'],
      [sp.r.map((x, i) => Math.max(0, 1 - x - sp.c[i] - (sp.a ? sp.a[i] : 0))), 'Fold', 'var(--fold)']
    ],
    w
  );
/* Anteil je Hand, mit dem du im Cash Game bis zu dieser Entscheidung kommst: gegen eine 3-Bet deine Eröffnung, gegen eine 4-Bet deine 3-Bet,
   gegen eine 5-Bet deine 4-Bet */
const chartWeg = (t, h, v) =>
  t === '3bet' ? baseRfi(h).r : t === '4bet' ? (h > v ? baseOpen(h, v).r : base3(h, v).r) : null;
/* sp.k = kleiner Raise (steckt in sp.r, der Rest ist das All-in), sp.a = All-in-Anteil (Mischzone), sp.ai = der Raise-Anteil ist ein All-in, knapp = Hände mit Punkt in der Ecke (icmKnapp) */
function chartHTML(sp, hl, rl, knapp) {
  let h = '';
  const rc = !sp.k && (sp.ai || /All-in/.test(rl)) ? 'var(--allin)' : 'var(--raise)';
  for (let i = 0; i < 169; i++) {
    const r = (sp.kl === 'allin' ? sp.r[i] - sp.k[i] : (sp.k || sp.r)[i]) * 100,
      al = sp.k ? sp.r[i] * 100 - r : sp.a ? sp.a[i] * 100 : 0,
      c = sp.c[i] * 100;
    h += `<div class="cell${i === hl ? ' hl' : ''}${knapp && knapp.has(i) ? ' knapp' : ''}" data-i="${i}" style="background:linear-gradient(90deg,${rc} 0 ${r}%,var(--allin) ${r}% ${r + al}%,var(--call) ${r + al}% ${r + al + c}%,var(--fold) ${r + al + c}% 100%)">${clsName(i)}</div>`;
  }
  return h;
}
