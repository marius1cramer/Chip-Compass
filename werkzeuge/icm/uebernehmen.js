/* Setzt die Ergebnisse von rechnen.js (teil*.json) in web/data/icm-situationen.json ein: vorhandene bleiben, neu gerechnete ersetzen sie. */
const fs = require('fs');
const path = require('path');
const {DATA, readData} = require('../app.js');

const all = readData('icm-situationen'),
  order = [...all.pays.map(p => p.k), 'zz', 'sa']; // Reihenfolge der Preisverteilungen
const parts = fs.readdirSync(__dirname).filter(f => /^teil\d+\.json$/.test(f));
for (const f of parts) Object.assign(all.sc, JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8')).sc);
all.sc = Object.fromEntries(
  Object.entries(all.sc)
    .filter(([, s]) => order.includes(s.pk))
    .sort(([a, s], [b, t]) => order.indexOf(s.pk) - order.indexOf(t.pk) || (a < b ? -1 : 1))
);
fs.writeFileSync(DATA('icm-situationen'), JSON.stringify(all) + '\n');
console.log('Dateien', parts.length, 'Situationen', Object.keys(all.sc).length);
