import asyncio, random, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#spielen'); await pg.wait_for_timeout(1500)
        hands=0; t0=time.time()
        while hands<5 and time.time()-t0<200:
            nx=await pg.query_selector('#p-acts button.act.next')
            if nx:
                hands+=1
                print('Hand fertig. strip hidden:',await pg.evaluate("document.querySelector('#p-strip').hidden"),'ARCHS.p',await pg.evaluate("ARCHS.p.length"),'HIST.p',await pg.evaluate("HIST.p&&HIST.p.snaps.length"))
                await nx.click(); await pg.wait_for_timeout(300); continue
            bs=await pg.query_selector_all('#p-acts button.act:not([disabled])')
            if bs: await random.choice(bs).click()
            await pg.wait_for_timeout(300)
        print('Fehler',errs[:3])
        print(await pg.evaluate("[...document.querySelectorAll('#p-acts button')].map(b=>b.className+':'+b.innerText).join(' | ')"))
asyncio.run(main())
