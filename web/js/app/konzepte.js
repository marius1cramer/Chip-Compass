/* ---------- Muster in den Fehlern (Version 166) ----------
   Ohne Oberfläche, damit Node-Tests damit rechnen können (tests/node/konzepte.js). Die Spots dazu baut konzept-drill.js.
   Leaks (statistik/daten.js) fragen: In welcher Situation verlierst du? Hier geht es um die Frage dahinter: Welche Abwägung geht schief, in welche
   Richtung, und mit welchen Händen?
   Thema = eine Abwägung zwischen zwei Zügen, Seite 0 = der vorsichtige ist richtig, Seite 1 = der andere. Muster-Kennung „Thema|Seite“.
   Jede Entscheidung zählt als Gelegenheit für die Muster, deren richtige Seite die Lösung vorgibt, und als Fehler nur, wenn du auf der anderen Seite warst. */
const KZ_T = {
    open: {frage: 'Eröffnen oder folden', post: 0, t: ['rfi']},
    vr: {frage: 'Gegen einen Raise mitspielen oder folden', post: 0, t: ['open']},
    vrr: {frage: 'Gegen einen Raise callen oder selbst raisen', post: 0, t: ['open']},
    v3: {frage: 'Gegen 3-Bet und 4-Bet weiterspielen oder folden', post: 0, t: ['3bet', '4bet']},
    v3r: {frage: 'Gegen 3-Bet und 4-Bet callen oder noch einmal raisen', post: 0, t: ['3bet', '4bet']},
    bs: {frage: 'Mit schwacher Hand bluffen oder checken', post: 1},
    bm: {frage: 'Mit mittlerer Hand setzen oder checken', post: 1},
    bg: {frage: 'Mit starker Hand setzen oder checken', post: 1},
    pc: {frage: 'Gegen eine Bet weiterspielen oder folden', post: 1, geg: 1},
    pr: {frage: 'Gegen eine Bet callen oder raisen', post: 1, geg: 1},
    gr: {frage: 'Wie groß setzen', post: 1}
  },
  /* [Name des Fehlers, Regel dazu] */
  KZ_M = {
    'open|0': ['Zu viele Hände eröffnet', 'Je mehr Spieler hinter dir noch kommen, desto öfter hält einer eine bessere Hand. Vorne zählt deshalb jede Karte, am Button reicht viel weniger.'],
    'open|1': ['Spielbare Hände beim Eröffnen weggeworfen', 'Spät am Tisch sitzen nur noch wenige Gegner hinter dir. Der Raise gewinnt oft schon die Blinds, dafür muss deine Hand nicht stark aussehen.'],
    'vr|0': ['Zu weit gegen Raises mitgespielt', 'Wer eröffnet, hat schon ausgewählt. Hände, die oft vom besseren Kicker geschlagen sind, treffen zwar, gewinnen dann aber kleine Pots und verlieren große.'],
    'vr|1': ['Zu oft gegen Raises gefoldet', 'Achte auf den Preis und die Position des Gegners: Gegen eine späte Eröffnung und besonders im Big Blind reicht dir viel weniger Equity zum Weiterspielen.'],
    'vrr|0': ['3-Bet, wo ein Call besser ist', 'Eine 3-Bet vertreibt die schlechteren Hände und behält die besseren im Pot. Hände, die gegen die ganze Range gut spielen, aber eine 4-Bet nicht aushalten, callen lieber.'],
    'vrr|1': ['Nur gecallt, wo ein Raise besser ist', 'Mit starken Händen willst du den Pot früh vergrößern. Einige schwächere Hände raisen mit, weil sie Karten blocken, die der Gegner zum Weiterspielen braucht.'],
    'v3|0': ['Zu weit gegen 3-Bets und 4-Bets weitergespielt', 'Mit jedem Raise wird die Range des Gegners enger. Vergleiche deine Hand mit dieser engen Range und nicht mit einer zufälligen Hand: Ein hübsches Ass ist dort oft vom größeren Ass dominiert.'],
    'v3|1': ['Zu schnell gegen 3-Bets und 4-Bets aufgegeben', 'In den Pot hast du schon eingezahlt, der Preis für den Call ist deshalb besser, als er aussieht. Foldest du zu viel, kann der Gegner mit jeder Hand raisen.'],
    'v3r|0': ['Noch einmal geraist, wo ein Call besser ist', 'Nach deinem Raise bleiben vor allem die Hände übrig, die dich schlagen. Mit einem Call behältst du die Bluffs des Gegners im Pot.'],
    'v3r|1': ['Nur gecallt, wo der nächste Raise besser ist', 'Mit deinen stärksten Händen soll das Geld in die Mitte, solange schlechtere Hände noch mitgehen. Dazu kommen einige Hände, die starke Kombinationen des Gegners blocken.'],
    'bs|0': ['Geblufft, wo Checken besser ist', 'Ein Bluff braucht zwei Dinge: bessere Hände, die folden, und einen Plan für die nächste Karte. Fehlt beides, ist der Check billiger.'],
    'bs|1': ['Bluff ausgelassen', 'Mit wenig Showdown-Wert gewinnt ein Check fast nie. Gute Bluffs sind Hände, die sich noch verbessern können oder starke Hände des Gegners blocken.'],
    'bm|0': ['Mittlere Hand zu oft gesetzt', 'Frag vor der Bet: Welche schlechtere Hand callt, welche bessere foldet? Fällt dir zu beidem wenig ein, ist deine Hand im Check mehr wert.'],
    'bm|1': ['Dünnen Value ausgelassen', 'Callt der Gegner auch mit schlechteren Händen, verschenkt ein Check Geld. Außerdem lässt du ihm eine Karte gratis.'],
    'bg|0': ['Starke Hand gesetzt, wo Checken besser ist', 'Auch die Check-Range braucht starke Hände. Trifft das Board vor allem die Range des Gegners oder blockst du seine Calls, bringt der Check mehr.'],
    'bg|1': ['Starke Hand nicht gesetzt', 'Große Pots entstehen über mehrere Streets. Jede ausgelassene Bet fehlt dir am River gleich mehrfach.'],
    'pc|0': ['Zu weit gegen Bets weitergespielt', 'Rechne den Preis aus und zähle die Bluffs, die der Gegner auf diesem Board haben kann. Eine Hand, die nur Bluffs schlägt, ist nur so gut wie deren Anzahl.'],
    'pc|1': ['Zu schnell gegen Bets gefoldet', 'Gegen kleine Bets musst du viele Hände verteidigen, sonst verdient der Gegner mit jedem Bluff. Kleine Paare und Draws reichen dafür oft.'],
    'pr|0': ['Geraist, wo ein Call besser ist', 'Dein Raise lässt schlechtere Hände folden und bessere weiterspielen. Gerade gute Hände verdienen oft mehr, wenn die Bluffs des Gegners drinbleiben.'],
    'pr|1': ['Raise ausgelassen', 'Manche Hände wollen jetzt einen großen Pot oder lassen sich schlecht schützen. Ein Raise nimmt dem Gegner außerdem die billige nächste Karte.'],
    'gr|0': ['Zu groß gesetzt', 'Große Bets passen zu einer Range aus sehr starken Händen und Bluffs. Setzt du mit vielen mittleren Händen mit, reicht eine kleine Bet für denselben Zweck.'],
    'gr|1': ['Zu klein gesetzt', 'Hast du mehr sehr starke Hände als der Gegner oder viele Draws gegen dich, soll das Weiterspielen für ihn teuer sein.']
  },
  KZ_ALLE = Object.keys(KZ_M),
  kzAndere = id => id.slice(0, -1) + (id.endsWith('0') ? '1' : '0'),
  kzThema = id => id.slice(0, id.indexOf('|'));

