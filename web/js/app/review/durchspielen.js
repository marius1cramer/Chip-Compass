/* ---------- Hand durchspielen: Tischbilder, Texte, Entscheidungen ---------- */
function rvSim(H) {
  const P = rvPos(H),
    Nr = P.N,
    bb = H.bb,
    hp = H.hero,
    hi = P.pos[hp],
    seatOf = i => P.pos[i];
  const T = {
    hero: hi,
    board: [],
    pot: 0,
    seats: Array.from({length: Nr}, () => ({folded: true, bet: 0, stack: 0, cards: null, empty: true}))
  };
  const start = new Array(Nr).fill(0);
  H.pl.forEach((p, i) => {
    const s = T.seats[seatOf(i)];
    s.folded = false;
    s.empty = false;
    s.stack = p.c / bb;
    s.cards = i === hp ? H.hc.slice() : 'back';
    start[seatOf(i)] = p.c / bb;
  });
  const snaps = [],
    decs = [],
    NM = ['Preflop', 'Flop', 'Turn', 'River'];
  const snap = (text, dec) => snaps.push({T: JSON.parse(JSON.stringify(T)), text, dec: dec == null ? -1 : dec});
  let inv = 0,
    st = 0,
    maxBet = 0;
  const name = i => (i === hp ? 'Du' : POS[seatOf(i)] || '?');
  const verb = (i, du, er) => (i === hp ? du : er);
  const pre = []; /* Preflop-Aktionen (ohne Blinds und Antes) */
  for (let k = 0; k < H.a.length; k++) {
    const a = H.a[k],
      [s0, pi, ty, amt0] = a,
      amt = amt0 / bb,
      seat = pi >= 0 ? T.seats[seatOf(pi)] : null;
    if (ty === 'ante') {
      seat.stack -= amt;
      T.pot += amt;
      if (pi === hp) inv += amt;
      continue;
    }
    if (ty === 'sb' || ty === 'bb') {
      seat.stack -= amt;
      seat.bet += amt;
      T.pot += amt;
      maxBet = Math.max(maxBet, seat.bet);
      if (pi === hp) inv += amt;
      if (ty === 'bb' || !H.a.some(x => x[2] === 'bb'))
        snap(
          `Blinds ${fmt(H.sb / bb)}/1 bb${H.an ? `, Ante ${fmt(H.an / bb)} bb` : ''}. Du hast ${shortHand(H.hc)} am ${POS[hi]}.`
        );
      continue;
    }
    if (ty === 'st') {
      st = s0;
      T.seats.forEach(s => (s.bet = 0));
      maxBet = 0;
      T.board = H.bd.slice(0, st === 1 ? 3 : st === 2 ? 4 : 5);
      snap(`${NM[st]}: ${(st === 1 ? T.board : T.board.slice(-1)).map(cardTxt).join(' ')}`);
      continue;
    }
    if (ty === 'ret') {
      seat.bet -= amt;
      seat.stack += amt;
      T.pot -= amt;
      if (pi === hp) inv -= amt;
      continue;
    }
    if (pi === hp) {
      decs.push({k, st, snap: snaps.length});
      snap(`Du bist dran (${NM[st]}).`, decs.length - 1);
    }
    if (st === 0) pre.push(a);
    let t = '';
    if (ty === 'f') {
      seat.folded = true;
      if (pi !== hp) seat.cards = null;
      t = `${name(pi)} ${verb(pi, 'foldest', 'foldet')}.`;
    } else if (ty === 'x') t = `${name(pi)} ${verb(pi, 'checkst', 'checkt')}.`;
    else if (ty === 'c') {
      seat.bet += amt;
      seat.stack -= amt;
      T.pot += amt;
      if (pi === hp) inv += amt;
      t = `${name(pi)} ${verb(pi, 'callst', 'callt')} ${fmt(r1(amt))} bb${a[4] ? ' (All-in)' : ''}.`;
    } else if (ty === 'b') {
      seat.bet += amt;
      seat.stack -= amt;
      T.pot += amt;
      if (pi === hp) inv += amt;
      maxBet = seat.bet;
      t = `${name(pi)} ${verb(pi, 'setzt', 'setzt')} ${fmt(r1(amt))} bb${a[4] ? ' (All-in)' : ''}.`;
    } else if (ty === 'r') {
      const add = amt - seat.bet;
      seat.bet = amt;
      seat.stack -= add;
      T.pot += add;
      if (pi === hp) inv += add;
      maxBet = amt;
      t = `${name(pi)} ${verb(pi, 'raist', 'raist')} auf ${fmt(r1(amt))} bb${a[4] ? ' (All-in)' : ''}.`;
    }
    if (pi === hp) decs[decs.length - 1].t = t;
    snap(`${NM[st]}: ${t}`);
  }
  /* Showdown und Gewinn */
  const won = (H.won[hp] || 0) / bb,
    net = Math.round((won - inv) * 100) / 100;
  let sd = false;
  for (const k in H.sh) {
    const s = T.seats[seatOf(+k)];
    if (s && +k !== hp) {
      s.cards = H.sh[k];
      sd = true;
    }
  }
  T.seats.forEach(s => (s.bet = 0));
  for (const k in H.won) {
    const s = T.seats[seatOf(+k)];
    if (s) s.stack += H.won[k] / bb;
  }
  T.pot = 0;
  const ws = Object.keys(H.won).map(k => (+k === hp ? 'du' : POS[seatOf(+k)]));
  snap(
    `${sd ? 'Showdown. ' : ''}${ws.length ? ws.join(' und ') + (ws.length > 1 ? ' gewinnen' : ws[0] === 'du' ? ' gewinnst' : ' gewinnt') + ' den Pot. ' : ''}Ergebnis: ${signed(net)} bb.`
  );
  return {P, Nr, hi, start, snaps, decs, pre, net};
}
const r1 = x => Math.round(x * 10) / 10;
