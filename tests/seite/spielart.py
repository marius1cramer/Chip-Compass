import cc
import asyncio, random, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':900,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE+'#spielen'); await pg.wait_for_timeout(1500)
        vis=lambda: pg.evaluate("['spielen','freizeit'].map(n=>n+':'+!document.querySelector('#v-'+n).hidden).join(' ')")
        print('Start:',await vis(),'| Tabs:',await pg.evaluate("[...document.querySelectorAll('nav a')].map(a=>a.textContent).join(',')"))
        await pg.click('[data-ovl="p-set"]'); await pg.wait_for_timeout(300); await pg.select_option('#p-mode','fz'); await pg.wait_for_timeout(800)
        if await pg.is_visible('#p-set'): await pg.click('#p-set [data-close]')
        print('nach Umschalten:',await vis())
        await pg.evaluate("window.__fast=true"); hands=0; t0=time.time(); tags=0
        while hands<8 and time.time()-t0<200:
            tags+=await pg.evaluate("document.querySelectorAll('#f-table .ptag').length")
            nx=await pg.query_selector('#f-acts button.next')
            if nx: hands+=1; await nx.click(); await pg.wait_for_timeout(50); continue
            bs=await pg.query_selector_all('#f-acts button.act')
            if bs:
                await random.choice(bs).click()
                for _ in range(100):
                    if 'Simulation läuft' not in await pg.inner_text('#f-fb'): break
                    await pg.wait_for_timeout(50)
            await pg.wait_for_timeout(50)
        log=await pg.inner_text('#f-log')
        print('Hände',hands,'| Kennzeichnungen gesehen:',tags,'| Wort Limper/Solide im Verlauf:', ('Limper' in log) or ('Solide' in log))
        await pg.reload(); await pg.wait_for_timeout(1200); print('nach Neuladen:',await vis())
        await pg.click('[data-ovl="f-set"]'); await pg.wait_for_timeout(300); await pg.select_option('#f-mode','gto'); await pg.wait_for_timeout(500); print('zurück:',await vis())
        await pg.goto(cc.PAGE+'#freizeit'); await pg.wait_for_timeout(800); print('alter Link #freizeit:',await vis(),await pg.evaluate("location.hash"))
        print('Fehler',errs[:3])
asyncio.run(main())
