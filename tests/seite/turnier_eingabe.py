# Version 157: „Eigenes Turnier“: Knopf mit festem Platz, Fenster bleibt offen, Preise je Platz, alles sofort gespeichert
import cc
import asyncio
from playwright.async_api import async_playwright

FELDER = "()=>[...document.querySelectorAll('#t-plaetze input')].map(x=>x.value)"
KNOPF = "()=>[...document.querySelectorAll('[data-ovl=t-set]')].filter(x=>x.offsetParent&&x.classList.contains('chip')).map(x=>{const r=x.getBoundingClientRect();return [r.left,r.top,r.right].map(Math.round).join()}).join(';')"


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs, bad = [], []
        # Knopf: gleicher Platz über mehrere Hände, ganz im Bild, bei Cash nicht da
        for w, h in ((1500, 900), (1024, 768), (1366, 700)):
            pg = await b.new_page(viewport={'width': w, 'height': h})
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
            for ort, acts in (('#spielen', '#p-acts'), ('#drill', '#d-acts')):
                await pg.goto(cc.PAGE + ort)
                await pg.evaluate("ICMS().on=true;ICMS().st=['pre'];SET.solver=false;saveSet();syncSetUI();drillUI();void newDrill()")
                wo = set()
                for _ in range(4):
                    await pg.wait_for_selector(acts + ' button', timeout=30000)
                    wo.add(await pg.evaluate(KNOPF))
                    await pg.locator(acts + ' button').first.click()
                    await pg.wait_for_timeout(250)
                    wo.add(await pg.evaluate(KNOPF))
                x = wo.pop()
                if wo or not x or ';' in x or int(x.split(',')[2]) > w or int(x.split(',')[1]) > 200:
                    bad.append(('Knopf', w, ort, x, wo))
            await pg.click('#d-game [data-ovl=t-set]')
            if not await pg.evaluate("icmOn()"):
                bad.append('Knopf schaltet auf Cash')
            await pg.click('#t-set [data-close]')
            await pg.click('#d-game [data-g=cash]')
            if await pg.evaluate(KNOPF):
                bad.append(('Knopf bei Cash', w))
            if w == 1500:
                eins = pg
            else:
                await pg.close()
        pg = eins
        await pg.click('#d-game [data-g=icm]')
        await pg.click('#d-game [data-ovl=t-set]')

        # Klick daneben schließt nicht
        await pg.mouse.click(15, 500)
        if await pg.is_hidden('#t-set'):
            bad.append('Klick daneben schließt')
        vorher = await pg.evaluate(FELDER)
        if vorher != ['100', '40', '20', '12', '8', '6', '5', '5', '4', '']:
            bad.append(('mitgeliefertes Turnier', vorher))

        # neues Turnier nur mit der Tastatur: Name, Preise, Enter und Tab führen weiter
        await pg.click('#t-liste .chip:last-child')
        await pg.keyboard.type('Sonntag')
        await pg.click('#t-plaetze [data-z="0"]')
        for v, t in (('50', 'Enter'), ('30', 'Tab'), ('20', 'Enter'), ('12,5', 'Tab')):
            await pg.keyboard.type(v)
            await pg.keyboard.press(t)
        if await pg.evaluate(FELDER) != ['50', '30', '20', '12,5', '']:
            bad.append(('Tippen', await pg.evaluate(FELDER)))
        # mittleren Platz weg, falscher Preis, Gruppe
        await pg.click('#t-plaetze [data-raus="1"]')
        await pg.fill('#t-plaetze [data-z="3"]', '15')
        if 'Platz 4 bekommt mehr' not in await pg.inner_text('#t-summe') or await pg.locator('.tplatz.falsch').count() != 1:
            bad.append(('falscher Preis', await pg.inner_text('#t-summe')))
        await pg.fill('#t-plaetze [data-z="3"]', '9')
        await pg.click('#t-gruppe')
        await pg.keyboard.type('4')
        await pg.fill('#t-plaetze [data-bis="4"]', '10')
        await pg.press('#t-plaetze [data-bis="4"]', 'Tab')
        await pg.fill('#t-ent', '90')
        r = await pg.evaluate("()=>{const F=turFormular();return [F.fehler,turListe(F.p).join('/'),F.ent]}")
        if r != ['', '50/20/12.5/9/4/4/4/4/4/4', 90]:
            bad.append(('Preise', r))
        # leeres Feld und Rücktaste entfernt den Platz
        await pg.fill('#t-plaetze [data-z="1"]', '')
        if 'fehlt der Preis' not in await pg.inner_text('#t-summe'):
            bad.append('Lücke wird angenommen')
        await pg.press('#t-plaetze [data-z="1"]', 'Backspace')

        # gespeichert ohne Rechnen: Fenster zu, neu laden, wieder da
        await pg.wait_for_timeout(400)
        if 'Gespeichert' not in await pg.inner_text('#t-gesp'):
            bad.append('keine Anzeige „Gespeichert“')
        soll = await pg.evaluate(FELDER)
        await pg.keyboard.press('Escape')
        await pg.reload()
        await pg.wait_for_selector('#d-game [data-ovl=t-set]')
        await pg.click('#d-game [data-ovl=t-set]')
        r = await pg.evaluate("()=>[document.querySelector('#t-name').value,document.querySelector('#t-ent').value,TUR.length]")
        if r != ['Sonntag', '90', 1] or await pg.evaluate(FELDER) != soll:
            bad.append(('nach dem Neustart', r, soll, await pg.evaluate(FELDER)))

        # geändertes fertiges Turnier: Entwurf bleibt, Charts bleiben, Verwerfen stellt zurück
        await pg.click('#t-liste [data-t=e1]')
        await pg.fill('#t-plaetze [data-z="0"]', '110')
        await pg.click('#t-liste .chip.entwurf')
        await pg.click('#t-liste [data-t=e1]')
        r = await pg.evaluate("()=>[document.querySelector('#t-plaetze input').value,TUR[0].p[0][1],turOffen(TUR[0]).length,document.querySelector('#t-los').disabled]")
        if r != ['110', 100, 0, False]:
            bad.append(('Entwurf neben fertigem Turnier', r))
        await pg.click('#t-zurueck')
        if await pg.evaluate(FELDER) != vorher or await pg.is_visible('#t-zurueck'):
            bad.append('Verwerfen')

        # Liste einfügen und Vorlage
        await pg.click('#t-liste .chip:last-child')
        await pg.evaluate("()=>{const d=new DataTransfer();d.setData('text','1st\\t100 x\\n2nd\\t40 x\\n3rd\\t20 x');document.querySelector('#t-plaetze input').dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))}")
        if await pg.evaluate(FELDER) != ['100', '40', '20', '']:
            bad.append(('Einfügen', await pg.evaluate(FELDER)))
        await pg.select_option('#t-vor', 'f5')
        r = await pg.evaluate("()=>{const F=turFormular();return [F.fehler,turPlaetze(F.p),F.ent,JSON.stringify(F.p)===JSON.stringify(ICMD.pays.find(x=>x.k==='f5').p)]}")
        if r != ['', 54, 500, True]:
            bad.append(('Vorlage', r))
        await pg.screenshot(path=cc.out('turnier_eingabe.png'))
        # Starter während der Rechnung ändern (Version 158): Hinweis, neu rechnen, alte Tische sind überall weg
        await pg.click('#t-liste [data-t=e1]')
        for i, v in enumerate(('3', '1,2', '0,9', '0,6', '0,3')):
            await pg.fill(f'#t-plaetze [data-z="{i}"]', v)
        for _ in range(4):
            await pg.click('#t-plaetze [data-raus="5"]')
        await pg.click('#t-umf [data-v="1"]')
        # nur dieses Turnier, ein vorbereiteter Spot und die Hand im Tab „ICM“ von einem alten Tisch
        alt = await pg.evaluate("()=>{const I=ICMS();I.pv=['e1'];I.ph=Object.keys(ICMP);const D=icmDeal();ICMP_Q.key=icmPKey();ICMP_Q.q=[{street:1,D,seed:1}];return D.id}")
        await pg.click('#t-los')
        await pg.fill('#t-ent', '6')
        t = await pg.inner_text('#t-stand')
        if 'alten Werten (144 Spieler am Start)' not in t or await pg.inner_text('#t-los') != 'Neu rechnen' or not await pg.is_visible('#t-halt'):
            bad.append(('Hinweis beim Rechnen', t))
        await pg.click('#t-los')
        r = await pg.evaluate("alt=>[turAktiv(),TUR[0].ent,Object.keys(TUR[0].sc).length,Math.max(...Object.values(TUR[0].sc).map(c=>c.left)),!!ICMD.sc[alt],document.querySelector('#t-los').textContent,document.querySelector('#t-halt').hidden]", alt)
        if r != [True, 6, 13, 6, False, 'Anhalten', True]:
            bad.append(('Neu rechnen', r))
        await pg.wait_for_function("TR.fertig>0", timeout=90000)
        r = await pg.evaluate("()=>{const s=new Set();for(let i=0;i<30;i++){const d=ICMD.sc[icmPick()];s.add(d.pk+d.ent);if(d.left>6)s.add('zu viele')}return [[...s].join(),ICMS().pv.join(),TR.geben]}")
        if r != ['e16', 'e1', False]:
            bad.append(('Auswahl nach dem Neurechnen', r))
        await pg.wait_for_timeout(300)
        if '6 Starter' not in await pg.evaluate("document.querySelector('#view-drill, #drill')?.textContent||document.body.textContent"):
            bad.append('alte Hand steht noch da')
        await pg.fill('#t-ent', '7')
        await pg.click('#t-halt')
        if await pg.evaluate("turAktiv()") or 'spielst du noch mit den alten Werten (6 Spieler am Start)' not in await pg.inner_text('#t-stand'):
            bad.append(('Anhalten', await pg.inner_text('#t-stand')))
        await pg.screenshot(path=cc.out('turnier_neu_rechnen.png'))
        # Entwürfe löschen, auch das letzte Turnier: Fenster bleibt benutzbar
        for _ in range(3):
            await pg.click('#t-weg')
        r = await pg.evaluate("()=>[TUR.length,Object.keys(TENT.e).length,document.querySelectorAll('#t-plaetze input').length]")
        if r != [0, 0, 1]:
            bad.append(('Löschen', r))
        print('Fehler', errs, bad)
        await b.close()
        assert not errs and not bad


asyncio.run(main())
