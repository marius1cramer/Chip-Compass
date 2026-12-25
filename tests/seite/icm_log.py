# Version 129: ICM-Prüfprotokoll erzeugen, speichern und mit werkzeuge/icm/protokoll_pruefen.js nachrechnen; Stacks gefoldeter Spieler sichtbar
import cc
import asyncio,subprocess,sys,os
from playwright.async_api import async_playwright
URL=cc.PAGE; SOLV='1' if os.environ.get('ICM_SOLVER') else ''; OUT=os.environ.get('ICM_OUT',cc.out('protokoll.json')); SEK=int(os.environ.get('ICM_SEK','25'))
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]; bad=[]; pg=await b.new_page(viewport={'width':1600,'height':900},accept_downloads=True); pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(URL+'#spielen'); await pg.wait_for_timeout(500)
        await pg.evaluate("window.__fast=true; SET.L.s.close=false; SET.L.s.flop=false; SET.solver=%s; ICMS().on=true; ICMS().onP=true; saveSet(); syncSetUI(); newDrill(); void playHand()"%('true' if SOLV else 'false'))
        await pg.wait_for_selector('#p-table .icmh'); import time; t=time.time(); k=0; flop=False
        while time.time()-t<SEK:
            if not flop and time.time()-t>SEK*0.5: flop=True; await pg.evaluate("SET.L.s.flop=true; saveSet(); syncSetUI(); void playHand()")
            r=await pg.evaluate("""()=>{const o=[]; for(const a of ['p','d']){const bs=[...document.querySelectorAll('#'+a+'-acts button')]; if(!bs.length) continue; const i=bs.findIndex(b=>/^(Call|Raise|Check)/.test(b.textContent)); bs[Math.random()<0.6&&i>=0?i:Math.floor(Math.random()*bs.length)].click();}
              return [...document.querySelectorAll('#p-table .seat .pill')].every(x=>/bb|All-in/.test(x.textContent));}""")
            if not r: bad.append('Stack fehlt am Tisch')
            k+=1; await pg.wait_for_timeout(40)
        await pg.screenshot(path=cc.out('ip_log.png'))
        await pg.evaluate("ovlArea('p-set',true); document.querySelectorAll('#p-icmsel details').forEach(x=>x.open=true); document.querySelector('#p-icmsel [data-icmlog]').scrollIntoView()"); await pg.wait_for_timeout(200); await pg.screenshot(path=cc.out('ip_logset.png'))
        async with pg.expect_download() as d: await pg.click('#p-icmsel [data-icmlog=save]')
        f=await d.value; print(f.suggested_filename); await f.save_as(OUT)
        n=await pg.evaluate("[ICMLOG.L.length,localStorage.getItem(ICMLOG.K).length]"); print('Einträge, Zeichen',n)
        await pg.reload(); await pg.wait_for_timeout(500); m=await pg.evaluate("ICMLOG.L.length")
        if m<n[0]: bad.append(('nach Neuladen weg',n,m))
        await pg.evaluate("ovlArea('p-set',true); document.querySelectorAll('#p-icmsel details').forEach(x=>x.open=true)"); await pg.click('#p-icmsel [data-icmlog=clear]')
        if await pg.evaluate("ICMLOG.L.length"): bad.append('Leeren geht nicht')
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN',bad[:3],errs[:3]); await b.close()
asyncio.run(main())
