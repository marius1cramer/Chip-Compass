import cc
import asyncio, sys, time
from playwright.async_api import async_playwright
ST=sys.argv[1] if len(sys.argv)>1 else '1'; POT=sys.argv[2] if len(sys.argv)>2 else 'srp'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={'width':412,'height':915},device_scale_factor=2)
        pg=await ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(cc.SERVER+'/#drill'); await pg.wait_for_timeout(1500)
        await pg.evaluate(f"""()=>{{SET.libMax=0; SET.solverT=0.4; document.querySelectorAll('#d-streets [data-s]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.s==='{ST}'));
           document.querySelectorAll('#d-pot [data-s]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.s==='{POT}'));}}""")
        for i in range(int(sys.argv[3]) if len(sys.argv)>3 else 2):
            t=time.time()
            await pg.evaluate("()=>{newDrill(); return 1}")
            await pg.wait_for_function("[...document.querySelectorAll('#d-acts button')].some(b=>/Check|Fold|Call/.test(b.textContent)&&!b.disabled)",timeout=900000)
            await pg.evaluate("()=>{[...document.querySelectorAll('#d-acts button')].find(b=>/Check|Fold|Call/.test(b.textContent)).click()}")
            try: await pg.wait_for_function("document.querySelector('#d-fb strong')",timeout=60000)
            except Exception as e:
                print('NOFB info:',(await pg.inner_text('#d-info'))[:300]); print('acts:',(await pg.inner_text('#d-acts'))[:200]); print('fb:',(await pg.inner_text('#d-fb'))[:200]); print(errs); await pg.screenshot(path=cc.out('dbg_mw.png'),full_page=True); raise
            await pg.wait_for_timeout(2500)
            fb=(await pg.inner_text('#d-fb'))[:420].replace('\n',' ')
            ch=(await pg.inner_text('#d-chart'))
            print(i,round(time.time()-t),'s FB:',fb)
            print('   RANGE:', ' | '.join(l for l in ch.split('\n') if l.startswith('Range') or l.startswith('Gemachte') or l.startswith('Draws') or 'Kombos' in l)[:400])
            await pg.screenshot(path=cc.out(f'opp_{ST}_{POT}_{i}.png'),full_page=True)
        print(errs); await b.close()
asyncio.run(main())
