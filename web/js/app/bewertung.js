/* ---------- Bewertung ab dem Flop ---------- */
const cardTxt = c => '23456789TJQKA'[c >> 2] + SUIT[c & 3];
/* Toleranz je Street: am Flop rechnet der Solver mit vereinfachtem Baum und unterschätzt Bets, am Turn etwas weniger */
const STREETM = window.ptNative ? [1.2, 1.1, 1] : [2.5, 1.5, 1];
if (window.ptNative) document.documentElement.classList.add('nat');
/* Stufe einer Option laut Solver (0 Bester Zug … 4 Patzer), dieselben Regeln wie in der Bewertung */
/* Gemischte Aktionen: In einer exakten Lösung haben alle Aktionen, die der Solver mit einer Hand spielt, denselben EV.
   EV-Unterschiede zwischen ihnen kommen nur von der begrenzten Rechengenauigkeit. Spielt der Solver deine Aktion selbst
   zu mindestens 15 %, ist sie höchstens ein guter Zug daneben, ab 5 % höchstens eine Ungenauigkeit. */
/* v117: Aktionen, die der Solver mindestens so oft spielt, sind Teil des Gleichgewichts: 0 bb Verlust, Bester Zug */
const MIXF = 0.15;
const mixCap = (q, f) => (f >= 0.15 ? Math.min(q, 1) : f >= 0.05 ? Math.min(q, 2) : q);
/* Unsicherheit der Rechnung als Anteil vom Pot: Ist die Lösung noch weit von GTO entfernt (Abstand über 3 % vom Pot),
   schwanken die EVs; Unterschiede bis zur Hälfte des Überschusses zählen dann nicht als Fehler. */
const uncPot = res => (res && res.expl > 3 ? (res.expl - 3) / 200 : 0);
/* Wie gut ist Option ci? bf: häufigste Aktion, loss: EV-Verlust in bb, q: Stufe (0 Bester Zug … 4 Patzer)
   cb: Hero ist am Flop Preflop-Aggressor in Position. Echte Solver setzen dort sehr oft klein, der vereinfachte Flop-Baum
   im Browser unterschätzt es: solche Bets gelten dann als guter Zug (cbNote). */
