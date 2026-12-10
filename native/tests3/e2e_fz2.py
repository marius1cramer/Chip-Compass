import asyncio, random, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#freizeit'); await pg.wait_for_timeout(1200)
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
        await pg.click('#f-loc summary'); await pg.select_option('#f-fish','1'); await pg.wait_for_timeout(500)
        print('Kopf:',(await pg.inner_text('#f-loc summary')))
        await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#statistik'); await pg.wait_for_timeout(800)
        for v in ['pre','post']:
            el=await pg.query_selector(f"#s-tab .chip[data-v='{v}']"); await el.click(); await pg.wait_for_timeout(300)
            el=await pg.query_selector("#s-src .chip[data-v='f']"); await el.click(); await pg.wait_for_timeout(300)
            print(v,(await pg.inner_text('#s-body'))[:160].replace('\n',' '))
        print('Fehler',errs[:5])
asyncio.run(main())
