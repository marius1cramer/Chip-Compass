/* Rechnet alle ICM-Situationen der App auf diesem PC. Aufruf: node start.js [Durchgänge]
   Ergebnis: icm-ergebnis.json neben der Batch-Datei, wird mit uebernehmen.js eingesetzt (Name teil0.json). */
const fs = require('fs'),
  path = require('path'),
  rechneAlle = require('./pool.js'),
  {SC} = require('../icm/rechnen.js');
const IT = +process.argv[2] || 5000,
  ROOT = path.join(__dirname, '..', '..'),
  ZIEL = path.join(process.env.ICM_ZIEL || ROOT, 'icm-ergebnis.json'),
  nur = process.env.ICM_NUR && process.env.ICM_NUR.split(',');
rechneAlle({
  titel: 'Chip Compass: ICM-Situationen rechnen',
  alle: SC.filter(c => !nur || nur.includes(c.id)),
  ordner: path.join(ROOT, 'zwischenstand'),
  args: id => [path.join(ROOT, 'werkzeuge', 'icm', 'rechnen.js'), '0', '1', String(IT), '=' + id],
  ende(sc) {
    fs.writeFileSync(ZIEL, JSON.stringify({sc}));
    console.log('Bitte diese Datei im Chat hochladen:\n' + ZIEL);
  }
});
