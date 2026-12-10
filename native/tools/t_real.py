import asyncio, time, collections
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1280,'height':1000}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#drill'); await pg.wait_for_timeout(1500)
        await pg.evaluate("()=>{SET.L.d.real=true; SET.L.d.auto=false; saveSet(); syncSetUI(); drillUI(); document.querySelectorAll('#d-streets [data-s]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.s==='pre')); LOG.length=0; newDrill(); return 1;}")
        await pg.wait_for_timeout(800)
        print('sum:',await pg.inner_text('#d-sel-sum'),'| types hidden:',await pg.evaluate("document.querySelector('#d-types').hidden"))
        t=time.time(); n=0; infos=collections.Counter()
        while time.time()-t<120:
            r=await pg.evaluate("""()=>{const bs=[...document.querySelectorAll('#d-acts button')].filter(b=>!b.disabled);
               const nx=bs.find(b=>/Nächster Spot/.test(b.textContent)); if(nx){nx.click(); return 'next';}
               const f=bs.find(b=>/^Fold/.test(b.textContent.trim())); const r=bs.find(b=>/^(Raise|3-Bet|4-Bet)/.test(b.textContent.trim()))||bs.find(b=>/^Call/.test(b.textContent.trim()));
               const pick=Math.random()<0.3&&f?f:(r||f); if(pick){pick.click(); return 'act';} return 'none';}""")
            if r=='next': n+=1
            await pg.wait_for_timeout(120)
        st=await pg.evaluate("""()=>{const c={}; for(const r of LOG) if(r.s==='p'&&r.m==='d') c[r.t]=(c[r.t]||0)+1; return {c,dn:ST.dn,dh:ST.dh};}""")
        print('spots',n,'Entscheidungen nach Typ',st)
        await pg.evaluate("()=>{SET.lossU='h'; stats();}")
        print((await pg.inner_text('#d-stats'))[:400].replace('\n',' | '))
        await pg.screenshot(path='real_drill.png')
        print(errs); await b.close()
asyncio.run(main())
