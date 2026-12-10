import asyncio, glob
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page()
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto('http://127.0.0.1:8377/#review'); await pg.wait_for_timeout(1500)
        txt=[open(f).read() for f in sorted(glob.glob('/home/claude/work/hh/*.txt'))]
        r=await pg.evaluate("""(T)=>{RV={t:{},res:{}}; try{const x=rvImport(T); return JSON.stringify(x);}catch(e){return 'ERR '+e.message+' '+e.stack.slice(0,600);}}""",txt)
        print(r); print(errs[:3])
        await b.close()
asyncio.run(main())
