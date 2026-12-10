import asyncio, random, time
from playwright.async_api import async_playwright
U='http://127.0.0.1:8377/'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        bad=[]
        logs=[]
        pg.on('request',lambda q: logs.append(q.post_data) if '/api/log' in q.url else None)
        async def onresp(r):
            if '/api/' in r.url and r.request.method=='POST' and r.status!=200:
                bad.append((r.url,r.status,(r.request.post_data or '')[:300],(await r.text())[:200]))
        pg.on('response',lambda r: asyncio.ensure_future(onresp(r)))
        pg.on('requestfailed',lambda r: bad.append(('FAILED',r.url,r.failure)))
        await pg.goto(U+'#drill'); await pg.wait_for_timeout(1500)
        for sel,want in [('0',True),('1',True),('2',True),('pre',True)]:
            el=await pg.query_selector(f"#d-streets button.chip[data-s='{sel}']")
            if el and (await el.get_attribute('aria-pressed')=='true')!=want: await el.click(); await pg.wait_for_timeout(300)
        for full in [True]:
            await pg.evaluate(f"SET.L.d.full={'true' if full else 'false'}; SET.L.d.rand=true; SET.solverT=0.3; saveSet(); void newDrill(); 0")
            n=0;t0=time.time()
            while n<8 and time.time()-t0<200:
                nx=await pg.query_selector('#d-acts button.next')
                if nx: n+=1; await nx.click(); await pg.wait_for_timeout(300); continue
                bs=await pg.query_selector_all('#d-acts button.act:not([disabled])')
                if bs: await random.choice(bs).click()
                await pg.wait_for_timeout(300)
            print('full',full,'Spots',n,'Warnung sichtbar:',await pg.evaluate("!!document.getElementById('db-warn')&&!document.getElementById('db-warn').hidden"))
        print('Hand-Logs:',[x for x in logs if 'hand' in (x or '')][:6]); print('mit null:',[x for x in logs if 'null' in (x or '')][:3])
        print('Abgelehnt:',bad[:5]); print('Fehler',errs[:3])
asyncio.run(main())
