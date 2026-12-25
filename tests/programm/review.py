import cc
import asyncio, glob, sys, functools
print=functools.partial(print,flush=True)
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1500,'height':1000})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(cc.SERVER+'/#review'); await pg.wait_for_timeout(1500)
        await pg.set_input_files('#r-file',cc.HANDS)
        for _ in range(60):
            await pg.wait_for_timeout(1000)
            if await pg.evaluate("Object.keys(RV.t).length>0&&Object.keys(RV.res).length>=Object.values(RV.t).reduce((n,t)=>n+t.hands.length,0)"): break
        print('prog:',await pg.inner_text('#r-prog'))
        print('tours:',await pg.evaluate("Object.values(RV.t).map(t=>t.n+':'+t.hands.length).join(' | ')"))
        st=await pg.evaluate("""(()=>{let n=0,na=0,q=[0,0,0,0,0],why={};for(const k in RV.res){for(const d in RV.res[k].d){const x=RV.res[k].d[d]; if(x.na){na++; why[x.na]=(why[x.na]||0)+1;} else {n++; q[x.q]++;}}} return {n,na,q,why};})()""")
        print('preflop bewertet:',st)
        print('postflop:',await pg.evaluate("(()=>{let p=0,np=0,na={};for(const k in RV.res){const R=RV.res[k]; if(R.post){p++; np+=R.npost||0; if(R.pna) na[R.pna]=(na[R.pna]||0)+1;}} return {p,np,na};})()"))
        await pg.screenshot(path=cc.out('rev_0.png'))
        # erste Hand mit Fehler zeigen
        await pg.click('#r-filt [data-f="bad"]'); await pg.wait_for_timeout(300)
        bt=await pg.query_selector('.rh')
        if bt: await bt.click(); await pg.wait_for_timeout(500)
        print('fb:',(await pg.inner_text('#r-fb'))[:400].replace('\n',' | '))
        await pg.screenshot(path=cc.out('rev_1.png'))
        print('errs',errs[:5])
        if len(sys.argv)>1:
            await pg.evaluate("RVS.tid=Object.keys(RV.t).find(k=>RV.t[k].n.includes('Masters Mittwoch Early')); rvTours(); rvList();")
            await pg.click('#r-run'); 
            for i in range(40):
                await pg.wait_for_timeout(10000); t=await pg.inner_text('#r-prog'); print(t)
                if 'fertig' in t: break
            st=await pg.evaluate("""(()=>{let out=[];for(const k in RV.res){for(const d in RV.res[k].d){const x=RV.res[k].d[d]; if(x.st>0) out.push(x.na?('NA '+x.na):(x.t+' '+(x.loss||0).toFixed(2)));}} return out;})()""")
            print('post:',st)
            print('errs',errs[:5])
        await b.close()
asyncio.run(main())
