"""Neun Bereiche für den eigenen Stack: Umstellung alter Einstellungen, Auswahl, gezogene Größen, Hände in allen Bereichen."""
import cc
import asyncio, json
from playwright.async_api import async_playwright
ALLE=['3','6','10','15','20','30','50','80','125']
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1280,'height':900}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(cc.PAGE+'#drill'); await pg.wait_for_timeout(500)
        # alte Einstellungen (bis Version 147) übernehmen
        for alt,neu in [(['s'],ALLE[:4]),(['m'],ALLE[4:6]),(['b'],ALLE[6:8]),(['s','m','b'],ALLE[:8]),(['125'],['125']),(['x'],ALLE[:8])]:
            await pg.evaluate("h=>{SET.L.d.hs=h; SET.L.d.rand=true; SET.L.s.rand=true; saveSet();}",alt); await pg.reload(); await pg.wait_for_timeout(400)
            got=await pg.evaluate("SET.L.d.hs"); assert got==neu,(alt,got)
        # ein in Version 147 begonnenes Training holt beim Beenden alte Kürzel zurück
        await pg.evaluate("()=>{const kl=x=>JSON.parse(JSON.stringify(x));SET.train={k:'chip|0|rfi|CO|9',t0:1,n:0,prev:{n:SET.n,d:Object.assign(kl(SET.L.d),{hs:['b']}),icm:SET.icm&&kl(SET.icm)}};trEnde(true);}")
        assert await pg.evaluate("SET.L.d.hs")==['50','80']
        r=await pg.evaluate("""()=>{const o={};for(const x of HSB){const L={rand:true,hs:[x[0]]},h=[],pf=[];let tief=0;
          for(let i=0;i<2000;i++){const s=heroStack(L);h.push(s);pf.push(postStack(L));if(oppStack(s)>100)tief++;}
          o[x[0]]={ok:h.every(s=>s>=x[1]&&s<=x[2])&&new Set(h).size===x[3].length,pf:[Math.min(...pf),Math.max(...pf)],tief:tief/2000};}return o;}""")
        print(json.dumps(r)); assert all(v['ok'] for v in r.values())
        assert r['125']['tief']>.4 and r['50']['tief']==0
        # Auswahl im Fenster
        await pg.click('[data-ovl="d-set"]'); d=pg.locator('#d-loc .chip[data-h]')
        await pg.evaluate("document.querySelectorAll('#d-loc').forEach(x=>{x.open=true;x.querySelectorAll('details').forEach(y=>y.open=true)})")
        print(await d.all_inner_texts()); assert await d.count()==9
        await pg.evaluate("SET.L.d.hs=['3'];syncSetUI()"); await pg.click('#d-loc [data-h="125"]'); await pg.click('#d-loc [data-h="3"]'); await pg.click('#d-loc [data-h="125"]')
        assert await pg.evaluate("SET.L.d.hs")==['125']   # die letzte lässt sich nicht ausschalten
        for name,w,h in [('pc',1280,900),('handy',390,844)]:
            await pg.set_viewport_size({'width':w,'height':h}); await pg.wait_for_timeout(400); await pg.evaluate("document.querySelector('#d-loc .chip[data-h=\"3\"]').scrollIntoView({block:'center'})"); await pg.wait_for_timeout(200)
            await pg.screenshot(path=cc.out(f'stack_bereiche_{name}.png'))
            assert await pg.evaluate("document.documentElement.scrollWidth<=innerWidth")
        await pg.keyboard.press('Escape'); await pg.set_viewport_size({'width':1280,'height':900})
        # Preflop-Drill und Spielen je Bereich: eigener Stack liegt im Bereich
        for k in ALLE:
            x=await pg.evaluate("""async k=>{SET.solver=false;window.__fast=1;for(const m of ['s','d'])Object.assign(SET.L[m],{hs:[k],rand:true,full:false});const b=HSV[k],alt=preSpot,s=[];
              preSpot=(t,h,stk)=>{s.push(stk[h]);return alt(t,h,stk);};for(let i=0;i<12;i++){newDrill();await new Promise(r=>setTimeout(r,20));}
              preSpot=alt;playHand();await new Promise(r=>setTimeout(r,150));return {n:s.length,ok:s.every(v=>v>=b[1]&&v<=b[2])};}""",k)
            print(k,x); assert x['n']>=12 and x['ok']
        print('errors',errs); assert not errs; await b.close()
asyncio.run(main())
