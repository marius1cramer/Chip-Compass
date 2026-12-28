"""Auswertung nach dem Training (Version 167): Fenster mit Auswertung und Fehlerspots getrennt, eigene Fehler dazu, Trainings-Spots zählen nicht in die übrige Statistik."""
import asyncio
import json
import os

import cc
from playwright.async_api import async_playwright

schlecht = 0


def ok(was, gut, mehr=''):
    global schlecht
    schlecht += not gut
    print('ok ' if gut else 'FEHLGESCHLAGEN', was, mehr if not gut else '', flush=True)


# erfundene Fehler im normalen Spiel, dazu ein paar gezählte Spots über dem Tisch
FEHLER = """()=>{ window.__fast=true; const t=Date.now();
  LOG.push(...['A2s','A6s','A7s','A8s','A9s'].flatMap((h,i)=>[['3bet','LJ','HJ'],['4bet','HJ','LJ']].map(([t,p,v],j)=>({m:'d',n:9,k:3,q:4,h,p,v,l:2.5,gs:'N',g:[0,0],s:'p',t,a:'call',e:50+i+j}))).map((r,i)=>({...r,ts:t-1e6+i*1e3,i:'x'+i})));
  ST.dn=7; ST.ds=2; ST.sb=ST.sb||{}; ST.sb.d=[{n:7,p:5,s:2,r:3,ln:7,l:1.4},{},{},{}]; save(); stats();
  saveLOG(true); SET.L.d.auto=false; saveSet(); return document.querySelector('#d-stats').textContent; }"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1400, 'height': 900})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE + '#drill')
        await pg.wait_for_timeout(700)
        zahlen = await pg.evaluate(FEHLER)
        eigene = os.environ.get('KZ_FEHLER')   # nur zum Ansehen: andere Fehlerliste
        if eigene:
            await pg.evaluate("F=>{LOG.length=0;LOG.push(...F.map(r=>({...r,e:100})));saveLOG(true)}", json.load(open(eigene)))
        n0 = await pg.evaluate("location.hash='#statistik',stAuswahl().dec.length")
        await pg.evaluate("trStartKz('chip')")
        await pg.wait_for_timeout(400)
        ok('Zahlen über dem Tisch beginnen neu', (await pg.evaluate("document.querySelector('#d-stats').textContent")).startswith('0Spots'))
        for i in range(16):
            await pg.evaluate('void newDrill()')
            await pg.wait_for_selector('#d-acts button.act:not([disabled])', timeout=8000)
            await (await pg.query_selector_all('#d-acts button.act:not([disabled])'))[1 if i % 3 else 0].click()
            await pg.wait_for_selector('#d-acts button.next', timeout=8000)
        r = await pg.evaluate("(()=>{const s=TRN.s.at(-1);const L=LOG.filter(r=>r.tr);return {n:SET.train.n,sp:s.sp.length,f:L.filter(r=>r.q>=3).length,g:L.filter(r=>r.q<=1).length,b:TRB.size}})()")
        ok('jeder Spot mitgeschrieben, zu jedem Fehler ein Bild', r['n'] == 16 == r['sp'] and r['b'] == r['f'] > 0, r)
        await pg.click('#d-trende')
        await pg.wait_for_timeout(300)
        ok('Fenster geht auf', await pg.is_visible('#tr-fenster'))
        t = await pg.inner_text('#tr-body')
        ok('Auswertung mit Zahlen, ohne Fehlerspots', f"{r['g']} von 16" in t and 'In diesem Training' not in t, t)
        await pg.screenshot(path=cc.out('auswertung1.png'))
        await pg.click('#tr-teil [data-v="fehler"]')
        ok('Fehlerspots getrennt', await pg.locator('#tr-body h3').count() == 2 and await pg.evaluate(f"document.querySelectorAll('#tr-body .trtisch').length=={r['f']}"))
        t = await pg.inner_text('#tr-body')
        ok('echte Fehler dabei', 'Deine echten Fehler dazu' in t and 'Ähnlich wie dein echter Fehler' in t, t[:600])
        await pg.click('#tr-body .trsp summary')
        ok('Spot aufgeklappt mit Tisch und Bewertung', await pg.is_visible('#tr-body .trsp .felt') and 'Lösung' in await pg.inner_text('#tr-body .trsp .fb'))
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=cc.out('auswertung2.png'))
        await pg.set_viewport_size({'width': 390, 'height': 844})
        await pg.wait_for_timeout(300)
        ok('Handy: nichts ragt seitlich heraus', await pg.evaluate("(()=>{const s=document.querySelector('#tr-fenster .sheet');return s.scrollWidth<=s.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth})()"))
        await pg.screenshot(path=cc.out('auswertung3.png'))
        await pg.set_viewport_size({'width': 1400, 'height': 900})
        await pg.wait_for_timeout(500)   # breite Ansicht neu gezeichnet
        ok('Zahlen über dem Tisch wie vorher', eigene or zahlen == await pg.evaluate("document.querySelector('#d-stats').textContent"), [zahlen, await pg.evaluate("document.querySelector('#d-stats').textContent")])

        # Statistik: Trainings-Spots stehen für sich
        await pg.click('#tr-stat')
        await pg.wait_for_timeout(400)
        ok('übrige Statistik unverändert', await pg.evaluate('stAuswahl().dec.length') == n0)
        await pg.click('#s-kz [data-v="nur"]')
        ok('nur Trainings-Spots', await pg.evaluate('stAuswahl().dec.length') == 16)
        await pg.click('#s-kz [data-v="ohne"]')
        await pg.screenshot(path=cc.out('auswertung4.png'))
        ok('Muster lernen aus beiden', await pg.evaluate("kzProfilVon('chip').rows.some(x=>x.tr)&&kzProfilVon('chip').rows.some(x=>!x.tr)"))

        # nach einem Neustart: letzte Auswertung aus der Statistik, ohne Bild
        await pg.evaluate("saveLOG(true)")
        await pg.reload()
        await pg.wait_for_timeout(700)
        await pg.evaluate("()=>{location.hash='#statistik';Object.assign(SV,{tab:'leaks',o:'t',ev:'chip',start:1});renderStats()}")
        await pg.click('[data-kzaus]')
        await pg.click('#tr-teil [data-v="fehler"]')
        await pg.click('#tr-body .trsp summary')
        ok('letzte Auswertung auch nach Neustart', 'Du:' in await pg.inner_text('#tr-body .trsp pre'))
        await pg.keyboard.press('Escape')
        ok('Esc schließt', not await pg.is_visible('#tr-fenster'))

        # leeres Training: kein Fenster
        await pg.evaluate("trStartKz('chip')")
        await pg.wait_for_timeout(300)
        await pg.evaluate('trEnde()')
        ok('ohne Spot keine Auswertung', not await pg.is_visible('#tr-fenster'))
        ok('keine Fehler der Seite', not errs, errs[:4])
        await b.close()

asyncio.run(main())
