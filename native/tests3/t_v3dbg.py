import asyncio, sys
from playwright.async_api import async_playwright
URL='file://'+(sys.argv[1] if len(sys.argv)>1 else '/mnt/user-data/outputs/chip-compass.html')
JS="""([n,S])=>{setPlayers(n); setStack(S); _evc.clear&&_evc.clear(); const out=[];
  for(let o=0;o<N-1;o++) for(let k=o+1;k<N;k++){const sp=vs3betSpot(o,k),ev=evNode(sp.node); const bad=[];
    for(let i=0;i<169;i++){const fr={raise:sp.r[i],call:sp.c[i]}; fr.fold=Math.max(0,1-fr.raise-fr.call);
      const evs={fold:ev.fold[i],call:ev.call[i],raise:ev.raise[i]}; const best=Math.max(...Object.values(evs));
      for(const a in fr) if(fr[a]>0.05&&evs[a]<best-0.35) bad.push(`${HN(i)} ${a} ${Math.round(fr[a]*100)}% (F ${evs.fold.toFixed(1)} C ${evs.call.toFixed(1)} R ${evs.raise.toFixed(1)})`);}
    if(bad.length) out.push(POS[o]+' vs '+POS[k]+': '+bad.join('; '));}
  return out;}"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page()
        await pg.goto(URL+'#charts'); await pg.wait_for_timeout(1000)
        await pg.evaluate("()=>{window.HN=i=>{const R='AKQJT98765432',a=(i/13)|0,b=i%13; return a===b?R[a]+R[a]:a<b?R[a]+R[b]+'s':R[b]+R[a]+'o';}; return 1;}")
        for l in await pg.evaluate(JS,[6,100]): print(l[:900])
        await b.close()
asyncio.run(main())
