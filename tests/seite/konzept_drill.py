"""Training aus den eigenen Fehlern (Version 166): Muster auf der Statistik-Seite, neue Preflop-Spots mit ähnlichen Karten, Gegenproben, Einstellungen danach wie vorher; Chip-EV und Turnier getrennt."""
import asyncio

import cc
from playwright.async_api import async_playwright

schlecht = 0


def ok(was, gut, mehr=''):
    global schlecht
    schlecht += not gut
    print('ok ' if gut else 'FEHLGESCHLAGEN', was, mehr if not gut else '', flush=True)


# Erfundene Fehler: Suited Aces gegen 3-Bets und 4-Bets gecallt, dazu im Turnier spielbare Hände am Button gefoldet
FEHLER = """()=>{ window.__fast=true; const t=Date.now();
  const cash=['A2s','A6s','A7s','A8s','A9s'].flatMap((h,i)=>[['3bet','LJ','HJ'],['4bet','HJ','LJ']].map(([t,p,v],j)=>({m:'d',n:9,k:3,q:4,h,p,v,l:2.5,gs:'N',g:[0,0],s:'p',t,a:'call',e:50+i+j})));
  const icm=['K7s','Q8s','J8s','T8s'].map(h=>({m:'t',n:6,k:3,q:4,h,p:'BTN',v:'',l:.4,gs:'N',g:[1,0],s:'p',t:'rfi',a:'fold',e:25,ic:1}));
  LOG.push(...[...cash,...icm].map((r,i)=>({...r,ts:t-1e6+i*1e3,i:'x'+i}))); saveLOG(true); SET.L.d.auto=false; saveSet(); return LOG.map(r=>stAusLog(r).ev); }"""
BAU = """async([ev,N])=>{ const P=kzProfilVon(ev), o=[]; let leer=0;
  for(let i=0;i<N;i++){ const y=await kzBau(true,KZ.lauf); if(!y){leer++;continue;} o.push({art:y.z.art,id:y.z.id,h:y.k.h,p:y.k.p,e:y.k.e,wie:y.wie?y.wie.x.h:''}); }
  return {o,leer,nf:P.nf,top:kzListe(P)[0]&&kzListe(P)[0].id}; }"""
EINST = "()=>JSON.stringify([SET.n,SET.L.d,ICMS()])"


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1500, 'height': 950})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE + '#drill')
        await pg.wait_for_timeout(800)
        evs = await pg.evaluate(FEHLER)
        ok('Chip-EV und Turnier werden unterschieden', evs.count('chip') == 10 and evs.count('icm') == 4, evs)
        vorher = await pg.evaluate(EINST)

        # Statistik-Seite
        await pg.evaluate("location.hash='#statistik'")
        await pg.wait_for_timeout(500)
        karte = await pg.evaluate("kzKarte('chip')")
        ok('Karte nennt Muster und Handgruppe', 'Zu weit gegen 3-Bets' in karte and 'Suited Aces' in karte, karte[:400])
        ok('Turnier-Karte ohne Cash-Fehler', '3-Bets und 4-Bets weitergespielt' not in await pg.evaluate("kzKarte('icm')"))

        # Chip-EV: 150 neue Spots
        await pg.evaluate("trStartKz('chip')")
        await pg.wait_for_timeout(500)
        r = await pg.evaluate(BAU, ['chip', 150])
        o = r['o']
        v3 = [x for x in o if x['id'] == 'v3|0' and x['art'] == 'fehler']
        ok('fast jeder Versuch liefert einen Spot', r['leer'] <= 8, r['leer'])
        ok('wichtigstes Muster erkannt', r['top'] == 'v3|0', r['top'])
        ok('das Muster kommt oft dran', len(v3) > 30, len(v3))
        ok('Gegenproben und andere Themen sind dabei', any(x['art'] == 'gegen' for x in o) and any(x['art'] == 'neu' for x in o))
        asse = [x['h'] for x in v3 if x['h'][0] == 'A' and x['h'].endswith('s')]
        ok('Suited Aces viel häufiger als beim Austeilen (3,6 %)', len(asse) > 0.2 * len(v3), (len(asse), len(v3)))
        ok('Hände wechseln ab', len({x['h'] for x in v3}) >= 8, {x['h'] for x in v3})

        # spielen
        n0 = await pg.evaluate('LOG.length')
        muster = 0
        for i in range(10):
            await pg.evaluate('void newDrill()')
            await pg.wait_for_selector('#d-acts button.act:not([disabled])', timeout=8000)
            await (await pg.query_selector_all('#d-acts button.act:not([disabled])'))[i % 2].click()
            await pg.wait_for_selector('#d-acts button.next', timeout=8000)
            muster += await pg.evaluate("!!document.querySelector('#d-fb .kznach')")
        ok('Erklärung nach jedem Spot', muster == 10, muster)
        neu = await pg.evaluate(f"LOG.slice({n0}).map(r=>[r.tr,stAusLog(r).ev])")
        ok('Spots gespeichert, alle Chip-EV und als Training markiert', len(neu) >= 10 and all(str(t).startswith('kz|') and e == 'chip' for t, e in neu), neu[:3])
        ok('Leiste zählt mit', 'Deine Fehler' in await pg.inner_text('body'))
        await pg.screenshot(path=cc.out('konzept_drill.png'))
        await pg.set_viewport_size({'width': 390, 'height': 844})
        await pg.wait_for_timeout(300)
        ok('Handy: nichts ragt seitlich heraus', await pg.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        await pg.screenshot(path=cc.out('konzept_drill_handy.png'))
        await pg.set_viewport_size({'width': 1500, 'height': 950})
        await pg.evaluate('trEnde(true)')
        ok('danach alte Einstellungen', await pg.evaluate(EINST) == vorher, await pg.evaluate(EINST) + '\n' + vorher)
        ok('danach normaler Drill', not await pg.evaluate('kzAn()'))

        # Turnier (der Browser rechnet nur vor dem Flop)
        await pg.evaluate("trStartKz('icm')")
        await pg.wait_for_timeout(300)
        if await pg.evaluate('ICMS().on'):
            r = await pg.evaluate(BAU, ['icm', 40])
            ok('Turnier: Spots und Muster', r['leer'] <= 6 and r['top'] == 'open|1', (r['leer'], r['top']))
            ok('Turnier: nur Turnier-Fehler als Vorbild', all(x['wie'] in ('', 'K7s', 'Q8s', 'J8s', 'T8s') for x in r['o']))
        await pg.evaluate('trEnde(true)')

        # leere Statistik
        await pg.evaluate("LOG.length=0;saveLOG(true)")
        ok('ohne Fehler: Hinweis statt Liste', 'Noch keine Fehler' in await pg.evaluate("kzKarte('chip')"))
        await pg.evaluate("trStartKz('chip')")
        r = await pg.evaluate(BAU, ['chip', 20])
        ok('ohne Fehler: alle Themen zum Kennenlernen', r['leer'] <= 3 and all(x['art'] == 'neu' for x in r['o']))
        ok('keine Fehler der Seite', not errs, errs[:4])
        await b.close()
    print('schlecht', schlecht)

asyncio.run(main())
