import asyncio, random, time
from playwright.async_api import async_playwright
U='http://127.0.0.1:8377/'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(U+'#drill'); await pg.wait_for_timeout(1500)
        await pg.evaluate("SET.solverT=0.4; SET.L.d.auto=false; saveSet();")
        for s,want in [('0',True),('1',True),('pre',False)]:
            el=await pg.query_selector(f"#d-streets button.chip[data-s='{s}']")
            if el and (await el.get_attribute('aria-pressed')=='true')!=want: await el.click(); await pg.wait_for_timeout(300)
        print('Auswahl', await pg.evaluate("JSON.stringify(SET.dsel.streets)"))
        await pg.goto(U+'#spielen'); await pg.reload(); await pg.wait_for_timeout(800)
        print('Leiste im Spielen-Tab sichtbar beim Start:', not await pg.evaluate("document.querySelector('#p-strip').hidden"))
        for t in range(9):
            await pg.wait_for_timeout(5000); print(f'nach {5*(t+1)} s im Spielen-Tab: Warteschlange', await pg.evaluate("PREF.q.length"))
        await pg.goto(U+'#drill'); waits=[]
        for spot in range(8):
            t0=time.time()
            while time.time()-t0<120:
                if await pg.evaluate("document.querySelectorAll('#d-acts button.act:not(.next)').length")>1: break
                await pg.wait_for_timeout(100)
            waits.append(round(time.time()-t0,1))
            await pg.wait_for_timeout(2000)
            bs=await pg.query_selector_all('#d-acts button.act:not(.next)'); await random.choice(bs).click()
            t1=time.time()
            while time.time()-t1<90:
                nx=await pg.query_selector('#d-acts button.next')
                if nx: break
                await pg.wait_for_timeout(100)
            fbw=round(time.time()-t1,1); q=await pg.evaluate("PREF.q.length")
            print(f'Spot {spot+1}: Knöpfe nach {waits[-1]} s, Bewertung nach {fbw} s, Warteschlange {q}')
            if nx: await nx.click()
        print('Fehler', errs[:3])
asyncio.run(main())
