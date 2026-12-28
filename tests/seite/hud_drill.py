import cc
import asyncio, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1280,'height':1000}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(cc.PAGE+'#drill'); await pg.wait_for_timeout(1500)
        t=time.time()
        while time.time()-t<60:
            await pg.evaluate("""()=>{const bs=[...document.querySelectorAll('#d-acts button')].filter(b=>!b.disabled&&/Fold|Call|Raise|All-in|3-Bet|4-Bet|Limp/.test(b.textContent)); if(bs.length) bs[Math.floor(Math.random()*bs.length)].click();
              const nx=[...document.querySelectorAll('#d-acts button')].find(b=>/Nächster|Weiter/.test(b.textContent)); if(nx) nx.click();}""")
            await pg.wait_for_timeout(250)
        await pg.evaluate("()=>{location.hash='#statistik'}"); await pg.wait_for_timeout(800)
        await pg.evaluate("()=>{Object.assign(SV,{start:1,o:'t',ev:'chip',m:['d'],tab:'ov'}); renderStats();}"); await pg.wait_for_timeout(300)
        txt=await pg.inner_text('#s-body'); print(txt[:420].replace('\n',' | '))
        print(errs); assert 'VPIP' in txt and 'Qualität' in txt and not errs; await b.close()
asyncio.run(main())
