import cc
import asyncio, random, time, subprocess
from playwright.async_api import async_playwright
U=cc.SERVER+'/'
async def main():
    cc.stop_server(); cc.start_server(supervisor=True)   # hier mit Wächter: er startet das Rechenprogramm nach dem Absturz neu
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(U+'#spielen'); await pg.wait_for_timeout(1500)
        await pg.evaluate("SET.pmode='gto'; SET.skipEq=0; saveSet(); route(); 0")
        t0=time.time(); tested=0; res=[]
        while tested<3 and time.time()-t0<400:
            nx=await pg.query_selector('#p-acts button.act.next')
            if nx: await nx.click(); await pg.wait_for_timeout(300); continue
            bs=await pg.query_selector_all('#p-acts button.act:not([disabled])')
            board=await pg.evaluate("document.querySelectorAll('#p-table .board .card:not(.empty)').length")
            if bs and board>=3:
                w=subprocess.run(f"pgrep -f -- '{cc.EXE}.*--worker'",shell=True,capture_output=True,text=True).stdout.split()
                if w: subprocess.run(['kill','-SEGV',w[0]])
                await pg.wait_for_timeout(1500)
                await random.choice(bs).click(); tested+=1
                for _ in range(300):
                    t=await pg.inner_text('#p-fb')
                    if 'Solver rechnet' not in t and t.strip(): break
                    await pg.wait_for_timeout(100)
                res.append('ausführlich' if 'Solver-Lösung' in t else 'kurz: '+t[:60].replace('\n',' '))
                continue
            if bs: await bs[0].click()
            await pg.wait_for_timeout(300)
        print('Bewertungen nach Absturz:',res); print('Fehler',errs[:3])
asyncio.run(main())
