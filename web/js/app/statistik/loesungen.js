/* ---------- Lösungen aus Solvern: Format und Import (Version 147), ohne Oberfläche ----------
   Eine Zeile = eine Hand und eine Aktion. CSV (Semikolon, Komma oder Tab, erste Zeile = Spaltennamen) oder JSON (Liste solcher Objekte):
     format       cash | mtt                      spieler   2–9
     position     z. B. CO                        gegner    z. B. BTN (leer, wenn niemand vor dir)
     stack        effektiver Stack in bb          aktionsfolge  open | gegen-open | gegen-3bet | gegen-4bet
     ante, rake   ante in bb am ganzen Tisch, rake als Text       groessen  Bet-Größen als Text
     bewertung    chip | icm                      hand      AKs, TT, 72o
     aktion       raise | allin | call | limp | check | fold      frequenz  0–1 oder mit %     ev  in bb (chip) oder Buy-ins (icm), leer erlaubt
     quelle, version    Pflicht: ohne Herkunft kein Import
     stacks, auszahlung nur bei icm Pflicht: Listen mit Leerzeichen, Stacks in Tischreihenfolge
     street, board      ab dem Flop: wird gespeichert, aber noch nicht zum Bewerten benutzt */
const LS_KEY = 'pokertrainer-loesungen',
  LS_FELD = ['format', 'spieler', 'position', 'gegner', 'stack', 'aktionsfolge', 'ante', 'rake', 'groessen', 'bewertung', 'hand', 'aktion', 'frequenz', 'ev', 'quelle', 'version', 'stacks', 'auszahlung', 'street', 'board'],
  LS_FOLGE = {open: 'rfi', 'gegen-open': 'open', 'gegen-3bet': '3bet', 'gegen-4bet': '4bet'};