function rateOption(res, opts, ci, st, pot, cb) {
  const {freq, ev} = res,
    o = opts[ci],
    m = STREETM[st];
  let bf = 0,
    be = -1e9;
  for (let k = 0; k < opts.length; k++) {
    if (freq[k] > freq[bf]) bf = k;
    if (ev[k] > be) be = ev[k];
  }
  const mixed = freq[ci] >= MIXF,
    loss = mixed ? 0 : Math.max(0, be - ev[ci]),
    lp = Math.max(0, loss / pot - uncPot(res));
  let q0 = 4;
  if (ci === bf || lp <= 0.005) q0 = 0;
  else if (lp <= 0.015 * m || (freq[ci] >= 0.05 && lp <= 0.04 * m)) q0 = 1;
  else if (lp <= 0.05 * m) q0 = 2;
  else if (lp <= 0.15 * m) q0 = 3;
  let q = mixCap(q0, freq[ci]);
  const mixNote = q < q0,
    cbNote = !window.ptNative && cb && st === 0 && o.a === 'bet' && o.amt <= pot * 0.55 && q > 1 && lp <= 0.15;
  if (cbNote) q = 1;
  return {bf, mixed, loss, q, mixNote, cbNote};
}
const solverQ = (...a) => rateOption(...a).q;
const POPPOST = [
  'Die Population check-raist fast nur mit Value, gibt den Turn zu oft auf und blufft große Bets am Turn und River selten.',
  'Die Population gibt den Turn zu oft auf, Check-Raises und Overbets sind meist Value, große River-Bets selten Bluffs.',
  'Große River-Bets und River-Raises der Population sind selten Bluffs.'
];
/* Art des Fehlers: gewählte Aktion o gegen die beste Aktion b */
function errorKind(o, b) {
  if (o.a === b.a) {
    if (o.a === 'bet') return o.amt > b.amt ? 'Zu groß gesetzt' : 'Zu klein gesetzt';
    return o.to > b.to ? 'Zu groß geraist' : 'Zu klein geraist';
  }
  switch (o.a) {
    case 'fold':
      return 'Zu tight gefoldet';
    case 'call':
      return b.a === 'fold' ? 'Zu loose gecallt' : 'Call statt Raise';
    case 'raise':
      return b.a === 'fold' ? 'Raise statt Fold' : 'Raise statt Call';
    case 'check':
      return 'Bet verpasst';
    default:
      return 'Bet statt Check';
  }
}
function solverGrade(res, opts, o, eq, st, pot, hero, cb) {
  const ci = opts.indexOf(o),
    {freq, ev} = res,
    {bf, mixed, loss, q, mixNote, cbNote} = rateOption(res, opts, ci, st, pot, cb),
    b = opts[bf],
    unc = uncPot(res),
    g = q <= 1 ? 'best' : q === 2 ? 'ok' : 'bad';
  const kind = ci === bf ? 'Beste Aktion' : mixed ? 'Gemischte Aktion' : errorKind(o, b);
  const lab = x => (x.a === 'raise' ? (x.label === 'All-in' ? 'All-in' : 'Raise ' + fmt(x.to)) : x.label);
  let h = `<p>${res.pop ? 'Lösung gegen die Population (Exploit)' : res.icm ? 'Solver-Lösung mit ICM' : 'Solver-Lösung'} für ${hero
    .slice()
    .sort((x, y) => y - x)
    .map(cardTxt)
    .join('')} am ${['Flop', 'Turn', 'River'][st]}:</p>`;
  opts.forEach((x, k) => {
    h += `<div class="sr${k === ci ? ' me' : ''}"><b>${lab(x)}</b><span class="bar"><i style="width:${freq[k] * 100}%"></i></span><span>${pct(freq[k])}, EV ${signed(Math.round(ev[k] * 10) / 10).replace('+', '')}</span></div>`;
  });
  {
    const f2 = sign2,
      bi = opts.findIndex(x => x.a === 'fold'),
      ck = opts.findIndex(x => x.a === 'check'),
      b0 = bi >= 0 ? bi : ck;
    h += `<p class="lbl" style="margin-top:6px"><b>EV-Verlust: ${dec2(Math.max(0, loss))} bb${loss > 0.005 ? ` (${fmt(Math.round((loss / pot) * 1000) / 10)} % des Pots)` : ''}</b>${loss > 0.005 ? ' gegenüber der besten Aktion' : mixed && ci !== bf ? ' (gemischte Aktion)' : ''}</p>`;
    if (b0 >= 0)
      h += `<p class="lbl">EV gegenüber ${bi >= 0 ? 'Fold' : 'Check'}: ${opts.map((x, k) => `${lab(x)} ${f2(ev[k] - ev[b0])} bb`).join(' · ')}</p>`;
  }
  if (res.icm && res.icm.req != null)
    h += `<p><b>ICM-Druck:</b> Für den Call brauchst du ${pct(res.icm.req)} Equity, in Chips wären es ${pct(res.icm.chip)}${st < 2 ? ' (ohne weitere Einsätze)' : ''}.</p>`;
  if (res.pop && res.freqG) {
    const g2 = x => (x < 0 ? '−' : '+') + Math.abs(x).toFixed(1).replace('.', ',');
    h += `<p class="lbl" style="margin-top:6px"><b>Exploit gegen die Population.</b> ${POPPOST[st]}${res.gain ? ` Gewinn gegenüber GTO-Gegnern: ${opts.map((x, k) => `${lab(x)} ${g2(res.gain[k])} bb`).join(' · ')}.` : ''} GTO zum Vergleich: ${opts.map((x, k) => `${lab(x)} ${pct(res.freqG[k])}`).join(' · ')}. Aktionen, die GTO zu mindestens 5 % spielt, gelten dabei als gleich gut; bewertet wird, wie viel die Population daran ändert.</p>`;
  }
  if (mixed && ci !== bf)
    h += `<p>Gemischte Aktion: Der Solver spielt ${lab(o)} mit dieser Hand selbst zu ${pct(freq[ci])}. Im Gleichgewicht haben alle gemischt gespielten Aktionen denselben EV, deshalb zählt sie mit 0,00 bb Verlust. Die kleinen EV-Unterschiede in der Tabelle kommen von der noch nicht ganz genauen Rechnung.</p>`;
  else if (mixNote)
    h += `<p>Milder gewertet: Der Solver spielt ${lab(o)} mit dieser Hand selbst zu ${pct(freq[ci])}, das ist knapp unter der Grenze für eine gemischte Aktion (${pct(MIXF)}).</p>`;
  if (cbNote)
    h += `<p>Als guter Zug gewertet: Kleine C-Bets in Position spielen echte Solver sehr häufig, der vereinfachte Flop-Solver hier unterschätzt sie.</p>`;
  if (res.expl != null)
    h += `<p class="lbl" style="margin-top:6px">Abstand zu GTO etwa ${fmt(Math.round(res.expl * 10) / 10)} % vom Pot.${
      unc > 0
        ? ` Die Rechnung ist noch ungenau: EV-Unterschiede bis etwa ${
            unc * pot < 0.1
              ? Math.max(0.01, unc * pot)
                  .toFixed(2)
                  .replace('.', ',')
              : fmt(Math.round(unc * pot * 10) / 10)
          } bb sind nicht aussagekräftig und zählen nicht als Fehler.`
        : ''
    }</p>`;
  return {g, q, loss, t: kind, tt: ci === bf || q <= 1 ? QN[q] : QN[q] + ': ' + kind, html: h};
}

