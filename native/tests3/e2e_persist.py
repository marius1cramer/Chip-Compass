import asyncio, random, time, subprocess, sys
from playwright.async_api import async_playwright
U='http://127.0.0.1:8377/'
def start():
    subprocess.run(['pkill','-9','-x','poker-trainer']); time.sleep(1.5)
    subprocess.Popen('cd /tmp/ntest && POKER_NO_BROWSER=1 timeout 900 ./poker-trainer > /tmp/nsrv.log 2>&1',shell=True); time.sleep(2)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={'width':1400,'height':950}); pg=await ctx.new_page()
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        start()
        await pg.goto(U+'#drill'); await pg.wait_for_timeout(1500)
        await pg.evaluate("SET.solverT=0.4; SET.L.d.auto=false; saveSet();")
        for s,want in [('1',True),('pre',False)]:
            el=await pg.query_selector(f"#d-streets button.chip[data-s='{s}']")
            if el and (await el.get_attribute('aria-pressed')=='true')!=want: await el.click(); await pg.wait_for_timeout(300)
        await pg.goto(U+'#freizeit'); await pg.wait_for_timeout(500)
        for t in range(14):
            await pg.wait_for_timeout(5000)
        q=await pg.evaluate("PREF.q.length"); print('Warteschlange nach 70 s:',q,'gespeichert:',await pg.evaluate("SET.pref&&SET.pref.q.length"))
        await pg.wait_for_timeout(15000)
        print('Neustart des Programms')
        start()
        await pg.goto(U+'#drill'); await pg.reload(); await pg.wait_for_timeout(300)
        waits=[]
        for spot in range(6):
            t0=time.time()
            while time.time()-t0<120:
                if await pg.evaluate("document.querySelectorAll('#d-acts button.act:not(.next)').length")>1: break
                await pg.wait_for_timeout(100)
            waits.append(round(time.time()-t0,1))
            bs=await pg.query_selector_all('#d-acts button.act:not(.next)'); await random.choice(bs).click()
            for _ in range(600):
                nx=await pg.query_selector('#d-acts button.next')
                if nx: break
                await pg.wait_for_timeout(100)
            if nx: await nx.click()
        print('Wartezeiten nach Neustart:',waits)
        print('Fehler',errs[:3])
asyncio.run(main())
