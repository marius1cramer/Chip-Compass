import asyncio, random, time
from playwright.async_api import async_playwright
U='http://127.0.0.1:8377/'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(U+'#drill'); await pg.wait_for_timeout(1500)
        for sel,want in [('0',True),('1',False),('2',False),('pre',False)]:
            el=await pg.query_selector(f"#d-streets button.chip[data-s='{sel}']")
            if el and (await el.get_attribute('aria-pressed')=='true')!=want: await el.click(); await pg.wait_for_timeout(300)
        await pg.evaluate("SET.L.d.full=true; SET.solverT=0.3; saveSet(); 0")
        await pg.wait_for_timeout(20000)
        print('Warteschlange nach 40 s:',await pg.evaluate("PREF.q.length"))
        await pg.evaluate("void newDrill(); 0")
        rows=[]; seen=[]; n=0; t0=time.time(); dec=0
        while n<5 and time.time()-t0<400:
            t1=time.time()
            while time.time()-t1<120:
                if await pg.query_selector('#d-acts button.next'): break
                if await pg.evaluate("document.querySelectorAll('#d-acts button.act:not(.next)').length")>1: break
                txt=(await pg.inner_text('#d-acts'))[:40]+' / '+(await pg.inner_text('#d-info'))[:60]
                if dec>0 and (not seen or seen[-1]!=txt): seen.append(txt)
                await pg.wait_for_timeout(100)
            sp=0
            nx=await pg.query_selector('#d-acts button.next')
            if nx: n+=1; await nx.click(); dec=0; continue
            board=await pg.evaluate("[...document.querySelectorAll('#d-table .card')].filter(c=>!c.classList.contains('back')).length-2")
            rows.append((n+1,dec+1,board,round(time.time()-t1,1)))
            await pg.wait_for_timeout(3000)
            bs=await pg.query_selector_all('#d-acts button.act:not(.next)')
            if bs: await random.choice(bs).click(); dec+=1
            await pg.wait_for_timeout(200)
        print('(Hand, Entscheidung, Boardkarten, Sekunden bis Knöpfe):',rows)
        print('Angezeigt beim Warten:',seen[:12]); print('Fehler',errs[:3])
asyncio.run(main())
