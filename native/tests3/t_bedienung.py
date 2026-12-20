# Version 115: Bedienung. Prüft kompakte Statistik, festgehaltene Aktionsleiste, Kurzbewertung am Handy,
# Stack-Wahl im Charts-Reiter, eingeklappte Fortgeschrittenen-Einstellungen, leeres Review.
import asyncio
from playwright.async_api import async_playwright
U='file:///mnt/user-data/outputs/chip-compass.html'
async def main():
    ok=True
    def chk(c,msg):
        nonlocal ok; print(('OK  ' if c else 'FEHLER ')+msg); ok=ok and c
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]
        pg=await b.new_page(viewport={'width':1366,'height':800}); pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(U+'#drill'); await pg.wait_for_timeout(1500)
        chk(await pg.locator('#d-stats .stdet').count()==1 and not await pg.locator('#d-stats .hudt').is_visible(),'Drill: Tabelle je Street eingeklappt')
        r=await pg.evaluate("(()=>{const r=document.querySelector('#d-acts').getBoundingClientRect();return r.bottom<=innerHeight})()")
        chk(r,'Laptop 1366x800: Aktionsknöpfe ohne Scrollen sichtbar')
        await pg.goto(U+'#charts'); await pg.wait_for_timeout(800)
        chk(await pg.locator('#v-charts #set-stack .chip').count()>10,'Charts: Stack-Wahl im Reiter')
        await pg.click('#set-stack .chip[data-s="40"]'); await pg.wait_for_timeout(300)
        chk('40 bb' in await pg.inner_text('#c-desc'),'Charts: 40 bb gewählt')
        await pg.click('#set-stack .chip[data-s="100"]')
        await pg.click('#set-btn'); await pg.wait_for_timeout(300)
        chk(not await pg.locator('#set-rt, #set-skip').first.is_visible(),'Einstellungen: Fortgeschrittene eingeklappt')
        await pg.click('#set-close')
        await pg.goto(U+'#review'); await pg.wait_for_timeout(800)
        chk(await pg.locator('.rempty').is_visible() and not await pg.locator('#r-nav').is_visible(),'Review leer: Hinweis statt Pfeile')
        m=await b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True); m.on('pageerror',lambda e:errs.append(str(e)))
        await m.goto(U+'#drill'); await m.wait_for_timeout(1500)
        await m.keyboard.press('1'); await m.wait_for_timeout(1500)
        pk=m.locator('#v-drill .fbpeek')
        chk(await pk.is_visible(),'Handy: Kurzbewertung in der Leiste: '+(await pk.inner_text() if await pk.count() else '').replace('\n',' '))
        await pk.click(); await m.wait_for_timeout(1200)
        chk('angehalten' in await m.inner_text('#d-acts'),'Handy: Tippen hält den Countdown an')
        chk(not errs,'keine Skriptfehler '+str(errs))
        await b.close()
    print('ALLES OK' if ok else 'FEHLGESCHLAGEN')
asyncio.run(main())
