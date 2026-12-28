"""Version 155: größere Raises und All-in gegen eine Bet; Bibliotheks-Spots von früher, Turnier-Flops unverändert."""
import asyncio
import cc
from playwright.async_api import async_playwright

SPIEL = """async(o)=>{   // eine Drill-Hand ab dem Flop nachstellen: gegen eine Bet stehen, Anfrage und Knöpfe zurückgeben
  const alt=SET.L.d.full; SET.L.d.full=false; let r=null;
  for(let s=1;s<400&&!r;s++){const meta={};
    const x=await drillPost(null,o.st,100,{seed:s,dry:true,meta,altMenue:o.alt,filters:{sel:{hi:'any',suit:'any',struct:'any'},pf:-1,pots:['srp']},probe:true});
    if(meta.sq&&meta.sq.bet[1]>0&&meta.sq.street===o.st) r={seed:s,opts:meta.sq.opts.map(z=>[z.a,z.to||0,!!z.extra]),stack:meta.sq.stack};}
  SET.L.d.full=alt; return r;}"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1280, 'height': 900})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.SERVER + '/#drill')
        await pg.wait_for_timeout(1500)
        m = await pg.evaluate("""()=>{const f=(...a)=>raiseMenu(...a).map(x=>x.to); return {
          bild:f(4,126.5,13.5,0,0), klein:f(1,97,7.5,0,1), kurz:f(4,20,13.5,0,1), re:f(12.5,165,45,2,0), re2:f(16,100,40,2,1), kurz2:f(16,35,40,3,1), deckt:f(4,3,13.5,0,1), alt:raiseSteps(4,126.5,13.5,0)};}""")
        print(m)
        assert m['bild'] == [10, 16, 27.5, 126.5], m['bild']
        assert m['klein'] == [2.5, 4, 8.5, 14, 97], m['klein']
        assert m['kurz'] == [10, 16, 20], m['kurz']
        assert m['re'] == [31.5, 57.5, 165] and m['re2'] == [40, 100] and m['kurz2'] == [35] and m['deckt'] == [] and m['alt'] == [10, 16]
        # Die Zusatz-Größen allein machen keinen Spot lehrreich, ein Fehler unter den alten Optionen schon
        w = await pg.evaluate("""()=>{const o=['fold','call','raise','raise','raise','raise'].map((a,i)=>({a,extra:i>3}));
          const f=ev=>spotLangweilig({ev,freq:[0,1,0,0,0,0],expl:0.5},o,1,10,false,true); return [f([4.9,5,5,4.9,-9,-90]),f([-9,5,-9,4.9,-9,-90])];}""")
        print('Langweilig', w)
        assert w[0] and not w[1], w
        # Turnier-Flops: alte Auswahl, sonst passen die 1000 vorausgerechneten nicht mehr
        icm = await pg.evaluate("""async()=>{for(let i=0;i<60;i++){const P=await icmFlopPlan([]); if(!P||P.m.nd!=='bet') continue; const meta={};
          await icmDrillPost(null,0,P.D,P.seed,true,{alle:true,probe:true,meta}); const q=meta.sq;
          if(q.stack[0]>15) return {o:q.opts.slice(2).map(x=>x.to), e:q.opts.some(x=>x.extra), s:raiseSteps(q.bet[1],q.bet[0]+q.stack[0],q.pot+q.bet[1]-q.bet[0],q.raises)};} return null;}""")
        print('Turnier-Flop', icm)
        assert icm and not icm['e'] and icm['o'] == icm['s']
        for st in (0, 1, 2):
            r = {}
            for alt in (False, True):
                r[alt] = await pg.evaluate(SPIEL, {'st': st, 'alt': alt})
            print(['Flop', 'Turn', 'River'][st], r)
            assert r[False]['seed'] == r[True]['seed']
            assert not any(x[2] for x in r[True]['opts']) and len(r[False]['opts']) >= len(r[True]['opts'])
            assert any(abs(x[1] - r[False]['stack'][0]) < 1e-6 for x in r[False]['opts']), 'All-in fehlt'
        # Bibliotheks-Spot von früher live: Auswahl nach alter Lösung, Knöpfe und Bewertung mit allen Größen
        await pg.evaluate("""()=>{SET.L.d.full=false; window.__o=[]; const f=window.fetch; window.fetch=function(u,o){
          if(String(u).includes('/api/solve')&&o&&o.body) window.__o.push(JSON.parse(o.body).opts.length); return f.apply(this,arguments);};}""")
        txt = []
        for seed in range(1, 40):
            await pg.evaluate("""s=>{window.__o=[]; Dv.acts.innerHTML=''; drillPost(++drillId,2,100,{seed:s,altMenue:true,filters:{sel:{hi:'any',suit:'any',struct:'any'},pf:-1,pots:['srp']}}); return 1;}""", seed)
            for _ in range(240):
                txt = await pg.evaluate("()=>[...document.querySelectorAll('#d-acts button')].map(x=>x.innerText.replace(/\\s+/g,' '))")
                if len(txt) > 1:
                    break
                await pg.wait_for_timeout(100)
            if txt and txt[0] == 'Fold':
                break
        print('Knöpfe', txt)
        assert txt[0] == 'Fold' and len(txt) >= 6 and txt[-1].startswith('All-in'), txt
        n = await pg.evaluate("()=>window.__o.slice(-2)")
        assert n[1] == len(txt) > n[0], n
        await pg.screenshot(path=cc.out('raise-groessen.png'))
        await pg.click('#d-acts button:last-child')
        for _ in range(120):
            fb = await pg.inner_text('#d-fb')
            if fb and 'rechnet' not in fb:
                break
            await pg.wait_for_timeout(250)
        print(fb[:300].replace('\n', ' | '), '| Anfragen', (await pg.evaluate("()=>window.__o"))[:4])
        assert 'EV gegenüber' in fb and not errs, errs
        await b.close()


asyncio.run(main())
