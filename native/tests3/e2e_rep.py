import asyncio, sys, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        pg=await b.new_page(viewport={'width':1280,'height':1000})
        errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto('http://127.0.0.1:8377/#study'); await pg.wait_for_timeout(1500)
        await pg.click('#sy-mode [data-v="rep"]'); await pg.click('#sy-q [data-v="fast"]'); await pg.click('#sy-nf [data-v="25"]')
        await pg.click('#sy-go'); t=time.time()
        while time.time()-t<900:
            s=await pg.inner_text('#sy-status')
            if 'Report läuft' not in s and time.time()-t>20: break
            await pg.wait_for_timeout(5000)
        print('took',round(time.time()-t),'s', await pg.inner_text('#sy-status'))
        await pg.screenshot(path='rep_1280.png',full_page=True)
        await pg.click('#sy-rep [data-rs="ac"]'); await pg.wait_for_timeout(300)
        await pg.screenshot(path='rep_ac_1280.png',full_page=True)
        await pg.click('#sy-rep [data-sort="1"]'); await pg.wait_for_timeout(300)
        print('first row', (await pg.inner_text('#sy-rep tbody tr[data-flop]'))[:80].replace('\n',' '))
        print(errs); await b.close()
asyncio.run(main())
