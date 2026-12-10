import asyncio, time
from playwright.async_api import async_playwright
exec(open('/home/claude/work/t_lossu.py').read().split('async def main')[0])
URL='http://127.0.0.1:8377/'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1280,'height':1000}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(URL+'#play'); await pg.wait_for_timeout(1500)
        await pg.evaluate("()=>{SET.stack=200; SET.L.s.stack=200; SET.L.s.rand=false; SET.L.s.close=false; saveSet(); applySet(); $('#p-reset').click(); return 1;}")
        await pg.evaluate("()=>{document.querySelector('[data-tab=\"play\"]')?.click(); return 1;}")
        await pg.wait_for_timeout(800)
        t=time.time(); n=0
        while time.time()-t<150:
            r=await pg.evaluate(CLICK,'#p-acts')
            if r=='next': n+=1
            await pg.wait_for_timeout(200)
        st=await pg.evaluate("()=>({ph:ST.ph,sb:ST.sb.p.map(o=>o?(o.n||0):0),stk:document.querySelector('#p-stk')?.value})")
        print('Spielen 200bb: Hände',st['ph'],'Entscheidungen je Street',st['sb'])
        await pg.screenshot(path='/home/claude/work/deep_play.png')
        print('errors',errs); await b.close()
asyncio.run(main())
