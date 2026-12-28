# Version 144: Ein eigenes Turnier rechnet auch im PC-Programm und liegt danach in der Datenbank (neuer Browser, gleiches Programm)
import cc
import asyncio
from playwright.async_api import async_playwright


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        for lauf in (1, 2):   # jeder Durchgang mit leerem Browser
            c = await b.new_context(viewport={'width': 1500, 'height': 950})
            pg = await c.new_page()
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(cc.SERVER + '/#charts')
            await pg.wait_for_selector('#c-grid .cell')
            if lauf == 1:
                await pg.evaluate("ovlArea('t-set',true)")
                await pg.click('#t-liste .chip:last-child')
                await pg.fill('#t-name', 'Abendturnier')
                await pg.fill('#t-plaetze [data-z="0"]', '2')
                await pg.fill('#t-plaetze [data-z="1"]', '1')
                await pg.fill('#t-ent', '3')
                await pg.click('#t-los')
                await pg.wait_for_function("()=>TUR.length===2&&!turAktiv()&&!turOffen(TUR[1]).length", timeout=90000)
                # Entwurf: getippt, nie gerechnet, muss trotzdem in der Datenbank liegen
                await pg.click('#t-liste .chip:last-child')
                await pg.fill('#t-name', 'Morgen')
                await pg.fill('#t-plaetze [data-z="0"]', '70')
                await pg.wait_for_timeout(1000)
            r = await pg.evaluate("()=>[TUR.length,TUR[1]&&TUR[1].nm,Object.keys(ICMD.sc).filter(id=>ICMD.sc[id].pk==='e2').length]")
            print(lauf, r)
            assert r == [2, 'Abendturnier', 6], r
            # drei Knöpfe in einer Zeile (hier mit der echten Schrift, die lädt nur das Programm)
            for w, h in ((1500, 900), (1366, 700), (1024, 768)):
                await pg.set_viewport_size({'width': w, 'height': h})
                await pg.evaluate("ICMS().on=true;location.hash='#drill';syncSetUI();drillUI()")
                await pg.wait_for_timeout(500)
                r = await pg.evaluate("()=>{const e=document.querySelector('#d-game'),b=[...e.querySelectorAll('.chip:not(#d-kz)')].map(x=>x.getBoundingClientRect());return [b.length,new Set(b.map(x=>Math.round(x.top))).size,b[2].width>0&&b[2].right<=e.parentNode.getBoundingClientRect().right+1]}")
                assert r == [3, 1, True], (w, r)
            await pg.evaluate("ovlArea('t-set',true)")
            e = await pg.evaluate("()=>[document.querySelector('#t-name').value,document.querySelector('#t-plaetze [data-z=\"0\"]').value]")
            assert e == ['Morgen', '70'], e
            await c.close()
        assert not errs, errs
        await b.close()


asyncio.run(main())
