"""Version 114: Postflop-Drill zeigt in der Infozeile nur die aktuelle Lage; Pot-Art steht im Chip."""
import asyncio, sys
from playwright.async_api import async_playwright
URL='file://'+(sys.argv[1] if len(sys.argv)>1 else '/mnt/user-data/outputs/chip-compass.html')
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':900}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(URL+'#drill'); await pg.wait_for_timeout(1500)
        await pg.click('[data-ovl="d-set"]'); await pg.wait_for_timeout(300)
        await pg.click('#d-streets [data-s="0"]'); await pg.wait_for_timeout(200)
        await pg.click('#d-streets [data-s="pre"]'); await pg.wait_for_timeout(200)
        await pg.click('#d-set [data-close]')
        for k in range(2):
            try: await pg.wait_for_function("/^(Flop|Turn|River)/.test(document.querySelector('#d-info').textContent)&&document.querySelectorAll('#d-acts button').length>1", timeout=150000)
            except Exception: print('Zeitüberschreitung:', await pg.inner_text('#d-info')); break
            info=await pg.inner_text('#d-info')
            chips=await pg.evaluate("[...document.querySelectorAll('#v-drill .sc')].map(e=>e.textContent.trim()).join(' | ')")
            print('Info:', info); print('Chips:', chips[:200])
            await pg.evaluate("newDrill()"); await pg.wait_for_timeout(800)
        print('Fehler', errs); await b.close()
asyncio.run(main())