/* Stärke der eigenen Hand ab dem Flop: 0 schwach, 1 mittel, 2 stark. eq = Equity gegen die Range des Gegners (ab Version 166 im Verlauf), sonst nur die Art der Hand */
const kzStark = (eq, hs) => (eq != null ? (eq < 0.4 ? 0 : eq < 0.68 ? 1 : 2) : hs >= 2 ? 2 : hs === 1 ? 1 : 0),
  KZ_SB = ['bs', 'bm', 'bg'];
/* richtige Seite einer Entscheidung: g = [Raise/Bet, Call/Check] der Lösung → 'f', 'c' oder 'r' */
const kzKlasse = (r, c) => {
  const f = Math.max(0, 1 - r - c);
  return f > r && f > c ? 'f' : r > c ? 'r' : 'c';
};
const kzZug = a => (a === 'fold' ? 'f' : ST_AGG(a) ? 'r' : 'c');
/* Zu welchen Mustern gehört die Entscheidung? Ergebnis [[Kennung, Fehler 0…1], …] */
function kzOrdnen(x) {
  if (x.hand || x.q == null || !x.gs) return [];
  const schwer = x.q >= 3 ? 1 : x.q === 2 ? 0.4 : 0,
    groesse = /^Zu (groß|klein) gesetzt/.exec(x.kd || '');
  if (x.st && groesse) return schwer ? [[groesse[1] === 'groß' ? 'gr|0' : 'gr|1', schwer]] : [];
  if (!Array.isArray(x.g)) return [];
  const soll = kzKlasse(x.g[0], x.g[1]),
    ich = kzZug(x.a);
  let w, r;
  if (x.st) {
    if (!x.fb) {
      if (soll === ich && schwer) return []; /* richtige Richtung, andere Größe ohne Namen */
      return [[KZ_SB[kzStark(x.eq, x.hs)] + (soll === 'r' ? '|1' : '|0'), soll === ich ? 0 : schwer]];
    }
    [w, r] = ['pc', 'pr'];
  } else if (x.t === 'rfi') {
    [w, r] = ['open', ''];
  } else if (x.t === 'open') [w, r] = ['vr', 'vrr'];
  else if (x.t === '3bet' || x.t === '4bet') [w, r] = ['v3', 'v3r'];
  else return [];
  if (soll === 'f') return [[w + '|0', ich === 'f' ? 0 : schwer]];
  if (ich === 'f') return [[w + '|1', schwer]];
  if (soll !== ich) return r ? [[w + '|1', 0], [r + (soll === 'r' ? '|1' : '|0'), schwer]] : [[w + '|1', 0]];
  if (schwer) return [];
  return r ? [[w + '|1', 0], [r + (soll === 'r' ? '|1' : '|0'), 0]] : [[w + '|1', 0]];
}

