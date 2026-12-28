/* nur für die Werkzeuge */
/* Werte einer Entscheidung für alle Hände, in bb gemessen am ICM-Wert eines Big Blinds deines Stacks */
function icmEV(tr, str, key, only) {
  let r = null;
  icmPass(
    tr,
    k => str[k].s,
    (k, acts, u, den) => {
      if (k === key)
        r = {acts, u: u.map(v => (den ? v.map((y, i) => (den[i] > 1e-12 ? y / den[i] : 0)) : Float64Array.from(v)))};
    },
    only
  );
  return r;
}
