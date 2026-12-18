"""Version 113: nach Bet, Raise und Re-Raise bleibt All-in als Option (vorher nur Fold/Call)."""
import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#spielen'); await pg.wait_for_timeout(1200)
        r=await pg.evaluate("""()=>{const o=[];
          for(const raises of [1,2]){const c={pot:14.5,toCall:4,stack:[45,41],bet:[2.5,6.5],st:0,raises};
            o.push('Raises '+raises+': '+(r=>(r.opts||r))(rvOpts(c)).map(x=>x.label+(x.to?' '+x.to:'')).join(', '));}
          return o;}""")
        for l in r: print(l)
        print('Fehler',errs); await b.close()
asyncio.run(main())
