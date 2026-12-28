/* Lädt Datenmodell, Push/Fold und Lösungs-Import der Statistik in Node, mit denselben Dateien wie die App */
const path = require('path'),
  fs = require('fs'),
  os = require('os');
const {load, WEB} = require('../../werkzeuge/app.js');
const app = f => path.join(WEB, 'js', 'app', f);
const quelle = f => fs.readFileSync(app(f), 'utf8');
const vor = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cc-node-')), 'vor.js');
const zeile = (f, re) => quelle(f).match(re)[0];
fs.writeFileSync(
  vor,
  `const HAND = {i: null}, _ls = {}, localStorage = {getItem: k => (k in _ls ? _ls[k] : null), setItem: (k, v) => { _ls[k] = String(v); }}, window = {};
   ${zeile('fehlerstatistik.js', /QW = \[[^\]]*\]/).replace(/^/, 'const ')};
   ${zeile('fehlerstatistik.js', /QN = \[[^\]]*\]/).replace(/^/, 'const ')};
   ${zeile('fehlerstatistik.js', /DIRS = \[[^\]]*\]/).replace(/^/, 'const ')};
   ${zeile('fehlerstatistik.js', /const r2 = .*;/)}
   const fmt = n => String(n).replace('.', ',');
   const stN = (n, a, b) => fmt(n) + ' ' + (n === 1 ? a : b);
   ${zeile('basis.js', /const signed = [\s\S]*?;/)}
   ${zeile('icm/drill.js', /const _pc169 = [\s\S]*?\n\}\);/)}`
);
module.exports = names =>
  load(names, [vor, app('icm/engine.js'), app('statistik/daten.js'), app('konzepte.js'), app('statistik/pushfold.js'), app('review/hand-einlesen.js'), app('statistik/loesungen.js'), app('statistik/export.js'), app('handverlauf.js'), app('statistik/fehler-export.js')]);
module.exports.test = () => {
  let n = 0,
    f = 0;
  return {
    ok(b, was, x) {
      n++;
      if (!b) {
        f++;
        console.log('FEHLER ' + was, x === undefined ? '' : JSON.stringify(x));
      }
    },
    ende() {
      console.log(`${n - f} von ${n} Prüfungen in Ordnung`);
      process.exit(f ? 1 : 0);
    }
  };
};
