/* ICM-Rechnung der App und die Werkzeuge aus loesen.js in Node */
const path = require('path');
const {WEB, load} = require('../app.js');
module.exports = load(
  ['icmModel', 'icmTree', 'icmPass', 'icmSolve', 'icmEV', 'icmBB', 'icmBF', 'icmMoments', 'icmNeed', 'icmAnt', 'icmShare', 'eqVs', 'clsName', 'ICM_NCf:()=>ICM_NC', 'TABLES'],
  [
    {name: 'ICM_ANT', file: path.join(WEB, 'data/icm-potanteil.json')},
    path.join(WEB, 'js/app/icm/engine.js'),
    path.join(__dirname, 'loesen.js')
  ]
);
