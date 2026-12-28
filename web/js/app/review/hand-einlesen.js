/* ================= Review: eigene Turnier-Hände aus GGPoker-Hand-Historien =================
   Import (.txt, mehrere Dateien), Nachspielen am Tisch, Bewertung jeder Entscheidung:
   preflop mit den Charts (ohne Antes, Chip-EV), ab dem Flop heads-up mit dem Solver (Ranges aus der Preflop-Linie,
   über die Aktionen der Hand eingeengt). Multiway-Pots nach dem Flop und Limp-Pots werden nur gezeigt. */
const RVKEY = 'pokertrainer-review';
let RV = (() => {
  try {
    const x = JSON.parse((window.ptArchiv && window.ptArchiv[RVKEY]) || localStorage.getItem(RVKEY));
    if (x && x.t && x.res) return x;
  } catch (e) {}
  return {t: {}, res: {}};
})();
const rvSave = () => {
  try {
    localStorage.setItem(RVKEY, JSON.stringify(RV));
    return true;
  } catch (e) {
    return false;
  }
};
const RVS = {tid: null, hid: null, step: 0, filter: 'play', run: false, stop: false, sim: null};
const rvNum = s => +String(s).replace(/[$,]/g, '');
const ggCard = s => {
  const r = '23456789TJQKA'.indexOf(s[0]),
    u = 'shdc'.indexOf(s[1]);
  return r < 0 || u < 0 ? -1 : r * 4 + u;
};
/* N und Positionen kurz auf die Tischgröße der Hand umstellen (Charts, Tisch-Darstellung) */
function withN(n, f) {
  const o = N;
  if (o === n) return f();
  setPlayers(n);
  try {
    return f();
  } finally {
    setPlayers(o);
  }
}

