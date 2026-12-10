import asyncio, random, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e))); pg.on('console',lambda m: errs.append('console:'+m.text) if m.type=='error' else None)
        await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#freizeit'); await pg.wait_for_timeout(1500)
        hands=0;dec=0;t0=time.time();waits=[];grades={}
        while hands<12 and time.time()-t0<400:
            nx=await pg.query_selector('#f-acts button.next')
            if nx: hands+=1; await nx.click(); await pg.wait_for_timeout(200); continue
            bs=await pg.query_selector_all('#f-acts button.act')
            if bs:
                await random.choice(bs).click(); dec+=1; t1=time.time()
                while time.time()-t1<20:
                    t=await pg.inner_text('#f-fb')
                    if 'Simulation läuft' not in t: break
                    await pg.wait_for_timeout(100)
                waits.append(round(time.time()-t1,1)); g=(await pg.inner_text('#f-fb')).split('\n')[0][:30]; grades[g]=grades.get(g,0)+1
            await pg.wait_for_timeout(150)
        print('Hände',hands,'Entscheidungen',dec,'Wartezeiten nach Klick',waits[:20])
        print('Bewertungen',grades)
        print('Statistik',(await pg.inner_text('#f-stats')).replace('\n',' ')[:200])
        print('Log',(await pg.inner_text('#f-log')).replace('\n',' | ')[:500])
        await pg.screenshot(path='/home/claude/work/fz1.png')
        print('Fehler',errs[:5])
asyncio.run(main())
