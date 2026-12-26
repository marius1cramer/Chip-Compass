/* ---------- Verlauf einer Hand: mit Pfeilen oder Pfeiltasten zurückblättern ---------- */
const HIST = {};
/* vergangene Drill-Spots: Tisch-Schritte, Bewertung und Chart, die letzten 30 */
const ARCHS = {d: [], p: []},
  ARCH = ARCHS.d,
  ARCHMAX = 16,
  ARCHMAX_D = 64,
  STRIP_N = 16; /* Drill: je 16 Preflop- und Postflop-Spots sichtbar */
const liveFbA = {d: null, p: null},
  VW = a => (a === 'd' ? Dv : P);
/* Kurzname einer Hand für Leisten: Ränge, „s“ wenn suited (ohne Kartensymbole) */
const shortHand = cards => clsName(cls(cards)).replace(/o$/, '');
const histArea = el => (el.id === 'p-table' ? 'p' : el.id === 'd-table' ? 'd' : null);
function histReset(a) {
  HIST[a] = {snaps: [], idx: -1, arch: -1, aidx: 0};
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
  if (a === 'p') handG = gWorse(handG, g);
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
  el.hidden = a === 'd' && !AR.length;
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
      const idx = AR.map((A, i) => (!!A.post === post ? i : -1))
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
    H.aidx = ARCHS[a][go.spot].snaps.length - 1;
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
    if (a) $('#' + a + '-sit').hidden = opts.length === 1 && opts[0].k === 'next';
    if (a === 'd' && BLIND.on) {
      blindGrab();
      if (!(opts.length === 1 && opts[0].k === 'next')) {
        const st = blindStreet(),
          t = $('#d-info').textContent.trim();
        BLIND.at = t.startsWith(st) ? t : st + ': ' + t;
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
          sn.dec = {opts: opts.map(o => ({k: o.k, label: o.label, sub: o.sub})), ci: +b.dataset.i};
          sn.sit = $('#' + a + '-sit').innerHTML;
          sn.info = $('#' + a + '-info').textContent;
          sn.at = sn.info;
          lastDec[a] = sn.dec;
        }
      }
      el.innerHTML = '';
      res(opts[+b.dataset.i]);
    };
  });
}
/* Gegen einen kurzen All-in, hinter dir sitzen noch Spieler: mit den Call-Händen meist isolieren (Raise), seltener callen.
   Maßstab ist die Equity, die du nach deinem Raise gegen einen All-in von hinten zum Callen brauchst (Version 111):
   unter 25 % bist du festgelegt, dann ist das All-in selbst der Isolations-Raise (nur All-in);
   25 bis 33 %: Raise und All-in gleich gut; ab 33 %: All-in ist zu groß. */
const isoSize = (os, stk) => Math.min(stk, Math.round(os * 2.5 * 2) / 2);
const isoNeed = (os, stk) => {
  const z = isoSize(os, stk);
  return (stk - z) / (os + 2 * stk);
};
const isoCommit = (os, stk) => isoNeed(os, stk) < 0.25;
const isoBigOK = (os, stk) => isoNeed(os, stk) >= 0.33;
const _iso = new WeakMap(),
  _isoA = new WeakMap();
