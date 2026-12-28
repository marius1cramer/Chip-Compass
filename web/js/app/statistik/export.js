/* ---------- Statistik: Export (Version 156) ----------
   Excel-Datei mit mehreren Blättern oder CSV mit allen Zügen, ganz im Browser gebaut (keine Bibliothek).
   Trainer und Import, Chip-EV und ICM werden nie zusammengerechnet: jede Zeile gehört zu genau einer Kombination, Verluste in bb und in Buy-ins stehen in getrennten Spalten.
   Ohne Oberfläche (tests/node/export.js); Knopf und Fenster stehen in seite.js.
   Spalte: [Titel, Breite, Format]; Formate: '' Text, i ganze Zahl, z1/z2/z4 Nachkommastellen, p Prozent (0,35 = 35 %), t Tag, d Datum mit Uhrzeit */
const EX_O = {t: 'Trainer', i: 'Import'},
  EX_EV = {chip: 'Chip-EV', icm: 'ICM'},
  EX_SI = ['niedrig', 'mittel', 'hoch'];
const exVgl = x => (x.gs && x.q != null ? ST_GS[x.gs] : x.unk ? 'ICM unbekannt' : 'Kein GTO-Vergleich'),
  exVglAlle = rows => ['B', 'N', 'I'].filter(k => rows.some(x => x.gs === k && x.q != null)).map(k => ST_GS[k]).join(' und ') || (rows.some(x => x.unk) ? 'ICM unbekannt' : 'Kein GTO-Vergleich'),
  exJe = (a, f) => {
    const m = new Map();
    for (const x of a) {
      const k = f(x);
      if (m.has(k)) m.get(k).push(x);
      else m.set(k, [x]);
    }
    return m;
  };
/* Gruppen: Ursprung × Bewertung × Spielerzahl, bei mehreren Spielerzahlen dazu „alle zusammen“ */
function exGruppen(rows) {
  const G = [];
  for (const o of ['t', 'i'])
    for (const ev of ['chip', 'icm']) {
      const r = rows.filter(x => x.o === o && x.ev === ev);
      if (!r.length) continue;
      const m = exJe(r, x => stNG(x.n)),
        ks = Object.keys(ST_NG).filter(k => m.has(k));
      if (ks.length > 1) G.push({o, ev, ng: 'alle zusammen', rows: r, summe: true});
      for (const k of ks) G.push({o, ev, ng: ST_NG[k], rows: m.get(k)});
    }
  return G;
}
const EX_KOPF = [['Ursprung', 11, ''], ['Rechnung', 11, ''], ['Spieler', 17, '']],
  exKopf = g => [EX_O[g.o], EX_EV[g.ev], g.ng];
