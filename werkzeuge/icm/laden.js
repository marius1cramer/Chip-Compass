/* ICM-Rechnung der App und die Werkzeuge aus loesen.js in Node */
const path = require('path');
const {WEB, load} = require('../app.js');
module.exports = load(
  ['icmModel', 'icmTree', 'icmPass', 'icmSolve', 'icmEV', 'icmBB', 'icmBF', 'clsName', 'ICM_NCf:()=>ICM_NC', 'TABLES'],
  [path.join(WEB, 'js/app/icm/engine.js'), path.join(__dirname, 'loesen.js')]
);
