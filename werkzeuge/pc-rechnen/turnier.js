/* „Turnier rechnen.bat“: rechnet alle Preflop-Spots für ein eigenes Turnier aus turnier.txt (Preise, Starter, Durchschnitt, eigene Tische).
   Ergebnis: mein-turnier.json, in der App unter „Eigenes Turnier“ mit „Ergebnis laden“ einlesen.
   Aufruf: node turnier.js                          alles, Ziel und turnier.txt im Ordner ICM_ZIEL
           node turnier.js <auftrag.json> <Nr.>     eine Situation (so ruft es sich selbst auf) */
const fs = require('fs'),
  path = require('path'),
  crypto = require('crypto'),
  E = require('../icm/laden.js');
const ROOT = path.join(__dirname, '..', '..'),
  DURCHGAENGE = 5000;

function lesen(text) {
  const T = {nm: 'Mein Turnier', p: null, ent: 200, avg: 15, umf: 1, viele: 0},
    tische = [];
  for (const roh of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const z = roh.trim(),
      m = z.match(/^([^:#]+):\s*(.*)$/);
    if (!z || z[0] === '#') continue;
    if (!m) throw `Diese Zeile verstehe ich nicht: ${z}`;
    const k = m[1].trim().toLowerCase(),
      v = m[2].trim(),
      zahl = (von, bis) => {
        const x = +v.replace(',', '.');
        if (!(x >= von && x <= bis)) throw `${m[1]}: Zahl zwischen ${von} und ${bis} erwartet, da steht „${v}“.`;
        return x;
      };
    if (k === 'name') T.nm = v.slice(0, 40) || T.nm;
    else if (k === 'preise') {
      const r = E.turPreise(v);
      if (r.fehler) throw 'Preise: ' + r.fehler;
      T.p = r.p;
    } else if (k === 'starter') T.ent = Math.round(zahl(2, 10000));
    else if (k === 'durchschnitt') T.avg = zahl(5, 200);
    else if (k === 'umfang') T.viele = /^n/i.test(v) ? 0 : /^a/i.test(v) ? 78 : zahl(1, 400);
    else if (k === 'tisch') {
      const t = v.match(/^(\d+)[^:]*:\s*([\d\s.,]+)$/),
        st = t && t[2].trim().split(/[\s,]+/).map(Number);
      if (!st || st.length < 2 || st.length > 9 || st.some(x => !(x >= 1)) || +t[1] < st.length)
        throw `Tisch: erwartet wird „Spieler übrig: Stacks von UTG bis BB“, zum Beispiel „Tisch: 6 übrig: 40 25 18 33 12 52“. Da steht „${v}“.`;
      tische.push([+t[1], st]);
    } else throw `„${m[1]}“ kenne ich nicht.`;
  }
  if (!T.p) throw 'Die Zeile „Preise: …“ fehlt.';
  T.ent = Math.max(T.ent, E.turListe(T.p).length + 1);
  /* Zahl der Situationen: so viele Fassungen je Stelle im Turnier, dass es mindestens so viele werden (die App kennt 1, 3 und 8) */
  const normal = Object.keys(E.turSpots({...T, umf: 1})).length;
  T.umf = T.viele > normal * 3 ? 8 : T.viele > normal ? 3 : 1;
  delete T.viele;
  T.sc = E.turSpots(T);
  tische.forEach(([left, st], i) => (T.sc['t' + (i + 1)] = E.turTisch(T, left, st)));
  return T;
}

if (process.argv[3]) {
  const T = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')),
    id = process.argv[3],
    c = T.sc[id];
  fs.writeFileSync(process.env.ICM_AUS, JSON.stringify({sc: {[id]: {...c, s: E.icmRechne(c, E.turListe(T.p), DURCHGAENGE).s}}}));
} else {
  const ziel = process.env.ICM_ZIEL || ROOT;
  let T;
  try {
    T = lesen(fs.readFileSync(path.join(ziel, 'turnier.txt'), 'utf8'));
  } catch (e) {
    console.log('In turnier.txt stimmt etwas nicht.\n' + (e.message || e));
    process.exit(1);
  }
  /* je Turnier ein eigener Ordner: Nach einer Änderung an turnier.txt wird neu gerechnet, zurück geändert gilt der alte Stand wieder */
  const ordner = path.join(ROOT, 'zwischenstand', crypto.createHash('sha1').update(JSON.stringify([T.p, T.sc])).digest('hex').slice(0, 10)),
    auftrag = path.join(ordner, 'auftrag.json');
  fs.mkdirSync(ordner, {recursive: true});
  fs.writeFileSync(auftrag, JSON.stringify(T));
  require('./pool.js')({
    titel: `Chip Compass: Preflop-Spots für „${T.nm}“ rechnen (${E.turListe(T.p).length} bezahlte Plätze, ${T.ent} Starter, Durchschnitt ${T.avg} bb)`,
    alle: Object.entries(T.sc).map(([id, c]) => ({id, n: c.st.length})),
    ordner,
    args: id => [__filename, auftrag, id],
    ende(sc) {
      const aus = path.join(ziel, 'mein-turnier.json');
      fs.writeFileSync(aus, JSON.stringify({turnier: {...T, sc}}));
      console.log(`\nSo kommt es in die App: Tab „ICM“, Knopf „Eigenes Turnier“, dort „Ergebnis laden“ und diese Datei wählen:\n${aus}`);
    }
  });
}