function exUebersicht(G) {
  return {
    name: 'Übersicht',
    sp: [...EX_KOPF, ['Entscheidungen', 15, 'i'], ['Davon bewertet', 15, 'i'], ['Qualität (0–100)', 16, 'z1'], ['Unsicherheit ±', 14, 'z1'], ['Fehlerquote', 12, 'p'], ['Fehlerquote von', 16, 'p'], ['Fehlerquote bis', 16, 'p'], ['Verlust je 100 Züge (bb)', 24, 'z2'], ['Verlust je 100 Züge (Buy-ins)', 28, 'z4'], ['Hände mit Ergebnis', 18, 'i'], ['Ergebnis je 100 Hände (bb)', 26, 'z1'], ['Zufall ±', 10, 'z1'], ['Vergleich', 26, '']],
    z: G.map(g => {
      const d = g.rows.filter(x => !x.hand),
        hd = g.rows.filter(x => x.hand),
        Q = stQual(d),
        s = stMittel(hd.map(x => x.net)),
        v = Q.ln ? Q.lm * 100 : null;
      return [...exKopf(g), d.length, Q.n, Q.acc, Q.n > 1 ? 1.96 * Q.accSe : null, Q.f.w, Q.n ? Q.f.lo : null, Q.n ? Q.f.hi : null, g.ev === 'chip' ? v : null, g.ev === 'icm' ? v : null, s.n, s.n ? s.m * 100 : null, s.n > 1 ? 196 * s.se : null, exVglAlle(d)];
    })
  };
}
const EX_HUD = [
  ['vpip', 'VPIP', 'freiwillig Chips im Pot'],
  ['pfr', 'PFR', 'Raise vor dem Flop'],
  ['rfi', 'RFI', 'Raise, wenn alle vor dir gefoldet haben'],
  ['ats', 'Steal', 'dasselbe aus CO, BTN oder SB'],
  ['tb', '3-Bet', 'Raise gegen einen Raise'],
  ['f3', 'Fold gegen 3-Bet', 'nach deinem eigenen Raise'],
  ['fb4', '4-Bet', 'Raise gegen eine 3-Bet'],
  ['wt', 'WTSD', 'vom Flop bis zum Showdown'],
  ['wsd', 'W$SD', 'am Showdown gewonnen']
];
function exKennzahlen(G) {
  const z = [];
  for (const g of G) {
    const S = stHud(g.rows),
      add = (street, lage, n, was, k) => {
        const y = stW(k);
        if (y.o) z.push([...exKopf(g), street, lage, n, was, y.n, y.o, y.w, y.lo, y.hi, k.go >= 20 && k.go >= k.o * 0.5 ? k.g / k.go : null]);
      };
    for (const [k, n, was] of EX_HUD) add(k === 'wt' || k === 'wsd' ? 'ab Flop' : 'Preflop', '', n, was, S[k]);
    for (const s of [1, 2, 3])
      for (const [k, n, was] of [['cb', 'C-Bet', 'Bet als letzter Aggressor'], ['agg', 'Aggression', 'Bet, Raise oder All-in'], ['fcb', 'Fold gegen C-Bet', 'aufgegeben gegen eine C-Bet']])
        for (const [l, ln] of [['alle', 'alle'], ['ip', 'in Position'], ['oop', 'ohne Position']]) add(ST_STR[s], ln, n, was, S.str[s][k][l]);
  }
  return {name: 'Kennzahlen', sp: [...EX_KOPF, ['Street', 10, ''], ['Lage', 14, ''], ['Kennzahl', 18, ''], ['Bedeutung', 38, ''], ['Treffer', 10, 'i'], ['Gelegenheiten', 14, 'i'], ['Dein Wert', 11, 'p'], ['wahrscheinlich von', 18, 'p'], ['bis', 9, 'p'], ['Ziel der Lösung', 16, 'p']], z};
}
function exLeaks(G) {
  const z = [];
  for (const g of G) {
    if (g.summe) continue;
    for (const L of stLeaks(g.rows.filter(x => !x.hand)))
      z.push([...exKopf(g), L.titel, L.n, L.ist ? 'ja' : L.n < LEAKMIN ? 'zu wenig Daten' : 'nein', L.Q.acc, L.Q.f.w, g.ev === 'chip' ? L.kosten : null, g.ev === 'icm' ? L.kosten : null, L.kosten != null && L.schaetz ? 'ja' : '', L.dir ? ST_RICHT[L.dir][0] : '', L.ist ? stRat(L) : '', EX_SI[L.sicher], ST_GS[L.gs]]);
  }
  return {name: 'Leaks', sp: [...EX_KOPF, ['Spot', 28, ''], ['Spots', 9, 'i'], ['Gesicherter Leak', 17, ''], ['Qualität (0–100)', 16, 'z1'], ['Fehlerquote', 12, 'p'], ['Verlust gesamt (bb)', 19, 'z2'], ['Verlust gesamt (Buy-ins)', 23, 'z4'], ['Verlust geschätzt', 17, ''], ['Richtung', 14, ''], ['Was tun', 80, ''], ['Sicherheit', 11, ''], ['Vergleich', 14, '']], z};
}
const exTag = ts => {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
function exVerlauf(G) {
  const z = [];
  for (const g of G) {
    if (g.summe) continue;
    for (const [t, r] of [...exJe(g.rows.filter(x => !x.hand && x.ts), x => exTag(x.ts))].sort((a, b) => a[0] - b[0])) {
      const Q = stQual(r),
        v = Q.ln ? Q.lm * 100 : null;
      z.push([...exKopf(g), t, r.length, Q.n, Q.acc, Q.f.w, g.ev === 'chip' ? v : null, g.ev === 'icm' ? v : null]);
    }
  }
  return {name: 'Verlauf je Tag', sp: [...EX_KOPF, ['Tag', 12, 't'], ['Entscheidungen', 15, 'i'], ['Davon bewertet', 15, 'i'], ['Qualität (0–100)', 16, 'z1'], ['Fehlerquote', 12, 'p'], ['Verlust je 100 Züge (bb)', 24, 'z2'], ['Verlust je 100 Züge (Buy-ins)', 28, 'z4']], z};
}
function exMatrix(G) {
  const z = [];
  for (const g of G) {
    if (g.summe) continue;
    for (const [s, sn] of ST_SIT.filter(y => y[0] !== 'pf'))
      stMatrix(g.rows, s, []).forEach((c, i) => {
        if (c.n) z.push([...exKopf(g), sn, clsName(i), c.n, c.r / c.n, c.ai / c.n, c.c / c.n, c.f / c.n, c.gn ? c.gr / c.gn : null, c.gn ? c.gc / c.gn : null, c.gn ? Math.max(0, 1 - (c.gr + c.gc) / c.gn) : null]);
      });
  }
  return {name: 'Hand-Matrix', sp: [...EX_KOPF, ['Situation', 14, ''], ['Hand', 8, ''], ['Anzahl', 9, 'i'], ['Raise', 9, 'p'], ['All-in', 9, 'p'], ['Call', 9, 'p'], ['Fold', 9, 'p'], ['Ziel Raise oder All-in', 21, 'p'], ['Ziel Call', 10, 'p'], ['Ziel Fold', 10, 'p']], z};
}
function exZuege(rows) {
  const net = new Map(rows.filter(x => x.hand && x.i).map(x => [x.o + x.ev + x.i, x.net]));
  return {
    name: 'Züge',
    sp: [['Datum', 17, 'd'], ...EX_KOPF, ['Herkunft', 14, ''], ['Stack (bb)', 11, 'z1'], ['Street', 10, ''], ['Position', 10, ''], ['Situation', 26, ''], ['Gegner', 9, ''], ['Hand', 8, ''], ['Aktion', 9, ''], ['Bewertung', 15, ''], ['Verlust (bb)', 13, 'z2'], ['Verlust (Buy-ins)', 17, 'z4'], ['Ziel Raise/Bet', 15, 'p'], ['Ziel Call/Check', 15, 'p'], ['Ziel Fold', 10, 'p'], ['Vergleich', 19, ''], ['Ergebnis der Hand (bb)', 22, 'z1'], ['Hand-Kennung', 18, '']],
    z: rows.filter(x => !x.hand).map(x => {
      const v = stVerlust(x),
        g = x.gs && x.g,
        e = x.i ? net.get(x.o + x.ev + x.i) : null;
      return [x.ts || null, EX_O[x.o], EX_EV[x.ev], ST_NG[stNG(x.n)], x.o === 'i' ? 'Handdatei' : ST_M[x.m], x.e, ST_STR[x.st], x.p || '', x.st ? ST_POT[x.pt] || '' : ST_T[x.t] || '', x.v || '', x.h || '', ST_AK[x.a] || '', x.gs && x.q != null ? QN[x.q] : '', x.ev === 'chip' ? v : null, x.ev === 'icm' ? v : null, g ? g[0] : null, g ? g[1] : null, g ? Math.max(0, 1 - g[0] - g[1]) : null, exVgl(x), e, x.i || ''];
    })
  };
}
/* alle Blätter; was = Beschreibung der Auswahl, version = Programmversion */
function exMappe(rows, was, version, jetzt) {
  const G = exGruppen(rows),
    info = [
      ['Chip Compass', version ? `Version ${version}` : ''],
      ['Exportiert am', new Date(jetzt || Date.now()).toLocaleString('de-DE', {dateStyle: 'medium', timeStyle: 'short'})],
      ['Inhalt', was],
      ['', ''],
      ['Übersicht', 'Wie gut du spielst, je Ursprung, Rechnung und Spielerzahl'],
      ['Kennzahlen', 'VPIP, 3-Bet, C-Bet und so weiter, mit dem Ziel der Lösung'],
      ['Leaks', 'Alle Spots, die teuersten zuerst, mit Hinweis, was du ändern kannst'],
      ['Verlauf je Tag', 'Qualität und Fehlerquote für jeden Tag'],
      ['Hand-Matrix', 'Wie du jede Starthand vor dem Flop spielst'],
      ['Züge', 'Jede einzelne Entscheidung'],
      ['', ''],
      ['Rechnung', 'Chip-EV = Cash, Verluste in bb. ICM = Turnier, Verluste in Buy-ins Preisgeld. Beides wird nie zusammengezählt.'],
      ['Qualität', '100 = immer der beste Zug. Ab 90 gut, 80 bis 90 mittel, darunter schwach.'],
      ['Fehlerquote', 'Anteil der Züge, die als Fehler oder Patzer zählen'],
      ['Gesicherter Leak', `Mindestens ${LEAKMIN} gleiche Spots und eine deutliche Abweichung`],
      ['Berechnet', `Solver ab dem Flop, Turnier-Tabellen mit ICM, Push/Fold bis ${PFMAX} bb`],
      ['Näherung', `Cash-Ranges vor dem Flop über ${PFMAX} bb, nicht von einem Solver gelöst`],
      ['Importiert', 'Lösungen aus einer Datei von dir'],
      ['Leere Felder', 'Dazu gibt es keinen Wert. Es wird nichts geschätzt, außer die Spalte „Verlust geschätzt“ sagt es.']
    ];
  return [{name: 'Info', sp: [['Begriff', 20, ''], ['Bedeutung', 110, '']], z: info, info: true}, exUebersicht(G), exKennzahlen(G), exLeaks(G), exVerlauf(G), exMatrix(G), exZuege(rows)];
}

/* ---------- CSV: Semikolon, Komma als Dezimalzeichen, mit BOM, so öffnet es ein deutsches Excel richtig ---------- */
function exCsv(B) {
  const zz = n => String(n).padStart(2, '0'),
    zahl = (v, n) => (Math.round(v * 10 ** n) / 10 ** n).toString().replace('.', ','),
    f = (v, a) => {
      if (v == null || v === '') return '';
      if (a === 'd' || a === 't') {
        const d = new Date(v);
        return `${zz(d.getDate())}.${zz(d.getMonth() + 1)}.${d.getFullYear()}${a === 'd' ? ` ${zz(d.getHours())}:${zz(d.getMinutes())}` : ''}`;
      }
      if (a) return a === 'p' ? zahl(v * 100, 1) + ' %' : zahl(v, a === 'i' ? 0 : a === 'z1' ? 1 : a === 'z2' ? 2 : 4);
      /* Text darf in Excel nicht als Formel starten */
      const s = /^[=+\-@\t\r]/.test(v) ? "'" + v : String(v);
      return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
  return '\ufeff' + [B.sp.map(s => f(s[0], '')), ...B.z.map(r => r.map((v, i) => f(v, B.sp[i][2])))].map(r => r.join(';')).join('\r\n') + '\r\n';
}

/* ---------- Excel (.xlsx) = ZIP mit XML ---------- */
const EX_FMT = ['', 'i', 'z1', 'z2', 'z4', 'p', 't', 'd'];
const exXml = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
const exSpalte = i => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
/* Excel zählt Tage seit 1900 in Ortszeit */
const exTage = ts => (ts - new Date(ts).getTimezoneOffset() * 6e4) / 864e5 + 25569;
function exBlatt(B) {
  const n = B.sp.length,
    txt = (r, c, s, v) => `<c r="${exSpalte(c)}${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${exXml(v)}</t></is></c>`,
    out = [`<row r="1">${B.sp.map((s, c) => txt(1, c, 8, s[0])).join('')}</row>`];
  B.z.forEach((r, i) => {
    let s = '';
    for (let c = 0; c < n; c++) {
      const v = r[c],
        a = B.sp[c][2];
      if (v == null || v === '') continue;
      if (!a) s += txt(i + 2, c, B.info && c === 0 ? 9 : 0, v);
      else if (isFinite(v)) s += `<c r="${exSpalte(c)}${i + 2}" s="${EX_FMT.indexOf(a)}"><v>${a === 'd' || a === 't' ? exTage(v) : Math.round(v * 1e8) / 1e8}</v></c>`;
    }
    out.push(`<row r="${i + 2}">${s}</row>`);
  });
  const bereich = `A1:${exSpalte(n - 1)}${B.z.length + 1}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="${bereich}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${B.sp.map((s, i) => `<col min="${i + 1}" max="${i + 1}" width="${s[1]}" customWidth="1"/>`).join('')}</cols><sheetData>${out.join('')}</sheetData>${B.info ? '' : `<autoFilter ref="${bereich}"/>`}</worksheet>`;
}
const EX_STIL = (() => {
  const xf = (num, font, fill) => `<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="0" xfId="0"${num ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}${fill ? ' applyFill="1"' : ''}${num ? '/>' : ' applyAlignment="1"><alignment horizontal="left" indent="1"/></xf>'}`;
  /* Reihenfolge wie EX_FMT, danach Kopfzeile und fetter Text */
  const xfs = [xf(0, 0, 0), xf(3, 0, 0), xf(164, 0, 0), xf(4, 0, 0), xf(165, 0, 0), xf(9, 0, 0), xf(166, 0, 0), xf(167, 0, 0), xf(0, 1, 2), xf(0, 2, 0)];
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="4"><numFmt numFmtId="164" formatCode="#,##0.0"/><numFmt numFmtId="165" formatCode="0.0000"/><numFmt numFmtId="166" formatCode="dd\\.mm\\.yyyy"/><numFmt numFmtId="167" formatCode="dd\\.mm\\.yyyy\\ hh:mm"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E5E4C"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
})();
let EX_CRC = null;
function exCrc(b) {
  if (!EX_CRC)
    EX_CRC = Uint32Array.from({length: 256}, (_, n) => {
      for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
      return n >>> 0;
    });
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = EX_CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/* ältere WebViews können nicht packen, dann unverpackt */
async function exPacken(b) {
  try {
    const s = new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return {m: 8, b: new Uint8Array(await new Response(s).arrayBuffer())};
  } catch (e) {
    return {m: 0, b};
  }
}
async function exZip(dateien) {
  const teile = [],
    verz = [],
    enc = new TextEncoder();
  let pos = 0;
  for (const [name, text] of dateien) {
    const nm = enc.encode(name),
      roh = enc.encode(text),
      P = await exPacken(roh),
      felder = v => {
        /* gemeinsamer Teil beider Köpfe: Version, UTF-8-Namen, Verfahren, Zeit 1.1.2020, Prüfsumme, Größen, Namenslänge */
        v.setUint16(0, 20, true);
        v.setUint16(2, 0x800, true);
        v.setUint16(4, P.m, true);
        v.setUint16(8, 0x5021, true);
        v.setUint32(10, exCrc(roh), true);
        v.setUint32(14, P.b.length, true);
        v.setUint32(18, roh.length, true);
        v.setUint16(22, nm.length, true);
      },
      k = new Uint8Array(30),
      e = new Uint8Array(46);
    new DataView(k.buffer).setUint32(0, 0x04034b50, true);
    felder(new DataView(k.buffer, 4));
    new DataView(e.buffer).setUint32(0, 0x02014b50, true);
    new DataView(e.buffer).setUint16(4, 20, true);
    felder(new DataView(e.buffer, 6));
    new DataView(e.buffer).setUint32(42, pos, true);
    teile.push(k, nm, P.b);
    verz.push(e, nm);
    pos += 30 + nm.length + P.b.length;
  }
  const l = verz.reduce((s, x) => s + x.length, 0),
    ende = new Uint8Array(22),
    v = new DataView(ende.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, dateien.length, true);
  v.setUint16(10, dateien.length, true);
  v.setUint32(12, l, true);
  v.setUint32(16, pos, true);
  return new Blob([...teile, ...verz, ende], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function exXlsx(M) {
  const kopf = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    ns = 'http://schemas.openxmlformats.org/',
    rel = ns + 'officeDocument/2006/relationships',
    typ = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  /* der Name _FilterDatabase gehört zum Filter jedes Blatts, manche Programme verlangen ihn */
  const filter = M.map((B, i) => (B.info ? '' : `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${exXml(B.name)}'!$A$1:$${exSpalte(B.sp.length - 1)}$${B.z.length + 1}</definedName>`)).join('');
  return exZip([
    ['[Content_Types].xml', `${kopf}<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${typ}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${typ}styles+xml"/>${M.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${typ}worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${kopf}<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${kopf}<workbook xmlns="${ns}spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${M.map((B, i) => `<sheet name="${exXml(B.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><definedNames>${filter}</definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${kopf}<Relationships xmlns="${ns}package/2006/relationships">${M.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${M.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', EX_STIL],
    ...M.map((B, i) => [`xl/worksheets/sheet${i + 1}.xml`, exBlatt(B)])
  ]);
}
