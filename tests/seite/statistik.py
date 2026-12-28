"""Statistik-Seite (Version 147) mit erfundenen Daten: Trennung, Filter, Matrix, Hinweise per Tastatur, Training, Lösungs-Import, Push/Fold, Handybreite."""
import asyncio
import json
import zipfile
from pathlib import Path

import cc
from playwright.async_api import async_playwright

DATEN = (cc.ROOT / 'tests' / 'daten' / 'statistik_zufall.js').read_text()
schlecht = 0


def ok(was, gut, mehr=''):
    global schlecht
    schlecht += not gut
    print('ok ' if gut else 'FEHLGESCHLAGEN', was, mehr)


async def neu(b, errs, w=1500, h=950, scheme='light'):
    ctx = await b.new_context(viewport={'width': w, 'height': h}, color_scheme=scheme)
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(cc.PAGE)
    await pg.wait_for_timeout(700)
    await pg.evaluate('()=>{LOG=' + DATEN + '}')
    return pg


async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await neu(b, errs)
        tab = lambda t: pg.click(f'#s-tab [data-v="{t}"]')
        zahl = lambda: pg.evaluate('stAuswahl().dec.length')
        text = lambda s: pg.inner_text(s)
        await pg.evaluate("location.hash='#statistik'")
        await pg.wait_for_selector('#s-tab .chip')
        n = await zahl()
        ok('alle Entscheidungen da', n == await pg.evaluate("LOG.filter(r=>r.s!=='h').length"), n)
        ok('Leiste nennt Anzahl und Bewertung', str(n) in (await text('#s-basisz')).replace('.', '') and 'Chip-EV' in await text('#s-basisz'))

        # Trennung: ICM-Eintrag und Import ändern Chip-EV nicht
        vor = await pg.evaluate("JSON.stringify(stQual(stAuswahl().dec))")
        await pg.evaluate("LOG.push({s:'p',m:'t',ts:Date.now(),i:'icm1',t:'rfi',p:'BTN',h:'AA',a:'fold',q:4,l:50,u:0.01,n:6,e:20,k:0,gs:'B',g:[1,0]}); renderStats()")
        ok('ICM ändert Chip-EV nicht', vor == await pg.evaluate("JSON.stringify(stQual(stAuswahl().dec))"))
        await pg.click('#s-ev [data-v="icm"]')
        ok('ICM zeigt nur den ICM-Eintrag', await zahl() == 1)
        ok('ICM-Verlust in Buy-ins', 'Buy-ins' in await text('.kpis') and ' bb Verlust' not in await text('.kpis'))
        await pg.click('#s-ev [data-v="chip"]')
        await pg.click('#s-o [data-v="i"]')
        ok('Import leer, kein Trainer-Wert', await zahl() == 0)
        for t in ['hands', 'ov']:
            await tab(t)
            await pg.click('[data-woan="t|chip"]')
            ok(f'leere Auswahl führt zu den Trainer-Händen ({t})', await zahl() == n)
            await pg.click('#s-o [data-v="i"]')
        await pg.click('#s-o [data-v="t"]')

        # Filter
        await pg.click('#s-m [data-v="s"]')
        s = await zahl()
        await pg.click('#s-m [data-v="d"]')
        ok('Herkunft: beide zusammen = alle', await zahl() == n and 0 < s < n)
        await pg.click('#s-m [data-v="s"]')
        await pg.click('#s-m [data-v="d"]')
        await pg.click('#s-zeit [data-v="7"]')
        ok('Zeitraum 7 Tage', 0 < await zahl() < n / 5)
        await pg.click('#s-zeit [data-v="l500"]')
        ok('letzte 500', 500 <= await zahl() <= 505, await zahl())
        await pg.click('#s-zeit [data-v="all"]')
        await pg.click('#s-sg [data-v="0"]')
        ok('leere Auswahl wird erklärt', 'Noch keine Daten' in await text('#s-body'))
        await pg.click('#s-alles')
        ok('Filter zurückgesetzt', await zahl() == n)

        # Matrix
        await tab('matrix')
        ok('169 Hände', await pg.locator('#s-grid .cell').count() == 169)
        await pg.click('.sttisch [data-pos="BTN"]')
        ok('Position filtert', await pg.evaluate("SV.pos.join()") == 'BTN' and 'BTN' in await text('.stseite'))
        await pg.click('#s-wer [data-v="diff"]')
        ok('Differenz mit Zeichen', await pg.evaluate("[...document.querySelectorAll('#s-grid small')].some(x=>/[+−]/.test(x.textContent))"))
        await pg.click('#s-mv [data-v="erg"]')
        ok('Ergebnis ohne GTO', await pg.is_disabled('#s-wer [data-v="gto"]') and 'Kartenglück' in await text('.stmatrix'))
        await pg.click('#s-mv [data-v="akt"]')
        await pg.focus('#s-grid [data-h="AA"]')
        await pg.keyboard.press('ArrowRight')
        ok('Pfeiltaste in der Matrix', await pg.evaluate("document.activeElement.dataset.h") == 'AKs')
        ok('Hinweis per Tastatur', await pg.is_visible('#s-tip') and 'AKs' in await text('#s-tip'))
        ok('Hinweis verknüpft', await pg.evaluate("document.activeElement.getAttribute('aria-describedby')") == 's-tip')
        await pg.keyboard.press('Escape')
        ok('Esc schließt Hinweis', not await pg.is_visible('#s-tip'))
        await pg.keyboard.press('Enter')
        ok('Hand geöffnet', 'AKs' in await text('.sthand h3'))
        await pg.click('#s-zuhand')
        ok('zugehörige Hände', 'Hände mit AKs' in await text('#s-body') and await pg.evaluate("[...document.querySelectorAll('.sttab td:nth-child(2)')].every(x=>x.textContent==='AKs')"))

        # Push/Fold
        await tab('matrix')
        await pg.click('#s-sit [data-v="pf"]')
        ok('Push/Fold 10 bb', '58,' in await text('.stgross'), await text('.stgross'))
        await pg.fill('#s-pfsb', '99')
        await pg.press('#s-pfsb', 'Enter')
        ok('falsche Eingabe erklärt', '1 bis 25' in await text('.stpf'))
        await pg.fill('#s-pfsb', '10')
        await pg.click('#s-pfev [data-v="icm"]')
        await pg.fill('#s-pfa', '2')
        await pg.fill('#s-pfp', '50 50')
        await pg.click('#s-pfgo')
        await pg.click('#s-pfw [data-v="call"]')
        ok('ICM an der Bubble: BB callt enger', float((await text('.stgross')).split(' ')[0].replace(',', '.')) < 10, await text('.stgross'))
        await pg.click('#s-sit [data-v="rfi"]')

        # Hinweise: höchstens vier Zeilen, keine doppelten Kennungen, keine leeren Karten, auf allen Reitern
        for t in ['ov', 'leaks', 'matrix', 'trend', 'street', 'hands']:
            await tab(t)
            r = await pg.evaluate("""()=>{const ids=[...document.querySelectorAll('[id]')].map(x=>x.id);
              return {tip:[...document.querySelectorAll('#v-statistik [data-tip]')].every(x=>JSON.parse(x.dataset.tip).length<=4),
              dop:ids.filter((x,i)=>ids.indexOf(x)!==i), nan:/NaN|undefined|Infinity|null/.test(document.querySelector('#v-statistik').innerText), karten:document.querySelectorAll('#s-body .scard').length}}""")
            ok(f'Reiter {t}', r['tip'] and not r['dop'] and not r['nan'] and r['karten'] > 0, r)
            await pg.screenshot(path=cc.out(f'st_{t}.png'), full_page=True)
        await tab('trend')
        await pg.focus('.lc[id]')
        await pg.keyboard.press('ArrowLeft')
        ok('Kurve per Tastatur', 'Zug' in await text('.lc[id] .tip'))

        # Export: Excel und CSV, Auswahl und alles
        await tab('ov')
        await pg.click('#s-ex')
        n = await zahl()
        async with pg.expect_download() as d:
            await pg.click('#s-exx')
        d = await d.value
        z = zipfile.ZipFile(await d.path())
        zeilen = z.read('xl/worksheets/sheet7.xml').decode().count('<row ')
        ok('Excel: alle Züge der Auswahl', z.testzip() is None and zeilen == n + 1 and d.suggested_filename.startswith('chip-compass-statistik-trainer-chip-ev-'), [zeilen, n, d.suggested_filename])
        ok('Export meldet Erfolg', 'Download-Ordner' in await text('#s-exm'))
        await pg.click('#s-exu [data-v="alles"]')
        async with pg.expect_download() as d:
            await pg.click('#s-exc')
        c = Path(await (await d.value).path()).read_text(encoding='utf-8-sig').splitlines()
        ok('CSV: alles, ICM in eigener Spalte', len(c) == await pg.evaluate('stAlle().filter(x=>!x.hand).length') + 1 and any(';ICM;' in x and ';0,5;' in x for x in c), [len(c), c[-1]])
        await pg.click('#s-exu [data-v="wahl"]')
        await pg.click('#s-ex')

        # Training: stellt den Drill ein, zählt, stellt danach alles wieder her
        await pg.evaluate("()=>{SET.n=9; saveSet(); applySet()}")
        alt = await pg.evaluate("JSON.stringify([SET.n,SET.dsel||null,SET.L.d,SET.icm||null])")
        await pg.evaluate("()=>{const x=stLeaks(stAuswahl().dec).find(y=>y.st===0&&y.a==='rfi'); window.__k=x.k; trStart(x.k, stAlle())}")
        await pg.wait_for_timeout(500)
        ok('Drill mit Leiste', await pg.is_visible('#d-train') and await pg.evaluate("location.hash") == '#drill')
        k = (await pg.evaluate('__k')).split('|')
        for _ in range(8):
            for _ in range(3):
                x = await pg.evaluate(cc.CLICK, '#d-acts')
                await pg.wait_for_timeout(60)
                if x == 'next':
                    break
        r = await pg.evaluate("({n:SET.train.n, l:LOG.filter(r=>r.tr).map(r=>[r.t,r.p,r.n])})")
        ok('nur passende Spots gezählt', r['n'] > 3 and len(r['l']) == r['n'] and all(y == [k[2], k[3], int(k[4])] for y in r['l']), r)
        await pg.click('#d-trende')
        await pg.wait_for_timeout(300)
        ok('Einstellungen wiederhergestellt', alt == await pg.evaluate("JSON.stringify([SET.n,SET.dsel||null,SET.L.d,SET.icm||null])"))
        ok('Auswertung nach dem Training', await pg.is_visible('#tr-fenster') and 'richtig' in await text('#tr-body'))
        await pg.click('#tr-stat')
        await pg.wait_for_timeout(300)
        ok('Vorher/Nachher', 'Vorher / Nachher' in await text('#s-body') and 'In Arbeit' in await text('#s-body'))

        # Lösungs-Import
        kopf = 'format;spieler;position;gegner;stack;aktionsfolge;bewertung;hand;aktion;frequenz;ev;quelle;version\n'
        z = 'cash;6;UTG;;100;open;chip;{h};{a};{f};;Testlösung;1\n'
        gut = kopf + ''.join(z.format(h=h, a=a, f=f) for h in ['AA', 'KK'] for a, f in [('raise', '100%'), ('fold', '0')])
        await pg.evaluate("document.querySelector('#s-basis').open=true")
        await pg.set_input_files('#s-lsfile', [{'name': 'gut.csv', 'mimeType': 'text/csv', 'buffer': gut.encode()}])
        await pg.wait_for_timeout(200)
        ok('Lösung eingelesen', '1 Spot übernommen' in await text('#s-lsm') and 'Importiert' in await text('#s-basisb'))
        await pg.set_input_files('#s-lsfile', [{'name': 'ohne.csv', 'mimeType': 'text/csv', 'buffer': gut.replace('Testlösung', '').encode()}])
        await pg.wait_for_timeout(200)
        ok('ohne Quelle abgelehnt', 'Nichts übernommen' in await text('#s-lsm') and 'Pflicht' in await text('#s-lsm'))
        await pg.click('[data-lsweg]')
        ok('Lösung entfernt', await pg.evaluate('LSG.length') == 0)

        # Import: Turnierhände stehen unter ICM als „ICM unbekannt“
        await pg.evaluate("location.hash='#review'")
        await pg.wait_for_timeout(200)
        await pg.set_input_files('#rv-file, #v-review input[type=file]', cc.HANDS)
        await pg.wait_for_timeout(2500)
        await pg.evaluate("location.hash='#statistik'")
        await pg.wait_for_timeout(200)
        await pg.click('#s-o [data-v="i"]')
        await pg.click('#s-ev [data-v="icm"]')
        m = await zahl()
        ok('Turnier-Import als „ICM unbekannt“', m > 0 and 'ICM unbekannt' in await text('#s-bar') and await pg.evaluate("stAuswahl().dec.every(x=>x.unk&&!x.gs&&x.q==null)"), m)
        for t in ['ov', 'leaks', 'matrix', 'trend', 'street', 'hands']:
            await tab(t)
            ok(f'Import, Reiter {t}', not await pg.evaluate("/NaN|undefined|Infinity/.test(document.querySelector('#v-statistik').innerText)"))
        await pg.screenshot(path=cc.out('st_import.png'), full_page=True)
        await pg.click('[data-hid]')
        await pg.wait_for_timeout(300)
        ok('Hand im Review', await pg.evaluate("location.hash") == '#review' and await pg.evaluate('!!RVS.hid'))

        # Zurücksetzen löscht den Verlauf, nicht die importierten Hände
        await pg.evaluate("location.hash='#statistik'")
        await pg.wait_for_timeout(200)
        await pg.click('#s-reset')
        ok('zurückgesetzt, Import bleibt', await pg.evaluate("LOG.length===0 && Object.keys(RV.t).length>0"))

        # Handybreite und dunkel
        ph = await neu(b, errs, 390, 844, 'dark')
        await ph.evaluate("location.hash='#statistik'")
        await ph.wait_for_selector('#s-tab .chip')
        ok('Filter am Handy eingeklappt', not await ph.is_visible('#s-filter'))
        await ph.click('#s-auf')
        ok('Filter aufgeklappt', await ph.is_visible('#s-filter'))
        await ph.click('#s-auf')
        for t in ['ov', 'leaks', 'matrix', 'trend', 'street', 'hands']:
            await ph.click(f'#s-tab [data-v="{t}"]')
            ok(f'Handy {t} nicht zu breit', await ph.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        # Antippen zeigt Hinweise, die Android-App speichert über ihren eigenen Dialog
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
        tp = await ctx.new_page()
        tp.on('pageerror', lambda e: errs.append(str(e)))
        await tp.goto(cc.PAGE)
        await tp.evaluate('()=>{LOG=' + DATEN + '; location.hash="#statistik"}')
        await tp.wait_for_selector('.stb')
        await tp.tap('.stb')
        ok('Antippen zeigt Hinweis', await tp.is_visible('#s-tip') and 'freiwillig' in await tp.inner_text('#s-tip'))
        await tp.tap('.stb')
        ok('noch einmal schließt ihn', not await tp.is_visible('#s-tip'))
        await tp.evaluate('()=>{window.PTAndroid={saveFile:(n,m,d)=>{window.__f=[n,m,d]}}}')
        await tp.tap('#s-ex')
        await tp.tap('#s-exx')
        await tp.wait_for_function('window.__f')
        ok('Android: Datei an die App', await tp.evaluate("__f[0].endsWith('.xlsx') && __f[1].includes('spreadsheetml') && atob(__f[2]).startsWith('PK')"))
        await b.close()
    ok('keine Fehler der Seite', not errs, json.dumps(errs[:3]))
    print('Alles in Ordnung' if not schlecht else f'{schlecht} FEHLGESCHLAGEN')

asyncio.run(main())
