"""Version 110: Antworten auf 4-Bets über alle Tischgrößen und Stacks: Verteidigung (Call + 5-Bet) der 3-Bet-Range,
Auffälligkeiten (kleine Paare callen, A2s–A4s callen, Verteidigung über 85 %)."""
import asyncio, sys, statistics
from playwright.async_api import async_playwright
URL='file://'+(sys.argv[1] if len(sys.argv)>1 else '/mnt/user-data/outputs/chip-compass.html')
JS="""([n,S])=>{setPlayers(n); setStack(S); const R='AKQJT98765432',out=[];
  const nm=i=>{const a=(i/13)|0,b=i%13; return a===b?R[a]+R[a]:a<b?R[a]+R[b]+'s':R[b]+R[a]+'o';};
  for(let o=0;o<N-1;o++) for(let k=o+1;k<N;k++){const x=prePair(o,k); if(!x||!x.v4||x.j4) continue; const sp=vs4Spot(k,o),R3=vsOpenSpot(k,o).r;
    let t=0,d=0; const J=[],C=[];
    for(let i=0;i<169;i++){if(R3[i]<0.05) continue; const nc=(((i/13)|0)===i%13)?6:((i/13)|0)<i%13?4:12; t+=R3[i]*nc; d+=R3[i]*nc*Math.min(1,sp.r[i]+sp.c[i]);
      if(sp.r[i]>0.5) J.push(nm(i)); else if(sp.c[i]>0.5) C.push(nm(i));}
    out.push({p:POS[o]+'-'+POS[k],def:d/t*100,J,C});}
  return out;}"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page()
        await pg.goto(URL+'#charts'); await pg.wait_for_timeout(1000)
        for S in [50,75,100,125,150,200]:
            defs=[]; odd=[]
            for n in [6,7,8,9]:
                for r in await pg.evaluate(JS,[n,S]):
                    defs.append(r['def']); c=set(r['C'])
                    if r['def']>=85: odd.append(f"{n}/{r['p']} Verteidigung {r['def']:.0f} %")
                    sp=[h for h in ['22','33','44','55'] if h in c]
                    if sp: odd.append(f"{n}/{r['p']} callt {' '.join(sp)}")
                    wa=[h for h in ['A2s','A3s','A4s'] if h in c]
                    if wa: odd.append(f"{n}/{r['p']} callt {' '.join(wa)}")
            print(f"{S} bb: {len(defs)} Spots, Verteidigung Median {statistics.median(defs):.0f} %, Spanne {min(defs):.0f}–{max(defs):.0f} %, Auffälligkeiten {len(odd)}")
            for x in odd[:8]: print('   ',x)
        await b.close()
asyncio.run(main())
