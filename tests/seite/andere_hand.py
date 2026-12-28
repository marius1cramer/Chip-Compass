"""Andere Hände im Preflop-Chart anklicken (Version 167): Drill Chip-EV und Turnier, Rückblick, Review; Werte stimmen mit der eigenen Bewertung überein."""
import asyncio

import cc
from playwright.async_api import async_playwright

schlecht = 0


def ok(was, gut, mehr=''):
    global schlecht
    schlecht += not gut
    print('ok ' if gut else 'FEHLGESCHLAGEN', was, mehr if not gut else '', flush=True)


GRID = '#d-chart .grid[data-bw]'


async def spot(pg, k):
    await pg.evaluate('void newDrill()')
    await pg.wait_for_selector('#d-acts button.act:not([disabled]):not(.next)', timeout=15000)
    bs = await pg.query_selector_all('#d-acts button.act:not([disabled])')
    await bs[k % len(bs)].click()
    await pg.wait_for_selector('#d-acts button.next', timeout=15000)


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1500, 'height': 950})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE + '#drill')
        await pg.wait_for_timeout(700)
        await pg.evaluate("()=>{window.__fast=true;SET.L.d.auto=false;SET.L.d.rand=true;document.querySelectorAll('#d-types [data-t]').forEach(b=>b.setAttribute('aria-pressed','true'));saveSet()}")
        for icm in (False, True):
            art = 'Turnier' if icm else 'Chip-EV'
            if icm:
                await pg.evaluate("()=>{ICMS().on=true;ICMS().st=['pre'];saveSet();applySet();drillUI()}")
                await pg.wait_for_timeout(400)
            gleich = n = 0
            for k in range(12):
                await spot(pg, k)
                # eigene Hand anklicken: „dein Zug“ muss dieselbe Stufe haben wie die Bewertung oben
                await pg.click(f'{GRID} .cell.hl')
                eigen = await pg.evaluate("QN[LOG.at(-1).q]")
                z = await pg.evaluate("[...document.querySelectorAll('#d-chart .bw tr')].filter(r=>/dein Zug/.test(r.textContent)).map(r=>r.lastElementChild.textContent)")
                n += 1
                gleich += z == [eigen]
                await pg.click(f'{GRID} .cell.hl')
            ok(f'{art}: eigene Hand mit gleicher Stufe', gleich == n, (gleich, n))
            ok(f'{art}: zweiter Klick schließt', await pg.locator('.bw').count() == 0)
            await pg.click(f'{GRID} .cell[data-i="0"]')
            await pg.click(f'{GRID} .cell[data-i="14"]')
            t = await pg.inner_text('#d-chart .bw')
            ok(f'{art}: eine andere Hand, nur ein Feld offen', t.startswith('KK') and 'EV gegen' in t and await pg.locator('.bw').count() == 1, t)
            alle = await pg.evaluate("(()=>{const f=BW.map.get(BW.n);let s=0;for(let i=0;i<169;i++){const r=f(i);if(!r.zeilen.length||!r.zeilen.some(z=>z.q===0))s++}return s})()")
            ok(f'{art}: jede der 169 Hände hat einen besten Zug', alle == 0, alle)
            await pg.screenshot(path=cc.out(f'andere_hand_{"icm" if icm else "chip"}.png'))
            # im Verlauf: Feld ist zu, das Chart lässt sich weiter anklicken
            await pg.click('#d-acts button.next')
            await pg.wait_for_timeout(400)
            await pg.click('#d-srow .sbox[data-i] >> nth=0')
            ok(f'{art}: Rückblick ohne offenes Feld', await pg.locator('.bw').count() == 0)
            await pg.click(f'{GRID} .cell[data-i="28"]')
            ok(f'{art}: Rückblick anklickbar', (await pg.inner_text('#d-chart .bw')).startswith('QQ'))
            await pg.click('#d-strip-now')
        # Handybreite
        await pg.set_viewport_size({'width': 390, 'height': 844})
        await pg.wait_for_timeout(300)
        ok('Handy: nichts ragt seitlich heraus', await pg.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        # Review: importierte Hand mit Preflop-Fehler
        await pg.set_viewport_size({'width': 1500, 'height': 950})
        await pg.evaluate("location.hash='#review'")
        await pg.set_input_files('#r-file', cc.HANDS)
        await pg.wait_for_function("Object.keys(RV.res).length>5", timeout=20000)
        await pg.evaluate("rvShowHand(Object.keys(RV.res).find(k=>Object.values(RV.res[k].d).some(x=>x.st===0&&x.q>=3)))")
        await pg.wait_for_timeout(500)
        await pg.evaluate("[...document.querySelectorAll('#v-review details')].forEach(d=>d.open=true)")
        if await pg.locator('#v-review .grid[data-bw]').count():
            await pg.click('#v-review .grid[data-bw] >> nth=0 >> .cell[data-i="0"]')
            ok('Review: andere Hand', (await pg.inner_text('#v-review .bw')).startswith('AA'))
        else:
            ok('Review: Chart gefunden', False, (await pg.inner_text('#r-fb'))[:300])
        ok('keine Fehler der Seite', not errs, errs[:4])
        await b.close()

asyncio.run(main())