/* ---------- Ähnlichkeit ---------- */
const KZ_R = '23456789TJQKA';
/* zwei Starthände: 1 = gleich, nahe 0 = haben nichts miteinander zu tun. A4s und A9s sind sich ähnlich, 77 und A9s nicht */
function kzHandNah(a, b) {
  if (!a || !b) return 0.3;
  if (a === b) return 1;
  const [a1, a2, b1, b2] = [a[0], a[1], b[0], b[1]].map(c => KZ_R.indexOf(c)),
    pa = a1 === a2,
    pb = b1 === b2;
  if (pa !== pb) return 0.05;
  if (pa) return Math.exp(-0.3 * Math.abs(a1 - b1));
  return Math.exp(-(0.3 * Math.abs(a1 - b1) + 0.2 * Math.abs(a2 - b2) + (a[2] === b[2] ? 0 : 0.8)));
}
/* Sitz: 0 = vorne … 1 = Button, die Blinds für sich */
function kzSitz(p, n) {
  if (p === 'SB') return -1;
  if (p === 'BB') return -2;
  const T = [TABLES[n], TABLES[9]].find(t => t && t.includes(p));
  return T ? T.indexOf(p) / Math.max(1, T.length - 3) : null;
}
function kzSitzNah(p, n, q, m) {
  const a = kzSitz(p, n),
    b = kzSitz(q, m);
  if (a == null || b == null) return 0.6;
  if (a < 0 || b < 0) return a === b ? 1 : 0.4;
  return Math.exp(-1.2 * Math.abs(a - b));
}
/* zwei Situationen ohne die Karten; k und e haben die Felder einer Entscheidung aus stAusLog */
function kzLageNah(k, e) {
  let s = kzSitzNah(k.p, k.n, e.p, e.n);
  if (k.e && e.e) s *= Math.exp(-0.6 * Math.abs(Math.log(k.e / e.e)));
  if (!k.st !== !e.st) return s * 0.1;
  if (!k.st) return s * (k.t === e.t ? 1 : 0.5) * (k.v && e.v ? 0.5 + 0.5 * kzSitzNah(k.v, k.n, e.v, e.n) : 1);
  s *= (k.st === e.st ? 1 : 0.5) * (k.pt === e.pt ? 1 : 0.6) * (k.ip === e.ip ? 1 : 0.7);
  if (k.tx && e.tx) for (let i = 0; i < 3; i++) if (k.tx[i] !== e.tx[i]) s *= 0.85;
  return s * (k.hs === e.hs ? 1 : 0.6);
}
/* wie gut passt der Spot k zu den Fehlern E? 0…1; ab dem Flop zählen Board und getroffene Hand mehr als die Starthand */
function kzNah(k, E) {
  let z = 0,
    s = 0,
    best = null,
    bw = 0;
  for (const e of E) {
    const h = kzHandNah(k.h, e.x.h),
      y = kzLageNah(k, e.x) * (k.st ? 0.5 + 0.5 * h : h);
    z += e.w * y;
    s += e.w;
    if (y * e.w > bw) {
      bw = y * e.w;
      best = e;
    }
  }
  return {nah: s ? z / s : 0, wie: best};
}

