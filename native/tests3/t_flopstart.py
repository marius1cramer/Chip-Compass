"""Version 112: Spielen „Ab dem Flop spielen“ – Preflop automatisch nach Chart, erste eigene Entscheidung am Flop."""
import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':900}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#spielen'); await pg.wait_for_timeout(1500)
        await pg.click('[data-ovl="p-set"]'); await pg.wait_for_timeout(300)
        await pg.check('#p-loc input[data-k="flop"]'); await pg.wait_for_timeout(300)
        print('Knappe-Hände-Häkchen sichtbar:', await pg.locator('#p-loc input[data-k="close"]').count())
        await pg.click('#p-set [data-close]'); await pg.wait_for_timeout(200)
        print('Leiste:', await pg.inner_text('[data-ovl="p-set"]'))
        for k in range(4):
            try: await pg.wait_for_function("document.querySelectorAll('#p-acts button').length>0", timeout=150000)
            except Exception: print('ZEITÜBERSCHREITUNG', await pg.inner_text('#p-info')); break
            info=await pg.inner_text('#p-info'); acts=await pg.inner_text('#p-acts'); log=await pg.evaluate("[...document.querySelectorAll('#p-log li')].map(l=>l.textContent).join(' / ')")
            print(f'Hand {k+1}:', info[:110].replace('\n',' '), '| Optionen:', acts.replace('\n',' · ')[:90])
            print('   Verlauf:', log.replace('\n',' / ')[:260])
            await pg.evaluate("playHand()"); await pg.wait_for_timeout(500)
        print('Fehler', errs); await b.close()
asyncio.run(main())