function isoSpot(base, aiEq) {
  const W = aiEq ? _isoA : _iso;
  let o = W.get(base);
  if (!o) {
    o = {r: base.c.map(x => x * 0.7), c: base.c.map(x => x * 0.3)};
    if (aiEq) o.aiEq = true;
    if (base.ev) o.ev = {fold: base.ev.fold, call: base.ev.call, raise: base.ev.call, allin: base.ev.call};
    W.set(base, o);
  }
  return o;
}
function extraNote(act, q, ext) {
  if (act === 'raise3' && ext && ext.s3eq)
    return q <= 1
      ? '<p>Du hast mehr Chips als der Eröffner und hinter dir sitzen tiefe Stacks: Ein kleiner 3-Bet ist hier genauso gut wie der Raise auf seinen ganzen Stack. Dein eigenes All-in wäre zu viel, weil du damit auch gegen die Spieler hinter dir alles riskierst.</p>'
      : '<p>Diese Hand spielt die Lösung nicht als 3-Bet, egal in welcher Größe.</p>';
  if (act === 'raise3' && ext && ext.evDone)
    return q <= 1
      ? '<p>Der kleine 3-Bet ist hier nach EV fast so gut wie die Aktion der Lösung.</p>'
      : '<p>Der kleine 3-Bet bringt hier weniger als die Aktion der Lösung (siehe EV).</p>';
  if (act === 'raise3')
    return q <= 1
      ? '<p>Bei diesem Stack ist ein kleiner 3-Bet mit dieser Hand eine gute Alternative zum All-in.</p>'
      : q === 2
        ? '<p>Die Lösung spielt diese Hand weiter, aber mit Call oder All-in, nicht mit einem kleinen 3-Bet. Deshalb ist es eine Ungenauigkeit.</p>'
        : '<p>Mit dieser Hand ist ein 3-Bet hier zu viel.</p>';
  if (act === 'limp')
    return q <= 2 && ext && ext.sbLimp
      ? '<p>Limpen im Small Blind spielen manche Solver; diese Charts spielen dort nur Raise oder Fold.</p>'
      : '<p>Limpen kommt in diesen Charts nicht vor: Spiel die Hand mit einem Raise oder folde sie.</p>';
  if (act === 'allin' && ext && ext.isoBig)
    return q <= 2
      ? `<p>Weiterspielen ist richtig, aber ein All-in ist viel zu groß: Ein Raise auf ${fmt(ext.isoBig)} bb isoliert genauso gegen die Spieler hinter dir und riskiert weniger.</p>`
      : '<p>Diese Hand ist zu schwach, um gegen den All-in weiterzuspielen.</p>';
  if (act === 'call' && ext && ext.iso && q >= 1 && q <= 2)
    return `<p>Gegen einen kurzen All-in mit Spielern hinter dir ist meist ${ext.commit ? 'ein All-in' : ext.isoBig ? 'ein Raise' : 'ein Raise oder All-in'} besser: Er isoliert, statt die anderen billig mitspielen zu lassen.</p>`;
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
  const nm = {fold: 'Fold', call: 'Call', raise: RL2, allin: 'All-in', raise3: 'kleiner 3-Bet'},
    e = res.evv || {};
  const ks = Object.keys(e).filter(
    k => !(k === 'allin' && e.raise != null && Math.abs(e.allin - e.raise) < 0.005 && /All-in/.test(RL2))
  );
  return (
    `<p class="lbl" style="margin-top:6px">${res.loss == null ? '<b>EV-Verlust: nicht berechnet</b> (für diese Aktion gibt es kein EV-Modell, bewertet wird nach Häufigkeit)' : `<b>EV-Verlust: ${res.loss.toFixed(2).replace('.', ',')} bb</b>${res.loss > 0 ? ' gegenüber der besten Aktion der Lösung' : ''}`}</p>` +
    (ks.length ? `<p class="lbl">EV gegenüber Fold: ${ks.map(k => `${nm[k]} ${f2(e[k])} bb`).join(' · ')}</p>` : '')
  );
}
function mixHTML(fr, rl) {
  if (rl === 'Iso') rl = 'Raise';
  const parts = [
    ['raise', rl, 'var(--raise)'],
    ['call', 'Call', 'var(--call)'],
    ['fold', 'Fold', 'var(--fold)']
  ].filter(x => fr[x[0]] > 0.001);
  if (rl === 'All-in')
    parts.forEach(x => {
      if (x[0] === 'raise') x[2] = 'var(--allin)';
    });
  return (
    `<div class="mix"><span style="width:${fr.raise * 100}%${rl === 'All-in' ? ';background:var(--allin)' : ''}"></span><span style="width:${fr.call * 100}%"></span></div><div class="key">` +
    parts.map(x => `<span style="--c:${x[2]}">${x[1]} ${pct(fr[x[0]])}</span>`).join('') +
    '</div>'
  );
}
/* sp.a = All-in-Anteil (Mischzone), sp.ai = der Raise-Anteil ist ein All-in */
function chartHTML(sp, hl, rl) {
  let h = '';
  const rc = sp.ai || rl === 'All-in' ? 'var(--allin)' : 'var(--raise)';
  for (let i = 0; i < 169; i++) {
    const r = sp.r[i] * 100,
      al = sp.a ? sp.a[i] * 100 : 0,
      c = sp.c[i] * 100;
    h += `<div class="cell${i === hl ? ' hl' : ''}" data-i="${i}" style="background:linear-gradient(90deg,${rc} 0 ${r}%,var(--allin) ${r}% ${r + al}%,var(--call) ${r + al}% ${r + al + c}%,var(--fold) ${r + al + c}% 100%)">${clsName(i)}</div>`;
  }
  return h;
}
