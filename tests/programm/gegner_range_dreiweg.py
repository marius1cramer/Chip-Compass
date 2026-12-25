import cc
import asyncio, sys, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={'width':412,'height':915},device_scale_factor=2)
        pg=await ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        async def onresp(r):
            if 'node3' in r.url:
                try:
                    body=r.request.post_data or ''
                    if 'ranges' in body: print('NODE3 ranges resp:', (await r.text())[:300], flush=True)
                except Exception as e: print('resp err',e)
        pg.on('response',onresp)
        await pg.goto(cc.SERVER+'/#drill'); await pg.wait_for_timeout(1500)
        await pg.evaluate("""()=>{SET.libMax=0; SET.solverT=0.3; document.querySelectorAll('#d-streets [data-s]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.s==='0'));
           document.querySelectorAll('#d-pot [data-s]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.s==='mw')); newDrill(); return 1;}""")
        t=time.time()
        while time.time()-t<1100:
            if await pg.evaluate("!!document.querySelector('#d-fb strong')"):
                await pg.mouse.wheel(0,200); break
            await pg.evaluate("()=>{const b=[...document.querySelectorAll('#d-acts button')].find(b=>/Check|Fold|Call/.test(b.textContent)&&!b.disabled); if(b) b.click();}")
            await pg.wait_for_timeout(3000)
        await pg.wait_for_timeout(8000)
        print(round(time.time()-t),'s FB:',(await pg.inner_text('#d-fb'))[:80].replace('\n',' '),flush=True)
        ch=await pg.inner_text('#d-chart')
        print('RANGES:',' | '.join(l for l in ch.split('\n') if l.startswith('Range') or l.startswith('Gemachte') or l.startswith('Draws') or 'Kombos' in l)[:600])
        await pg.screenshot(path=cc.out('opp_mw.png'),full_page=True)
        print('chart len',await pg.evaluate('document.querySelector("#d-chart").innerHTML.length')); print(errs); await b.close()
asyncio.run(main())
