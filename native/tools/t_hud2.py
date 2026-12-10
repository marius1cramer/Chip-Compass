import asyncio, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1280,'height':1000}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#spielen'); await pg.wait_for_timeout(1500)
        # 40 Hände spielen: immer die erste nicht-Fold-Option, sonst erste
        t=time.time(); n=0
        while time.time()-t<150 and n<400:
            clicked=await pg.evaluate("""()=>{const bs=[...document.querySelectorAll('#p-acts button')].filter(b=>!b.disabled); if(!bs.length) return 0;
               const nx=bs.find(b=>/Nächste Hand/.test(b.textContent)); if(nx){nx.click(); return 2;}
               const pick=bs[Math.floor(Math.random()*bs.length)]; pick.click(); return 1;}""")
            n+=1; await pg.wait_for_timeout(150)
        print('hands',await pg.evaluate("ST.ph"))
        await pg.evaluate("()=>{location.hash='#statistik'}"); await pg.wait_for_timeout(800)
        await pg.evaluate("()=>{SV.tab='hud'; SV.hsrc='s'; renderStats();}"); await pg.wait_for_timeout(300)
        print((await pg.inner_text('#s-body'))[:900])
        await pg.screenshot(path='hud_s2.png',full_page=True)
        await pg.click('#s-hsrc [data-v="d"]'); await pg.wait_for_timeout(300)
        print('DRILL:',(await pg.inner_text('#s-body'))[:200])
        print(errs); await b.close()
asyncio.run(main())
