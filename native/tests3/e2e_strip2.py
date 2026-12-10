import asyncio, random, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#drill'); await pg.wait_for_timeout(1500)
        await pg.evaluate("window.__fast=true; SET.L.d.full=false; saveSet(); 0")
        for sel,want in [('pre',True),('0',True)]:
            await pg.evaluate(f"(()=>{{const el=document.querySelector(\"#d-streets button.chip[data-s='{sel}']\"); if(el&&(el.getAttribute('aria-pressed')==='true')!=={str(want).lower()}) el.click();}})()"); await pg.wait_for_timeout(200)
        n=0;t0=time.time()
        while n<22 and time.time()-t0<200:
            nx=await pg.query_selector('#d-acts button.next')
            if nx: n+=1; await nx.click(); await pg.wait_for_timeout(150); continue
            bs=await pg.query_selector_all('#d-acts button.act:not([disabled]):not(.next)')
            if bs: await random.choice(bs).click()
            await pg.wait_for_timeout(150)
        print((await pg.inner_text('#d-strip')).replace('\n',' ')); print('Neuester Spot links:', await pg.evaluate("(()=>{const b=document.querySelector('#d-srow .sbox[data-i]'); return +b.dataset.i===Math.max(...[...document.querySelectorAll('#d-srow .sbox[data-i]')].map(x=>+x.dataset.i).filter(i=>ARCH[i]&&ARCH[i].post===ARCH[+b.dataset.i].post))})()"))
        await pg.screenshot(path='/home/claude/work/strip2.png',clip={'x':900,'y':0,'width':500,'height':950})
        bx=await pg.query_selector('#d-srow .sbox[data-i]'); await bx.click(); await pg.wait_for_timeout(300)
        print('Rückblick:',(await pg.inner_text('#d-info'))[:80])
        print('Fehler',errs[:3])
asyncio.run(main())
