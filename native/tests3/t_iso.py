"""Version 111: Isolations-Raise gegen kurzen All-in. Prüft die Grenzen (festgelegt / beides gut / All-in zu groß)
und die Bewertung von Raise und All-in im Mittelbereich."""
import asyncio
from playwright.async_api import async_playwright
JS="""()=>{const out=[]; for(const [os,stk] of [[8,30],[8,40],[8,45],[8,50],[8,60],[8,70],[8,100],[10,50],[12,100]]){
  const n=isoNeed(os,stk); out.push(`All-in ${os} bb, du ${stk} bb: Raise auf ${isoSize(os,stk)} bb, nötige Equity ${(n*100).toFixed(0)} % -> `+(isoCommit(os,stk)?'nur All-in':isoBigOK(os,stk)?'Raise; All-in zu groß':'Raise und All-in gleich gut'));}
  setPlayers(6); setStack(50); const sp=solvePush(3).call[1], i=0; /* AA-Index */
  const R='AKQJT98765432',idx=h=>{const a=R.indexOf(h[0]),b=R.indexOf(h[1]); return a===b?a*13+a:h[2]==='s'?a*13+b:b*13+a;};
  for(const [mid,lbl] of [[true,'Mittelbereich'],[false,'tief']]){const s2=isoSpot(sp,mid),ext={iso:true,commit:false,isoBig:mid?0:20};
    for(const h of ['AKo','A9o']){const j=idx(h); out.push(lbl+' '+h+': '+['raise','allin','call'].map(a=>a+' '+['Bester','Guter','Ungenau','Fehler','Patzer'][gradePre(s2,j,a,ext).q]).join(', '));}}
  return out;}"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#drill'); await pg.wait_for_timeout(1200)
        for l in await pg.evaluate(JS): print(l)
        print('Fehler',errs); await b.close()
asyncio.run(main())
