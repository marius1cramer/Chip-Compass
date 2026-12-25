/* ---------- Bet- und Raise-Größen ab dem Flop (für dich, den Gegner und den Review) ---------- */
/* Bet-Größen für dich: am Flop 10 % Pot (mindestens 1 bb) statt ½ Pot, Turn und River wie bisher */
function betSizes(st) {
  return st === 0
    ? [
        [0.1, '10 % Pot'],
        [0.33, '⅓ Pot'],
        [0.75, '¾ Pot'],
        [1.25, '1¼ Pot'],
        [2.5, '2½ Pot']
      ]
    : [
        [0.33, '⅓ Pot'],
        [0.5, '½ Pot'],
        [0.75, '¾ Pot'],
        [1.25, '1¼ Pot'],
        [2.5, '2½ Pot']
      ];
}
/* halbe bb, mindestens lo */
const roundBet = (x, lo) => Math.max(lo, Math.round(x * 2) / 2);
/* Bets ohne vorherigen Einsatz: aufsteigend, höchstens der Stack; dazu All-in bis zum Vierfachen des Pots.
   minBet: kleinste Bet in bb (Review: 0,5, weil dort echte Einsätze vorkommen; die 10-%-Bet ist immer mindestens 1 bb) */
function betSteps(st, pot, stack, minBet = 1) {
  const out = [];
  let last = 0;
  for (const [f, label] of betSizes(st)) {
    const amt = Math.min(stack, roundBet(pot * f, f === 0.1 ? 1 : minBet));
    if (amt > last) out.push({amt: (last = amt), label, min: f === 0.1 && pot * 0.1 < 1});
  }
  if (stack > last && stack <= pot * 4) out.push({amt: stack, label: ''});
  return out;
}
/* Raises gegen eine Bet (from = ihr Gesamtbetrag): 2,5×, 4× und All-in bis zum Dreifachen von Pot + Call.
   Nach zwei Raises auf dieser Street (Bet, Raise, Re-Raise) nur noch All-in, wie im Solver-Baum. cap = dein All-in-Betrag */
function raiseSteps(from, cap, potCall, raises, minBet = 1) {
  if (raises >= 2) return cap > from ? [cap] : [];
  const tos = [Math.min(roundBet(from * 2.5, minBet), cap), Math.min(roundBet(from * 4, minBet), cap)];
  if (cap <= potCall * 3) tos.push(cap);
  let last = from;
  return tos.filter(to => to > last && ((last = to), true));
}
const betOption = (amt, stack, sub) => ({
  k: 'raise',
  a: 'bet',
  amt,
  label: amt >= stack ? 'All-in' : 'Bet ' + fmt(amt),
  sub: amt >= stack ? fmt(amt) + ' bb' : sub
});
const raiseOption = (to, cap) => ({
  k: 'raise',
  a: 'raise',
  to,
  label: to >= cap ? 'All-in' : 'Raise',
  sub: 'auf ' + fmt(to) + ' bb'
});
