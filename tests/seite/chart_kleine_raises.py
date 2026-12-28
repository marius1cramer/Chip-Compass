"""Version 165: Charts enthalten jede angebotene Raise-Größe (kleine 3-Bet bei 15 bis 39 bb, 5-Bet, All-in beim Eröffnen mit 15 bis 24 bb),
und was das Chart spielt, ist nach EV auch die beste Aktion."""
import asyncio

import cc
from playwright.async_api import async_playwright

PRUEF = """([n,stacks])=>{setPlayers(n); const bad=[]; let k=0, klein=0, mx=0;
  for(const S of stacks) for(const t of ['open','4bet','rfi']) for(let h=t==='rfi'?0:1;h<(t==='rfi'?N-1:N);h++) for(const v of t==='rfi'?[-1]:[...Array(h).keys()]){
    const s=preSpot(t,h,POS.map(()=>S),v); if(!s) continue;
    const t0=performance.now(), {opts,rlShow}=preSpotOptions(s), sp=s.sp, kl=opts.find(o=>o.a==='raise3'||o.a==='raise5'); mx=Math.max(mx,performance.now()-t0); k++;
    if(t!=='rfi'&&!!kl!==!!sp.k) bad.push([S,t,h,v,'Knopf und Chart verschieden']);
    if(kl&&kl.a!==sp.kl) bad.push([S,t,h,v,'Name']);
    for(let i=0;i<169;i++){
      if(sp.k){klein+=sp.k[i]; if(sp.k[i]>sp.r[i]+1e-6||sp.r[i]+sp.c[i]>1.051||sp.k[i]<0) bad.push([S,t,h,v,clsName(i),'Summe']);}
      const x=preSpotExt(s,i);
      for(const o of opts){const r=gradeMine(sp,i,o.a,x), fr=r.fr;
        if(Math.abs(fr.raise+fr.call+fr.fold-1)>.051||(fr.k!=null&&fr.k>fr.raise+1e-6)) bad.push([S,t,h,v,clsName(i),o.a,'Anteile',fr]);
        if(!(r.loss>=0)||/NaN|undefined/.test(evLine(r,rlShow)+mixHTML(fr,rlShow,sp.kl)+extraNote(o.a,r.q,x))) bad.push([S,t,h,v,clsName(i),o.a,'Anzeige']);
        /* bei 15 bis 39 bb gegen einen Raise: keine Aktion darf nach EV klar besser sein als die Lösung */
        if(t==='open'&&S<40&&o.a==='fold'){const e=r.evv, spielt=['call','raise','raise3','fold'].filter(a=>(a==='raise'?sp.r[i]-(sp.k?sp.k[i]:0):a==='raise3'?(sp.k?sp.k[i]:0):fr[a])>=.05);
          const b=Math.max(...Object.values(e)), l=b-Math.min(...spielt.map(a=>e[a])); if(l>.12) bad.push([S,t,h,v,clsName(i),'EV',l.toFixed(2),e,spielt]);}
      }}}
  return {n,k,klein:Math.round(klein),mx:Math.round(mx),bad:bad.slice(0,6),zahl:bad.length};}"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs, bad = [], []

        async def seite(hash_=''):
            pg = await b.new_page(viewport={'width': 1600, 'height': 900})
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(cc.PAGE + hash_)
            await pg.wait_for_timeout(500)
            await pg.evaluate('window.__fast=true; SET.solver=false; SET.skipEq=0; SET.icm.on=false; saveSet();')
            return pg
        lauf = [(6, [15, 22]), (6, [30, 39]), (9, [30]), (6, [100, 200])]
        seiten = [await seite() for _ in lauf]
        for r in await asyncio.gather(*(s.evaluate(PRUEF, list(a)) for s, a in zip(seiten, lauf))):
            print(r)
            if r['bad'] or not r['klein']:
                bad.append(r)
        # der gemeldete Spot: QQ am BB gegen LJ, 30 bb, Legende und Felder in denselben Farben
        pg = seiten[0]
        r = await pg.evaluate("""()=>{setPlayers(9); const h=8,v=POS.indexOf('LJ'),stk=POS.map((_,p)=>p===h?90:30), s=preSpot('open',h,stk,v), {rlShow}=preSpotOptions(s), g=gradeMine(s.sp,28,'raise3',preSpotExt(s,28));
          return {q:g.q,loss:g.loss,fr:g.fr,ev:g.evv,key:chartKeySp(s.sp,rlShow,null),qq:chartHTML(s.sp,28,'All-in').split('<div').find(x=>x.includes('>QQ<'))};}""")
        print(r)
        if r['q'] > 1 or '3-Bet' not in r['key'] or 'LJ All-in' not in r['key'] or not r['fr']['k'] > 0:
            bad.append(r)
        # Charts-Reiter: 3-Bet steht in der Legende
        await pg.goto(cc.PAGE + '#charts')
        await pg.evaluate("setStack(30); C.type='open'; C.hero=N-1; C.vill=N-3; renderCharts()")
        t = await pg.inner_text('#v-charts')
        await pg.screenshot(path=cc.out('chart_kleine_raises.png'))
        if '3-Bet' not in t or 'All-in' not in t or 'NaN' in t:
            bad.append(('Charts', t[:400]))
        # ganze Hände mit kleiner 3-Bet bei 30 bb
        pg = seiten[1]
        await pg.goto(cc.PAGE + '#drill')
        await pg.evaluate("SET.L.d.rand=false; SET.L.d.stack=30; SET.L.d.full=true; document.querySelectorAll('#d-types [data-t]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.t==='open')); saveSet(); void newDrill()")
        gew = 0
        for _ in range(120):
            await pg.wait_for_selector('#d-acts button', timeout=20000)
            x = await pg.evaluate("""()=>{const bs=[...document.querySelectorAll('#d-acts button')], nx=bs.find(b=>b.classList.contains('next')); if(nx){nx.click(); return 0;}
              const d=bs.find(b=>/^3-Bet/.test(b.textContent.trim())); (d||bs[Math.floor(Math.random()*bs.length)]).click(); return d?1:0;}""")
            gew += x
            await pg.wait_for_timeout(5)
        print('3-Bets gespielt', gew)
        if gew < 5:
            bad.append(('3-Bet', gew))
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN', bad[:4], errs[:3])
        await b.close()
asyncio.run(main())
