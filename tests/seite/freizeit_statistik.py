import cc
import asyncio, random, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':900,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE+'#freizeit'); await pg.wait_for_timeout(1200)
        await pg.evaluate("window.__fast=true")
        hands=0;t0=time.time()
        while hands<25 and time.time()-t0<300:
            nx=await pg.query_selector('#f-acts button.next')
            if nx: hands+=1; await nx.click(); await pg.wait_for_timeout(50); continue
            bs=await pg.query_selector_all('#f-acts button.act')
            if bs:
                # meist vernünftig: nicht immer All-in
                cand=[x for x in bs if 'allin' not in (await x.get_attribute('class'))] or bs
                await random.choice(cand).click()
                for _ in range(100):
                    if 'Simulation läuft' not in await pg.inner_text('#f-fb'): break
                    await pg.wait_for_timeout(50)
            await pg.wait_for_timeout(50)
        print('Hände',hands,'Zeit',round(time.time()-t0))
        # Einstellungen ändern
        await pg.click('[data-ovl="f-set"]'); await pg.wait_for_timeout(300); await pg.select_option('#f-fish','1'); await pg.wait_for_timeout(500)
        print('Kopf:',(await pg.inner_text('#f-loc-sum')))
        await pg.goto(cc.PAGE+'#statistik'); await pg.wait_for_timeout(800)
        # eigene Herkunft, nie gegen GTO gewertet
        r=await pg.evaluate("(()=>{const d=stAuswahl().dec; return {n:d.length, f:d.every(x=>x.m==='f'), gto:d.filter(x=>x.gs||x.q!=null||x.g).length};})()")
        print(r)
        for v in ['ov','leaks','matrix','trend','street','hands']:
            await pg.click(f"#s-tab .chip[data-v='{v}']"); await pg.wait_for_timeout(200)
            print(v,(await pg.inner_text('#s-body'))[:120].replace('\n',' '))
        assert r['n']>10 and r['f'] and r['gto']==0 and not errs, (r,errs[:5])
asyncio.run(main())
