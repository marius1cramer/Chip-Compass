"""Version 149: Kein Limp als Knopf (außer Small Blind im Turnier), beim Eröffnen immer Raise und All-in, auch wo die Lösung sie nicht kennt.
Version 150: Raise auch gegen Raise, 3-Bet und 4-Bet, sobald er höchstens den halben Stack kostet.
Version 152: Gegen ein All-in im Turnier auch selbst All-in (und Raise), wenn dahinter noch jemand mit mehr Chips sitzt."""
import cc
import asyncio
from playwright.async_api import async_playwright

CASH = """(S)=>{const bad=[]; let n=0;
  for(let h=0;h<N-1;h++){const stk=POS.map(()=>S), sp=preSpot('rfi',h,stk), {opts}=preSpotOptions(sp), L=opts.map(o=>o.label), os=h===N-2?2.5:2;
    if(L.includes('Limp')) bad.push([S,h,'Limp']);
    if(!L.includes('All-in')) bad.push([S,h,'kein All-in',L]);
    if(S>=2*os && !L.includes('Raise')) bad.push([S,h,'kein Raise',L]);
    for(const i of [0,14,28,60,100,168]) for(const o of opts){const r=gradeMine(sp.sp,i,o.a,preSpotExt(sp,i)); n++;
      if(!(r.loss>=0)||!(r.q>=0)||/NaN|undefined/.test(evLine(r,sp.rl)+extraNote(o.a,r.q,preSpotExt(sp,i)))) bad.push([S,h,i,o.a,r.loss,r.q]);}}
  for(const t of ['open','3bet','4bet']) for(let h=t==='3bet'?0:1;h<(t==='3bet'?N-1:N);h++){ if(S<(t==='4bet'?40:15)) continue; const stk=POS.map(()=>S), sp=preSpot(t,h,stk); if(!sp) continue;
    const L=preSpotOptions(sp).opts.map(o=>o.label), z=t==='4bet'?klein5(sp.hb4,sp.vb,sp.eff):1, zu=t==='3bet'&&S<40;
    if(!zu&&z&&!L.some(l=>/-Bet/.test(l))) bad.push([S,t,h,'kein Raise',L]); if(!zu&&!L.includes('All-in')) bad.push([S,t,h,'kein All-in',L]);
    if(t==='4bet'&&S>=80&&!L.includes('5-Bet')) bad.push([S,h,'keine 5-Bet',L]);
    for(const i of [0,14,28,60,100,168]) for(const o of preSpotOptions(sp).opts){const x=preSpotExt(sp,i), r=gradeMine(sp.sp,i,o.a,x); n++;
      if(!(r.loss>=0)||!(r.q>=0)||/NaN|undefined/.test(evLine(r,sp.rl)+extraNote(o.a,r.q,x))) bad.push([S,t,h,i,o.a,r.loss,r.q]);}}
  return {n,bad:bad.slice(0,6)};}"""
ICM = """([von,schritt])=>{const bad=[], ids=Object.keys(ICMD.sc); let n=0,zus=0,mx=0,iso=0;
  for(let y=von;y<ids.length;y+=schritt){const X=icmLoad(ids[y]);
    for(let h=0;h<X.n;h++) for(const S of icmSpots(X,h,['rfi','open','3bet','4bet'])){
      const alt=X.str[S.key].length, t0=performance.now(), nd=icmNode(X,S,h,icmChTisch(X,S)); mx=Math.max(mx,performance.now()-t0);
      const L=nd.opts.map(o=>o.q), O=X.tr.opens[S.o], wo=ids[y]+' '+S.key; n++; if(X.str[S.key].length>alt) zus++;
      if(S.t==='rfi'){ if(!L.includes('J')) bad.push([wo,'kein All-in']); if(O.e1>=2*O.rs&&!L.includes('R')) bad.push([wo,'kein Raise']);
        if(L.includes('L')&&h!==X.n-2) bad.push([wo,'Limp']); }
      if(S.t==='open'&&!S.a.jam&&!L.includes('J')) bad.push([wo,'kein All-in gegen Raise']);
      if(S.t==='open'&&S.a.jam){const av=p=>X.d.st[p]-(p===X.n-1?1:0), hi=X.d.st.map((_,p)=>p>h?av(p):0), kann=Math.min(av(h),Math.max(...hi))>S.a.os+1e-9;
        if(kann!==L.includes('J')) bad.push([wo,'All-in gegen All-in',kann,L]); if(kann) iso++;}
      if(S.t==='open'&&!S.a.jam&&S.x.eff>=4*S.a.os&&S.x.eff>=8&&!L.includes('T')) bad.push([wo,'kein Raise gegen Raise']);
      if(S.t==='3bet'&&S.key[0]==='T'&&S.x.eff>=5*S.x.tb&&!L.includes('Q')) bad.push([wo,'keine 4-Bet']);
      if(X.str[S.key].length!==S.acts.length||X.val[S.key].u.length!==S.acts.length) bad.push([wo,'Länge']);
      for(const z of nd.opts){const r=nd.judge(14*(n%13),z); if(!(r.loss>=0)||/NaN|undefined|Infinity/.test(r.html)) bad.push([wo,z.q,r.loss,r.html.slice(0,400)]);
        if(z.zus&&nd.sol().sv[z.qi].some(v=>v>0)) bad.push([wo,'Häufigkeit']);}}}
  return {n,zus,iso,mx:Math.round(mx),bad:bad.slice(0,5)};}"""


