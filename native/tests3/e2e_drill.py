import asyncio, random, re
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.add_init_script("window.__fast=true")
        await pg.goto('http://127.0.0.1:8377/#drill'); await pg.wait_for_timeout(1500)
        await pg.evaluate("SET.solverT=0.5; SET.solver=true; saveSet();")
        for lab in ['Turn']:
            el=await pg.query_selector(f"#v-drill button.chip:has-text('{lab}')")
            if el: await el.click()
        await pg.wait_for_timeout(500)
        shown=0; last=''; t0=asyncio.get_event_loop().time()
        while asyncio.get_event_loop().time()-t0<420 and shown<8:
            bs=await pg.query_selector_all('#d-acts button:not([disabled])')
            if bs:
                try: await random.choice(bs).click(timeout=2000)
                except Exception: pass
            await pg.wait_for_timeout(300)
            txt=await pg.evaluate("(document.querySelector('#d-fb')||{}).innerText||''")
            m=re.search(r'EV gegenüber (?:Check|Fold): ([^\n]+)',txt); pm=re.search(r'Pot (\d+(?:,\d+)?) bb',await pg.evaluate("document.querySelector('#v-drill').innerText"))
            if m and m.group(1)!=last:
                last=m.group(1); shown+=1
                evs=[float(x.replace(',','.').replace('−','-')) for x in re.findall(r'([−+]?\d+,\d+) bb',m.group(1))]
                g=re.search(r'^(Bester Zug|Guter Zug|Ungenauigkeit|Fehler|Patzer)',txt,re.M)
                print(f"Spot {shown}: {g.group(1) if g else '?'}, EV-Spanne {max(evs)-min(evs):.2f} bb, {m.group(1)[:110]}")
                nx=await pg.query_selector("#d-next"); 
                if nx: 
                    try: await nx.click(timeout=2000)
                    except Exception: pass
        print('Fehler:',errs[:3]); await b.close()
asyncio.run(main())
