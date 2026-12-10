import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#charts'); await pg.wait_for_timeout(1500)
        for h,o,t,st in [(6,0,4,100),(8,6,7,100),(7,3,5,100),(8,0,2,100),(6,3,5,40)]:
            out=await pg.evaluate(f"""()=>{{STACK={st}; const sp=coldSpot({h},{o},{t}); const L=[],C=[];
              for(let i=0;i<169;i++){{ if(sp.r[i]>0.05) L.push(clsName(i)+(sp.r[i]<0.95?'('+Math.round(sp.r[i]*100)+')':'')); if(sp.c[i]>0.05) C.push(clsName(i)+(sp.c[i]<0.95?'('+Math.round(sp.c[i]*100)+')':''));}}
              let r=0,c=0; for(let i=0;i<169;i++){{const a=(i/13)|0,b=i%13,n=a===b?6:a<b?4:12; r+=sp.r[i]*n; c+=sp.c[i]*n;}}
              return POS[{o}]+' open, '+POS[{t}]+' 3bet, hero '+POS[{h}]+' {st}bb cb='+sp.cb+' | 4bet '+(r/13.26).toFixed(1)+'%: '+L.join(' ')+' | call '+(c/13.26).toFixed(1)+'%: '+C.join(' ');}}""")
            print(out); print()
        print(errs); await b.close()
asyncio.run(main())
