import asyncio
from playwright.async_api import async_playwright
URL='file:///mnt/user-data/outputs/chip-compass.html'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]
        for name,scheme,vw in [('light','light',1280),('dark','dark',1280),('phone','light',390)]:
            pg=await b.new_page(viewport={'width':vw,'height':700},color_scheme=scheme); pg.on('pageerror',lambda e:errs.append(str(e)))
            await pg.goto(URL+'#charts'); await pg.wait_for_timeout(900)
            if name=='phone': await pg.evaluate("()=>{window.PTAndroid={version:()=>'103',importPack:()=>0}; document.documentElement.classList.add('lite'); return 1;}")
            await pg.screenshot(path=f'/home/claude/work/logo_{name}.png',clip={'x':0,'y':0,'width':vw,'height':160})
            print(name, await pg.title(), (await pg.inner_text('header h1'))[:40].replace('\n',' '))
            await pg.close()
        print('errors',errs); await b.close()
asyncio.run(main())
