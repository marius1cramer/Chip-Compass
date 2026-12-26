# Version 143: ICM-Preflop mit gemessenen Potanteilen – keine Ausreißer mehr wie 55 unter 44, Werte bleiben im Rahmen, „Warum?“ nennt sinnvolle Anteile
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
        r = await pg.evaluate("""()=>{const o={situationen:0,knoten:0,paare:[],nan:[],anteil:[],tisch:[],haende:0,verschenkt:0};
          for(const id in ICMD.sc){ const X=icmLoad(id); o.situationen++;
            for(const k in X.val){ const v=X.val[k].u; if(v.some(u=>u.some(z=>!Number.isFinite(z)))) o.nan.push(id+' '+k); 
              /* die Lösung spielt keine Hand mit klar schlechterem EV (99 foldete, obwohl Call +0,27 bb war) */
              if(/^(A|B\\d+[RL])/.test(k)){ const d=X.val[k].den, S=X.str[k], b=icmBB(X.tr,+k.match(/(\\d+)$/)[1]); for(let i=0;i<169;i++){ const m=Math.max(...v.map(u=>u[i])), e=v.reduce((z,u,j)=>z+u[i]*S[j][i],0); o.haende++; if((m-e)/(d?d[i]:1)/b>0.05) o.verschenkt++; } }
              if(k[0]!=='A') continue; o.knoten++;
              /* EV des besten Zugs gegenüber Fold: höheres Paar nie schlechter als das nächsttiefere */
              const q=+k.slice(1), bb=icmBB(X.tr,q), ev=i=>(Math.max(...v.map(u=>u[i]))-v[0][i])/bb;
              for(let a=0;a<12;a++){ const d=ev((a+1)*14)-ev(a*14); if(d>0.02) o.paare.push([id,k,clsName(a*14),+d.toFixed(3)]); } }
            /* Anteile beider Spieler in Chips ergeben mit gleichen Ranges ungefähr den ganzen Pot */
            const x=X.tr.opens[0].acts.find(a=>a.a!=='J'); if(x) for(const c of x.k) if(c){ for(const f of [c.C.fo,c.C.fk]) if(!(f[1]>0.14&&f[1]<1.6)) o.anteil.push([id,f]); }
            /* Tische gleichmäßig besetzt: 10 übrig = 5 und 5 */
            const L=X.d.left; if(X.n>Math.ceil(L/Math.ceil(L/9))||X.n+X.d.field.length!==L) o.tisch.push([id,L,X.n]); }
          return o;}""")
        print({k: (v[:5], len(v)) if isinstance(v, list) else v for k, v in r.items()})
        bad = r['verschenkt'] > 0.015 * r['haende'] or r['nan'] or r['paare'] or r['anteil'] or r['tisch'] or r['situationen'] != 258
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN', errs[:3])
        await b.close()

asyncio.run(main())
