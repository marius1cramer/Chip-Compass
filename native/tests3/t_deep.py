import asyncio, json
from playwright.async_api import async_playwright
URL='file:///mnt/user-data/outputs/chip-compass.html'
JS="""(S)=>{const res={}; for(const n of [6,9]){setPlayers(n); setStack(S); _evc.clear&&_evc.clear();
  let bad=0,tot=0;
  const chk=(sp,acts)=>{const ev=evNode(sp.node); for(let i=0;i<169;i++){const nc=(((i/13)|0)===i%13)?6:((i/13)|0)<i%13?4:12;
      const fr={raise:sp.r[i],call:sp.c?sp.c[i]:0}; fr.fold=Math.max(0,1-fr.raise-fr.call);
      const evs={fold:0}; for(const a of acts) if(ev[a]) evs[a]=ev[a][i]; const best=Math.max(...Object.values(evs));
      for(const a in fr){if(fr[a]<=0||evs[a]==null) continue; tot+=fr[a]*nc; if(evs[a]<best-0.35) bad+=fr[a]*nc;}}};
  for(let o=0;o<N-1;o++){chk(rfiSpot(o),['raise']); for(let k=o+1;k<N;k++){chk(vsOpenSpot(k,o),['raise','call']); chk(vs3betSpot(o,k),['raise','call']);}}
  res[n]=(bad/tot*100).toFixed(1)+' %';}
  return res;}"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1280,'height':1100}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(URL+'#charts'); await pg.wait_for_timeout(1000)
        for S in [100,125,150,175,200]:
            print(S,'Chart-Aktionen > 0,35 bb unter EV-Bester:',await pg.evaluate(JS,S))
        # Charts aller Typen bei allen tiefen Stacks rendern
        for S in [125,150,175,200]:
            await pg.evaluate("(S)=>{SET.stack=S; SET.n=9; saveSet(); applySet(); return 1;}",S)
            for t in ['rfi','open','3bet','cold']:
                await pg.evaluate("(t)=>{const b=document.querySelector(`#c-type [data-t='${t}'],#c-type [data-v='${t}']`); if(b) b.click(); return 1;}",t)
                await pg.wait_for_timeout(150)
            print(S, await pg.inner_text('#c-desc'))
        await pg.evaluate("()=>{SET.stack=200; saveSet(); applySet(); return 1;}")
        await pg.evaluate("()=>{const b=document.querySelector(`#c-type [data-t='open'],#c-type [data-v='open']`); b&&b.click(); return 1;}")
        await pg.wait_for_timeout(300)
        print('desc',await pg.inner_text('#c-desc'))
        await pg.screenshot(path='/home/claude/work/deep_open.png',full_page=False)
        await pg.evaluate("()=>{document.querySelector('#set-stack')?.scrollIntoView(); return 1;}")
        print('chips',await pg.evaluate("()=>[...document.querySelectorAll('#set-stack .chip')].map(b=>b.textContent).join(' ')"))
        print('errors',errs); await b.close()
asyncio.run(main())
