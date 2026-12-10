import asyncio, functools, time
print=functools.partial(print,flush=True)
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1500,'height':1000})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto('http://127.0.0.1:8377/#review'); await pg.wait_for_timeout(3000)
        print('tours', await pg.evaluate("Object.keys(RV.t).length"), 'v',await pg.evaluate("RV.v"))
        print(await pg.evaluate("""(()=>{let p=0,np=0,na={},pt={};for(const k in RV.t) for(const H of RV.t[k].hands){const R=RV.res[H.id]; if(R&&R.post){if(rvPending(H)){p++; np+=R.npost;} if(R.pna) na[R.pna]=(na[R.pna]||0)+1;}} return JSON.stringify({pendingHands:p,decisions:np,na});})()"""))
        t0=time.time(); last=''
        while time.time()-t0<1500:
            await pg.wait_for_timeout(15000)
            t=await pg.inner_text('#r-prog')
            st=await pg.evaluate("""(()=>{let o={hu:0,mw:0,na:0};const ex=[];for(const k in RV.res){for(const d in RV.res[k].d){const x=RV.res[k].d[d]; if(x.st>0){if(x.na){o.na++; if(ex.length<3) ex.push(x.na);} else if(x.s&&x.s.mw) o.mw++; else o.hu++;}}} return JSON.stringify(o)+' '+ex.join(' | ');})()""")
            if t+st!=last: print(round(time.time()-t0),t,st); last=t+st
            if 'fertig' in t: break
            if '"mw":2' in st: break
        print('errs',errs[:5])
        await b.close()
asyncio.run(main())
