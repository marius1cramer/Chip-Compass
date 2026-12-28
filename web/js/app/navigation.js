/* ---------- Navigation ---------- */
const VIEWS = ['spielen', 'drill', 'freizeit', 'charts', 'review', 'statistik'];
function route() {
  applyLite();
  let h = (location.hash || '').slice(1);
  if (LITE() && !['drill', 'charts'].includes(h)) {
    h = 'drill';
    history.replaceState(null, '', '#drill');
  }
  const cur = VIEWS.includes(h) ? h : 'spielen';
  if (cur === 'freizeit') {
    SET.pmode = 'fz';
    saveSet();
    history.replaceState(null, '', '#spielen');
  }
  const view = cur === 'freizeit' ? 'spielen' : cur,
    fzOn = SET.pmode === 'fz' && !icmPC();
  const sec = view === 'spielen' && fzOn ? 'freizeit' : view;
  ['spielen', 'drill', 'freizeit', 'charts', 'review', 'statistik'].forEach(n => {
    $('#v-' + n).hidden = n !== sec;
  });
  if (cur === 'review') rvOpen();
  document.querySelectorAll('select.pmode').forEach(x => (x.value = fzOn ? 'fz' : 'gto'));
  if (sec === 'freizeit' && !FZ.started) {
    FZ.started = true;
    fzUI();
    fzHand();
  }
  if (cur === 'statistik') {
    STC.k = '';
    renderStats();
  }
  document.querySelectorAll('nav a').forEach(a => {
    if (a.getAttribute('href') === '#' + view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}
window.addEventListener('hashchange', route);
$('#p-reset').onclick = () => {
  if (!sicher(icmPOn() ? 'Hände und Bilanz im Turnier zurücksetzen?' : 'Hände und Bilanz zurücksetzen?')) return;
  if (icmPOn()) {
    if (ST.sb) ST.sb.t = null;
    hbNew('t');
    ST.th = ST.tbb = 0;
    ST.rsT = Object.assign(ST.rsT || {}, {t: Date.now()});
    save();
    stats();
    return;
  }
  ST.rsT = Object.assign(ST.rsT || {}, {p: Date.now()});
  ST.ph = ST.pbb = ST.pd = ST.pp = ST.en = ST.el = ST.pn = ST.pl = ST.fn = ST.fl = 0;
  if (ST.sb) ST.sb.p = null;
  hbNew('p');
  ST.pr = [];
  save();
  stats();
  ER.hp = {};
  saveER();
};
$('#d-reset').onclick = () => {
  if (!sicher(icmOn() ? 'Statistik im Turnier-Drill zurücksetzen?' : 'Drill-Statistik zurücksetzen?')) return;
  if (icmOn()) {
    ST.is = 0;
    if (ST.sb) ST.sb.i = null;
    hbNew('i');
    ST.rsT = Object.assign(ST.rsT || {}, {i: Date.now()});
    save();
    stats();
    return;
  }
  ST.rsT = Object.assign(ST.rsT || {}, {d: Date.now()});
  ST.dn = ST.dp = ST.ds = ST.db = ST.den = ST.del = ST.dpn = ST.dpl = ST.dfn = ST.dfl = ST.dh = 0;
  if (ST.sb) ST.sb.d = null;
  hbNew('d');
  ST.dr = [];
  save();
  stats();
};
