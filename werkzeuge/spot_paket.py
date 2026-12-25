# Spot-Bibliothek füllen: frisches Profil = Standard-Einstellungen der App
import asyncio, sys, time
from playwright.async_api import async_playwright
N=int(sys.argv[1]); MAXS=int(sys.argv[2]) if len(sys.argv)>2 else 3600
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':400,'height':800})
        await pg.goto('http://127.0.0.1:8377/#drill'); await pg.wait_for_timeout(2000)
        print('sett', await pg.evaluate("libSett()"), flush=True)
        t=time.time()
        while time.time()-t<MAXS:
            await pg.evaluate("async()=>{PREF.key=prefKey(); PREF.busy=true; await libFill(PREF.key,5);}")
            c=await pg.evaluate("libApi('count',{sett:libSett(),streets:[0,1,2],pts:['srp','3b','4b'],pos:-1,tex:0})")
            print(round(time.time()-t),'s total',c, flush=True)
            if c.get('total',0)>=N: break
        await b.close()
asyncio.run(main())
