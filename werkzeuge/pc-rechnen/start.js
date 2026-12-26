/* Rechnet alle ICM-Situationen auf diesem PC, mehrere gleichzeitig. Unterbrechen und neu starten geht: Fertige werden übersprungen.
   Aufruf: node start.js [Durchgänge]. Ergebnis: icm-ergebnis.json neben der Batch-Datei, wird mit uebernehmen.js eingesetzt (Name teil0.json). */
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  {spawn} = require('child_process');
const IT = +process.argv[2] || 5000,
  ROOT = path.join(__dirname, '..', '..'),
  ZIEL = path.join(process.env.ICM_ZIEL || ROOT, 'icm-ergebnis.json'),
  ZW = path.join(ROOT, 'zwischenstand'),
  nur = process.env.ICM_NUR && process.env.ICM_NUR.split(',');
const {SC} = require('../icm/rechnen.js');
fs.mkdirSync(ZW, {recursive: true});
const datei = id => path.join(ZW, id + '.json'),
  lies = id => {
    try {
      return JSON.parse(fs.readFileSync(datei(id), 'utf8')).sc[id] || null;
    } catch (e) {
      return null;
    }
  };
const alle = SC.filter(c => !nur || nur.includes(c.id)).sort((a, b) => b.n - a.n),
  offen = alle.filter(c => !lies(c.id)),
  viele = Math.min(16, Math.max(1, os.cpus().length - 2)),
  t0 = Date.now(),
  gesamt = offen.length,
  kinder = new Set(),
  versuche = {};
let fertig = 0,
  fehler = 0;
const zeit = ms => (ms < 60000 ? 'unter 1 Minute' : 'etwa ' + Math.round(ms / 60000) + ' Minuten');
const zeile = t => process.stdout.write('\r' + t.padEnd(78));
function weiter() {
  const c = offen.shift();
  if (!c) {
    if (!kinder.size) ende();
    return;
  }
  const k = spawn(process.execPath, [path.join(ROOT, 'werkzeuge', 'icm', 'rechnen.js'), '0', '1', String(IT), '=' + c.id], {
    env: {...process.env, ICM_AUS: datei(c.id)},
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true
  });
  let err = '',
    zu = false;
  k.stderr.on('data', d => (err += d));
  kinder.add(k);
  try {
    os.setPriority(k.pid, 10); /* der PC bleibt benutzbar */
  } catch (e) {}
  const schluss = () => {
    if (zu) return;
    zu = true;
    kinder.delete(k);
    if (lies(c.id)) fertig++;
    else if ((versuche[c.id] = (versuche[c.id] || 0) + 1) < 2) offen.push(c);
    else {
      fehler++;
      fs.appendFileSync(path.join(ZW, 'fehler.txt'), c.id + '\n' + err + '\n');
    }
    if (fertig) zeile(`${alle.length - gesamt + fertig} von ${alle.length} fertig, noch ${zeit(((Date.now() - t0) / fertig) * (gesamt - fertig))}`);
    weiter();
  };
  k.on('error', e => {
    err += e;
    schluss();
  });
  k.on('close', schluss);
}
function ende() {
  const sc = {};
  for (const c of alle) {
    const x = lies(c.id);
    if (x) sc[c.id] = x;
  }
  fs.writeFileSync(ZIEL, JSON.stringify({sc}));
  console.log(`\n\nFertig nach ${Math.round((Date.now() - t0) / 60000)} Minuten: ${Object.keys(sc).length} von ${alle.length} Situationen${fehler ? ', ' + fehler + ' mit Fehler (zwischenstand/fehler.txt)' : ''}.`);
  console.log('Bitte diese Datei im Chat hochladen:\n' + ZIEL);
}
console.log(`Chip Compass: ICM-Situationen rechnen\n${alle.length} Situationen, ${viele} gleichzeitig. Das Fenster offen lassen; schließen ist erlaubt, beim nächsten Start geht es weiter.\n`);
zeile(gesamt ? 'Die ersten Ergebnisse kommen nach etwa einer Minute.' : 'Alles schon gerechnet.');
if (gesamt) for (let i = 0; i < Math.min(viele, gesamt); i++) weiter();
else ende();
