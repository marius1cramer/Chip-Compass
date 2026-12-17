import asyncio, sys
from playwright.async_api import async_playwright
U='file:///mnt/user-data/outputs/chip-compass.html'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        errs=[]
        for w,h,name in [(1400,900,'desk'),(400,860,'phone')]:
            pg=await b.new_page(viewport={'width':w,'height':h})
            pg.on('pageerror',lambda e:errs.append(str(e)))
            await pg.goto(U+'#spielen'); await pg.wait_for_timeout(1500)
            print(name,'Spielen-Leiste:',await pg.inner_text('[data-ovl="p-set"]'))
            await pg.screenshot(path=f'/tmp/gt/{name}_spielen.png')
            await pg.click('[data-ovl="p-set"]'); await pg.wait_for_timeout(300)
            print(' Fenster offen:',await pg.is_visible('#p-set'),'Fokus:',await pg.evaluate("document.activeElement.textContent"))
            await pg.screenshot(path=f'/tmp/gt/{name}_spielen_set.png')
            # Stack ändern
            sel=await pg.query_selector('#s-stk')
            if sel: await sel.select_option('50'); await pg.wait_for_timeout(300)
            await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200)
            print(' nach Esc offen:',await pg.is_visible('#p-set'),'Leiste:',await pg.inner_text('[data-ovl="p-set"]'))
            await pg.goto(U+'#drill'); await pg.wait_for_timeout(1500)
            print(name,'Drill-Leiste:',(await pg.inner_text('[data-ovl="d-set"]')).replace('\n',' | '))
            await pg.screenshot(path=f'/tmp/gt/{name}_drill.png')
            await pg.click('[data-ovl="d-set"]'); await pg.wait_for_timeout(300)
            await pg.click('#d-streets [data-s="2"]'); await pg.wait_for_timeout(400)
            await pg.screenshot(path=f'/tmp/gt/{name}_drill_set.png')
            await pg.click('#d-set [data-close]'); await pg.wait_for_timeout(300)
            print(' nach Fertig offen:',await pg.is_visible('#d-set'),'Leiste:',(await pg.inner_text('[data-ovl="d-set"]')).replace('\n',' | '))
            # Klick auf Hintergrund schließt
            await pg.click('[data-ovl="d-set"]'); await pg.wait_for_timeout(200)
            await pg.mouse.click(5,5); await pg.wait_for_timeout(200)
            print(' nach Hintergrund-Klick offen:',await pg.is_visible('#d-set'))
            await pg.close()
        print('Fehler:',errs)
        await b.close()
asyncio.run(main())