/* ---------- Profil ---------- */
const KZ_VG = 0.94, /* jede neuere Gelegenheit im selben Muster lässt ältere verblassen: wirksam sind etwa die letzten 16 */
  KZ_V = 4; /* Gewicht der Vorannahme in Entscheidungen */
/* rows = Entscheidungen einer Bewertung (Chip-EV oder ICM, nie gemischt), alt nach neu */
function kzProfil(rows) {
  const K = {};
  for (const id of KZ_ALLE) K[id] = {id, n: 0, nf: 0, summe: 0, ohne: 0, g: 0, f: 0, E: []};
  let n = 0,
    nf = 0;
  const L = [];
  for (let i = rows.length - 1; i >= 0; i--) {
    const x = rows[i];
    for (const [id, f] of kzOrdnen(x)) {
      const k = K[id],
        a = Math.pow(KZ_VG, k.n);
      k.n++;
      k.g += a;
      k.f += a * f;
      n++;
      nf += f;
      if (f < 1) continue;
      const v = stVerlust(x);
      k.nf++;
      if (v != null) k.summe += v;
      else k.ohne++;
      if (x.l != null) L.push(x.l);
      /* gedämpft: ein teurer Fehler im 4-Bet-Pot soll nicht alles andere verdrängen */
      k.E.push({x, w: Math.max(a, 0.15) * Math.sqrt(Math.max(0.2, x.l == null ? 0.7 : x.l))});
    }
  }
  const quote = Math.min(0.4, Math.max(0.1, n ? nf / n : 0.15)),
    mitte = L.length ? L.reduce((a, b) => a + b, 0) / L.length : 1;
  for (const id of KZ_ALLE) {
    const k = K[id],
      l = k.E.map(e => e.x.l).filter(y => y != null);
    k.a = k.f + quote * KZ_V;
    k.b = Math.max(0.1, k.g - k.f) + (1 - quote) * KZ_V;
    k.p = k.a / (k.a + k.b);
    k.schwere = Math.sqrt((l.reduce((a, b) => a + b, 0) + 2 * mitte) / (l.length + 2) / mitte);
    k.rang = k.p * k.schwere;
  }
  return {K, n: rows.filter(x => x.q != null && x.gs).length, nf: KZ_ALLE.reduce((s, id) => s + K[id].nf, 0)};
}
/* Muster mit Fehlern, das wichtigste zuerst */
const kzListe = P =>
  Object.values(P.K)
    .filter(k => k.nf)
    .sort((a, b) => b.rang - a.rang);
