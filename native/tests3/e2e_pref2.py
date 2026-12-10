import asyncio, random, re, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto('http://127.0.0.1:8377/#drill'); await pg.wait_for_timeout(1500)
        await pg.evaluate("SET.solverT=0.4; SET.solver=true; SET.L.d.auto=false; saveSet();")
        el=await pg.query_selector("#d-streets button.chip[data-s='1']")
        if el and await el.get_attribute('aria-pressed')!='true': await el.click()
        await pg.wait_for_timeout(300)
        el=await pg.query_selector("#d-streets button.chip[data-s='pre']")
        if el and await el.get_attribute('aria-pressed')=='true': await el.click()
        await pg.wait_for_timeout(300)
        print('Auswahl gespeichert:', await pg.evaluate("JSON.stringify(SET.dsel)"))
        waits=[]
        for spot in range(7):
            t0=time.time()
            # warten bis Entscheidungsknöpfe da sind
            while time.time()-t0<120:
                n=await pg.evaluate("document.querySelectorAll('#d-acts button.act:not(.next)').length")
                if n>1: break
                await pg.wait_for_timeout(100)
            waits.append(round(time.time()-t0,1))
            pq=await pg.evaluate("PREF.q.length")
            print(f'Spot {spot+1}: Knöpfe nach {waits[-1]} s, Warteschlange {pq}, Strip:', await pg.evaluate("[...document.querySelectorAll('#d-srow .sbox:not(.empty)')].map(b=>b.firstChild.textContent).join(' ')"))
            await pg.wait_for_timeout(9000)   # „Nachdenken“
            bs=await pg.query_selector_all('#d-acts button.act:not(.next)')
            await random.choice(bs).click()
            # Feedback abwarten, dann nächster Spot
            t1=time.time()
            while time.time()-t1<60:
                nx=await pg.query_selector('#d-acts button.next')
                if nx: break
                await pg.wait_for_timeout(100)
            fb=await pg.evaluate("document.querySelector('#d-fb').innerText")
            if spot==0: print('   Feedback-Ende:', fb.strip().split('\n')[-1][:120])
            if nx: await nx.click()
        print('Wartezeiten:', waits, 'Fehler:', errs[:3])
        # Tab-Wechsel und Neuladen: Auswahl bleibt?
        await pg.goto('http://127.0.0.1:8377/#spielen'); await pg.wait_for_timeout(800); await pg.goto('http://127.0.0.1:8377/#drill'); await pg.reload(); await pg.wait_for_timeout(1500)
        print('nach Neuladen Turn aktiv:', await pg.evaluate("document.querySelector(\"#d-streets [data-s='1']\").getAttribute('aria-pressed')"), 'Preflop aktiv:', await pg.evaluate("document.querySelector(\"#d-streets [data-s='pre']\").getAttribute('aria-pressed')"))
        await b.close()
asyncio.run(main())
