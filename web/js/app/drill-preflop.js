/* ---------- Preflop-Drill ---------- */
const Dv = {
  table: $('#d-table'),
  info: $('#d-info'),
  acts: $('#d-acts'),
  fb: $('#d-fb'),
  chart: $('#d-chart'),
  pay: $('#d-pay')
};
let drillId = 0;
/* Frühere Aktionen eines Drill-Spots als Schritte in den Verlauf legen (für ← und →) */
function drillSteps(h, v, stk, hand, seq, allFold) {
  const T = newTable(h, stk),
    inv = blindInv();
  T.seats[h].cards = hand;
  Dv.info.textContent = `Neue Hand, du bist am ${POS[h]}. SB und BB setzen die Blinds.`;
  renderTable(Dv.table, T);
  seq.forEach((x, i) => {
    const last = i === seq.length - 1;
    for (let p = 0; p < N; p++) if (p !== h && p !== v && (p < x.p || (last && allFold))) T.seats[p].folded = true;
    inv[x.p] = x.to;
    T.seats[x.p].bet = x.to;
    T.seats[x.p].stack = stk[x.p] - x.to;
    if (x.p === v) T.seats[v].cards = 'back';
    T.pot = inv.reduce((a, b) => a + b, 0);
    Dv.info.textContent = x.text;
    renderTable(Dv.table, T);
  });
}
/* Nach der Bewertung: direkt zum nächsten Spot (Einstellung), die Bewertung bleibt als „Letzter Spot“ sichtbar */
let drillG = null,
  drillMeta = null;
const gWorse = (a, b) =>
  !a ? b : !b ? a : ['best', 'ok', 'bad'][Math.max(['best', 'ok', 'bad'].indexOf(a), ['best', 'ok', 'bad'].indexOf(b))];
/* aktuellen Spot mit Bewertung in den Verlauf legen. Eine Hand, die vor dem Flop beginnt und ab dem Flop weitergeht, bekommt
   zwei Felder: Preflop und Postflop, jedes mit der Bewertung seiner eigenen Entscheidungen (Wunsch des Nutzers) */
function drillArchive(label) {
  if (icmOn()) hbOf('i').h++;
  else {
    ST.dh = (ST.dh || 0) + 1;
    hbOf('d').h++;
  }
  save();
  const H = HIST.d;
  if (!H || !H.snaps.length) return;
  histLeaveArch('d');
  bwZu(Dv.chart);
  bwZu(Dv.fb);
  if (!drillG) return;
  const m = drillMeta || {hand: '?', pos: ''};
  decGrab();
  const snaps = H.snaps.slice(),
    t = decTeile(snaps),
    icm = icmOn(),
    lege = (post, ds, x) => {
      const g = x.g,
        /* Klick springt zu deiner Entscheidung, bei mehreren zur schlechtesten */
        z = ds.find(y => y.d.g === g) || ds[0];
      ARCH.push({snaps, pay: Dv.pay.innerHTML, hand: m.hand, pos: m.pos, post, icm, start: z ? z.i : null, ...x});
      /* je Spielart und Street-Gruppe die letzten 16 behalten, damit die eine Liste die andere nicht verdrängt */
      const gl = ARCH.filter(A => A.icm === icm && A.post === post);
      if (gl.length > STRIP_N) ARCH.splice(ARCH.indexOf(gl[0]), 1);
    };
  if (t.pre.length && t.post.length)
    for (const [post, ds, wo] of [
      [false, t.pre, 'Preflop'],
      [true, t.post, 'ab dem Flop']
    ]) {
      const label = `${m.hand} am ${m.pos}, ${wo}`;
      if (ds.length === 1) {
        const y = ds[0].d;
        lege(post, ds, {label, g: y.g, cls: 'fb ' + y.g, fb: y.html, chart: y.chart});
      } else {
        const A = auswertung(ds.map(({d: y}) => ({g: y.g, html: y.html, chart: y.chart, at: y.lage})), post ? 'Ab dem Flop' : 'Preflop');
        lege(post, ds, {label, g: A.g, cls: 'fb ' + A.g, fb: A.html, chart: A.chart});
      }
    }
  else
    lege(!!m.post, m.post ? t.post : t.pre, {
      label: label || `${m.hand} am ${m.pos}`,
      g: drillG,
      cls: Dv.fb.className,
      fb: Dv.fb.innerHTML,
      chart: Dv.chart.innerHTML
    });
  stripUI('d');
}
/* Spielen: jede fertige Hand in die Leiste „Letzte Hände“ (Farbe = schlechteste Entscheidung der Hand) */
let handG = null;
function handArchive(hand, pos, net) {
  const H = HIST.p;
  if (!H || !H.snaps.length) return;
  histLeaveArch('p');
  ARCHS.p.push({
    snaps: H.snaps.slice(),
    label: `${hand} am ${pos}, ${signed(net)} bb`,
    fb: P.fb.innerHTML,
    cls: P.fb.className,
    chart: P.chart.innerHTML,
    pay: P.pay.innerHTML,
    g: handG || 'none',
    hand,
    pos
  });
  if (ARCHS.p.length > ARCHMAX) ARCHS.p.shift();
  stripUI('p');
}
/* Knopf „Nächster Spot“; mit Einstellung geht es nach 5 Sekunden von selbst weiter.
   Der Countdown pausiert, solange du im Verlauf zurückblätterst, die Einstellungen offen sind oder ein anderer Bereich gezeigt wird. */