/* Mit welchen Karten? Handgruppen der Fehler, häufigste zuerst: [{name, n, h: [Hände]}] */
function kzKarten(E) {
  const m = {};
  for (const {x} of E) {
    if (!x.h) continue;
    const g = ST_HG.find(y => y[0] === stHG(x.h)),
      o = (m[g ? g[1] : 'Andere suited Hände'] = m[g ? g[1] : 'Andere suited Hände'] || {n: 0, h: {}});
    o.n++;
    o.h[x.h] = (o.h[x.h] || 0) + 1;
  }
  return Object.entries(m)
    .map(([name, o]) => ({name, n: o.n, h: Object.entries(o.h).sort((a, b) => b[1] - a[1]).map(y => y[0])}))
    .sort((a, b) => b.n - a.n);
}
/* Was kommt als Nächstes dran? darf(id) = lässt sich dieses Muster gerade bauen; letzte = zuletzt gespielte Themen.
   Ergebnis {id, art, von, keim}: id = richtige Seite des neuen Spots, von = Muster, aus dem er entstand, keim = Fehler als Vorlage (oder null)
     art 'fehler'  dieselbe Abwägung wie bei deinen Fehlern
         'gegen'   Gegenprobe: ähnliche Lage, aber der andere Zug ist richtig. Ohne sie lernt man nur „immer folden“
         'neu'     Thema mit wenig Daten, um es einzuschätzen */
function kzZiel(P, darf, letzte = [], zufall = Math.random) {
  const alle = KZ_ALLE.filter(darf);
  if (!alle.length) return null;
  const normal = () => Math.sqrt(-2 * Math.log(1 - zufall())) * Math.cos(2 * Math.PI * zufall()),
    zieh = k => Math.max(0.01, k.p + normal() * Math.sqrt((k.p * (1 - k.p)) / (k.a + k.b + 1))) * k.schwere,
    zweimal = letzte.length > 1 && letzte[letzte.length - 1] === letzte[letzte.length - 2] ? letzte[letzte.length - 1] : '',
    frei = l => {
      const o = l.filter(id => kzThema(id) !== zweimal);
      return o.length ? o : l;
    },
    mit = frei(alle.filter(id => P.K[id].E.length));
  if (!mit.length || zufall() < 0.1) {
    const l = frei(alle),
      m = Math.min(...l.map(id => P.K[id].n)),
      c = l.filter(id => P.K[id].n <= m + 1);
    const id = c[(zufall() * c.length) | 0];
    return {id, art: 'neu', von: id, keim: null};
  }
  let von = mit[0],
    b = -1;
  for (const id of mit) {
    const y = zieh(P.K[id]);
    if (y > b) {
      b = y;
      von = id;
    }
  }
  const E = P.K[von].E;
  let y = zufall() * E.reduce((s, e) => s + e.w, 0),
    keim = E[E.length - 1];
  for (const e of E) {
    y -= e.w;
    if (y <= 0) {
      keim = e;
      break;
    }
  }
  const gegen = darf(kzAndere(von)) && zufall() < 0.3;
  return {id: gegen ? kzAndere(von) : von, art: gegen ? 'gegen' : 'fehler', von, keim: keim.x};
}
