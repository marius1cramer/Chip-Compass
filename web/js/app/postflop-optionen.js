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
   Ab zwei Raises auf dieser Street (Bet, Raise, Re-Raise): 2,5×, Pot (nach dem Call) und immer All-in, die normalen Größen nur bis zum halben Stack,
   darüber sind sie praktisch das All-in (Version 163, vorher nur All-in). cap = dein All-in-Betrag */
function raiseSteps(from, cap, potCall, raises, minBet = 1) {
  if (raises >= 2) {
    if (cap <= from) return [];
    const [a, b] = [roundBet(from * 2.5, minBet), roundBet(from + potCall, minBet)];
    return [...(b >= a * 1.25 || a >= b * 1.25 ? [a, b].sort((x, y) => x - y) : [a]).filter(to => to <= cap * 0.5), cap];
  }
  const tos = [Math.min(roundBet(from * 2.5, minBet), cap), Math.min(roundBet(from * 4, minBet), cap)];
  if (cap <= potCall * 3) tos.push(cap);
  let last = from;
  return tos.filter(to => to > last && ((last = to), true));
}
/* Auswahl gegen eine Bet (Version 155): zu den beiden Größen aus raiseSteps ein Raise in Höhe des Pots und des 1¾-fachen Pots (nach dem Call),
   wenn sie sich deutlich von den anderen unterscheiden und nicht fast All-in sind, und immer All-in. extra: neu seit 155 (siehe spotLangweilig).
   RAISEMENU erhöhen, wenn sich die Auswahl ändert: dann werden die vorausgerechneten Spots neu geholt */
const RAISEMENU = 2;
function raiseMenu(from, cap, potCall, raises, st) {
  const out = raiseSteps(from, cap, potCall, raises).map(to => ({to}));
  if (raises >= 2 || !out.length) return out;
  /* Handy am Flop: nur der größte, sonst wird die Rechnung dort zu ungenau */
  for (const f of window.PTAndroid && st === 0 ? [1.75] : [1, 1.75]) {
    const to = roundBet(from + f * potCall, 1);
    if (to <= cap * 0.7 && out.every(x => Math.max(x.to, to) >= Math.min(x.to, to) * 1.25)) out.push({to, extra: true});
  }
  if (!out.some(x => x.to >= cap)) out.push({to: cap, extra: true});
  return out.sort((x, y) => x.to - y.to);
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
