"""Turnier-Flops: im Hintergrund rechnen, anhalten, fortsetzen, im Drill mit wechselnden Händen spielen; Lösung für alle Hände = Lösung für eine Hand."""
import cc
import sqlite3
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    b = p.chromium.launch(); errs = []
    def seite():
        pg = b.new_page(viewport={'width': 1500, 'height': 900}); pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        pg.goto(cc.SERVER + '/#drill'); pg.wait_for_timeout(300)
        return pg
    pg = seite()
    # nur kurze Stacks, sonst dauert es ohne Grafikkarte zu lange
    pg.evaluate("ICMS().on=true; ICMS().st=['0']; SET.libMax=0; SET.L.d.auto=false; const f=icmDeal; icmDeal=I=>{for(;;){const d=f(I); if(!d||d.eff<11) return d;}}; icmFlopFill(); saveSet(); syncSetUI()")
    def anzahl(q): return q.evaluate('ICMF.list.length')
    t0 = time.time()
    while time.time() - t0 < 100 and anzahl(pg) < 3: pg.wait_for_timeout(300)
    n = anzahl(pg); print('gerechnet', n, 'in', round(time.time() - t0), 's', pg.evaluate("ICMF.list.map(z=>[z.m.sc,z.m.sb,z.m.pot,z.m.hp,z.m.vp,z.m.nd,z.m.ex])"))
    assert n >= 3, pg.evaluate('ICMF.fehler')
    pg.click('[data-ovl=d-set]'); pg.wait_for_timeout(200)
    print(pg.inner_text('#d-icmf').replace('\n', ' | ')); pg.screenshot(path=cc.out('turnier_flops.png'))
    pg.click('#d-icmf-an'); pg.wait_for_timeout(1500)
    assert 'Angehalten' in pg.inner_text('#d-icmf') and not pg.evaluate('icmFlopSet().on')
    pg.wait_for_function('!icmFlopLaeuft()', timeout=60000)
    n = anzahl(pg)
    # Programm neu gestartet: Flops sind noch da und werden wiedergefunden, Rechnung bleibt angehalten
    pg.wait_for_timeout(500); pg.close(); cc.restart_server(); pg = seite(); pg.wait_for_function('ICMF.da', timeout=20000)
    assert anzahl(pg) == n and not pg.evaluate('icmFlopLaeuft()')
    # Lösung für alle Hände gegen die Lösung für eine Hand
    r = pg.evaluate("""async()=>{const z=ICMF.list[0],o=await libApi('get',{id:z.id}),D=o.gen.D,meta={};await icmDrillPost(null,0,D,o.seed,true,{alle:true,meta});
      const t=performance.now(),r=await meta.job.settle(),ms=performance.now()-t,w=icmFlopHaende(r,meta.sq,meta.job.hands,D.agg,D.hands[D.v]);
      const i=w[w.length>>1][0],c=meta.job.hands[i],sq={...meta.sq,hero:[c.a,c.b]};
      const a=await startSolve(sq).settle(),e=await startSolve({...sq,all:false}).settle();
      return {ms,da:await (async()=>{const x=[];for(const z of ICMF.list){const o=await libApi("get",{id:z.id}),m={};await icmDrillPost(null,0,o.gen.D,o.seed,true,{alle:true,meta:m});await m.job.settle();x.push(m.job.info)}return x})(),haende:w.length,opts:sq.opts.map(x=>x.label),pot:sq.pot,a:[a.freq,a.ev,a.evC,a.fold,a.eqC],e:[e.freq,e.ev,e.evC,e.fold,e.eqC]}}""")
    print(r)
    assert all(x.get('cached') for x in r['da']) and any(x.get('stored') for x in r['da']), r['da']
    assert r['ms'] < 3000 and all(abs(x - y) < 0.04 * r['pot'] for x, y in zip(r['a'][1], r['e'][1])), 'EV weicht ab'
    assert all(len(x) == len(r['opts']) for x in r['a'])
    # Drill: fertige Flops ohne Wartezeit
    pg.evaluate("SET.L.d.auto=false; ICMF.list.forEach(z=>z.uses=0); void newDrill()"); H = []
    for i in range(n):
        t = time.time(); pg.wait_for_selector('#d-acts button:not(.next)', timeout=60000); w = time.time() - t
        x = pg.evaluate("[drillMeta.hand, ICMF.list.map(z=>z.uses).join(), document.querySelectorAll('#d-table .board .card:not(.ph)').length]"); H.append(x); print(round(w, 1), x)
        assert w < 5 and x[2] == 3
        pg.click('#d-acts button:last-child'); pg.wait_for_selector('#d-acts button.next', timeout=60000)
        fb = pg.inner_text('#d-fb'); assert not any(z in fb for z in ('NaN', 'undefined', 'Infinity')) and 'EV-Verlust' in fb and 'Warum' in fb, fb
        if i < n - 1: pg.click('#d-acts button.next')
    print(fb.replace('\n', ' ')[:500])
    # derselbe Flop noch einmal: andere Hände
    hs = pg.evaluate("""async()=>{const s=new Set(),L=ICMF.list;const zahl=[];for(const z of L){const o=await libApi('get',{id:z.id}),m={};await icmDrillPost(null,0,o.gen.D,o.seed,true,{alle:true,meta:m});zahl.push(new Set(icmFlopHaende(await m.job.settle(),m.sq,m.job.hands,o.gen.D.agg,o.gen.D.hands[o.gen.D.v]).map(([i])=>shortHand([m.job.hands[i].a,m.job.hands[i].b]))).size)}
      /* der Flop mit den meisten lehrreichen Handarten; die Schwelle hängt davon ab */ const g=zahl.indexOf(Math.max(...zahl));window.__arten=zahl[g];ICMF.list=L.slice(g,g+1);for(let i=0;i<8;i++){ICMF.list[0].uses=0;const p=icmFlopDrill(drillId);
      for(let k=0;k<200&&!document.querySelector('#d-acts button:not(.next)');k++)await new Promise(r=>setTimeout(r,25));s.add(drillMeta.hand);document.querySelector('#d-acts').innerHTML='';drillId++;}ICMF.list=L;return [...s]}""")
    arten = pg.evaluate('window.__arten'); print('Hände zu einem Flop', hs, 'von', arten); assert len(hs) >= min(4, max(2, arten // 2))
    b.close()
db = sqlite3.connect(next(Path(cc.DATA).glob('*.db')), timeout=20)
print(db.execute("SELECT count(*), avg(length(c.result)), avg(length(l.gen)) FROM spot_lib l JOIN solve_cache c ON c.key=l.keyhash WHERE l.sett LIKE 'icmflop%'").fetchall())
print('ALLES OK' if not errs else 'FEHLGESCHLAGEN', errs[:3])
