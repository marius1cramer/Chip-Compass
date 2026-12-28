# Version 154: Größe des Open-Raise und SB-Limp im Tab „Charts“
import cc
import asyncio
from playwright.async_api import async_playwright


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        pg = await b.new_page(viewport={'width': 1500, 'height': 900})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE + '#charts')
        await pg.wait_for_timeout(500)
        r = await pg.evaluate("""()=>{const o={falsch:[],breit:{},gegen:{}};
          const ok=(sp,wo)=>{ for(let i=0;i<169;i++){ const s=sp.r[i]+sp.c[i]+(sp.a?sp.a[i]:0); if(!(s>=-1e-6&&s<1.051)) { o.falsch.push([wo,clsName(i),s]); break; } } };
          const br=x=>icmFreq169(x);
          for(const n of [6,7,8,9]) for(const st of STACKS.filter(x=>x>=40||(n===6&&(x===30||x===20||x===15)))){ setPlayers(n); setStack(st);
            const alt=openWahl().map(g=>mitOpen(g,()=>{ const f=[];
              for(let q=0;q<N-1;q++){ const m=rfiMix(q)||baseRfi(q); ok(m,[n,st,g,'rfi',q]); f.push(br(baseRfi(q).r));
                for(const k of st>=40?[...Array(N).keys()].slice(q+1):[N-1]){ ok(baseOpen(k,q),[n,st,g,q,k]); ok(base3(q,k),[n,st,g,'3bet',q,k]); } }
              if(openSize(0)!==g||openSize(N-2)!==g+0.5) o.falsch.push(['Größe',st,g]);
              if(st===100||st===40) ok(coldSpot(N-1,0,N-2),[n,st,g,'kalt']);
              return {f,bb:br(baseOpen(N-1,N-3).c)+br(baseOpen(N-1,N-3).r)}; }));
            /* größerer Raise: nie breiter eröffnet, BB verteidigt nie mehr */
            for(let j=1;j<alt.length;j++){ alt[j].f.forEach((v,q)=>{ if(v>alt[j-1].f[q]+0.006) o.falsch.push(['Breite',n,st,openWahl()[j],q,alt[j-1].f[q],v]); });
              if(alt[j].bb>alt[j-1].bb+0.01) o.falsch.push(['BB',n,st,openWahl()[j],alt[j-1].bb,alt[j].bb]); }
            if(n===6&&(st===100||st===40||st===20)){ o.breit[st]=alt.map(a=>a.f.map(v=>Math.round(v*100)).join('/')); o.gegen[st]=alt.map(a=>Math.round(a.bb*100)); } }
          /* außerhalb der Charts gilt der Standard */
          setPlayers(6); setStack(100); mitOpen(4,()=>0); if(OPENZ||openSize(0)!==2.5||rfi(3)!==preGet().f[3]) o.falsch.push('Standard');
          o.limp=Object.fromEntries(Object.entries(SB_LIMP).map(([s,D])=>[s,Object.entries(D).map(([k,[a,,...f]])=>{ const F=f.map(preDec);
            for(let i=0;i<169;i++) if(Math.abs(F.reduce((x,y)=>x+y[i],0)-1)>0.001) { o.falsch.push(['Limp',s,k,clsName(i)]); break; }
            return k+' '+[...a].map((z,j)=>z+Math.round(100*br(F[j]))).join(' '); })]));
          o.fehlt=STACKS.filter(s=>s>=15&&!SB_LIMP[s]); setStack(SET.stack); return o;}""")
        for k, v in r.items():
            print(k, (v[:5], len(v)) if isinstance(v, list) else v)
        # Bedienung
        klick = lambda s: pg.click('#v-charts ' + s)
        await klick('[data-s="100"]')
        await klick('[data-op="3"]')
        t = [await pg.inner_text('#c-desc')]
        await klick('[data-v=open]')
        t.append(await pg.inner_text('#c-desc'))
        await pg.reload()
        await pg.wait_for_timeout(500)
        an = await pg.get_attribute('#v-charts [data-op="3"]', 'aria-pressed')
        await klick('[data-v=limp]')
        t.append(await pg.inner_text('#c-desc') + await pg.inner_text('#c-key'))
        weg = await pg.is_hidden('#c-op')
        await klick('[data-v=sb]')
        await klick('[data-v=CR]')
        await pg.click('#c-grid .cell[data-i="0"]')
        t.append(await pg.inner_text('#c-desc') + await pg.inner_text('#c-detail'))
        await klick('[data-s="10"]')   # Push/Fold: keine Größe, kein Limp
        t.append(await pg.inner_text('#c-desc'))
        kurz = await pg.is_hidden('#c-op') and not await pg.query_selector('#v-charts [data-v=limp]')
        print(*t, sep='\n')
        texte = 'auf 3 bb' in t[0] and 'raist auf 3' in t[1] and 'limpt' in t[2] and 'Check' in t[2] and 'raist auf 3,5 bb' in t[3] and 'AA:' in t[3]
        ok = not r['falsch'] and not r['fehlt'] and an == 'true' and weg and kurz and texte
        print('ALLES OK' if ok and not errs else 'FEHLGESCHLAGEN', an, weg, kurz, texte, errs[:3])
        await b.close()

asyncio.run(main())