let LSG = [];
try {
  const x = JSON.parse(localStorage.getItem(LS_KEY));
  if (Array.isArray(x)) LSG = x;
} catch (e) {}
const lsZahl = v => (typeof v === 'number' ? v : v == null || String(v).trim() === '' ? NaN : +String(v).trim().replace(/\s*%$/, '').replace(',', '.'));
function lsZeilen(text) {
  text = String(text).replace(/^\uFEFF/, '').trim();
  if (/^[[{]/.test(text)) {
    const j = JSON.parse(text);
    return Array.isArray(j) ? j : Array.isArray(j.loesungen) ? j.loesungen : [j];
  }
  const L = text.split(/\r?\n/).filter(x => x.trim() && !x.startsWith('#')),
    tz = L[0].includes(';') ? ';' : L[0].includes('\t') ? '\t' : ',';
  const teile = z => {
    const o = [];
    let c = '',
      q = false;
    for (let i = 0; i < z.length; i++) {
      const y = z[i];
      if (y === '"') {
        if (q && z[i + 1] === '"') {
          c += y;
          i++;
        } else q = !q;
      } else if (y === tz && !q) {
        o.push(c);
        c = '';
      } else c += y;
    }
    o.push(c);
    return o.map(x => x.trim());
  };
  const kopf = teile(L[0]).map(x => x.toLowerCase());
  return L.slice(1).map(z => Object.fromEntries(teile(z).map((v, i) => [kopf[i], v])));
}
const lsHand = h => {
  const m = String(h || '').trim().match(/^([2-9TJQKA])([2-9TJQKA])([so]?)$/i);
  if (!m) return '';
  const R = '23456789TJQKA';
  let a = m[1].toUpperCase(),
    b = m[2].toUpperCase();
  if (R.indexOf(a) < R.indexOf(b)) [a, b] = [b, a];
  if (a === b) return m[3] ? '' : a + b;
  return m[3] ? a + b + m[3].toLowerCase() : '';
};
/* Text → {sets, fehler}. Ein Satz mit einem Fehler wird ganz verworfen, nichts wird geraten oder ergänzt */
function lsLesen(text) {
  const fehler = [],
    M = new Map();
  let Z;
  try {
    Z = lsZeilen(text);
  } catch (e) {
    return {sets: [], fehler: ['Datei nicht lesbar: weder gültiges JSON noch CSV.']};
  }
  Z.forEach((r, nr) => {
    const wo = `Eintrag ${nr + 1}`,
      s = k => String(r[k] == null ? '' : Array.isArray(r[k]) ? r[k].join(' ') : r[k]).trim(),
      liste = k => (s(k) ? s(k).split(/[\s/|]+/).map(lsZahl) : []);
    const kl = LS_FELD.filter(k => !['hand', 'aktion', 'frequenz', 'ev'].includes(k)).map(k => s(k).toLowerCase()).join('|');
    let S = M.get(kl);
    if (!S) {
      S = {
        format: s('format').toLowerCase(),
        n: lsZahl(s('spieler')),
        p: s('position').toUpperCase(),
        v: s('gegner').toUpperCase(),
        e: lsZahl(s('stack')),
        folge: s('aktionsfolge').toLowerCase(),
        ante: s('ante') ? lsZahl(s('ante')) : 0,
        rake: s('rake'),
        groessen: s('groessen'),
        ev: s('bewertung').toLowerCase(),
        quelle: s('quelle'),
        version: s('version'),
        stacks: liste('stacks'),
        ausz: liste('auszahlung'),
        street: s('street').toLowerCase() || 'preflop',
        board: s('board'),
        h: {},
        f: []
      };
      const x = S.f;
      if (!['cash', 'mtt'].includes(S.format)) x.push('format muss cash oder mtt sein');
      if (!(S.n >= 2 && S.n <= 9)) x.push('spieler muss 2 bis 9 sein');
      else if (!TABLES[S.n].includes(S.p)) x.push(`position „${S.p}“ gibt es bei ${S.n} Spielern nicht`);
      else if (S.v && !TABLES[S.n].includes(S.v)) x.push(`gegner „${S.v}“ gibt es bei ${S.n} Spielern nicht`);
      if (!(S.e > 0)) x.push('stack fehlt');
      if (!(S.ante >= 0)) x.push('ante ist keine Zahl');
      if (!['chip', 'icm'].includes(S.ev)) x.push('bewertung muss chip oder icm sein');
      if (S.format === 'cash' && S.ev === 'icm') x.push('Cash ist immer chip');
      if (!S.quelle || !S.version) x.push('quelle und version sind Pflicht');
      if (S.street === 'preflop' && !LS_FOLGE[S.folge]) x.push('aktionsfolge muss open, gegen-open, gegen-3bet oder gegen-4bet sein');
      if (S.street === 'preflop' && S.folge && S.folge !== 'open' && !S.v) x.push('gegner fehlt');
      if (S.ev === 'icm' && (S.stacks.length !== S.n || !S.ausz.length || [...S.stacks, ...S.ausz].some(y => !(y >= 0)))) x.push('bei icm sind alle stacks und die auszahlung Pflicht');
      M.set(kl, S);
      S.wo = wo;
    }
    const h = lsHand(s('hand')),
      a = s('aktion').toLowerCase(),
      fr = lsZahl(s('frequenz')) / (/%$/.test(s('frequenz')) ? 100 : 1),
      ev = s('ev') ? lsZahl(s('ev')) : null;
    if (!h) S.f.push(`${wo}: hand „${s('hand')}“ unbekannt`);
    else if (!['raise', 'allin', 'call', 'limp', 'check', 'fold', 'bet'].includes(a)) S.f.push(`${wo}: aktion „${a}“ unbekannt`);
    else if (!(fr >= 0 && fr <= 1)) S.f.push(`${wo}: frequenz muss 0 bis 1 sein (oder mit %)`);
    else if (ev !== null && !isFinite(ev)) S.f.push(`${wo}: ev ist keine Zahl`);
    else if ((S.h[h] || {})[a]) S.f.push(`${wo}: ${h} ${a} doppelt`);
    else (S.h[h] = S.h[h] || {})[a] = [fr, ev];
  });
  const sets = [];
  for (const S of M.values()) {
    if (!S.f.length)
      for (const h in S.h) {
        const z = Object.values(S.h[h]).reduce((x, y) => x + y[0], 0);
        if (Math.abs(z - 1) > 0.02) {
          S.f.push(`${h}: Häufigkeiten ergeben ${Math.round(z * 100)} % statt 100 %`);
          break;
        }
      }
    if (S.f.length) fehler.push(`${S.wo}: ${S.f.slice(0, 3).join('; ')}${S.f.length > 3 ? ` und ${S.f.length - 3} weitere` : ''}`);
    else {
      delete S.f;
      delete S.wo;
      sets.push(S);
    }
  }
  if (!Z.length) fehler.push('Die Datei enthält keine Einträge.');
  return {sets, fehler};
}
const lsId = S => [S.format, S.n, S.p, S.v, S.e, S.folge, S.ante, S.rake, S.groessen, S.ev, S.stacks.join(' '), S.ausz.join(' '), S.street, S.board].join('|').toLowerCase();
/* neue Sätze übernehmen; derselbe Spot ersetzt den alten Stand (neue Version) */
function lsAufnehmen(sets) {
  const neu = new Set(sets.map(lsId));
  const l = LSG.filter(S => !neu.has(lsId(S))).concat(sets);
  localStorage.setItem(LS_KEY, JSON.stringify(l));
  LSG = l;
}
/* Passt der Satz genau zu dieser Entscheidung? Stack höchstens 10 % daneben; ICM nur bei gleichen Stacks und gleicher Auszahlung.
   sit(x) liefert für Trainer-Turniere {st, pay} zur Situation, ante am Tisch: Trainer Cash 0, Turnier 1 bb */
function lsPasst(S, x, sit) {
  if (x.st !== 0 || S.street !== 'preflop' || x.unk || x.e == null || !x.h || x.li) return false;
  if (S.format !== x.f || S.ev !== x.ev || S.n !== x.n || S.p !== x.p || LS_FOLGE[S.folge] !== x.t || S.v !== (x.v || '')) return false;
  if (Math.abs(S.e - x.e) > 0.1 * x.e) return false;
  if (S.ante !== (x.f === 'mtt' ? 1 : 0)) return false;
  if (S.ev === 'icm') {
    const z = sit && sit(x);
    const gl = (a, b) => a.length === b.length && a.every((y, i) => Math.abs(y - b[i]) < 0.05);
    if (!z || !gl(S.stacks, z.st) || !gl(S.ausz, z.pay)) return false;
  }
  return !!S.h[x.h];
}
/* Entscheidung gegen eine Lösung {aktion: [häufigkeit, ev]} stellen */
function lsBewerten(x, H, gs) {
  const agg = ['raise', 'allin', 'bet'],
    fr = ks => ks.reduce((s, k) => s + (H[k] ? H[k][0] : 0), 0);
  const a = H[x.a] ? x.a : x.ag ? agg.find(k => H[k]) : ['call', 'limp', 'check'].includes(x.a) ? ['call', 'limp', 'check'].find(k => H[k]) : x.a;
  const f = H[a] ? H[a][0] : 0,
    evs = Object.values(H).map(y => y[1]),
    g = [Math.round(fr(agg) * 100) / 100, Math.round(fr(['call', 'limp', 'check']) * 100) / 100];
  let l = null;
  if (H[a] && evs.every(y => y != null)) l = Math.max(0, Math.max(...evs) - H[a][1]);
  const y = Object.assign({}, x, {g, gs});
  const best = Math.max(...Object.values(H).map(z => z[0]));
  if (x.ev === 'icm') {
    /* EV steht in Buy-ins: Verlust direkt in Preisgeld */
    y.l = l;
    y.u = 1;
    y.q = f >= best - 1e-6 ? 0 : f >= 0.05 ? 1 : 3;
  } else {
    y.l = l != null && f >= 0.05 && l <= 0.1 ? 0 : l;
    y.q = f >= best - 1e-6 ? 0 : f >= 0.05 ? 1 : l == null ? 3 : l <= LOSSQ[0] ? 1 : l <= LOSSQ[1] ? 2 : l <= LOSSQ[2] ? 3 : 4;
  }
  const ka = x.ag ? 'r' : x.a === 'fold' ? 'f' : 'c',
    kb = g[0] >= g[1] && g[0] >= 1 - g[0] - g[1] ? 'r' : g[1] >= 1 - g[0] - g[1] ? 'c' : 'f';
  y.d = ka === kb ? -1 : DIRS.indexOf(ka === 'f' ? 'tight' : kb === 'f' ? 'loose' : ka === 'c' ? 'passiv' : 'aggro');
  return y;
}
/* Vergleich je Entscheidung: vorhandene Berechnung bleibt; sonst Heads-Up Push/Fold, dann importierte Lösung, dann Näherung.
   Turnierhände mit unbekannter Auszahlung bekommen nie einen Vergleich. */
function stVergleich(x, sit) {
  if (x.hand || x.unk || x.st !== 0 || x.gs === 'B' || x.m === 'f') return x;
  if (x.f === 'cash' && x.n === 2 && x.e != null && x.e <= PFMAX && x.h) {
    const sb = x.p === 'SB' && x.t === 'rfi' && ['allin', 'fold'].includes(x.a),
      bb = x.p === 'BB' && x.t === 'open' && ['call', 'allin', 'fold'].includes(x.a) && x.vjam;
    if (sb || bb) {
      const e = Math.max(1, Math.round(x.e * 2) / 2),
        R = pfHolen({sb: e, bb: e}),
        i = stIdx(x.h),
        f = sb ? R.push[i] : R.call[i],
        ev = sb ? R.evP[i] : R.evC[i];
      return lsBewerten(bb && x.a === 'allin' ? Object.assign({}, x, {a: 'call', ag: false}) : x, {[sb ? 'allin' : 'call']: [f, ev], fold: [1 - f, 0]}, 'B');
    }
  }
  const S = LSG.find(y => lsPasst(y, x, sit));
  return S ? Object.assign(lsBewerten(x, S.h[x.h], 'I'), {quelle: `${S.quelle} ${S.version}`}) : x;
}
