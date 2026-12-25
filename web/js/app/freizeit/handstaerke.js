/* ---------- Handstärke nach dem Flop ----------
   t: 4 Monster (Set, zwei Paare mit beiden Karten, Straße, Flush …), 3 stark (Overpair, Top Pair guter Kicker),
      2 mittel (Top Pair schwacher Kicker, Paar zwischen Top- und zweiter Karte), 1 schwach (zweites/unteres Paar), 0 nichts
   d: 2 starker Draw (Flush-Draw, Open-Ender), 1 Gutshot, 0 keiner */
function fzTier(h, board) {
  const all = [h[0], h[1], ...board],
    v = evalHand(all),
    cat = (v / M) | 0,
    bv = evalHand(board),
    bcat = (bv / M) | 0;
  const br = board.map(c => c >> 2).sort((x, y) => y - x),
    h0 = h[0] >> 2,
    h1 = h[1] >> 2,
    pp = h0 === h1;
  let t = 0;
  if (cat >= 4) {
    if (cat > bcat) t = 4;
  } else if (cat === 3) {
    t = bcat >= 3 ? 0 : pp || bcat === 0 ? 4 : 3;
  } /* Set = 4, Trips mit einer Karte auf gepaartem Board = 3 */
  else if (cat === 2) {
    if (bcat === 0) t = 4; /* zwei Paare mit beiden Handkarten */
    else if (bcat === 1) {
      const bp = br.find((r, i) => br.indexOf(r) !== i); /* Board-Paar + eigenes Paar wie ein Paar werten */
      const mine = pp ? h0 : [h0, h1].find(r => br.includes(r) && r !== bp);
      t =
        mine === undefined
          ? 0
          : pp
            ? h0 > br[0]
              ? 3
              : h0 > (br.find(r => r !== bp) ?? -1)
                ? 2
                : 1
            : mine === br.filter(r => r !== bp)[0]
              ? 2
              : 1;
    } else t = 0;
  } else if (cat === 1 && bcat === 0) {
    if (pp) t = h0 > br[0] ? 3 : h0 > br[1] ? 2 : 1;
    else {
      const pr = br.includes(h0) ? h0 : h1,
        k = pr === h0 ? h1 : h0;
      t = pr === br[0] ? (k >= 10 ? 3 : 2) : pr === br[1] ? 1 : 1;
    }
  }
  let d = 0;
  if (board.length < 5 && t < 4) {
    const sc = [0, 0, 0, 0];
    for (const c of all) sc[c & 3]++;
    for (let s = 0; s < 4; s++) if (sc[s] === 4 && ((h[0] & 3) === s || (h[1] & 3) === s)) d = 2;
    if (d < 2 && cat < 4) {
      let m = 0,
        bm = 0;
      for (const c of all) m |= 1 << (c >> 2);
      for (const c of board) bm |= 1 << (c >> 2);
      let outs = 0;
      for (let x = 0; x < 13; x++) {
        if (m & (1 << x)) continue;
        if (strHigh(m | (1 << x)) >= 0 && strHigh(bm | (1 << x)) < 0) outs++;
      }
      if (outs >= 2) d = 2;
      else if (outs === 1) d = Math.max(d, 1);
    }
  }
  return {t, d};
}
