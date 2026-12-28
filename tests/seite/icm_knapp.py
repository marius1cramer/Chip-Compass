# Version 153: Punkt bei knappen Händen, direkte All-ins in der Gegner-Range, Aufwach-Risiko nie höher als die eigene Call-Range
import cc
import asyncio
from playwright.async_api import async_playwright


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        pg = await b.new_page(viewport={'width': 1600, 'height': 900})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE + '#drill')
        r = await pg.evaluate("""()=>{const o={spots:0,falsch:[],punkte:0,statt:0,summe:[],wach:[]};
          const ids=Object.keys(ICMD.sc).filter((_,i)=>i%12===0);
          for(const id of ids){ const X=icmLoad(id);
            for(let h=0;h<X.n;h++) for(const S of icmSpots(X,h,['rfi','open','3bet']).slice(0,6)){ o.spots++;
              const nd=icmNode(X,S,h,icmChTisch(X,S)), d=document.createElement('div');
              d.innerHTML=icmSolHTML(nd,-1,'x')+icmOppHTML(X,S,h===S.o?S.k:S.o);
              /* Punkt genau dort, wo die zwei besten Züge der Lösung höchstens 0,05 bb auseinanderliegen */
              const da=new Set([...d.querySelectorAll('.icmsol .cell.knapp')].map(c=>+c.dataset.i)), kern=nd.opts.filter(z=>!z.zus);
              for(let i=0;i<169;i++){ const e=nd.ev(i), v=kern.map(z=>e[z.qi]).sort((a,b)=>b-a), soll=v.length>1&&v[0]-v[1]<=0.05&&!(nd.weg&&!(nd.weg[i]>0.001)); if(soll!==da.has(i)) o.falsch.push([id,S.key,clsName(i)]); }
              o.punkte+=da.size; if((da.size>0)!==!!d.querySelector('.knapptxt')) o.falsch.push([id,S.key,'Text']);
              const st=icmOppStatt(X,S); if(st&&S.t!=='rfi'){ const R=icmVillRange(X,S); if(st.w.some((w,i)=>w+R[i]>1.12)) o.summe.push([id,S.key]); if(d.querySelector('.oppstatt')) o.statt++; }
              if(S.t==='open'&&S.x.nb){ let z=1; for(let m=S.k+1;m<X.n;m++) z*=1-Math.min(ICM_WAKE,Math.max(1e-6,S.a.jam?icmFreq169(X.str['B'+S.o+S.a.a+m][1]):1)); if(S.x.wake>1-z+1e-4) o.wach.push([id,S.key,S.x.wake,1-z]); } } }
          return o;}""")
        print({k: (v[:4], len(v)) if isinstance(v, list) else v for k, v in r.items()})
        ok = r['spots'] > 200 and r['punkte'] > 100 and r['statt'] > 20 and not r['falsch'] and not r['summe'] and not r['wach']
        print('ALLES OK' if ok and not errs else 'FEHLGESCHLAGEN', errs[:3])
        await b.close()

asyncio.run(main())
