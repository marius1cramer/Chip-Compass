# Version 120: Je-Street-Tabelle im Drill (Handy) und in der Statistik (dort seit 147 der Reiter „Streets“), WTSD/W$SD aus zu Ende gespielten Drill-Händen, Texte entfernt
import cc
import asyncio, random, time
from playwright.async_api import async_playwright
U=cc.PAGE
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]
        pg=await b.new_page(viewport={'width':1400,'height':950}); pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(U+'#drill'); await pg.wait_for_timeout(1200)
        # Postflop-Drill, zu Ende spielen
        await pg.evaluate("""()=>{SET.L.d.full=true; SET.L.d.auto=false; saveSet();
          document.querySelectorAll('#d-streets [data-s]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.s==='0'?'true':'false')); void newDrill();}""")
        await pg.wait_for_timeout(600)
        t0=time.time(); hands=0
        while hands<6 and time.time()-t0<200:
            nx=await pg.query_selector('#d-acts button.next')
            if nx: hands+=1; await nx.click(); await pg.wait_for_timeout(300); continue
            bs=await pg.query_selector_all('#d-acts button.act:not([disabled])')
            if bs:
                lab=[await x.inner_text() for x in bs]; pick=[x for x,l in zip(bs,lab) if 'Call' in l or 'Check' in l]
                await (pick[0] if pick and random.random()<0.85 else random.choice(bs)).click()
            await pg.wait_for_timeout(250)
        rows=await pg.evaluate("LOG.filter(r=>r.s==='h'&&r.m==='d').map(r=>[r.sf,r.sd,r.net])")
        S=await pg.evaluate("(()=>{const S=stHud(LOG.map(stAusLog).filter(x=>x&&x.m==='d')); return [S.wt,S.wsd]})()")
        print('Drill-Hände',hands,'Log',rows,'WTSD/W$SD',S)
        await pg.goto(U+'#statistik'); await pg.wait_for_timeout(800)
        await pg.evaluate("Object.assign(SV,{start:1,o:'t',ev:'chip',m:['d'],tab:'street'}); renderStats()")
        await pg.wait_for_timeout(300)
        txt=await pg.inner_text('#v-statistik')
        hasTab='Showdown' in txt and 'Fold gegen C-Bet' in txt
        gone=('C-Bet-Spots' not in txt) and ('ab dieser Version' not in txt) and ('WTSD und W$SD zählen nur' not in txt)
        print('Statistik: Tabelle',hasTab,'Texte weg',gone,'WTSD sichtbar','WTSD' in txt)
        await pg.screenshot(path=cc.out('stat.png'),full_page=False)
        # Handy-Ansicht (Lite): Drill mit Je Street
        m=await b.new_page(viewport={'width':400,'height':850}); m.on('pageerror',lambda e: errs.append(str(e)))
        await m.add_init_script("window.PTAndroid={}")
        await m.goto(U+'#drill'); await m.wait_for_timeout(1200)
        lite=await m.evaluate("[document.documentElement.classList.contains('lite'),!!document.querySelector('#d-stats .stdet')]")
        print('Lite',lite,'Fehler',errs[:3])
        ok=hands>=6 and len(rows)>=6 and all(r[0]==1 for r in rows) and S[0]['o']>=6 and hasTab and gone and lite==[True,True] and not errs
        print('ALLES OK' if ok else 'FEHLGESCHLAGEN'); await b.close()
asyncio.run(main())
