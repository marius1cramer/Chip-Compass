import asyncio, time, re
from playwright.async_api import async_playwright
exec(open('/home/claude/work/t_lossu.py').read().split('async def main')[0])
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1280,'height':1000}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(URL+'#drill'); await pg.wait_for_timeout(800)
        await pg.evaluate("()=>{$('#d-reset').click(); SET.L.d.real=true; SET.L.d.auto=false; saveSet(); syncSetUI(); drillUI(); newDrill(); return 1;}")
        t=time.time()
        while time.time()-t<40:
            await pg.evaluate(CLICK,'#d-acts'); await pg.wait_for_timeout(120)
        vals={}
        for u in 'dh':
            await pg.evaluate("(u)=>{SET.lossU=u; stats(); syncSetUI(); return 1;}",u)
            row=await pg.evaluate("()=>[...document.querySelectorAll('#d-stats .hudt tbody tr')].pop().innerText")
            print(u,row.replace('\t',' | ')); vals[u]=float(re.findall(r'([\d,]+) bb',row)[0].replace(',','.'))
        print('Ø×100',vals['d']*100,'pro 100',vals['h']); assert abs(round(vals["d"]*100,4)-vals["h"])<1e-9
        print('chips',await pg.evaluate("()=>[...document.querySelectorAll('#set-lossu .chip')].map(b=>b.textContent+':'+b.getAttribute('aria-pressed'))"))
        await pg.locator('#d-stats').screenshot(path='/home/claude/work/lossu_d2.png')
        await pg.set_viewport_size({'width':390,'height':800}); await pg.wait_for_timeout(300)
        await pg.locator('#d-stats').screenshot(path='/home/claude/work/lossu_d2m.png')
        print('errors',errs); await b.close()
asyncio.run(main())
