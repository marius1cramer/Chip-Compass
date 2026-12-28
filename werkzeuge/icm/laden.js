/* ICM-Rechnung der App, das Lösen einer Situation und „Eigenes Turnier“ in Node */
const path = require('path');
const {WEB, load} = require('../app.js');
const APP = f => path.join(WEB, 'js/app/icm', f);
module.exports = load(
  [
    'icmModel',
    'icmTree',
    'icmPass',
    'icmLoeser',
    'icmRechne',
    'icmEV',
    'icmBB',
    'icmBF',
    'icmMoments',
    'icmNeed',
    'icmAnt',
    'icmShare',
    'eqVs',
    'clsName',
    'ICM_NCf:()=>ICM_NC',
    'TABLES',
    'TUR_FT',
    'TUR_TISCH',
    'turPreise',
    'turListe',
    'turSpots',
    'turTisch'
  ],
  [{name: 'ICM_ANT', file: path.join(WEB, 'data/icm-potanteil.json')}, APP('engine.js'), APP('loesen.js'), APP('turnier-spots.js'), path.join(__dirname, 'loesen.js')]
);
