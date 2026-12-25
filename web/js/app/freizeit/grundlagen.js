/* ================= Freizeit-Tisch: lockere Gegner, viele Limps, Multiway-Pots =================
   Etwa die Hälfte der Gegner sind Freizeitspieler (limpen sehr oft, callen viel, setzen selten),
   die anderen spielen solide. Bewertet wird per Simulation: Jede deiner Optionen wird gegen die
   wahrscheinlichen Hände der Gegner (aus ihrem Verhalten geschätzt) bis zum Ende durchgespielt. */
const FZ = {id: 0, stats: null};
const fzSleep = ms => {
  const id = FZ.id;
  return new Promise(r =>
    setTimeout(
      () => {
        if (id === FZ.id) r();
      },
      window.__fast ? 0 : ms
    )
  );
};
const fzR = x => Math.max(0.5, Math.round(x * 2) / 2);
const FZT = {fish: 'Limper', reg: 'Solide'};

/* Preflop-Stärke für Multiway: Equity gegen eine zufällige Hand plus Spielbarkeit.
   FZRANK[i] = Anteil aller Kombos, die mindestens so gut sind (0 = AA, 1 = schlechteste Hand). */
let FZRANK = null;
function fzRank() {
  if (FZRANK) return FZRANK;
  const e = eqVs(new Float32Array(169).fill(1)),
    sc = [];
  for (let i = 0; i < 169; i++) {
    const f = HF[i];
    sc.push([
      i,
      e[i] +
        (f.su ? 0.035 : 0) +
        (f.pair ? 0.02 : 0) +
        (!f.pair && f.gap <= 1 ? 0.015 : 0) -
        (f.off && f.gap >= 3 ? 0.02 : 0)
    ]);
  }
  sc.sort((a, b) => b[1] - a[1]);
  FZRANK = new Float32Array(169);
  let cum = 0;
  for (const [i] of sc) {
    const a = (i / 13) | 0,
      b = i % 13;
    cum += a === b ? 6 : a < b ? 4 : 12;
    FZRANK[i] = cum / 1326;
  }
  return FZRANK;
}
