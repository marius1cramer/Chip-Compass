"""Version 109: Realisierung in 4-Bet-Pots (gemessen). Prüft Antworten auf 4-Bets (Chart und EV der App)
und die Stimmigkeit Chart ↔ EV-Modell einschließlich der Spots gegen 4-Bets."""
import asyncio, json
from playwright.async_api import async_playwright
import sys
URL='file://'+(sys.argv[1] if len(sys.argv)>1 else '/mnt/user-data/outputs/chip-compass.html')
JS_SPOT="""([n,S,o,k,hands])=>{setPlayers(n); setStack(S); _evc.clear&&_evc.clear();
  const sp=vs4Spot(k,o),ev=evNode(sp.node),R='AKQJT98765432';
  const idx=h=>{const a=R.indexOf(h[0]),b=R.indexOf(h[1]); return a===b?a*13+a:h[2]==='s'?a*13+b:b*13+a;};
  return hands.map(h=>{const i=idx(h),f=Math.max(0,1-sp.r[i]-sp.c[i]); return `${h}: Chart Call ${Math.round(sp.c[i]*100)} %/All-in ${Math.round(sp.r[i]*100)} % · EV Call ${(ev.call[i]-ev.fold[i]).toFixed(2)}, All-in ${(ev.raise[i]-ev.fold[i]).toFixed(2)} bb gegenüber Fold`;});}"""
JS_ST="""(S)=>{const res={}; for(const n of [6,9]){setPlayers(n); setStack(S); _evc.clear&&_evc.clear();
  let bad=0,tot=0,b4=0,t4=0;
  const chk=(sp,acts,v4)=>{const ev=evNode(sp.node); for(let i=0;i<169;i++){const nc=(((i/13)|0)===i%13)?6:((i/13)|0)<i%13?4:12;
      const fr={raise:sp.r[i],call:sp.c?sp.c[i]:0}; fr.fold=Math.max(0,1-fr.raise-fr.call);
      const evs={fold:ev.fold?ev.fold[i]:0}; for(const a of acts) if(ev[a]) evs[a]=ev[a][i]; const best=Math.max(...Object.values(evs));
      for(const a in fr){if(fr[a]<=0||evs[a]==null) continue; const w=fr[a]*nc; tot+=w; if(v4) t4+=w; if(evs[a]<best-0.35){bad+=w; if(v4) b4+=w;}}}};
  for(let o=0;o<N-1;o++){chk(rfiSpot(o),['raise']); for(let k=o+1;k<N;k++){chk(vsOpenSpot(k,o),['raise','call']); chk(vs3betSpot(o,k),['raise','call']); const s4=vs4Spot(k,o); if(s4&&s4.node) chk(s4,['raise','call'],1);}}
  res[n]=(bad/tot*100).toFixed(1)+' % (gegen 4-Bet '+(t4?(b4/t4*100).toFixed(1):'–')+' %)';}
  return res;}"""
H=['QQ','JJ','TT','99','AKs','AKo','AQs','AQo','AJs','AJo','KQs','KJs','A5s','76s','65s','54s']
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(URL+'#charts'); await pg.wait_for_timeout(1000)
        for S in [50,100]:
            for o,k,nm in [(4,5,'HJ öffnet, CO 3-bettet'),(5,6,'CO öffnet, BTN 3-bettet')]:
                print(f'--- 9 Spieler, {S} bb, {nm}, Eröffner 4-bettet')
                for l in await pg.evaluate(JS_SPOT,[9,S,o,k,H]): print('  ',l)
        for S in [50,100,150]:
            print(S,'bb: Chart-Aktionen > 0,35 bb unter EV-Bester:',await pg.evaluate(JS_ST,S))
        print('Fehler',errs); await b.close()
asyncio.run(main())
