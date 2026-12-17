"""Stimmigkeit Chart ↔ EV-Modell nach Spot-Art (Anteil der Chart-Aktionen, die mehr als 0,35 bb unter der besten Option liegen)."""
import asyncio, sys
from playwright.async_api import async_playwright
URL='file://'+(sys.argv[1] if len(sys.argv)>1 else '/mnt/user-data/outputs/chip-compass.html')
STACKS=[int(x) for x in (sys.argv[2] if len(sys.argv)>2 else '50,100').split(',')]
JS="""(S)=>{const res={}; for(const n of [6,9]){setPlayers(n); setStack(S); _evc.clear&&_evc.clear();
  const B={},T={};
  const chk=(sp,acts,ty)=>{if(!sp||!sp.node) return; const ev=evNode(sp.node); for(let i=0;i<169;i++){const nc=(((i/13)|0)===i%13)?6:((i/13)|0)<i%13?4:12;
      const fr={raise:sp.r[i],call:sp.c?sp.c[i]:0}; fr.fold=Math.max(0,1-fr.raise-fr.call);
      const evs={fold:ev.fold?ev.fold[i]:0}; for(const a of acts) if(ev[a]) evs[a]=ev[a][i]; const best=Math.max(...Object.values(evs));
      for(const a in fr){if(fr[a]<=0||evs[a]==null) continue; const w=fr[a]*nc; T[ty]=(T[ty]||0)+w; if(evs[a]<best-0.35) B[ty]=(B[ty]||0)+w;}}};
  for(let o=0;o<N-1;o++){chk(rfiSpot(o),['raise'],'rfi'); for(let k=o+1;k<N;k++){chk(vsOpenSpot(k,o),['raise','call'],'open'); chk(vs3betSpot(o,k),['raise','call'],'v3'); chk(vs4Spot(k,o),['raise','call'],'v4');}}
  let b=0,t=0; const parts=[]; for(const ty in T){b+=B[ty]||0; t+=T[ty]; parts.push(ty+' '+((B[ty]||0)/T[ty]*100).toFixed(1));}
  res[n]=(b/t*100).toFixed(1)+' % ('+parts.join(', ')+')';}
  return res;}"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(URL+'#charts'); await pg.wait_for_timeout(1000)
        for S in STACKS: print(S,'bb:',await pg.evaluate(JS,S))
        if errs: print('Fehler',errs)
        await b.close()
asyncio.run(main())