/* Wer nach der Entscheidung scrollt oder auf Lösung/Range tippt, schaut sich etwas an: automatisches Weiterschalten anhalten */
let DHOLD = false;
for (const ev of ['wheel', 'touchmove'])
  window.addEventListener(
    ev,
    () => {
      DHOLD = true;
    },
    {passive: true}
  );
for (const el of [Dv.chart, Dv.fb])
  el.addEventListener('pointerdown', () => {
    DHOLD = true;
  });
/* Dritte Spalte (Bedingung wie in css/bildschirme.css): letzte Spots und Chart/Range (Drill), letzte Hände und Verlauf (Spielen),
   Handliste (Review). Platzhalter merken die alte Stelle, damit beim Verkleinern alles zurückgeht. Aufgerufen in einstellungen.js. */
const SPALTEN3 = matchMedia('(min-width:1700px), (min-width:1280px) and (min-aspect-ratio:31/20)');
const COL3 = {
    'v-spielen': ['#p-strip', '#p-chart', '#v-spielen .pside>details'],
    'v-drill': ['#d-strip', '#d-chart'],
    'v-freizeit': ['#v-freizeit .pside>details'],
    'v-review': ['#r-tours', '#r-tsum', '#r-hands', '#v-review .pside>details']
  },
  col3Moved = [];
