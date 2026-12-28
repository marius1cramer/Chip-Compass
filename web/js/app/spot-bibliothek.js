/* ---------- Spot-Bibliothek ----------
   Im Hintergrund werden Spots über alle Streets, Pot-Arten, Positionen und Board-Texturen gerechnet und mit Tags
   gespeichert. Der Drill zieht daraus sofort einen passenden Spot. Nachgebaut wird ein Spot über Startwert und
   Erzeugungs-Filter; die Lösung liegt in der Datenbank des Programms. LIBV erhöhen, wenn sich Charts ändern. */
const LIBV = 2,
  LIB = {total: 0, match: 0};
let TEXBITS_ = null;
const texBitList = () => {
  if (!TEXBITS_) {
    TEXBITS_ = [];
    for (const [g, , opts] of TEXG) for (const [k] of opts) if (k !== 'any') TEXBITS_.push([g, k]);
  }
  return TEXBITS_;
};
function texBits(f) {
  let m = 0;
  texBitList().forEach(([g, k], i) => {
    const s = {hi: 'any', suit: 'any', struct: 'any'};
    s[g] = k;
    if (texOK(s, f)) m |= 1 << i;
  });
  return m;
}
function texReq(sel) {
  let m = 0;
  texBitList().forEach(([g, k], i) => {
    if (sel[g] === k) m |= 1 << i;
  });
  return m;
}
const libOn = () => !!window.ptNative && !!SET.solver && (SET.libMax ?? 50000) > 0;
function libSett() {
  const L = SET.L.d;
  return [LIBV, N, L.rand ? 'r' : L.stack, SET.solverQ || 'normal', SET.solverT || 1].join('|');
}
function libFilter() {
  const streets = [...document.querySelectorAll('#d-streets [aria-pressed="true"]')]
    .map(b => b.dataset.s)
    .filter(x => x !== 'pre')
    .map(Number);
  const pts = [...document.querySelectorAll('#d-pot [aria-pressed="true"]')].map(b => b.dataset.s);
  return {sett: libSett(), streets, pts, pos: +$('#d-pos').value, tex: texReq(texSel()), e0: postRanges(SET.L.d)};
}
async function libApi(path, body) {
  const r = await fetch('/api/lib/' + path, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error('lib ' + r.status);
  return r.json();
}
/* Position des Gegners zu einem Bibliotheks-Spot: steht nicht in der Datenbank, ergibt sich aber aus dem Startwert
   (dieselben Ziehungen wie in drillPost). Mehrdeutige Fälle fängt „passt“ in drillPost ab. */
const LIBV_ = new Map();
function libGegner([id, pt, pos, seed]) {
  const k = `${N}|${id}|${seed}`;
  if (LIBV_.has(k)) return LIBV_.get(k);
  const pots = ['srp', '3b', '4b'],
    R = Math.random;
  let v = -1;
  try {
    for (let tr = 0; tr < 60 && v < 0; tr++) {
      Math.random = seededRandom((seed + tr * 7919) >>> 0);
      const p = pots[rnd(3)],
        z = potPair(p, -1);
      if (p === pt && z.h === pos) v = z.v;
    }
  } finally {
    Math.random = R;
  }
  LIBV_.set(k, v);
  return v;
}
/* passende Spots gegen den gewählten Gegner, selten gespielte zuerst */
async function libListe(vf) {
  const o = await libApi('list', libFilter());
  return {total: o.total || 0, l: (o.spots || []).filter(x => libGegner(x) === vf)};
}
/* Spot aus der Bibliothek holen; {} mit Anzahlen, wenn keiner passt */
async function libPick() {
  const vf = drillVf();
  if (vf < 0) return libApi('pick', libFilter());
  const {total, l} = await libListe(vf),
    e = l.length ? await libApi('pick', {...libFilter(), id: l[0][0]}) : {};
  return {...e, total, match: l.length};
}
const fmtN = x => String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
function libUI() {
  const el = $('#d-lib');
  if (!el) return;
  if (!window.ptNative || !SET.solver) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const mx = SET.libMax ?? 50000;
  el.textContent = !mx
    ? 'Spot-Bibliothek ist ausgeschaltet (Einstellungen).'
    : `Spot-Bibliothek: ${fmtN(LIB.total)} ${LIB.total === 1 ? 'Spot' : 'Spots'} gespeichert, ${fmtN(LIB.match)} ${LIB.match === 1 ? 'passt' : 'passen'} zu deiner Auswahl.${LIB.total < mx ? ' Wird im Hintergrund weiter aufgebaut.' : ''}`;
}
async function libCount() {
  if (libOn()) {
    try {
      const vf = drillVf(),
        o = vf < 0 ? await libApi('count', libFilter()) : await libListe(vf);
      LIB.total = o.total || 0;
      LIB.match = (vf < 0 ? o.match : o.l.length) || 0;
    } catch (e) {}
  }
  libUI();
}
/* n Spots für die Bibliothek erzeugen (breit gestreut, keine Auswahl-Filter) */
async function libFill(key, n) {
  const L = SET.L.d,
    gen = {sel: {hi: 'any', suit: 'any', struct: 'any'}, pf: -1, pots: ['srp', '3b', '4b'], menue: RAISEMENU};
  for (let k = 0; k < n; k++) {
    if (PREF.key !== prefKey() || !libOn() || LIB.total >= (SET.libMax ?? 50000)) return;
    const sett = libSett(),
      street = (RANDOM0() * 3) | 0,
      seed = (RANDOM0() * 2147483647) | 0;
    const e0 = postStack(L),
      meta = {};
    const r = await drillPost(null, street, e0, {seed, dry: true, filters: gen, meta});
    Math.random = RANDOM0;
    if (r !== 'prefetch' || !meta.job || !meta.flop || !meta.job.idp || sett !== libSett()) continue;
    const id = await meta.job.idp.catch(() => 0);
    if (!id) continue;
    try {
      await libApi('add', {sett, street, pt: meta.pt, pos: meta.h, tex: texBits(meta.flop), seed, e0, gen, job: id});
      await libCount();
    } catch (e) {}
  }
}
async function prefetchFill() {
  if (kzAn()) return kzFuellen();
  if (!window.ptNative || !SET.solver || icmOn()) return;
  /* Auswahl geändert, während noch ein alter Spot vorausgerechnet wird: abbrechen statt zu Ende rechnen */
  if (PREF.busy) {
    if (PREF.key && PREF.key !== prefKey() && !PREF.stopping) {
      PREF.stopping = true;
      fetch('/api/stop', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{"prefetch":true}'})
        .catch(() => {})
        .finally(() =>
          setTimeout(() => {
            PREF.stopping = false;
          }, 1500)
        );
    }
    return;
  }
  prefLoad();
  const key = prefKey();
  if (PREF.key !== key) {
    PREF.q = [];
    PREF.key = key;
    prefSave();
  }
  PREF.busy = true;
  try {
    for (let guard = 0; PREF.q.length < PREF_N && PREF.key === prefKey() && guard < PREF_N * 2; guard++) {
      const L = SET.L.d,
        sts = [...document.querySelectorAll('#d-streets [aria-pressed="true"]')]
          .map(b => b.dataset.s)
          .filter(x => x !== 'pre' && !(x === '0' && flopGenug()));
      if (!sts.length) break;
      const street = +sts[(RANDOM0() * sts.length) | 0],
        e0 = postStack(L),
        seed = (RANDOM0() * 2147483647) | 0;
      const meta = {},
        r = await drillPost(null, street, e0, {seed, dry: true, meta});
      Math.random = RANDOM0;
      if (r === 'prefetch' && PREF.key === key) {
        PREF.q.push({street, e0, seed, pt: meta.pt});
        prefSave();
      }
    }
    /* Warteschlange voll (oder keine Postflop-Street gewählt): Bibliothek weiter aufbauen */
    const post = [...document.querySelectorAll('#d-streets [aria-pressed="true"]')].some(b => b.dataset.s !== 'pre');
    if ((PREF.q.length >= PREF_N || !post) && PREF.key === key && libOn() && !icmFlopLaeuft()) await libFill(key, 3);
  } catch (e) {
  } finally {
    PREF.busy = false;
  }
}
