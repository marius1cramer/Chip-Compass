import asyncio, time, sys
from playwright.async_api import async_playwright
U='http://127.0.0.1:8377/'
STREET=sys.argv[1] if len(sys.argv)>1 else '0'
FULL=sys.argv[2]=='1' if len(sys.argv)>2 else False
import functools
print=functools.partial(print,flush=True)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(U+'#drill'); await pg.wait_for_timeout(1500)
        await pg.evaluate(f"window.NOPREF=1; SET.solver=true; SET.libMax=0; SET.L.d.full={'true' if FULL else 'false'}; SET.L.d.auto=false; saveSet(); 0")
        await pg.reload(); await pg.wait_for_timeout(1000); await pg.evaluate("prefetchFill=async()=>{}; 0")
        await pg.evaluate("document.querySelector('#d-sel').open=true")
        for sel,want in [('0',STREET=='0'),('1',STREET=='1'),('2',STREET=='2'),('pre',False)]:
            el=await pg.query_selector(f"#d-streets button.chip[data-s='{sel}']")
            if (await el.get_attribute('aria-pressed')=='true')!=want: await el.click(); await pg.wait_for_timeout(300)
        for sel,want in [('srp',True),('mw',False)]:
            el=await pg.query_selector(f"#d-pot button.chip[data-s='{sel}']")
            if (await el.get_attribute('aria-pressed')=='true')!=want: await el.click(); await pg.wait_for_timeout(300)
        print('pots',await pg.evaluate("[...document.querySelectorAll('#d-pot [aria-pressed=\"true\"]')].map(b=>b.dataset.s)"))
        t0=time.time(); last=''
        for n in range(3 if not FULL else 1):
            while time.time()-t0<900:
                acts=await pg.evaluate("[...document.querySelectorAll('#d-acts button')].map(b=>b.innerText.replace(/\\n/g,' '))")
                if acts and not (len(acts)==1 and 'Nächster' in acts[0]): break
                txt=await pg.inner_text('#d-acts')
                if txt!=last: print(round(time.time()-t0),'s',txt[:80]); last=txt
                await pg.wait_for_timeout(1000)
            print(round(time.time()-t0),'s Info:',(await pg.inner_text('#d-info'))[:300])
            print('Optionen:',acts)
            await pg.screenshot(path=f'/home/claude/work/mw_{n}.png')
            if FULL:
                for k in range(10):
                    acts=await pg.query_selector_all('#d-acts button')
                    if not acts: await pg.wait_for_timeout(1000); continue
                    t=await acts[0].inner_text()
                    if 'Nächster' in t: break
                    await acts[0].click(); await pg.wait_for_timeout(4000)
                print('Ende:',(await pg.inner_text('#d-info'))[:200])
            else:
                await (await pg.query_selector_all('#d-acts button'))[0].click(); await pg.wait_for_timeout(3000)
            print('FB:',(await pg.inner_text('#d-fb'))[:500].replace('\n',' | '))
            await pg.screenshot(path=f'/home/claude/work/mw_{n}b.png')
            nx=await pg.query_selector('#d-acts button.next')
            if nx: await nx.click(); t0=time.time()
        print('Fehler',errs[:3])
asyncio.run(main())