function parseGG(text) {
  const out = [];
  for (const b of String(text).split(/\r?\n(?=Poker Hand #)/)) {
    const L = b
      .split(/\r?\n/)
      .map(x => x.trim())
      .filter(Boolean);
    const m =
      L[0] &&
      L[0].match(
        /^Poker Hand #(\S+): Tournament #(\d+), (.*?) Hold'em No Limit - Level(\d+)\(([\d,.]+)\/([\d,.]+)(?:\(([\d,.]+)\))?\) - (.+)$/
      );
    /* Cash Game (Version 147): „Poker Hand #RC123: Hold'em No Limit ($0.05/$0.10) - 2026/12/01 10:00:00“ */
    const g = !m && L[0] && L[0].match(/^Poker Hand #(\S+): Hold'em No Limit\s*\(\$?([\d,.]+)\/\$?([\d,.]+)\) - (.+)$/);
    if (!m && !g) continue;
    const kopf = g
      ? {id: g[1], tid: `cash-${g[2]}-${g[3]}`, tn: `Cash Game ${g[2]}/${g[3]}`, lv: 0, sb: rvNum(g[2]), bb: rvNum(g[3]), an: 0, ts: g[4], cash: 1}
      : {id: m[1], tid: m[2], tn: m[3].trim(), lv: +m[4], sb: rvNum(m[5]), bb: rvNum(m[6]), an: m[7] ? rvNum(m[7]) : 0, ts: m[8]};
    const H = {
      ...kopf,
      btn: 0,
      pl: [],
      hero: -1,
      hc: null,
      a: [],
      bd: [],
      sh: {},
      won: {}
    };
    const idx = n => H.pl.findIndex(p => p.n === n);
    let st = -1,
      phase = 0;
    for (let i = 1; i < L.length; i++) {
      const s = L[i];
      let x;
      if ((x = s.match(/Seat #(\d+) is the button/))) {
        H.btn = +x[1];
        continue;
      }
      if (s.startsWith('*** SUMMARY')) {
        phase = 2;
        continue;
      }
      if (phase === 2) continue;
      if (phase === 0 && (x = s.match(/^Seat (\d+): (.+) \(\$?([\d,.]+) in chips\)/))) {
        H.pl.push({s: +x[1], n: x[2], c: rvNum(x[3])});
        continue;
      }
      if ((x = s.match(/^(.+): posts the ante \$?([\d,.]+)/))) {
        H.a.push([-1, idx(x[1]), 'ante', rvNum(x[2])]);
        continue;
      }
      if ((x = s.match(/^(.+): posts small blind \$?([\d,.]+)/))) {
        H.a.push([-1, idx(x[1]), 'sb', rvNum(x[2])]);
        continue;
      }
      if ((x = s.match(/^(.+): posts big blind \$?([\d,.]+)/))) {
        H.a.push([-1, idx(x[1]), 'bb', rvNum(x[2])]);
        continue;
      }
      if (s.startsWith('*** HOLE CARDS')) {
        st = 0;
        phase = 1;
        continue;
      }
      if ((x = s.match(/^Dealt to (.+?) \[(\w\w) (\w\w)\]/))) {
        H.hero = idx(x[1]);
        H.hc = [ggCard(x[2]), ggCard(x[3])];
        continue;
      }
      if ((x = s.match(/^\*\*\* (FLOP|TURN|RIVER) \*\*\* (.*)$/))) {
        st = {FLOP: 1, TURN: 2, RIVER: 3}[x[1]];
        H.bd = [...x[2].matchAll(/\[([^\]]+)\]/g)].flatMap(g => g[1].split(' ')).map(ggCard);
        H.a.push([st, -1, 'st', 0]);
        continue;
      }
      if ((x = s.match(/^Uncalled bet \(\$?([\d,.]+)\) returned to (.+)$/))) {
        H.a.push([st, idx(x[2]), 'ret', rvNum(x[1])]);
        continue;
      }
      if ((x = s.match(/^(.+?): shows \[([^\]]+)\]/))) {
        const p = idx(x[1]),
          cs = x[2].split(' ').map(ggCard);
        if (p >= 0 && cs.length === 2 && !H.sh[p]) H.sh[p] = cs;
        continue;
      }
      if ((x = s.match(/^(.+) collected \$?([\d,.]+) from pot/))) {
        const p = idx(x[1]);
        if (p >= 0) H.won[p] = (H.won[p] || 0) + rvNum(x[2]);
        continue;
      }
      if (
        (x = s.match(
          /^(.+?): (folds|checks|calls \$?([\d,.]+)|bets \$?([\d,.]+)|raises \$?([\d,.]+) to \$?([\d,.]+))( and is all-in)?$/
        ))
      ) {
        const p = idx(x[1]);
        if (p < 0 || st < 0) continue;
        const ai = x[7] ? 1 : 0;
        if (x[2] === 'folds') H.a.push([st, p, 'f', 0]);
        else if (x[2] === 'checks') H.a.push([st, p, 'x', 0]);
        else if (x[3]) H.a.push([st, p, 'c', rvNum(x[3]), ai]);
        else if (x[4]) H.a.push([st, p, 'b', rvNum(x[4]), ai]);
        else H.a.push([st, p, 'r', rvNum(x[6]), ai]);
      }
    }
    if (H.hero < 0 || !H.hc || H.hc.some(c => c < 0) || H.pl.length < 2 || !(H.bb > 0)) continue;
    out.push(H);
  }
  return out;
}

/* Positionen: SB und BB aus den Blinds, davor im Uhrzeigersinn bis zum Button. Weniger als 6 Spieler: wie 6-max, die frühen Plätze bleiben leer. */
function rvPos(H) {
  const n = H.pl.length,
    Nr = Math.min(9, Math.max(6, n));
  const order = H.pl.map((p, i) => ({i, s: p.s})).sort((a, b) => a.s - b.s);
  let k0 = order.findIndex(x => x.s > H.btn);
  if (k0 < 0) k0 = 0;
  const ord = [...order.slice(k0), ...order.slice(0, k0)].map(
    x => x.i
  ); /* nach dem Button im Uhrzeigersinn, Button zuletzt */
  const bbp = (H.a.find(a => a[2] === 'bb') || [])[1],
    sbp = (H.a.find(a => a[2] === 'sb') || [])[1];
  const pos = new Array(n).fill(-1);
  if (n === 2) {
    const btn = H.pl.findIndex(p => p.s === H.btn);
    pos[btn] = Nr - 2;
    pos[1 - btn] = Nr - 1;
    return {N: Nr, pos, hu: true};
  }
  let bi = ord.indexOf(bbp);
  if (bi < 0) bi = Math.min(1, ord.length - 1);
  if (sbp != null && sbp !== bbp) pos[sbp] = Nr - 2;
  pos[ord[bi]] = Nr - 1;
  const rest = ord.slice(bi + 1).filter(i => pos[i] < 0),
    m = rest.length;
  rest.forEach((i, j) => {
    pos[i] = Nr - 2 - m + j;
  });
  ord.forEach(i => {
    if (pos[i] < 0) pos[i] = Nr - 2;
  }); /* Sonderfall: toter Small Blind */
  return {N: Nr, pos};
}
