import asyncio, random, time, subprocess
from playwright.async_api import async_playwright
U='http://127.0.0.1:8377/'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(U+'#drill'); await pg.wait_for_timeout(1500)
        await pg.evaluate("SET.L.d.full=true; SET.solverT=0.3; saveSet(); void newDrill(); 0")
        n=0;t0=time.time()
        while n<5 and time.time()-t0<200:
            nx=await pg.query_selector('#d-acts button.next')
            if nx: n+=1; await nx.click(); await pg.wait_for_timeout(300); continue
            bs=await pg.query_selector_all('#d-acts button.act:not([disabled])')
            if bs: await random.choice(bs).click()
            await pg.wait_for_timeout(300)
        W="(()=>{const e=document.getElementById('db-warn'); return e&&!e.hidden?e.textContent:'keine Warnung'})()"
        print('1) normal, 5 Drill-Hände:',await pg.evaluate(W))
        await pg.evaluate("fetch('/api/log',{method:'POST',body:'{kaputt'}); 0")
        await pg.evaluate("ptLog('hand',{position:'BTN',stack:null,net_bb:NaN}); 0"); await pg.wait_for_timeout(800)
        print('2) Log mit leeren Zahlen:',await pg.evaluate(W))
        await pg.evaluate("localStorage.setItem('pokertrainer-x','1'); 0"); await pg.wait_for_timeout(800)
        print('   danach normale Speicherung:',await pg.evaluate(W))
        subprocess.run(['pkill','-9','-x','poker-trainer']); await pg.wait_for_timeout(500)
        await pg.evaluate("localStorage.setItem('pokertrainer-x','2'); 0"); await pg.wait_for_timeout(1500)
        print('3) Programm beendet:',await pg.evaluate(W))
        print('Fehler',errs[:3])
asyncio.run(main())
