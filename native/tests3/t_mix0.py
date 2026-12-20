# Version 117: Aktionen mit mindestens 15 % Solver-Häufigkeit zählen mit 0,00 bb Verlust (Bester Zug).
import asyncio
from playwright.async_api import async_playwright
U='file:///mnt/user-data/outputs/chip-compass.html'
JS='''()=>{
 const opts=[{a:'check',label:'Check'},{a:'bet',amt:1,label:'Bet 1'},{a:'bet',amt:1.5,label:'Bet 1,5'},{a:'bet',amt:3.5,label:'Bet 3,5'}];
 const res={freq:[0.18,0.47,0.34,0.01],ev:[2.3,1.83,1.76,1.52],expl:4.6};
 const a=solverGrade(res,opts,opts[2],0.5,0,4.8,[16,13],false);
 const b=solverGrade(res,opts,opts[3],0.5,0,4.8,[16,13],false);
 const c=solverGrade({freq:[0.9,0.08,0.02,0],ev:[2.3,1.83,1.76,1.52]},opts,opts[1],0.5,0,4.8,[16,13],false);
 return {a:[a.loss,a.q,a.tt,a.html.includes('kostet etwa'),a.html.includes('Gemischte Aktion')],
         b:[b.loss>0,b.q],c:[c.loss>0,c.q,solverQ(res,opts,2,0,4.8,false)]};}'''
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(U); await pg.wait_for_timeout(800)
        r=await pg.evaluate(JS); print(r)
        ok=r['a'][0]==0 and r['a'][1]==0 and not r['a'][3] and r['a'][4] and r['b'][0] and r['c'][0] and r['c'][2]==0 and not errs
        print('ALLES OK' if ok else 'FEHLGESCHLAGEN', errs); await b.close()
asyncio.run(main())
