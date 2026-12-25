# Version 125/138: Platz je Bildschirm – eigene Karten nie unter der Aktionsleiste, nichts läuft über, Breite wird genutzt,
# Teile der dritten Spalte finden beim Verkleinern an ihren alten Platz zurück
import asyncio
import cc
from playwright.async_api import async_playwright

# Breite, Höhe, Spalten
SIZES = [(360, 740, 1), (412, 915, 1), (768, 1024, 1), (844, 390, 'quer'), (932, 430, 'quer'), (1024, 768, 2), (1100, 900, 2),
         (1280, 720, 3), (1366, 650, 3), (1366, 768, 3), (1536, 730, 3), (1600, 900, 3), (1920, 950, 3), (2030, 1215, 3),
         (2560, 1300, 3), (3440, 1300, 3), (3840, 2000, 3)]
MESSEN = """()=>{
  const S=document.querySelector('main>section:not([hidden])'), q=s=>S.querySelector(s), r=e=>e.getBoundingClientRect(), V=innerWidth;
  let L=1e9,R=0; for(const e of S.children){const b=r(e); if(b.width){L=Math.min(L,b.left);R=Math.max(R,b.right);}}
  const me=q('.seat.me .hole'), dec=q('.pdec'), felt=q('.felt'), raus=[...S.querySelectorAll('*')].filter(e=>{const b=r(e); return b.width&&!e.closest('.nurvor,.rfile')&&(b.right>V+1||b.left<-1);}).map(e=>e.className||e.id);
  return {breite:Math.round((R-L)/V*100), quer:document.documentElement.scrollWidth-V, raus:raus.slice(0,3), karten:me&&Math.round(r(me).bottom), leiste:dec&&Math.round(r(dec).top),
    neben:felt&&dec&&r(dec).left>r(felt).right, tisch:felt&&Math.round(r(felt).width), dritte:!!q('.pside2')&&q('.pside2').offsetWidth>0};}"""
ORT = """()=>['#d-strip','#d-chart','#p-strip','#p-log','#r-hands','#d-set','.gearbar[data-ovl="d-set"]','#d-game'].map(s=>{const e=document.querySelector(s); return s+'<'+(e.parentNode.className||e.parentNode.id||e.parentNode.tagName)+'>'+(e.previousElementSibling?e.previousElementSibling.id||e.previousElementSibling.className:'-');})"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs, bad = [], []
        sem = asyncio.Semaphore(3)

        async def size(w, h, cols):
            pg = await b.new_page(viewport={'width': w, 'height': h})
            pg.on('pageerror', lambda e: errs.append(str(e)))
            for view in ('spielen', 'drill', 'charts', 'statistik', 'review'):
                await pg.goto(cc.PAGE + '#' + view)
                if view in ('spielen', 'drill'):
                    try:
                        await pg.wait_for_function(f"document.querySelectorAll('#{'p' if view == 'spielen' else 'd'}-acts .act:not(.next)').length>1", timeout=15000)
                    except Exception:
                        bad.append((w, h, view, 'keine Entscheidung'))
                else:
                    await pg.wait_for_timeout(150)
                r = await pg.evaluate(MESSEN)
                why = []
                if r['quer'] > 0 or r['raus']:
                    why.append('läuft über')
                if r['breite'] < 80:
                    why.append('Breite ungenutzt')
                if r['dritte'] != (cols == 3) and view in ('spielen', 'drill', 'review'):
                    why.append('Spalten')
                if view in ('spielen', 'drill') and h > 700 and not r['neben'] and r['karten'] > r['leiste'] and w >= 1000:
                    why.append('Karten verdeckt')
                if view in ('spielen', 'drill') and cols == 'quer' and not r['neben']:
                    why.append('Leiste nicht neben dem Tisch')
                if why:
                    bad.append((w, h, view, why))
                print(w, h, view, r, why or '')
            await pg.close()

        async def one(x):
            async with sem:
                await size(*x)
        await asyncio.gather(*map(one, SIZES))
        pg = await b.new_page(viewport={'width': 1100, 'height': 800})
        await pg.goto(cc.PAGE + '#drill')
        orte = {}
        for size in [(1100, 800), (1920, 1000), (1100, 800), (800, 1000), (1400, 800), (800, 1000), (1100, 800), (1100, 700), (1300, 700), (1100, 800)]:
            await pg.set_viewport_size({'width': size[0], 'height': size[1]})
            await pg.wait_for_timeout(200)
            ort = await pg.evaluate(ORT)
            key = 1 if size[0] < 1000 else 3 if size[0] >= 1280 else 2
            if orte.setdefault(key, ort) != ort:
                bad.append(('Umschalten', size, [x for x, y in zip(ort, orte[key]) if x != y]))
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN', bad, errs[:3])
        await b.close()


asyncio.run(main())
