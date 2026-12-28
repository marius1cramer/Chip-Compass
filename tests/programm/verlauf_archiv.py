"""Version 147: Der Verlauf wird nie gekürzt. 21.000 Einträge überstehen Neuladen und Neustart, Zurücksetzen leert alles."""
import asyncio

import cc
from playwright.async_api import async_playwright


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 1400, 'height': 950})).new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(cc.SERVER + '/#statistik')
        await pg.wait_for_timeout(1200)
        await pg.evaluate("""()=>{for(let i=0;i<21000;i++) LOG.push({s:'p',m:'d',ts:1e12+i,i:'k'+i,t:'rfi',p:'BTN',h:'AKs',a:'raise',q:0,l:0,n:9,e:100,k:2,d:-1,g:[1,0],gs:"N"}); logArchiv(); saveLOG(true)}""")
        await pg.wait_for_timeout(2500)
        stand = "[LOG.length, new Set(LOG.map(r=>r.i)).size, LOG[0].i, LOG[LOG.length-1].i]"
        soll = [21000, 21000, 'k0', 'k20999']
        ok = []
        await pg.reload()
        await pg.wait_for_timeout(1200)
        ok.append(await pg.evaluate(stand))
        await pg.evaluate("LARC.k") or errs.append('keine Blöcke')
        cc.restart_server()
        ctx = await b.new_context(viewport={'width': 1400, 'height': 950})   # leerer Browser: alles kommt aus der Datenbank
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(cc.SERVER + '/#statistik')
        await pg.wait_for_timeout(1500)
        ok.append(await pg.evaluate(stand))
        await pg.click('#s-reset')
        await pg.wait_for_timeout(1500)
        await pg.reload()
        await pg.wait_for_timeout(1200)
        leer = await pg.evaluate('LOG.length')
        print(ok, 'nach Zurücksetzen', leer, errs)
        assert ok == [soll, soll] and leer == 0 and not errs
        await b.close()

asyncio.run(main())
