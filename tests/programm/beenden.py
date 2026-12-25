import cc
import asyncio, time
from playwright.async_api import async_playwright
U=cc.SERVER+'/'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page()
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        pg.on('dialog',lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(U+'#spielen'); await pg.wait_for_timeout(1500)
        print('Beenden-Knopf sichtbar:',await pg.evaluate("!document.querySelector('#set-quitbox').hidden"))
        await pg.evaluate("document.querySelector('#set-quit').click()"); await pg.wait_for_timeout(1500)
        print('Seite:',(await pg.inner_text('body'))[:60])
        print('Programm läuft noch:',cc.running()); assert not cc.running()
        print('Fehler',errs[:2])
asyncio.run(main())
