# Version 130: Final Table mit 2 bis 8 Spielern in Spielen und Drill; Protokoll danach mit werkzeuge/icm/protokoll_pruefen.js prüfen
import cc
import asyncio,subprocess,sys,os
from playwright.async_api import async_playwright
URL=cc.PAGE; SOLV='1' if os.environ.get('ICM_SOLVER') else ''; OUT=os.environ.get('ICM_OUT',cc.out('protokoll.json')); SEK=int(os.environ.get('ICM_SEK','25'))
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]; bad=[]; pg=await b.new_page(viewport={'width':1600,'height':900},accept_downloads=True); pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(URL+'#spielen'); await pg.wait_for_timeout(500)
        await pg.evaluate("window.__fast=true; SET.L.s.close=false; SET.L.s.flop=false; SET.solver=%s; ICMS().on=true; ICMS().onP=true; saveSet(); syncSetUI(); newDrill(); void playHand()"%('true' if SOLV else 'false'))
        await pg.wait_for_selector('#p-table .icmh'); import time; t=time.time(); k=0; flop=False; gr=['2','4','6','8']; cur=''
        while time.time()-t<SEK:
            g=gr[min(3,int((time.time()-t)/SEK*4))]
            if g!=cur:
                if cur: await pg.screenshot(path=cc.out(f'ft_{cur}.png'))
                cur=g; await pg.evaluate("g=>{ICMS().ph=['ft']; ICMS().fn=[g]; ICMS().hs=['b','m','s']; saveSet(); syncSetUI(); newDrill(); void playHand();}",g); flop=False; t1=time.time()
            if not flop and time.time()-t1>SEK/8: flop=True; await pg.evaluate("SET.L.s.flop=!SET.L.s.flop; saveSet(); syncSetUI(); void playHand()")
            r=await pg.evaluate("""()=>{const o=[]; for(const a of ['p','d']){const bs=[...document.querySelectorAll('#'+a+'-acts button')]; if(!bs.length) continue; const i=bs.findIndex(b=>/^(Call|Raise|Check)/.test(b.textContent)); bs[Math.random()<0.6&&i>=0?i:Math.floor(Math.random()*bs.length)].click();}
              return [...document.querySelectorAll('#p-table .seat .pill')].every(x=>/bb|All-in/.test(x.textContent));}""")
            if not r: bad.append('Stack fehlt am Tisch')
            k+=1; await pg.wait_for_timeout(40)
        await pg.screenshot(path=cc.out('ip_log.png'))
        await pg.evaluate("ovlArea('p-set',true); document.querySelectorAll('#p-icmsel details').forEach(x=>x.open=true); document.querySelector('#p-icmsel [data-icmlog]').scrollIntoView()"); await pg.wait_for_timeout(200); await pg.screenshot(path=cc.out('ip_logset.png'))
        async with pg.expect_download() as d: await pg.click('#p-icmsel [data-icmlog=save]')
        f=await d.value; print(f.suggested_filename); await f.save_as(OUT)
        z=await pg.evaluate("(()=>{const c={}; for(const r of ICMLOG.L){const k=r.m+' '+r.left; c[k]=(c[k]||0)+1;} return c;})()"); print(z)
        for q in range(2,9):
            if not z.get(f'spielen {q}') or not z.get(f'drill {q}'): bad.append(('fehlt',q))
        n=await pg.evaluate("[ICMLOG.L.length,localStorage.getItem(ICMLOG.K).length]"); print('Einträge, Zeichen',n)
        await pg.reload(); await pg.wait_for_timeout(500); m=await pg.evaluate("ICMLOG.L.length")
        if m<n[0]: bad.append(('nach Neuladen weg',n,m))
        await pg.evaluate("ovlArea('p-set',true); document.querySelectorAll('#p-icmsel details').forEach(x=>x.open=true)"); await pg.click('#p-icmsel [data-icmlog=clear]')
        if await pg.evaluate("ICMLOG.L.length"): bad.append('Leeren geht nicht')
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN',bad[:3],errs[:3]); await b.close()
asyncio.run(main())