function col3Off() {
  while (col3Moved.length) {
    const [el, ph] = col3Moved.pop();
    ph.replaceWith(el);
  }
}
function col3On() {
  for (const id in COL3) {
    const sec = document.getElementById(id);
    if (!sec) continue;
    let p2 = sec.querySelector(':scope>.pside2');
    if (!p2) {
      p2 = document.createElement('div');
      p2.className = 'pside2';
      sec.appendChild(p2);
    }
    for (const sel of COL3[id])
      for (const el of sec.querySelectorAll(sel)) {
        if (id === 'v-spielen' && el.tagName === 'DETAILS' && !el.classList.contains('note')) el.open = true;
        const ph = document.createComment('p2');
        el.replaceWith(ph);
        p2.appendChild(el);
        col3Moved.push([el, ph]);
      }
  }
}
/* v115: Bewertung als Kurzfassung in die Aktionsleiste spiegeln (nur Handy sichtbar). Tippen scrollt zur Bewertung und hält den Countdown an. */
for (const k of ['p', 'd', 'f']) {
  const fb = $('#' + k + '-fb'),
    dec = fb && fb.closest('section') && fb.closest('section').querySelector('.pdec');
  if (!fb || !dec) continue;
  const pk = document.createElement('button');
  pk.className = 'fbpeek';
  pk.hidden = true;
  pk.type = 'button';
  dec.prepend(pk);
  const upd = () => {
    const st = fb.querySelector(':scope>strong'),
      g = ['best', 'ok', 'bad'].find(c => fb.classList.contains(c));
    if (!st || !g) {
      pk.hidden = true;
      return;
    }
    const m = /EV-Verlust:\s*([\d,]+)\s*bb/.exec(fb.textContent),
      l = m && m[1] !== '0,00' ? ` · ${m[1]} bb verloren` : '';
    pk.className = 'fbpeek ' + g;
    pk.innerHTML = `<b></b><span></span><span class="more">Details ↓</span>`;
    pk.querySelector('b').textContent = st.textContent.split(':')[0];
    pk.querySelector('span').textContent = l;
    pk.hidden = false;
  };
  new MutationObserver(upd).observe(fb, {childList: true, subtree: true, attributes: true, attributeFilter: ['class']});
  pk.onclick = () => {
    if (k === 'd') DHOLD = true;
    const y = fb.getBoundingClientRect().top + scrollY - 70;
    scrollTo({top: Math.max(0, y), behavior: 'smooth'});
  };
}
async function drillNext(my, label, sec) {
  const auto = SET.L.d.auto !== false,
    SEC = sec || 5;
  let left = SEC * 1000,
    last = performance.now(),
    tm = null;
  DHOLD = false;
  const p = ask(Dv.acts, [{k: 'next', label: 'Nächster Spot', sub: auto ? `weiter in ${SEC} s` : ''}]);
  if (auto && !window.__fast) {
    tm = setInterval(() => {
      const now = performance.now(),
        dt = now - last;
      last = now;
      if (my !== drillId) {
        clearInterval(tm);
        return;
      }
      if (histPast('d')) return;
      const btn = Dv.acts.querySelector('button.next');
      if (!btn) {
        clearInterval(tm);
        return;
      }
      const paused = DHOLD || histPast('d') || ovlAny() || $('#v-drill').hidden || document.hidden;
      if (!paused) left -= dt;
      const sm = btn.querySelector('small');
      if (sm) sm.textContent = paused ? 'angehalten' : `weiter in ${Math.max(1, Math.ceil(left / 1000))} s`;
      if (left <= 0) {
        clearInterval(tm);
        btn.click();
      }
    }, 200);
  }
  await p;
  clearInterval(tm);
  if (my !== drillId) return;
  drillArchive(label);
  return newDrill();
}
/* gemeinsame Bausteine für Drill-Hände, die zu Ende gespielt werden */
/* Bewertung einer Drill-Entscheidung zählen (Ergebnis, Serie) und anzeigen */
function drillRecord(g, title, html) {
  drillG = gWorse(drillG, g);
  markDec('d', g);
  ST.dn++;
  ST.dp += PTS[g];
  ST.ds = g === 'bad' ? 0 : ST.ds + 1;
  ST.db = Math.max(ST.db, ST.ds);
  save();
  stats();
  drillShow(g, title, html);
}
function drillShow(g, title, html) {
  html += kzNach();
  setTimeout(() => trBild(g, title, html), 0);
  if (lastDec.d) lastDec.d.html = `<strong>${title}</strong>${html}`;
  Dv.chart.innerHTML = '';
  Dv.fb.className = 'fb ' + g;
  Dv.fb.innerHTML = `<strong>${title}</strong>${html}`;
}
/* Nächster Spot im Drill: Street aus der Auswahl ziehen, dann Turnier-, Postflop- oder Preflop-Spot */
async function newDrill(tries) {
  const my = ++drillId;
  neueHand();
  blindSet(false);
  histReset('d');
  drillG = null;
  drillMeta = null;
  vposUI();
  if (kzAn()) return kzDrill(my);
  if (icmOn()) return icmDrill(my);
  const pf = +$('#d-pos').value,
    vf = drillVf(),
    /* mit gewähltem Gegner nur Streets, auf denen es diese Paarung gibt */
    sts = drillStreets().filter(s => vf < 0 || (s === 'pre' ? preFits(pf, vf) : postFits(pf, vf))),
    street = sts[rnd(sts.length)] || 'pre';
  return street === 'pre' ? drillPre(my, tries || 0) : drillPostNext(my, +street);
}
/* Postflop-Spot holen: Vorausrechnung, dann Bibliothek, sonst neu erzeugen */
async function drillPostNext(my, street) {
  const L = SET.L.d,
    fresh = filters =>
      drillPost(
        my,
        street,
        postStack(L),
        Object.assign({seed: (RANDOM0() * 2147483647) | 0}, filters && {filters})
      );
  if (window.ptNative) prefLoad();
  /* 3-Wege-Pots kommen nicht aus der Bibliothek: bei gemischter Auswahl anteilig direkt erzeugen */
  const potSel = [...document.querySelectorAll('#d-pot [aria-pressed="true"]')].map(b => b.dataset.s);
  const mw = potSel.includes('mw') && window.ptNative && SET.solver && Math.random() < 1 / potSel.length;
  /* zuerst die Flops, die du selbst hast rechnen lassen */
  if (street === 0 && !mw && (await flopDrill(my)) !== 'leer') return;
  if (mw && !PREF.q.some(x => x.pt === 'mw'))
    return fresh({sel: texSel(), pf: +$('#d-pos').value, vf: drillVf(), pots: ['mw']});
  const pq = PREF.key === prefKey() ? PREF.q.shift() : null;
  if (pq) prefSave();
  if (pq) return drillPost(my, pq.street, pq.e0, {seed: pq.seed});
  if (libOn()) {
    try {
      const e = await libPick();
      if (my !== drillId) return;
      LIB.total = e.total || LIB.total;
      LIB.match = e.match || 0;
      libUI();
      if (e && e.id) return drillPost(my, e.street, e.e0, {seed: e.seed, filters: e.gen, altMenue: (e.gen || {}).menue !== RAISEMENU, libId: e.id, libVf: drillVf()});
    } catch (e) {}
  }
  return fresh();
}
/* Preflop-Spot der Art t (rfi, open, 3bet, 4bet) für den Spieler h: Gegner (vf: gewählte Position, -1 = egal), Größen, Strategie und Beschreibung. null = passt nicht zu diesen Stacks */
function preSpot(t, h, stk, vf = -1) {
  let v = -1,
    sp0 = null,
    rl,
    desc,
    eff,
    canR,
    os,
    vb = 0,
    mask,
    hb4 = 0,
    vRange = null,
    iso = false,
    isz = 0,
    commit = false,
    t3 = 0;
  if (t === 'rfi') {
    eff = behindStack(stk, h);
    os = openTo(stk, h);
    sp0 = at(eff, () => baseRfi(h));
    rl = eff < PF ? 'All-in' : 'Raise';
    canR = true;
    desc = h === 0 ? 'Du bist als Erster dran.' : `Alle vor dir folden. Du bist am ${POS[h]}.`;
  } else if (t === 'open') {
    v = vf >= 0 ? vf : rnd(h);
    const e1 = behindStack(stk, v);
    os = openTo(stk, v);
    eff = Math.min(stk[h], stk[v]);
    vRange = at(e1, () => baseRfi(v)).r;
    if (e1 < PF) {
      const J = jamSpot(v, h, stk, os);
      sp0 = J.sp;
      ({iso, commit, isz} = J);
      canR = iso;
      rl = iso && !commit ? 'Raise' : 'All-in';
    } else if (eff < 40) {
      rl = 'All-in';
      canR = eff > os;
      t3 = klein3(h, os, eff);
      sp0 = at(eff, () => offenKurz(v, h, os, t3));
    } else {
      sp0 = at(eff, () => vsOpenSpot(h, v));
      rl = '3-Bet';
      canR = true;
    }
    desc = `${POS[v]} ${e1 < PF ? `geht mit ${fmt(os)} bb All-in` : `raist auf ${fmt(os)} bb`}. Du bist am ${POS[h]}.`;
  } else if (t === '4bet') {
    /* Gegner eröffnet, du 3-bettest, er 4-bettet */
    v = vf >= 0 ? vf : rnd(h);
    if (behindStack(stk, v) < PF) return null;
    eff = Math.min(stk[h], stk[v]);
    if (eff < 40) return null;
    os = openTo(stk, v);
    hb4 = Math.min(eff, h >= N - 2 ? 10 : 7.5);
    vb = Math.min(eff, hb4 >= 10 ? 23 : 18);
    vRange = at(eff, () => vs3betSpot(v, h)).r;
    const o3 = at(eff, () => vsOpenSpot(h, v));
    mask = o3.r;
    const z5 = klein5(hb4, vb, eff);
    sp0 = at(eff, () => (z5 ? fuenfSpot(v, h, z5) : vs4Spot(h, v)));
    rl = 'All-in';
    canR = true;
    desc = `${POS[v]} raist auf ${fmt(os)} bb, du 3-bettest am ${POS[h]} auf ${fmt(hb4)} bb, ${POS[v]} 4-bettet auf ${fmt(vb)} bb.`;
  } else {
    const e1 = behindStack(stk, h);
    if (e1 < PF) return null;
    v = vf >= 0 ? vf : h + 1 + rnd(N - 1 - h);
    os = openTo(stk, h);
    eff = Math.min(stk[h], stk[v]);
    mask = at(e1, () => spRfi(h)).r;
    vRange = eff < 40 ? at(eff, () => solveReshove(h, v, os).open).r : at(eff, () => vsOpenSpot(v, h)).r;
    if (eff < 40) {
      vb = eff;
      sp0 = at(eff, () => solveReshove(h, v, os).call);
      rl = 'All-in';
      canR = false;
      desc = `Du raist am ${POS[h]} auf ${fmt(os)} bb, ${POS[v]} geht mit ${fmt(vb)} bb All-in.`;
    } else {
      vb = Math.min(eff, v >= N - 2 ? 10 : 7.5);
      sp0 = at(eff, () => vs3betSpot(h, v));
      rl = '4-Bet';
      canR = true;
      desc = `Du raist am ${POS[h]} auf ${fmt(os)} bb, ${POS[v]} 3-bettet auf ${fmt(vb)} bb.`;
    }
  }
  return {t, h, v, stk, sp: sp0, rl, desc, eff, canR, os, vb, mask, hb4, vRange, iso, isz, commit, t3};
}
/* Tisch zu diesem Spot: Einsätze gesetzt, Unbeteiligte gefoldet */
function preSpotTable({t, h, v, stk, os, vb, hb4}) {
  const T = newTable(h, stk),
    inv = blindInv();
  const put = (p, to) => {
    inv[p] = to;
    T.seats[p].bet = to;
    T.seats[p].stack = stk[p] - to;
  };
  if (t === 'rfi') {
    for (let p = 0; p < h; p++) T.seats[p].folded = true;
  } else if (t === 'open') {
    for (let p = 0; p < h; p++) if (p !== v) T.seats[p].folded = true;
    put(v, os);
  } else if (t === '4bet') {
    for (let p = 0; p < N; p++) if (p !== v && p !== h) T.seats[p].folded = true;
    put(v, vb);
    put(h, hb4);
  } else {
    for (let p = 0; p < N; p++) if (p !== v && p !== h) T.seats[p].folded = true;
    put(h, os);
    put(v, vb);
  }
  if (v >= 0) T.seats[v].cards = 'back';
  T.pot = inv.reduce((a, b) => a + b, 0);
  return T;
}
/* Hand für den Spot: nur Hände, mit denen du dort sein kannst, auf Wunsch nur knappe Entscheidungen.
   all = „Alle Hände zufällig“: jede Hand so oft wie beim echten Austeilen (AKo wie 72o), auch klare Folds; gegen 3-Bet und 4-Bet so oft,
   wie du mit ihr nach Chart dorthin kommst */
