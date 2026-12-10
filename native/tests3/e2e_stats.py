import asyncio, random, time
from playwright.async_api import async_playwright
F='file:///mnt/user-data/outputs/chip-compass.html'
async def play(pg,pref,n,limit=120):
    hands=0;t0=time.time()
    while hands<n and time.time()-t0<limit:
        nx=await pg.query_selector(f'#{pref}-acts button.next')
        if nx: hands+=1; await nx.click(); await pg.wait_for_timeout(30); continue
        bs=await pg.query_selector_all(f'#{pref}-acts button.act:not([disabled]):not(.next)')
        if bs:
            await random.choice(bs).click()
            if pref=='f':
                for _ in range(60):
                    if 'Simulation läuft' not in await pg.inner_text('#f-fb'): break
                    await pg.wait_for_timeout(50)
        await pg.wait_for_timeout(30)
    return hands
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        for scheme in ['light','dark']:
            ctx=await b.new_context(viewport={'width':1300,'height':1000},color_scheme=scheme); pg=await ctx.new_page()
            errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
            await pg.goto(F+'#spielen'); await pg.wait_for_timeout(1200)
            if scheme=='light':
                await pg.evaluate("window.__fast=true; SET.pmode='gto'; saveSet(); route(); 0")
                print('Spielen',await play(pg,'p',30))
                await pg.evaluate("SET.pmode='fz'; saveSet(); route(); 0"); await pg.wait_for_timeout(500)
                print('Freizeit',await play(pg,'f',8))
                await pg.evaluate("SET.pmode='gto'; saveSet(); location.hash='#drill'; 0"); await pg.wait_for_timeout(500)
                await pg.evaluate("SET.L.d.full=true; saveSet(); void newDrill(); 0")
                print('Drill',await play(pg,'d',30))
            await pg.goto(F+'#statistik'); await pg.wait_for_timeout(800)
            for tab in ['ov','pre','post']:
                await pg.evaluate(f"document.querySelector(\"#s-tab .chip[data-v='{tab}']\").click()"); await pg.wait_for_timeout(300)
                if tab=='ov':
                    lc=await pg.query_selector('#lc-bil .hit')
                    if lc:
                        bb=await lc.bounding_box(); await pg.mouse.move(bb['x']+bb['width']*0.6,bb['y']+bb['height']/2); await pg.wait_for_timeout(200)
                await pg.screenshot(path=f'/home/claude/work/st_{tab}_{scheme}.png',full_page=True)
            print(scheme,'Kopf:',(await pg.inner_text('#s-body'))[:160].replace('\n',' | '))
            print('Fehler',errs[:3])
            if scheme=='light':
                await pg.emulate_media(color_scheme='dark'); await pg.evaluate("document.querySelector(\"#s-tab .chip[data-v='ov']\").click()"); await pg.wait_for_timeout(300)
                lc=await pg.query_selector('#lc-acc .hit')
                if lc:
                    bb=await lc.bounding_box(); await pg.mouse.move(bb['x']+bb['width']*0.5,bb['y']+bb['height']/2); await pg.wait_for_timeout(200)
                await pg.screenshot(path='/home/claude/work/st_ov_dark.png',full_page=True)
                break
                state=await pg.evaluate("localStorage.getItem('pokertrainer-log')")
                await ctx.close()
                b2=b
                # dunkel mit denselben Daten
                ctxd=await b.new_context(viewport={'width':1300,'height':1000},color_scheme='dark'); pgd=await ctxd.new_page()
                await pgd.goto(F+'#statistik'); await pgd.evaluate("(s)=>localStorage.setItem('pokertrainer-log',s)",state); await pgd.reload(); await pgd.wait_for_timeout(800)
                await pgd.screenshot(path='/home/claude/work/st_ov_dark.png',full_page=True)
                await ctxd.close()
                break
asyncio.run(main())
