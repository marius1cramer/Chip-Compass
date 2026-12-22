# Version 119/121: „Bewertung erst am Ende der Hand“ im Drill (zu Ende spielen)
import asyncio, random, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#drill'); await pg.wait_for_timeout(1200)
        await pg.evaluate("SET.L.d.full=true; SET.L.d.auto=false; saveSet(); void newDrill(); 0"); await pg.wait_for_timeout(500)
        t0=time.time(); hands=0; first=None; leaks=[]; summ=[]; multi=0; decs=0
        while hands<8 and time.time()-t0<200:
            nx=await pg.query_selector('#d-acts button.next')
            if nx:
                s=await pg.evaluate("""()=>({blind:$('#v-drill').classList.contains('blind'),fb:$('#d-fb').innerText.slice(0,80),n:$('#d-fb').querySelectorAll('.bdec').length})""")
                summ.append(s); multi+= s['n']>1
                after=await pg.evaluate("$('#d-stats').innerText")
                if first is not None and after==first: leaks.append('Statistik nach der Hand nicht aktualisiert')
                first=None
                hands+=1; await nx.click(); await pg.wait_for_timeout(300); continue
            bs=await pg.query_selector_all('#d-acts button.act:not([disabled])')
            if bs:
                st=await pg.evaluate("""()=>({blind:$('#v-drill').classList.contains('blind'),fbVis:!!$('#d-fb').offsetParent,fbTxt:$('#d-fb').innerText.length,chVis:!!$('#d-chart').offsetParent&&$('#d-chart').innerText.length>0,stats:getComputedStyle($('#d-stats')).visibility,stTxt:$('#d-stats').innerText})""")
                decs+=1
                if first is None: first=st['stTxt']
                if not st['blind'] or st['fbVis'] and st['fbTxt']>0 or st['chVis'] or st['stats']!='visible' or st['stTxt']!=first: leaks.append(st)
                await random.choice(bs).click()
            await pg.wait_for_timeout(250)
        print('Hände',hands,'Entscheidungen',decs,'mit mehreren Entscheidungen',multi)
        for s in summ[:8]: print(' ',s)
        print('Lecks',leaks[:5])
        # Einstellung aus: Bewertung sofort
        await pg.evaluate("SET.L.d.blind=false; saveSet(); void newDrill(); 0"); await pg.wait_for_timeout(600)
        bs=await pg.query_selector_all('#d-acts button.act:not([disabled])'); await bs[0].click(); await pg.wait_for_timeout(1500)
        off=await pg.evaluate("()=>({blind:$('#v-drill').classList.contains('blind'),fb:$('#d-fb').innerText.slice(0,40)})")
        print('aus:',off)
        # Einstellung bleibt nach Neuladen
        await pg.reload(); await pg.wait_for_timeout(1000)
        pers=await pg.evaluate("[SET.L.d.blind,SET.L.d.full]")
        print('nach Neuladen',pers,'Fehler',errs[:3])
        ok=hands>=8 and not leaks and all(not s['blind'] and s['fb'].startswith('Auswertung') for s in summ) and not off['blind'] and off['fb'] and pers==[False,True] and not errs
        print('ALLES OK' if ok else 'FEHLGESCHLAGEN')
        await b.close()
asyncio.run(main())
