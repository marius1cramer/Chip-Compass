"""„Letzte Spots“ im Drill: Chip-EV und ICM stehen in getrennten Listen, der Umschalter wechselt die Liste und keine verdrängt die andere."""
import cc
import asyncio
from playwright.async_api import async_playwright

LISTE = """()=>{const s=document.querySelector('#d-strip'), b=[...document.querySelectorAll('#d-srow .sbox[data-i]')];
  return {zu:s.hidden, titel:s.querySelector('.striph span').textContent, icm:[...new Set(b.map(x=>!!ARCH[+x.dataset.i].icm))], n:b.length,
    reihen:[...document.querySelectorAll('#d-srow .srl')].filter(x=>x.offsetParent).map(x=>x.textContent)}}"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1600, 'height': 900})
        errs, bad = [], []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE + '#drill')
        await pg.wait_for_selector('#d-acts button')
        await pg.evaluate("window.__fast=true; SET.solver=false; SET.L.d.full=false; ICMS().on=false; ICMS().st=['pre']; saveSet(); syncSetUI(); void newDrill()")

        async def spiele(n):
            for _ in range(n):
                await pg.wait_for_selector('#d-acts button:not(.next)')
                await pg.click('#d-acts button:not(.next)')
                await pg.wait_for_selector('#d-acts button.next')
                await pg.click('#d-acts button.next')
            await pg.wait_for_selector('#d-acts button:not(.next)')

        async def soll(name, **w):
            r = await pg.evaluate(LISTE)
            print(name, r)
            if any(r[k] != v for k, v in w.items()):
                bad.append((name, r, w))

        await spiele(3)
        await soll('Chip-EV', zu=False, titel='Letzte Spots · Chip-EV', icm=[False], n=3, reihen=['Preflop', 'Postflop'])
        # Rückblick offen lassen und umschalten: neue Liste ist leer, der Rückblick ist zu
        await pg.click('#d-srow .sbox[data-i]')
        await pg.click('#d-game [data-g=icm]')
        await pg.wait_for_selector('#d-table .icmh')
        await soll('ICM leer', zu=True, n=0)
        if await pg.evaluate("histPast('d')"):
            bad.append('Rückblick bleibt nach dem Umschalten offen')
        await spiele(18)
        await soll('ICM', zu=False, titel='Letzte Spots · ICM', icm=[True], n=16, reihen=['Preflop'])
        await pg.click('#d-srow .sbox[data-i]')
        if not await pg.query_selector('#d-table .icmh') or not await pg.evaluate("histPast('d')"):
            bad.append('Rückblick in der ICM-Liste zeigt keinen ICM-Spot')
        await pg.screenshot(path=cc.out('letzte_spots_icm.png'))
        await pg.click('#d-strip-now')
        # Turnier mit Flop-Spots: zweite Reihe sichtbar
        await pg.evaluate("ICMS().st=['pre','0']; stripUI('d')")
        await soll('ICM mit Flop', reihen=['Preflop', 'Postflop'], n=16)
        await pg.screenshot(path=cc.out('letzte_spots_icm_flop.png'))
        await pg.evaluate("ICMS().st=['pre']; stripUI('d')")
        # zurück: die drei Chip-EV-Spots sind noch da
        await pg.click('#d-game [data-g=cash]')
        await soll('wieder Chip-EV', zu=False, titel='Letzte Spots · Chip-EV', icm=[False], n=3)
        await pg.click('#d-srow .sbox[data-i]')
        if await pg.query_selector('#d-table .icmh') or not await pg.evaluate("histPast('d')"):
            bad.append('Rückblick in der Chip-EV-Liste zeigt einen ICM-Spot')
        await pg.screenshot(path=cc.out('letzte_spots_chip.png'))
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN', bad[:5], errs[:3])
        await b.close()


asyncio.run(main())