/* Faustregel nach Equity, wenn es keine Solver-Lösung gibt */
function gradePost(a, eq, toCall, pot, st, heroIP, frac, heroAgg, icmReq) {
  const E = pct(eq);
  let g,
    t,
    x = '';
  if (toCall > 0) {
    const req = icmReq != null ? icmReq : toCall / (pot + toCall);
    const base = `Deine Equity gegen seine Range liegt bei etwa ${E}. Für einen Call brauchst du ${pct(req)}.`;
    if (a === 'fold') {
      if (eq > req + 0.05) {
        g = 'bad';
        t = 'Zu tight gefoldet';
      } else if (eq > req - 0.03) {
        g = 'ok';
        t = 'Knappe Entscheidung';
      } else {
        g = 'best';
        t = 'Guter Fold';
      }
    } else if (a === 'call') {
      if (eq >= req) {
        g = 'best';
        t = 'Guter Call';
        if (eq > 0.8 && st < 2) x = ' Mit so viel Equity ist auch ein Raise für Value stark.';
      } else if (eq >= req - 0.06) {
        g = 'ok';
        t = 'Knapper Call';
        x = st < 2 ? ' Mit einem Draw können dich Implied Odds retten.' : ' Am River gibt es keine Implied Odds mehr.';
      } else {
        g = 'bad';
        t = 'Zu loose gecallt';
      }
    } else {
      if (eq >= 0.7) {
        g = 'best';
        t = 'Raise für Value';
      } else if (eq < 0.38) {
        g = 'ok';
        t = 'Bluff-Raise';
        x = ' Das lohnt sich nur, wenn er oft genug foldet.';
      } else {
        g = eq < req ? 'bad' : 'ok';
        t = 'Fragwürdiger Raise';
        x = ' Mittelstarke Hände spielst du besser als Call: Bessere Hände zahlen, schlechtere folden.';
      }
    }
    return {g, t, d: base + x};
  }
  const base = `Deine Equity gegen seine Range liegt bei etwa ${E}.`;
  if (a === 'check') {
    if (eq >= 0.75) {
      if (st === 2 && heroIP) {
        g = 'bad';
        t = 'Value verschenkt';
        x = ' Am River in Position solltest du so eine Hand setzen.';
      } else {
        g = 'ok';
        t = 'Sehr passiv';
        x = ' Mit so einer starken Hand solltest du meistens setzen.';
      }
    } else if (eq >= 0.6) {
      g = 'ok';
      t = 'Check ist möglich';
      x = ' Eine Bet für Value wäre meistens besser.';
    } else {
      g = 'best';
      t = 'Guter Check';
    }
  } else {
    if (eq >= 0.8 || (eq >= 0.62 && frac <= 0.8)) {
      g = 'best';
      t = 'Bet für Value';
    } else if (eq >= 0.62) {
      g = 'ok';
      t = 'Zu groß für diese Hand';
      x = ' Bei so einer großen Bet callen fast nur bessere Hände. Kleiner setzen holt mehr Value.';
    } else if (eq < 0.45 && frac > 2) {
      g = 'bad';
      t = 'Viel zu großer Bluff';
      x = ' Du riskierst ein Vielfaches des Pots, um ihn zu gewinnen.';
    } else if (heroAgg && st === 0 && frac < 0.5) {
      g = 'best';
      t = 'Continuation-Bet';
      x = ' Als Preflop-Aggressor kannst du am Flop klein und oft setzen.';
    } else if (eq >= 0.45) {
      if (frac > 0.5) {
        g = 'ok';
        t = 'Zu groß für diese Hand';
        x = ' Mit mittlerer Stärke passt eine kleine Bet oder ein Check besser.';
      } else {
        g = 'ok';
        t = 'Dünne Value-Bet';
        x = ' Geht in Ordnung, ein Check ist genauso gut.';
      }
    } else {
      g = 'ok';
      t = st === 2 ? 'Bluff am River' : 'Bluff oder Semibluff';
      x =
        st === 2
          ? ' Das lohnt sich nur, wenn er oft genug foldet.'
          : ' Sinnvoll mit Draws oder Blockern, aber nicht mit jeder schwachen Hand.';
    }
  }
  return {g, t, d: base + x};
}
