# Version 125: PC-Platz – Je Street in der Seitenspalte, eigene Karten nie unter der Aktionsleiste, keine Seite zum Scrollen
import cc
import asyncio, sys
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]; bad=[]
        for (w,h) in [(2030,1215),(1600,900),(1366,768)]:
            pg=await b.new_page(viewport={'width':w,'height':h}); pg.on('pageerror',lambda e: errs.append(str(e)))
            await pg.goto(cc.PAGE+'#spielen'); await pg.wait_for_timeout(800)
            await pg.evaluate("SET.stOpen={p:true,d:true}; SET.L.s.flop=true; saveSet(); stats(); void playHand();")
            await pg.wait_for_timeout(2500)
            r=await pg.evaluate("""()=>{const me=document.querySelector('#p-table .seat.me .hole'),dec=document.querySelector('#v-spielen .pdec');
               const a=me&&me.getBoundingClientRect(),d=dec.getBoundingClientRect(),f=document.querySelector('#p-table .felt').getBoundingClientRect();
               return {cardsBottom:a&&Math.round(a.bottom),decTop:Math.round(d.top),felt:Math.round(f.width),inSide:!!document.querySelector('#p-stbox .hudt'),inRow:!!document.querySelector('#p-stats .hudt'),scrollH:document.documentElement.scrollHeight,vh:innerHeight}}""")
            print(w,h,r)
            if not(r['cardsBottom']<r['decTop'] and r['inSide'] and not r['inRow'] and r['scrollH']<=r['vh']+45): bad.append((w,h))
            await pg.screenshot(path=cc.out(f'lay_{w}.png')); await pg.close()
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN',bad,errs[:3]); await b.close()
asyncio.run(main())
