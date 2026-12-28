/* Rechnet viele ICM-Situationen gleichzeitig, jede in einem eigenen Prozess, der eine JSON-Datei schreibt. Unterbrechen und neu starten geht:
   Was im Ordner für Zwischenstände schon fertig ist, wird übersprungen.
   alle = [{id, n: Spieler am Tisch}], args(id) = Aufruf für einen Prozess, ende(Ergebnisse) = zum Schluss mit {id: Situation} */
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  {spawn} = require('child_process');
module.exports = function rechneAlle({titel, alle, ordner, args, ende}) {
  fs.mkdirSync(ordner, {recursive: true});
  const datei = id => path.join(ordner, id + '.json'),
    lies = id => {
      try {
        return JSON.parse(fs.readFileSync(datei(id), 'utf8')).sc[id] || null;
      } catch (e) {
        return null;
      }
    };
  /* große Tische zuerst, die dauern am längsten */
  const offen = alle.filter(c => !lies(c.id)).sort((a, b) => b.n - a.n),
    viele = Math.min(16, Math.max(1, os.cpus().length - 2)),
    t0 = Date.now(),
    gesamt = offen.length,
    kinder = new Set(),
    versuche = {};
  let fertig = 0,
    fehler = 0;
  const zeit = ms => (ms < 60000 ? 'unter 1 Minute' : 'etwa ' + Math.round(ms / 60000) + ' Minuten'),
    zeile = t => process.stdout.write('\r' + t.padEnd(78));
  const schluss = () => {
    const sc = {};
    for (const c of alle) {
      const x = lies(c.id);
      if (x) sc[c.id] = x;
    }
    const min = Math.round((Date.now() - t0) / 60000);
    console.log(
      `\n\nFertig nach ${min < 1 ? 'unter 1 Minute' : min === 1 ? '1 Minute' : min + ' Minuten'}: ${Object.keys(sc).length} von ${alle.length} Situationen${fehler ? ', ' + fehler + ' mit Fehler (' + path.join(ordner, 'fehler.txt') + ')' : ''}.`
    );
    ende(sc);
  };
  const weiter = () => {
    const c = offen.shift();
    if (!c) {
      if (!kinder.size) schluss();
      return;
    }
    const k = spawn(process.execPath, args(c.id), {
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
    const fertigMit = () => {
      if (zu) return;
      zu = true;
      kinder.delete(k);
      if (lies(c.id)) fertig++;
      else if ((versuche[c.id] = (versuche[c.id] || 0) + 1) < 2) offen.push(c);
      else {
        fehler++;
        fs.appendFileSync(path.join(ordner, 'fehler.txt'), c.id + '\n' + err + '\n');
      }
      if (fertig) zeile(`${alle.length - gesamt + fertig} von ${alle.length} fertig, noch ${zeit(((Date.now() - t0) / fertig) * (gesamt - fertig))}`);
      weiter();
    };
    k.on('error', e => {
      err += e;
      fertigMit();
    });
    k.on('close', fertigMit);
  };
  console.log(
    `${titel}\n${alle.length} Situationen, ${viele} gleichzeitig. Das Fenster offen lassen; schließen ist erlaubt, beim nächsten Start geht es weiter.\n`
  );
  zeile(gesamt ? 'Die ersten Ergebnisse kommen nach etwa einer Minute.' : 'Alles schon gerechnet.');
  if (gesamt) for (let i = 0; i < Math.min(viele, gesamt); i++) weiter();
  else schluss();
};
