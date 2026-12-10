import asyncio, glob, json
from playwright.async_api import async_playwright
async def main():
    texts=[open(f,encoding='utf-8',errors='ignore').read() for f in sorted(glob.glob('/home/claude/work/hh/*.txt'))]
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1280,'height':1000}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#statistik'); await pg.wait_for_timeout(1500)
        n=await pg.evaluate("""(texts)=>{RV.t={}; let n=0; for(const t of texts) for(const H of parseGG(t)){const T=RV.t[H.tid]||(RV.t[H.tid]={n:H.tn,d:H.ts,hands:[]}); T.hands.push(H); n++;} SV.tab='hud'; renderStats(); return n;}""",texts)
        print('hands',n)
        print((await pg.inner_text('#s-body'))[:1800])
        await pg.screenshot(path='hud.png',full_page=True)
        print(errs); await b.close()
asyncio.run(main())
