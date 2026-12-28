/* Export der Statistik: Trennung von Chip-EV und ICM, Zahlen wie auf der Seite, CSV für deutsches Excel, gültige Excel-Datei (geprüft mit openpyxl, falls da) */
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  {spawnSync} = require('child_process');
const A = require('./laden.js')(['stAusLog', 'stQual', 'exMappe', 'exCsv', 'exXlsx', 'exZuege', 'exTage']),
  T = require('./laden.js').test();
const p = (o = {}) => A.stAusLog(Object.assign({s: 'p', t: 'rfi', p: 'CO', k: 2, n: 9, m: 'd', q: 0, d: -1, h: 'AKo', a: 'raise', l: 0, ts: Date.UTC(2026, 11, 26, 12), e: 100, g: [0.75, 0], gs: 'N', i: 'x'}, o));
const rows = [];
for (let i = 0; i < 40; i++) rows.push(p({q: i % 4 ? 0 : 4, l: i % 4 ? 0 : 1.5, d: i % 4 ? -1 : 0, a: i % 4 ? 'raise' : 'fold'}));
for (let i = 0; i < 5; i++) rows.push(p({m: 'i', gs: 'B', q: 4, l: 10, u: 0.01, n: 6, i: 'icm'}));
rows.push(p({m: 'f', q: 4, l: 9}), p({s: 'h', m: 's', net: -3.5, i: 'x'}));
const M = A.exMappe(rows, 'Test & <mehr>', '156'),
  blatt = n => M.find(b => b.name === n),
  sp = (n, t) => {
    const i = blatt(n).sp.findIndex(s => s[0] === t);
    if (i < 0) throw Error(`Spalte ${t} fehlt in ${n}`);
    return blatt(n).z.map(z => z[i]);
  };
T.ok(M.map(b => b.name).join() === 'Info,Übersicht,Kennzahlen,Leaks,Verlauf je Tag,Hand-Matrix,Züge', 'alle Blätter');
T.ok(M.every(b => b.z.every(z => z.length === b.sp.length)), 'jede Zeile hat alle Spalten');
T.ok(M.every(b => b.z.every(z => z.every(v => v == null || typeof v === 'string' || isFinite(v)))), 'keine ungültigen Zahlen');
/* nie gemischt */
T.ok(blatt('Übersicht').z.length === 2 && sp('Übersicht', 'Rechnung').join() === 'Chip-EV,ICM', 'je Rechnung eine Zeile', blatt('Übersicht').z);
const bb = sp('Übersicht', 'Verlust je 100 Züge (bb)'),
  bi = sp('Übersicht', 'Verlust je 100 Züge (Buy-ins)');
T.ok(bb[1] === null && bi[0] === null && Math.abs(bi[1] - 10) < 1e-9 && Math.abs(bb[0] - 37.5) < 1e-9, 'bb und Buy-ins getrennt', [bb, bi]);
T.ok(sp('Übersicht', 'Qualität (0–100)')[0] === A.stQual(rows.filter(x => x.ev === 'chip')).acc, 'Qualität wie auf der Seite');
T.ok(blatt('Züge').z.length === 46 && sp('Züge', 'Vergleich').filter(v => v === 'Kein GTO-Vergleich').length === 1, 'jede Entscheidung, Freizeit-Tisch ohne Vergleich');
T.ok(sp('Züge', 'Vergleich').filter(v => v === 'Näherung').length === 40 && sp('Züge', 'Vergleich').filter(v => v === 'Berechnet').length === 5, 'Kennzeichnung');
T.ok(sp('Züge', 'Ergebnis der Hand (bb)')[0] === -3.5 && sp('Züge', 'Ergebnis der Hand (bb)')[40] == null, 'Ergebnis nur bei der eigenen Hand');
T.ok(blatt('Leaks').z.some(z => z.includes('ja') && z.includes('CO · Open')), 'Leak dabei');
/* CSV */
const c = A.exCsv({sp: [['Text', 9, ''], ['Zahl', 9, 'z2'], ['Anteil', 9, 'p'], ['Datum', 9, 'd']], z: [['=1+1', -1.234, 0.355, new Date(2026, 11, 26, 9, 5).getTime()], ['a;"b"', null, 1, null]]});
T.ok(c === '\ufeffText;Zahl;Anteil;Datum\r\n\'=1+1;-1,23;35,5 %;26.12.2026 09:05\r\n"a;""b""";;100 %;\r\n', 'CSV', c);
T.ok(A.exTage(new Date(2026, 0, 1).getTime()) === 46023, 'Datum als Excel-Tag');
/* Excel */
(async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cc-ex-')), 'x.xlsx');
  fs.writeFileSync(f, Buffer.from(await (await A.exXlsx(M)).arrayBuffer()));
  const r = spawnSync('python3', ['-c', `
import sys,zipfile
z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
try: import openpyxl
except ImportError: print('OK ohne openpyxl'); sys.exit()
w=openpyxl.load_workbook(sys.argv[1]); s=w['Züge']
assert s.max_row==47 and s['A2'].is_date and s['A2'].value.year==2026, (s.max_row,s['A2'].value)
assert w['Info']['B4'].value=='Test & <mehr>', w['Info']['B4'].value
assert isinstance(w['Übersicht']['F2'].value,(int,float))
print('OK')`, f], {encoding: 'utf8'});
  T.ok(/^OK/.test(r.stdout), 'Excel-Datei lesbar', r.stdout + r.stderr);
  T.ende();
})();