async def spiele(pg, sel, wahl, runden, sonst=''):
    """Hände spielen, wahl = bevorzugter Knopf, sonst = Knopf, wenn es ihn nicht gibt; gibt gesehene Knöpfe zurück"""
    seen, gew = set(), 0
    for _ in range(runden):
        await pg.wait_for_selector(f'{sel} button', timeout=20000)
        r = await pg.evaluate("""([sel,w,s])=>{const bs=[...document.querySelectorAll(sel+' button')], l=bs.map(b=>(b.querySelector('span')||b).textContent.trim());
          const nx=bs.find(b=>b.classList.contains('next')); if(nx){nx.click(); return {l:[],g:0};}
          const i=l.findIndex(x=>x===w), k=l.indexOf(s), j=i>=0?i:k>=0?k:Math.floor(Math.random()*bs.length); bs[j].click(); return {l,g:i>=0?1:0,t:document.body.innerText.match(/NaN|undefined/)};}""", [sel, wahl, sonst])
        seen |= set(r['l'])
        gew += r['g']
        assert not r.get('t'), r
        await pg.wait_for_timeout(5)
    return seen, gew


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs, bad = [], []

        async def seite(hash_=''):
            pg = await b.new_page(viewport={'width': 1600, 'height': 900})
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(cc.PAGE + hash_)
            await pg.wait_for_timeout(500)
            await pg.evaluate('window.__fast=true; SET.solver=false; SET.skipEq=0; saveSet();')
            return pg
        pg = await seite()
        for S in (3, 5, 8, 12, 15, 25, 40, 100, 200):
            r = await pg.evaluate(CASH, S)
            if r['bad']:
                bad.append(r)
        teile = [await seite() for _ in range(3)]
        for r in await asyncio.gather(*(t.evaluate(ICM, [i, 9]) for i, t in enumerate(teile))):
            print('ICM', r)
            if r['bad'] or not r['zus'] or not r['iso']:
                bad.append(r)
        # Drill Cash mit 10 bb, ganze Hände: kleiner Raise wird gespielt, danach geht die Hand weiter
        await pg.goto(cc.PAGE + '#drill')
        await pg.evaluate("SET.icm.on=false; SET.L.d.rand=false; SET.L.d.stack=10; SET.L.d.full=true; saveSet(); void newDrill()")
        seen, g = await spiele(pg, '#d-acts', 'Raise', 150)
        print('Drill 10 bb', sorted(seen), g)
        if 'Limp' in seen or not g:
            bad.append(('Drill', seen, g))
        # tief, gegen eine 4-Bet: 5-Bet spielen
        await pg.evaluate("SET.L.d.stack=150; document.querySelectorAll('#d-types [data-t]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.t==='4bet')); saveSet(); void newDrill()")
        seen, g = await spiele(pg, '#d-acts', '5-Bet', 120)
        print('Drill 5-Bet', sorted(seen), g)
        if g < 5:
            bad.append(('5-Bet', seen, g))
        # Turnier: Raise und All-in wählen, Hände laufen zu Ende
        for w in ('All-in', 'Raise', '3-Bet', '4-Bet'):
            t = teile.pop() if teile else await seite()
            await t.goto(cc.PAGE + '#spielen')
            await t.evaluate('void playHand()')
            # eine 3-Bet gegen den eigenen Raise ist selten: immer raisen und so lange spielen, bis eine kam
            seen, g = await spiele(t, '#p-acts', w, 150, 'Raise' if w == '4-Bet' else '')
            for _ in range(12):
                if g or w != '4-Bet':
                    break
                s2, g = await spiele(t, '#p-acts', w, 150, 'Raise')
                seen |= s2
            print('ICM', w, sorted(seen), g)
            if not g:
                bad.append(('ICM', w, seen))
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN', bad[:5], errs[:3])
        await b.close()
asyncio.run(main())
