import asyncio, random, time, re
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#drill'); await pg.wait_for_timeout(1500)
        await pg.evaluate("window.__fast=true; SET.L.d.full=false; SET.L.d.rand=true; saveSet(); applySet(); 0")
        for sel,want in [('pre',True),('0',False),('1',False),('2',False)]:
            await pg.evaluate(f"(()=>{{const el=document.querySelector(\"#d-streets button.chip[data-s='{sel}']\"); if(el&&(el.getAttribute('aria-pressed')==='true')!=={str(want).lower()}) el.click();}})()"); await pg.wait_for_timeout(100)
        n=0;bad=[];t0=time.time();zero=0
        while n<400 and time.time()-t0<240:
            nx=await pg.query_selector('#d-acts button.next')
            if nx:
                t=await pg.inner_text('#d-fb'); n+=1
                m=re.search(r'EV-Verlust: ([0-9,]+) bb',t)
                if m and m.group(1)=='0,00':
                    zero+=1
                    if not t.startswith(('Bester Zug','Guter Zug')): bad.append(t.split('\n')[0]+' | '+(await pg.inner_text('#d-info'))[:70])
                await nx.click(); await pg.wait_for_timeout(30); continue
            bs=await pg.query_selector_all('#d-acts button.act:not([disabled]):not(.next)')
            if bs: await random.choice(bs).click()
            await pg.wait_for_timeout(30)
        print('Spots',n,'davon 0,00 bb Verlust',zero,'davon schlechter als gut bewertet:',len(bad)); print(bad[:6]); print('Fehler',errs[:3])
asyncio.run(main())