function preSpotHand({sp, mask}, close, all) {
  const cs = closeSet(sp);
  let hand, idx;
  for (let k = 0; all && k < 5000; k++) {
    const d = deck();
    hand = [d[0], d[1]];
    idx = cls(hand);
    if (!mask || Math.random() < mask[idx]) return {hand, idx, close: !!cs[idx]};
  }
  for (let k = 0; k < 500; k++) {
    const d = deck();
    hand = [d[0], d[1]];
    idx = cls(hand);
    if (k < 499 && mask && mask[idx] <= 0) continue;
    if (close) {
      if (k < 499 && !cs[idx]) continue;
    } else if (sp.r[idx] + sp.c[idx] <= 0 && Math.random() < 0.75) continue;
    break;
  }
  return {hand, idx, close: !!cs[idx]};
}
/* zu Ende spielen: dieselbe Hand läuft über die Logik von „Spielen“ weiter */
function drillPlayOut(my, {t, h, v, stk, vRange}, hand) {
  const used = new Uint8Array(52),
    hands = [];
  hands[h] = hand;
  used[hand[0]] = used[hand[1]] = 1;
  if (v >= 0 && vRange) {
    const vh = pickCombo(vRange, used);
    if (vh) {
      hands[v] = vh;
      used[vh[0]] = used[vh[1]] = 1;
    }
  }
  const rest = deck().filter(c => !used[c]),
    d = [];
  for (let p = 0; p < N; p++) if (!hands[p]) hands[p] = [rest.pop(), rest.pop()];
  for (let i = 0; i < 5; i++) d[2 * N + i] = rest.pop();
  Dv.chart.innerHTML = '';
  drillSteps(h, v, stk, hand, [], false);
  return playHand(
    Object.assign(drillEnv(my), {
      force: {
        stk,
        hi: h,
        hands,
        d,
        opener: t === 'open' || t === '4bet' ? v : -1,
        auto: t === '3bet' || t === '4bet' ? ['raise'] : [],
        resp: t === '3bet' ? v : undefined,
        v4: t === '4bet'
      }
    })
  );
}
/* Knöpfe zum Spot und Name deines Raises (hat der Gegner weniger Chips, ist dein All-in nur ein Raise auf seinen Stack) */
function preSpotOptions({t, v, h, stk, rl, eff, canR, iso, isz, commit, t3, hb4, vb}) {
  const opts = [{k: 'fold', a: 'fold', label: 'Fold'}];
  /* kein Limp: die Charts spielen auch im Small Blind nur Raise oder Fold (Wunsch des Nutzers, Version 149) */
  const k2 = t === 'rfi' ? kleinOpen(h, eff) : 0;
  if (k2) opts.push({k: 'raise', a: 'raise2', label: 'Raise', sub: fmt(k2) + ' bb'});
  if (t !== 'rfi') opts.push({k: 'call', a: 'call', label: 'Call'});
  if (canR)
    opts.push({
      k: 'raise' + (rl === 'All-in' ? ' allin' : ''),
      a: 'raise',
      label: rl,
      sub: iso && !commit ? fmt(isz) + ' bb' : undefined
    });
  if (canR && rl !== 'All-in') opts.push({k: 'raise allin', a: 'allin', label: 'All-in'});
  if (t3)
    opts.splice(
      opts.findIndex(o => o.a === 'raise'),
      0,
      {k: 'raise', a: 'raise3', label: '3-Bet', sub: fmt(t3) + ' bb'}
    );
  const k5 = t === '4bet' ? klein5(hb4, vb, eff) : 0;
  if (k5)
    opts.splice(
      opts.findIndex(o => o.a === 'raise'),
      0,
      {k: 'raise', a: 'raise5', label: '5-Bet', sub: fmt(k5) + ' bb'}
    );
  if (t !== 'rfi' && !iso && v >= 0 && stk[h] > eff + 0.01)
    for (const o of opts)
      if (o.label === 'All-in') {
        o.label = 'Raise ' + fmt(eff) + ' bb';
        o.sub = POS[v] + ' ist dann All-in';
      }
  const rlShow =
    rl === 'All-in' && t !== 'rfi' && !iso && v >= 0 && stk[h] > eff + 0.01
      ? `Raise auf ${fmt(eff)} bb (${POS[v]} All-in)`
      : rl;
  return {opts, rlShow};
}
/* Beim Eröffnen mit 15 bis 24 bb mischen sich Raise und All-in: Anteil des All-ins und das Chart dazu */
const mixExt = (e, p, idx) => {
  const mix = at(e, () => rfiMix(p));
  return mix ? {mix, pushA: mix.a[idx]} : {};
};
/* Chart zur Bewertung, wie es unter der Hand steht: gegen die Population, mit All-in-Anteil beim Eröffnen oder die Lösung selbst */
const zeigSpot = (sp, res, ext) => res.popSp || (ext && ext.mix) || sp;
/* Zusatzangaben für die Bewertung */
function preSpotExt({t, h, v, sp, rl, eff, os, iso, commit, hb4, vb}, idx) {
  return {
    D: true,
    S: eff,
    iso,
    commit,
    jam: sp.weiter,
    k5: t === '4bet' && SET.L.d.pop && klein5(hb4, vb, eff) ? {o: v, k: h, z: klein5(hb4, vb, eff)} : null,
    k2: t === 'rfi' && kleinOpen(h, eff) ? {p: h, os: kleinOpen(h, eff)} : null,
    pushOK: t === 'rfi' && rl !== 'All-in' && eff < 40 && at(eff, () => solvePush(h).push).r[idx] >= 0.5,
    ...(t === 'rfi' ? mixExt(eff, h, idx) : {})
  };
}
/* Erklärung, was der Gegner mit der gezeigten Range tut */
function preRangeText({t, v, stk, vb, os, eff}) {
  return t === 'open'
    ? vb || os >= stk[v]
      ? 'geht mit diesen Händen All-in'
      : 'eröffnet von dieser Position mit diesen Händen'
    : t === '4bet'
      ? `4-bettet gegen deine 3-Bet mit diesen Händen`
      : eff < 40
        ? 'geht gegen deinen Raise mit diesen Händen All-in'
        : '3-bettet gegen deinen Raise mit diesen Händen';
}
/* Ein Preflop-Spot: austeilen, fragen, bewerten. vor: fertiger Spot {S, hand, idx, close} (konzept-drill.js) */
async function drillPre(my, tries, vor) {
  const L = SET.L.d;
  setTimeout(prefetchFill, 300);
  /* Realistisch: eine ganze Preflop-Runde wie am Tisch (zufällige Karten und Position, die anderen spielen nach den Charts) */
  if (L.real && !vor) return playHand(Object.assign(drillEnv(my), {real: true}));
  const pf = +$('#d-pos').value;
  const vf = drillVf();
  let cand = preCands(preTypes(L), pf, vf);
  if (!cand.length) cand = preCands(L.rand || L.stack >= PF ? ['rfi', 'open', '3bet'] : ['rfi', 'open'], pf, vf);
  /* jeder Spieler hat seinen eigenen Stack; es zählt der effektive Stack wie in „Spielen“ */
  let S = vor ? vor.S : null;
  for (let tr = 0; tr < 300 && !S && cand.length; tr++) {
    const [t, h] = cand[rnd(cand.length)],
      heroS = L.rand ? heroStack(L) : L.stack,
      stk = POS.map((_, p) => (!L.rand || p === h ? heroS : oppStack(heroS)));
    S = preSpot(t, h, stk, t === 'rfi' ? -1 : vf);
  }
  if (!S) {
    Dv.info.textContent =
      'Für diese Auswahl habe ich keinen passenden Spot gefunden. Ändere Position, Spot-Art oder Stack.';
    Dv.acts.innerHTML = '';
    Dv.table.innerHTML = '';
    return;
  }
  const {t, h, v, stk, sp, rl, desc, eff, os, hb4, vRange} = S,
    T = preSpotTable(S),
    {hand, idx, close} = vor || preSpotHand(S, L.close, L.all);
  drillMeta = {hand: clsName(idx).replace(/o$/, ''), pos: POS[h], post: false};
  if (L.full && !vor) return drillPlayOut(my, S, hand);
  const seq = [];
  if (t === '3bet') seq.push({p: h, to: os, text: `Du raist am ${POS[h]} auf ${fmt(os)} bb.`});
  if (t === '4bet') {
    seq.push({p: v, to: os, text: `${POS[v]} raist auf ${fmt(os)} bb.`});
    seq.push({p: h, to: hb4, text: `Du 3-bettest am ${POS[h]} auf ${fmt(hb4)} bb.`});
  }
  drillSteps(h, v, stk, hand, seq, false);
  T.seats[h].cards = hand;
  renderTable(Dv.table, T);
  Dv.info.textContent = desc + (L.rand ? ` Effektiver Stack: ${fmt(eff)} bb.` : '');
  Dv.fb.className = 'fb';
  Dv.fb.innerHTML = '';
  Dv.chart.innerHTML = '';
  const {opts, rlShow} = preSpotOptions(S),
    ext = preSpotExt(S, idx);
  if (!vor && !L.all && tries < 40 && opts.every(x => gradeMine(sp, idx, x.a, ext).q <= 1)) return newDrill(tries + 1);
  const o = await ask(Dv.acts, opts);
  if (my !== drillId) return;
  const res = gradeMine(sp, idx, o.a, ext),
    {g, fr, q} = res;
  logPre(t, POS[h], idx, o.a, q, fr, close, eff, 'd', res.loss, L.all, {v: v >= 0 ? POS[v] : '', pop: !!res.popSp});
  stAdd('d', 0, g, res.loss, null);
  if (res.loss != null) {
    ST.dfn = (ST.dfn || 0) + 1;
    ST.dfl = (ST.dfl || 0) + res.loss;
  }
  drillRecord(
    g,
    QN[q],
    `<p>Lösung${res.popSp ? ' gegen die Population' : ''} für ${clsName(idx)}:</p>` +
      mixHTML(fr, rlShow, sp.kl) +
      evLine(res, rl) +
      (res.popSp ? popNote(res.popSp, idx, rlShow) : '') +
      extraNote(o.a, q, ext)
  );
  Dv.chart.innerHTML = `${chartKeySp(zeigSpot(sp, res, ext), rlShow, at(eff, () => chartWeg(t, h, v)))}<div class="grid"${bwCash({sp, opts, act: o.a, ext, rl: rlShow, h, weg: S.mask})}>${chartHTML(zeigSpot(sp, res, ext), idx, rl)}</div>${bwHinweis}`;
  if (v >= 0 && vRange)
    Dv.chart.insertAdjacentHTML('beforeend', oppRangeHTML(POS[v], vRange, [], `${POS[v]} ${preRangeText(S)}.`));
  return drillNext(my, `${clsName(idx)} am ${POS[h]}, ${o.label}`);
}
