"""Version 114: Situations-Chip zeigt die Pot-Art (Open-Raise-, 3-Bet-, 4-Bet-, Limp-Pot) und den Preflop-Aggressor."""
import asyncio, sys
from playwright.async_api import async_playwright
URL='file://'+(sys.argv[1] if len(sys.argv)>1 else '/mnt/user-data/outputs/chip-compass.html')
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':900}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(URL+'#spielen'); await pg.wait_for_timeout(1500)
        await pg.click('[data-ovl="p-set"]'); await pg.wait_for_timeout(300)
        await pg.check('#p-loc input[data-k="flop"]'); await pg.click('#p-set [data-close]'); await pg.wait_for_timeout(300)
        seen=set()
        for k in range(5):
            await pg.evaluate("playHand()")
            try: await pg.wait_for_function("[...document.querySelectorAll('#p-acts button')].some(b=>/Check|Fold/.test(b.textContent))&&/Flop|Turn|River/.test(document.querySelector('#p-info').textContent)", timeout=60000)
            except Exception: print("Zeitüberschreitung", errs[:2]); continue
            chips=await pg.evaluate("[...document.querySelectorAll('.sc')].map(e=>e.textContent.trim()).filter(t=>/Pot/.test(t))")
            pre=await pg.evaluate("[...document.querySelectorAll('#p-log li')].map(l=>l.textContent).join(' / ')")
            print(f'Hand {k+1}: {chips[:1]} | {pre[:160]}'); seen.update(c.split(' ')[0] for c in chips[:1])
            break
        print('Gesehen:',seen,'Fehler',errs); await b.close()
asyncio.run(main())
