/* Lädt die Rechenteile der App (Block „engine“ aus web/index.html, dazu die ICM-Rechnung) in Node.
   So rechnen die Werkzeuge mit genau demselben Code und denselben Daten wie die App. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WEB = path.join(__dirname, '..', 'web');
const DATA = name => path.join(WEB, 'data', name + '.json');
const readData = name => JSON.parse(fs.readFileSync(DATA(name), 'utf8'));

function engineSource() {
  const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
  const a = html.indexOf('<script id="engine">'),
    block = html.slice(a, html.indexOf('</script>', a));
  const parts = [];
  for (const m of block.matchAll(/^<!-- @(js|data) (?:(\S+) )?(\S+) -->$/gm)) {
    const text = fs.readFileSync(path.join(WEB, m[3]), 'utf8');
    parts.push(m[1] === 'data' ? `const ${m[2]}=${text};` : text);
  }
  return parts.join('\n');
}

/* names: Namen aus der App, die gebraucht werden; extra: weitere Dateien (vollständige Pfade) */
function load(names, extra = []) {
  const src = [engineSource(), ...extra.map(f => fs.readFileSync(f, 'utf8')), `return {${names.join(',')}};`].join(
    '\n'
  );
  return vm.runInThisContext(`(function(){${src}\n})`, {filename: 'app-engine'})();
}

/* Häufigkeiten (0..1) in 5-%-Schritten als Buchstaben A–U, gleiche Nachbarn zusammengefasst (Gegenstück: decode in der App).
   snap: bis 5 % wird 0, ab 95 % wird 1 */
function encode(freq, snap) {
  let s = '',
    prev = '',
    n = 0;
  const flush = () => {
    if (n) s += prev + (n > 2 ? n : prev.repeat(n - 1));
  };
  for (const f of freq) {
    let v = Math.round(Math.max(0, Math.min(1, f)) * 20);
    if (snap) v = v <= 1 ? 0 : v >= 19 ? 20 : v;
    const c = String.fromCharCode(65 + v);
    if (c === prev) n++;
    else {
      flush();
      prev = c;
      n = 1;
    }
  }
  flush();
  return s;
}

module.exports = {WEB, DATA, readData, load, encode};
