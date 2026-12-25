# Version 138: Knöpfe und Bereiche sind benannt, alles Wichtige geht mit der Tastatur, Löschen fragt nach
import asyncio
import cc
from playwright.async_api import async_playwright

NAMEN = """()=>{const o=[]; for(const e of document.querySelectorAll('button,select,input,a[href]')){const l=e.labels&&e.labels[0]; if(!(e.textContent.trim()||e.title||e.getAttribute('aria-label')||(l&&l.textContent.trim())||e.closest('label'))&&!e.classList.contains('fbpeek')&&e.id!=='set-pack') o.push('ohne Namen '+(e.id||e.className));}
 for(const g of document.querySelectorAll('.chips')) if(g.querySelector('[aria-pressed]')&&!g.matches('[role=group][aria-label],[role=group][aria-labelledby]')&&!g.closest('[role=group]')) o.push('Gruppe ohne Namen '+(g.id||g.outerHTML.slice(0,80)));
 for(const s of document.querySelectorAll('main>section')) if(!s.getAttribute('aria-label')) o.push('Bereich '+s.id); const ids=[...document.querySelectorAll('[id]')].map(e=>e.id); for(const i of new Set(ids)) if(ids.filter(x=>x===i).length>1) o.push('doppelt '+i); return o;}"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1400, 'height': 800})
        errs, bad, fragen, ja = [], [], [], [False]
        pg.on('pageerror', lambda e: errs.append(str(e)))

        async def frage(d):
            fragen.append(d.message)
            await (d.accept() if ja[0] else d.dismiss())
        pg.on('dialog', frage)
        await pg.goto(cc.PAGE + '#charts')
        await pg.wait_for_timeout(500)
        bad += await pg.evaluate(NAMEN)
        await pg.focus('#c-grid')
        await pg.evaluate("$('#c-grid .cell').click()")
        for k in ('ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowLeft'):
            await pg.keyboard.press(k)
        hand = await pg.inner_text('#c-detail')
        print('Chart mit Pfeiltasten:', hand)
        if not hand.startswith('KK'):
            bad.append('Pfeiltasten im Chart')
        await pg.goto(cc.PAGE + '#review')
        await pg.focus('#r-file')
        if not await pg.evaluate("document.activeElement.id==='r-file'"):
            bad.append('Datei-Knopf nicht erreichbar')
        await pg.click('#set-btn')
        for _ in range(40):
            await pg.keyboard.press('Tab')
            if not await pg.evaluate("!!document.activeElement.closest('#set-panel')"):
                bad.append('Tab verlässt das Fenster')
                break
        await pg.keyboard.press('Escape')
        await pg.evaluate("LOG=[{s:'p',m:'s',q:1,l:0.1,t:1}]; ST.ph=5; ST.dn=5; 0")
        await pg.goto(cc.PAGE + '#statistik')
        await pg.evaluate("$('#s-reset').click()")
        if await pg.evaluate('LOG.length') != 1:
            bad.append('gelöscht trotz Nein')
        ja[0] = True
        await pg.evaluate("$('#s-reset').click(); $('#d-reset').click(); $('#p-reset').click(); $('#f-reset').click()")
        if await pg.evaluate('LOG.length+ST.dn') != 0:
            bad.append('nicht gelöscht trotz Ja')
        print('Nachfragen:', fragen)
        if len(fragen) != 5:
            bad.append('Nachfragen')
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN', bad, errs[:3])
        await b.close()


asyncio.run(main())
