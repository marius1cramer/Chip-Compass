import cc
import asyncio, random, time
from playwright.async_api import async_playwright
U=cc.SERVER+'/'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={'width':1400,'height':950}); pg=await ctx.new_page()
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(U+'#drill'); await pg.wait_for_timeout(1500)
        await pg.evaluate("SET.solverT=0.4; SET.L.d.auto=false; saveSet();")
        await cc.drill_auswahl(pg,['1'])
        await pg.goto(U+'#freizeit'); await pg.wait_for_timeout(500)
        for t in range(6):
            await pg.wait_for_timeout(5000)
        q=await pg.evaluate("PREF.q.length"); print('Warteschlange nach 30 s:',q,'gespeichert:',await pg.evaluate("SET.pref&&SET.pref.q.length"))
        await pg.wait_for_timeout(5000)
        print('Neustart des Programms')
        cc.restart_server()
        await pg.goto(U+'#drill'); await pg.reload(); await pg.wait_for_timeout(300)
        waits=[]
        for spot in range(4):
            t0=time.time()
            while time.time()-t0<120:
                if await pg.evaluate("document.querySelectorAll('#d-acts button.act:not(.next)').length")>1: break
                await pg.wait_for_timeout(100)
            waits.append(round(time.time()-t0,1))
            bs=await pg.query_selector_all('#d-acts button.act:not(.next)'); await random.choice(bs).click()
            for _ in range(600):
                nx=await pg.query_selector('#d-acts button.next')
                if nx: break
                await pg.wait_for_timeout(100)
            if nx: await nx.click()
        print('Wartezeiten nach Neustart:',waits)
        print('Fehler',[e for e in errs if 'Failed to fetch' not in e][:3])   # während des Neustarts ist das Programm kurz weg
asyncio.run(main())
