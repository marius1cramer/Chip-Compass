"""Knopf „Flops rechnen“: bestellt Flops zur gewählten Auswahl (Chip-EV und Turnier), speichert sie, der Drill spielt sie mit wechselnden Händen
und rechnet Turn und River beim Spielen."""
import cc
import time
from playwright.sync_api import sync_playwright

WARTEN = "[...document.querySelectorAll('#d-acts button:not([disabled])')].length>0"
with sync_playwright() as p:
    b = p.chromium.launch(); errs = []
    def seite():
        pg = b.new_page(viewport={'width': 1500, 'height': 1000}); pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        pg.add_init_script('window.__fast=true'); pg.goto(cc.SERVER + '/#drill'); pg.wait_for_timeout(500)
        return pg
    pg = seite()
    # Auswahl: BTN gegen BB, 20 bb (klein, damit es ohne Grafikkarte schnell geht), Turnier-Flops quer durch alle Turniere aus
    pg.evaluate("icmFlopSet().on=false; SET.libMax=0; SET.L.d.auto=false; SET.L.d.stack=20; SET.L.d.blind=false; SET.skipEq=0; SET.solverT=.4; FL_ZAHL.unshift(3); SET.flopZ=3; saveSet(); syncSetUI()")
    pg.click('[data-ovl=d-set]')
    pg.click('#d-streets [data-s="0"]'); pg.click('#d-streets [data-s="pre"]')
    pg.select_option('#d-pos', label='BTN'); pg.select_option('#d-vpos', label='BB'); pg.wait_for_timeout(300)
    print(pg.inner_text('#d-fl').replace('\n', ' | '))
    assert 'du BTN · gegen BB · 20 bb · 9 Spieler' in pg.inner_text('#d-fl-w')
    pg.click('#d-fl-los'); t0 = time.time()
    assert pg.is_checked('#d-fl-voll') and pg.evaluate('SET.L.d.full')
    # andere Auswahl während der Rechnung: Die Bestellung bleibt bei ihrer
    pg.select_option('#d-pos', label='CO'); pg.wait_for_timeout(300)
    pg.locator('#d-fl').scroll_into_view_if_needed(); pg.screenshot(path=cc.out('flops_rechnen.png'))
    pg.select_option('#d-pos', label='BTN')
    pg.wait_for_function('FLA.liste().length===0', timeout=150000)
    n = pg.evaluate('FLA.list.length'); L = pg.evaluate('FLA.list.map(z=>z.m)')
    print('gerechnet', n, 'in', round(time.time() - t0), 's', [(m['hp'], m['vp'], m['e'], m['nd'], m['f'], m['ex']) for m in L])
    assert n == 3 and all((m['hp'], m['vp'], m['pt'], m['e']) == ('BTN', 'BB', 'srp', 20) for m in L) and len({m['mu'] for m in L}) == 3
    print(pg.inner_text('#d-fl-t')); assert '3 gespeicherte Flops passen' in pg.inner_text('#d-fl-t')
    # Neustart: Flops noch da, Lösung kommt aus der Datenbank
    pg.close(); cc.restart_server(); pg = seite(); pg.wait_for_function('FLA.da', timeout=20000)
    assert pg.evaluate('flopPassend().length') == 3
    r = pg.evaluate("""async()=>{const x=[];for(const z of FLA.list){const o=await libApi('get',{id:z.id}),meta={};await flopSpiel({m:z.m,D:o.gen.D,seed:o.seed},{meta});await meta.job.settle();x.push(meta.job.info)}return x}""")
    print(r); assert all(x.get('cached') for x in r)
    # Drill: ohne Wartezeit, und bis zum Ende der Hand
    streets = set(); H = []
    pg.evaluate("SET.libMax=0; FLA.list.forEach(z=>z.uses=0); void newDrill()")
    for i in range(3):
        t = time.time(); pg.wait_for_selector('#d-acts button:not(.next)', timeout=60000); w = time.time() - t
        x = pg.evaluate("[drillMeta.hand, document.querySelectorAll('#d-table .board .card:not(.ph)').length, FLA.list.map(z=>z.uses).join()]"); H.append(x)
        print(round(w, 1), x); assert w < 5 and x[1] == 3
        for _ in range(14):
            pg.wait_for_function(WARTEN, timeout=90000)
            if pg.query_selector('#d-acts button.next'): break
            streets.add(pg.evaluate("document.querySelectorAll('#d-table .board .card:not(.ph)').length"))
            ok = pg.query_selector('#d-acts button:has-text("Check")') or pg.query_selector('#d-acts button:has-text("Call")')
            ok.click(); pg.wait_for_timeout(400)
        fb = pg.inner_text('#d-fb'); assert 'NaN' not in fb and 'undefined' not in fb, fb
        print(' ', pg.inner_text('#d-info')[:140])
        if i < 2: pg.click('#d-acts button.next')
    print('Boardkarten bei Entscheidungen', streets); assert 3 in streets and streets & {4, 5}
    # derselbe Flop: andere Hände, anderer Turn; Gegnerhand passt zu allen Karten
    v = pg.evaluate("""async()=>{const L=FLA.list,s=new Set(),t=new Set(),f=postflop;let ok=true;FLA.list=L.slice(0,1);
      window.__pf=[];for(let i=0;i<8;i++){L[0].uses=0;const id=++drillId;void flopDrill(id);
       for(let k=0;k<400&&!document.querySelector('#d-acts button:not(.next)');k++)await new Promise(r=>setTimeout(r,25));
       s.add(drillMeta.hand);document.querySelector('#d-acts').innerHTML='';}
      drillId++;FLA.list=L;
      for(let i=0;i<300;i++){const d=[1,2,3,0,0];flopNeueKarten(d,0,[10,11]);t.add(d[3]);if(new Set([...d,10,11]).size!==7)ok=false}
      return [[...s],t.size,ok]}""")
    print(v); assert len(v[0]) >= 3 and v[1] > 40 and v[2]
    # Population-Exploits: Lösung für alle Hände = Lösung für eine Hand
    q = pg.evaluate("""async()=>{const C={...flopWahl(),pop:true},P=await flopPlan(C,[],new Set()),meta={};await flopSpiel(P,{meta});const r=await meta.job.settle();
      const w=icmFlopHaende(r,meta.sq,meta.job.hands,flopAgg(P.D),P.D.vh),i=w[w.length>>1][0],c=meta.job.hands[i],sq={...meta.sq,hero:[c.a,c.b]};
      const a=await startSolve(sq).settle(),e=await startSolve({...sq,all:false}).settle();return [w.length,sq.pot,a.ev,e.ev,a.evG,e.evG,a.gain]}""")
    print(q); assert q[4] and all(abs(x - y) < .05 * q[1] for x, y in zip(q[2], q[3]))
    # Turnier: nur die gewählte Auswahl, zählt nicht zu den 1000
    pg.evaluate("""ICMS().on=true;ICMS().st=['0'];ICMS().ph=['itm'];ICMS().hp=['BB'];FL_ZAHL.unshift(2);SET.flopZ=2;SET.L.d.auto=false;
      const f=icmDeal;icmDeal=I=>{for(let i=0;i<400;i++){const d=f(I);if(!d||d.eff<14)return d}};saveSet();syncSetUI()""")
    pg.click('[data-ovl=d-set]'); pg.wait_for_timeout(300); print(pg.inner_text('#d-fl-w')); pg.click('#d-fl-los'); t0 = time.time()
    pg.locator('#d-fl').scroll_into_view_if_needed(); pg.screenshot(path=cc.out('flops_rechnen_icm.png'))
    pg.wait_for_function('FLA.liste().length===0', timeout=200000)
    m = pg.evaluate('ICMF.list.map(z=>z.m)'); print('Turnier', len(m), round(time.time() - t0), 's', [(x['ph'], x['hp'], x['vp'], x['w']) for x in m], pg.inner_text('#d-fl-t'))
    assert len(m) == 2 and all(x['ph'] == 'itm' and x['hp'] == 'BB' for x in m) and pg.evaluate('icmFlopStand().length') == 0 and pg.evaluate('ICMS().full')
    pg.click('#d-set [data-close]'); pg.evaluate('ICMF.list.forEach(z=>z.uses=0);void newDrill()'); streets = set()
    for i in range(2):
        for _ in range(14):
            pg.wait_for_function(WARTEN, timeout=90000)
            if pg.query_selector('#d-acts button.next'): break
            streets.add(pg.evaluate("document.querySelectorAll('#d-table .board .card:not(.ph)').length"))
            ok = pg.query_selector('#d-acts button:has-text("Check")') or pg.query_selector('#d-acts button:has-text("Call")')
            ok.click(); pg.wait_for_timeout(400)
        print(' ', pg.inner_text('#d-info')[:160])
        if i < 1: pg.click('#d-acts button.next')
    print('Turnier, Boardkarten', streets); assert 3 in streets
    # Abbrechen
    pg.click('[data-ovl=d-set]'); pg.click('#d-fl-los'); pg.wait_for_timeout(300); pg.click('.flr-a button'); pg.wait_for_timeout(300)
    assert pg.evaluate('FLA.liste().length') == 0 and not pg.query_selector('.flr-a')
    pg.wait_for_function('!FLA.laeuft', timeout=60000)
    b.close()
print('ALLES OK' if not errs else 'FEHLGESCHLAGEN', errs[:3])
