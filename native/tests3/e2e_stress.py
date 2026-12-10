import asyncio, random, time
from playwright.async_api import async_playwright
U='http://127.0.0.1:8377/'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(U+'#drill'); await pg.wait_for_timeout(1500)
        await pg.evaluate("SET.solverT=0.3; SET.L.d.full=true; saveSet(); 0")
        for sel,want in [('0',True),('1',True),('2',True),('pre',True)]:
            await pg.evaluate(f"(()=>{{const el=document.querySelector(\"#d-streets button.chip[data-s='{sel}']\"); if(el&&(el.getAttribute('aria-pressed')==='true')!=={str(want).lower()}) el.click();}})()"); await pg.wait_for_timeout(200)
        t0=time.time(); n=0
        while time.time()-t0<float(__import__('sys').argv[1]):
            nx=await pg.query_selector('#d-acts button.next')
            if nx: n+=1; await nx.click(); await pg.wait_for_timeout(200); continue
            bs=await pg.query_selector_all('#d-acts button.act:not([disabled]):not(.next)')
            if bs: await random.choice(bs).click()
            await pg.wait_for_timeout(400)
        print('Spots',n,'Bibliothek',await pg.evaluate("LIB.total"),'Fehler',errs[:3])
asyncio.run(main())
