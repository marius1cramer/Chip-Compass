import asyncio, functools, sys
print=functools.partial(print,flush=True)
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1500,'height':1000})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto('http://127.0.0.1:8377/#review'); await pg.wait_for_timeout(2000)
        await pg.evaluate("RVS.tid=Object.keys(RV.t).find(k=>RV.t[k].n.includes('Masters Mittwoch Early')); rvTours(); rvList();")
        await pg.click('#r-filt [data-f="bad"]'); await pg.wait_for_timeout(300)
        bts=await pg.query_selector_all('.rh'); print('bad hands',len(bts))
        for i in range(min(3,len(bts))):
            await bts[i].click(); await pg.wait_for_timeout(500)
            print('---',(await pg.inner_text('#r-info'))[:200]); print('fb:',(await pg.inner_text('#r-fb'))[:500].replace('\n',' | '))
            await pg.screenshot(path=f'/home/claude/work/rev_b{i}.png')
        print('errs',errs[:5])
        await b.close()
asyncio.run(main())
