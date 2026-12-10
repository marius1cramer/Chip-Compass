import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1500,'height':1000})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto('http://127.0.0.1:8377/#review'); await pg.wait_for_timeout(2000)
        r=await pg.evaluate("""(()=>{for(const k in RV.res){const R=RV.res[k]; for(const d in R.d){const x=R.d[d]; if(x.st>0&&!x.na&&x.s&&x.s.mw){ const H=rvFind(k); RVS.tid=H.tid; rvTours(); rvList(); rvShowHand(k); const S=RVS.sim.S; const dd=S.decs.find(z=>z.k==+d); RVS.step=dd.snap; rvDraw(); return k;}}} return null;})()""")
        print(r); await pg.wait_for_timeout(500)
        print((await pg.inner_text('#r-fb'))[:700].replace('\n',' | '))
        await pg.screenshot(path='/home/claude/work/rev_post.png')
        print(errs[:3])
        await b.close()
asyncio.run(main())
