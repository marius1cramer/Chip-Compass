# Version 144: „Eigenes Turnier“ (Preise eingeben, in der App rechnen, spielen, Charts ansehen), Prozentzahlen in der Legende, Fenstertitel und Logo
import cc
import asyncio
import json
from playwright.async_api import async_playwright

LEGENDE = "s=>{const e=document.querySelector(s); return {sp:[...e.querySelectorAll('span')].map(x=>x.textContent),b:(e.querySelector('b')||{}).textContent||''}}"


def zahl(t):
    return 0.3 if 'unter' in t else 99.7 if 'über' in t else float(t.replace('%', '').split()[-1])


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs, bad = [], []
        pg = await b.new_page(viewport={'width': 1500, 'height': 950})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(cc.PAGE + '#charts')
        await pg.wait_for_selector('#c-grid .cell')
        await pg.evaluate("window.__fast=true; SET.solver=false; saveSet()")

        # Titel und Symbol: nur der Name, das Symbol ist eine Vektorgrafik ohne Fläche hinter dem runden Chip
        svg = await pg.evaluate("async()=>{const l=document.querySelector('link[rel=icon]'); return l.type+' '+await (await fetch(l.href)).text()}")
        if await pg.title() != 'Chip Compass' or not svg.startswith('image/svg+xml <svg') or 'width="64" height="64"' in svg:
            bad.append(('Titel/Logo', await pg.title(), svg[:80]))

        # Preise in allen üblichen Schreibweisen
        r = await pg.evaluate("""()=>['100, 40, 20','100,40,20','100 40 20','1: 100\\n2: 40\\n3: 20','1st\\t100 x\\n2nd\\t40 x\\n3rd\\t20 x','1. 100\\n2-3: 2,5','40, 100','x','1: 5\\n3: 2'].map(t=>{const r=turPreise(t);return r.fehler?'Fehler':turListe(r.p).join('/')})""")
        if r != ['100/40/20'] * 5 + ['100/2.5/2.5'] + ['Fehler'] * 3:
            bad.append(('Preise lesen', r))

        # mitgeliefert: das Turnier des Nutzers mit allen Situationen
        r = await pg.evaluate("()=>{const T=TUR[0],c=Object.values(T.sc);return {nm:T.nm,p:turListe(T.p).join(),n:c.length,offen:turOffen(T).length,ph:[...new Set(c.map(x=>x.ph))].sort().join(),pv:ICMS().pv.includes(T.id)}}")
        if r['p'] != '100,40,20,12,8,6,5,5,4' or r['n'] != 208 or r['offen'] or r['ph'] != 'bub,ft,pbub' or not r['pv']:
            bad.append(('mitgeliefertes Turnier', r))

        # Charts: Turnier wählbar, Prozentzahlen passen zusammen, jede Position und jeder Spot
        await pg.click('#c-game [data-g=icm]')
        if 'Mein Turnier' not in await pg.inner_text('#c-tur option:checked') or not await pg.is_hidden('#set-stack'):
            bad.append('Charts: eigenes Turnier nicht vorn')
        n = 0
        for i in range(0, 208, 41):
            await pg.select_option('#c-sit', index=i)
            for h in range(await pg.locator('#c-hero .chip').count()):
                await pg.locator('#c-hero .chip').nth(h).click()
                for t in ('rfi', 'open', '3bet', '4bet'):
                    k = pg.locator(f'#c-type [data-v="{t}"]')
                    if await k.is_disabled():
                        continue
                    await k.click()
                    L = await pg.evaluate(LEGENDE, '#c-key')
                    s = sum(zahl(x) for x in L['sp'])
                    fold = [zahl(x) for x in L['sp'] if x.startswith('Fold')]
                    if not 98 <= s <= 102 or (fold and len(L['sp']) > 1 and abs(zahl(L['b'].split(' der ')[0].replace('Gespielt: ', '')) + fold[0] - 100) > 1.1):
                        bad.append(('Legende', i, h, t, L))
                    n += 1
        await pg.locator('#c-grid .cell').nth(14).click()
        if 'KK:' not in await pg.inner_text('#c-detail') or 'bb)' not in await pg.inner_text('#c-detail'):
            bad.append(('EV je Hand', await pg.inner_text('#c-detail')))
        await pg.click('#c-over .ov >> nth=1')
        await pg.screenshot(path=cc.out('icm_turnier_charts.png'))
        print('Charts geprüft:', n)

        # neues Turnier anlegen und in der App rechnen
        await pg.click('#c-icm [data-ovl=t-set]')
        await pg.screenshot(path=cc.out('icm_turnier_fenster.png'))
        await pg.click('#t-liste .chip:last-child')
        await pg.fill('#t-name', 'Klein & <b>fein</b>')
        await pg.fill('#t-plaetze [data-z="0"]', '1')
        await pg.fill('#t-plaetze [data-z="1"]', '2')
        if 'Platz 2 bekommt mehr' not in await pg.inner_text('#t-summe') or not await pg.is_disabled('#t-los'):
            bad.append('falsche Preise werden angenommen')
        await pg.fill('#t-plaetze [data-z="0"]', '2')
        await pg.fill('#t-plaetze [data-z="1"]', '1')
        await pg.fill('#t-ent', '3')
        await pg.click('#t-los')
        await pg.wait_for_function("()=>/fertig/.test(document.querySelector('#t-stand').textContent)")
        await pg.wait_for_function("()=>!turAktiv()", timeout=90000)
        r = await pg.evaluate("()=>{const T=turHier();return [document.querySelector('#t-stand').textContent,T.id,Object.keys(T.sc).length,turOffen(T).length,!!document.querySelector('#t-liste b')]}")
        if 'Alle 6 Situationen' not in r[0] or r[2:] != [6, 0, False]:
            bad.append(('Rechnen in der App', r))
        tid = r[1]
        # der Rechner im Hintergrund liefert dasselbe wie die Rechnung in der Seite
        if not await pg.evaluate("()=>{const T=turHier(),c=T.sc['2-1'];return JSON.stringify(icmRechne(c,turListe(T.p),2500).s)===JSON.stringify(c.s)}"):
            bad.append('Hintergrund rechnet anders')

        # eigener Tisch
        await pg.select_option('#t-n', '2')
        await pg.locator('#t-stacks input').nth(0).fill('17')
        await pg.fill('#t-left', '1')
        await pg.click('#t-tisch')
        if '2 bis' not in await pg.inner_text('#t-stand'):
            bad.append('zu wenige Spieler übrig wird angenommen')
        await pg.fill('#t-left', '2')
        await pg.click('#t-tisch')
        await pg.wait_for_function("()=>!turAktiv()&&!turOffen(turHier()).length", timeout=60000)
        await pg.click('#t-charts')
        await pg.wait_for_timeout(300)
        r = await pg.evaluate("()=>[document.querySelector('#c-tur').value,document.querySelector('#c-sit option').textContent,document.querySelectorAll('#c-hero .chip').length,document.querySelector('#t-set').hidden]")
        if r[0] != tid or 'Eigener Tisch' not in r[1] or '17 / 15' not in r[1] or r[3] is not True:
            bad.append(('Charts zum eigenen Turnier', r))

        # nur dieses Turnier spielen
        await pg.click('#c-icm [data-ovl=t-set]')
        await pg.click(f'#t-liste [data-t={tid}]')
        await pg.click('#t-nur')
        await pg.wait_for_selector('#p-table .icmh')
        r = await pg.evaluate("k=>{const s=new Set();for(let i=0;i<60;i++)s.add(ICMD.sc[icmPick()].pk);return [[...s].join(),location.hash,document.querySelector('#p-pay').innerText]}", tid)
        if r[0] != tid or r[1] != '#spielen' or 'Klein & <b>fein</b>' not in r[2]:
            bad.append(('nur dieses Turnier', r))

        # bleibt nach dem Neustart, kommt als Datei wieder herein, lässt sich löschen
        await pg.reload()
        await pg.wait_for_selector('#p-table .icmh')
        T = await pg.evaluate("()=>JSON.stringify({turnier:{...TUR[1],id:undefined}})")
        # gleicher Name ersetzt, ein in der App angelegter Tisch bleibt dabei
        r = await pg.evaluate("t=>{const o=JSON.parse(t);delete o.turnier.sc.t1;const f=turLaden(JSON.stringify(o));return [f,TUR.length,Object.keys(TUR[1].sc).length,!!TUR[1].sc.t1.s]}", T)
        if r != ['', 2, 7, True]:
            bad.append(('Ergebnis ersetzt', r))
        r = await pg.evaluate("()=>[TUR.length,ICMS().pv.join(),Object.keys(ICMD.sc).filter(id=>ICMD.sc[id].pv&&ICMD.sc[id].pv.eigen).length]")
        if r != [2, tid, 215]:
            bad.append(('nach dem Neustart', r))
        await pg.evaluate("ovlArea('t-set',true)")
        await pg.click(f'#t-liste [data-t={tid}]')
        await pg.click('#t-weg')
        r = [await pg.evaluate("()=>TUR.length"), await pg.evaluate("()=>ICMS().pv.length>5")]
        await pg.set_input_files('#t-datei', {'name': 'mein-turnier.json', 'mimeType': 'application/json', 'buffer': T.encode()})
        await pg.wait_for_function("()=>TUR.length===2")
        await pg.set_input_files('#t-datei', {'name': 'falsch.json', 'mimeType': 'application/json', 'buffer': json.dumps({'a': 1}).encode()})
        await pg.wait_for_timeout(200)
        r += [await pg.evaluate("()=>[TUR.length,turOffen(TUR[1]).length]"), 'kein Turnier-Ergebnis' in await pg.inner_text('#t-stand')]
        if r != [1, True, [2, 0], True]:
            bad.append(('Löschen und Laden', r))

        # Cash Game: Charts wie bisher, mit Anteil gespielter Hände
        await pg.evaluate("ovlArea('t-set',false); location.hash='charts'")
        await pg.click('#c-game [data-g=cash]')
        for t in ('rfi', 'open', '3bet'):
            await pg.click(f'#c-type [data-v="{t}"]')
            L = await pg.evaluate(LEGENDE, '#c-key')
            if not 98 <= sum(zahl(x) for x in L['sp']) <= 102 or 'Gespielt' not in L['b'] or await pg.is_hidden('#set-stack'):
                bad.append(('Cash-Charts', t, L))
        print('Fehler', errs, bad)
        await b.close()
        assert not errs and not bad


asyncio.run(main())
