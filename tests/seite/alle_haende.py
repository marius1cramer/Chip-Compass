# Version 146: „Alle Hände zufällig“ (Standard aus) im Cash-Drill, ICM-Drill und Tab „ICM“; Filter „Nur zufällig ausgeteilte“ in der Statistik
import cc
import asyncio
from playwright.async_api import async_playwright
U = cc.PAGE
ZIEHEN = """([n,all])=>{const L={close:false,all};
  /* Anteile je Handart (Paar, suited, offsuit), klare Folds und AKo gegen 72o */
  const z={n:0,paar:0,suited:0,fold:0,ako:0,o72:0}, add=(i,f)=>{const s=clsName(i); z.n++; if(s.length===2)z.paar++; else if(s[2]==='s')z.suited++; if(f)z.fold++; if(s==='AKo')z.ako++; if(s==='72o')z.o72++;};
  const c={...z}, S=preSpot('rfi',0,POS.map(()=>100));
  for(let k=0;k<n;k++){const r=preSpotHand(S,L.close,L.all); add(r.idx,S.sp.r[r.idx]+S.sp.c[r.idx]<=0);} const cash={...z};
  Object.assign(z,c); /* nur ein Tisch, an dem der Erste einen guten Teil foldet: wird fast alles gespielt, gibt es keine klaren Folds und „aus“ zieht wie „an“ */
  let X, I; do{ X=icmLoad(icmPick()); I=icmSpots(X,0,['rfi'])[0]; }while(!I||X.str[I.key][0].filter(f=>f>.99).length<60); I.h=0;
  for(let k=0;k<n;k++){const i=icmPickHand(X,I,0,L.close,true,L.all); add(i,X.str[I.key][0][i]>.99);} return {cash,icm:{...z}};}"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs, bad = [], []
        pg = await b.new_page(viewport={'width': 1400, 'height': 950})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(U + '#drill')
        await pg.wait_for_timeout(800)
        if await pg.evaluate("SET.L.d.all||SET.L.s.all"): bad.append('Standard ist nicht aus')
        n = 40000
        for all_ in (True, False):
            r = await pg.evaluate(ZIEHEN, [n, all_])
            for wo, z in r.items():
                print(wo, 'an ' if all_ else 'aus', z)
                echt = abs(z['paar'] / n - 78 / 1326) < .006 and abs(z['suited'] / n - 312 / 1326) < .01 and abs(z['ako'] - z['o72']) < 110
                if echt != all_: bad.append((wo, all_, z))
        # gegen 3-Bet nur Hände, die man eröffnet
        r = await pg.evaluate("""()=>{const S=preSpot('3bet',2,POS.map(()=>100)); let f=0; for(let k=0;k<3000;k++) if(!(S.mask[preSpotHand(S,false,true).idx]>0)) f++; return f}""")
        if r: bad.append(('gegen 3-Bet unmögliche Hände', r))
        # Schalter in den Einstellungen, für jeden Bereich einzeln
        for m, sel in (('d', '#d-loc [data-k=all]'), ('d', '#d-icmsel [data-iall]'), ('s', '#p-icmsel [data-iall]')):
            await pg.evaluate("SET.L.d.all=SET.L.s.all=false; ICMS().on=%s; saveSet(); syncSetUI(); drillUI(); void newDrill()" % ('true' if 'icmsel' in sel else 'false'))
            await pg.goto(U + ('#drill' if m == 'd' else '#spielen'))
            await pg.wait_for_timeout(300)
            await pg.click(f'.gearbar[data-ovl={"d" if m == "d" else "p"}-set]')
            await pg.click(sel)
            r = await pg.evaluate("[SET.L.d.all,SET.L.s.all]")
            zu = await pg.is_visible(sel.replace('data-k=all', 'data-k=close').replace('data-iall', 'data-iclose'))
            print(sel, r, 'nur knappe sichtbar', zu)
            if r != [m == 'd', m == 's'] or zu: bad.append((sel, r, zu))
            await pg.keyboard.press('Escape')
            # eine Entscheidung treffen: Eintrag mit z
            acts = '#d-acts' if m == 'd' else '#p-acts'
            await pg.wait_for_selector(acts + ' button:not(.next)', timeout=20000)
            q = await pg.evaluate("LOG.length")
            await pg.click(acts + ' button:not(.next) >> nth=0')
            await pg.wait_for_function(f"LOG.slice({q}).some(r=>r.s==='p')")
            e = await pg.evaluate(f"LOG.slice({q}).find(r=>r.s==='p')")
            print('  Eintrag', e)
            if e.get('z') != 1: bad.append((sel, 'ohne z', e))
        # Statistik: Filter
        await pg.evaluate("""()=>{LOG=[]; for(let i=0;i<40;i++) LOG.push({s:'p',t:'rfi',p:'CO',k:2,c:0,n:9,m:i<20?'i':'d',q:0,d:-1,h:'AKo',a:i%2?'raise':'fold',b:'raise',l:0,ts:1,...(i%4<2?{z:1}:{})});}""")
        await pg.goto(U + '#statistik')
        await pg.evaluate("Object.assign(SV,{start:1,o:'t',ev:'icm',tab:'ov'}); renderStats()")
        v = []
        for ev in ('icm', 'chip'):
            await pg.click(f'#s-ev [data-v={ev}]')
            for z in (0, 1):
                v.append(await pg.evaluate("[stAuswahl().dec.length,stHud(stAuswahl().rows).vpip.o]"))
                await pg.click('#s-z [data-v=z]')
        print('Statistik', v)
        if v != [[20, 20], [10, 10], [20, 20], [10, 10]]: bad.append(v)
        await pg.screenshot(path=cc.out('alle_haende_stat.png'))
        print('Auffällig:', bad, 'Fehler:', errs)
        await b.close()
        assert not bad and not errs


asyncio.run(main())
