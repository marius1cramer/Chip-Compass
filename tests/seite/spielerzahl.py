# Version 131: Statistik nach Spielern am Tisch filtern; neue Züge speichern die Spielerzahl, alte werden zugeordnet
import cc
import asyncio,os
from playwright.async_api import async_playwright
URL=cc.PAGE
CLICK="""()=>{for(const a of ['p','d','f']){const bs=[...document.querySelectorAll('#'+a+'-acts button:not([disabled])')]; if(!bs.length) continue; const i=bs.findIndex(b=>/^(Call|Raise|Check)/.test(b.textContent)); bs[Math.random()<0.7&&i>=0?i:Math.floor(Math.random()*bs.length)].click();}}"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]; bad=[]; pg=await b.new_page(viewport={'width':1440,'height':900}); pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(URL+'#spielen'); await pg.wait_for_timeout(500)
        # 1. alte Einträge: Zuordnung über Zeit und Quelle
        z=await pg.evaluate("""()=>{const t=1e12,L=[{s:'p',m:'s',n:9,ts:t},{s:0,m:'s',ts:t+5e3},{s:1,m:'s',ts:t+6e3},{s:'h',m:'s',n:9,ts:t+7e3},{s:0,m:'d',ts:t+8e3},{s:0,m:'s',ts:t+9e6},{s:'p',m:'s',n:6,ts:t+9e6+1e3},{s:0,m:'s',ts:t+5e7}];
          logFillN(L); return L.map(r=>r.n||0);}""")
        if z!=[9,9,9,9,0,6,6,0]: bad.append(('Zuordnung',z))
        # 2. echte Hände: Cash 9 und 6, Turnier 4 und 2
        async def spiel(js,ms):
            await pg.evaluate(js+'; void 0'); 
            for _ in range(ms//40): await pg.evaluate(CLICK); await pg.wait_for_timeout(40)
        await pg.evaluate("window.__fast=true; SET.solver=false; SET.L.s.close=false; LOG.length=0; ICMS().on=false; ICMS().onP=false; 0")
        await pg.set_viewport_size({'width':900,'height':900})   # Cash Game im Tab „Spielen“ gibt es seit Version 133 nur noch schmal
        for n in (9,6): await spiel(f"SET.n={n}; setPlayers({n}); saveSet(); syncSetUI(); newDrill(); void playHand()",5000)
        await pg.set_viewport_size({'width':1440,'height':900})
        for g in ('4','2'): await spiel(f"ICMS().on=true; ICMS().onP=true; ICMS().ph=['ft']; ICMS().fn=['{g}']; saveSet(); syncSetUI(); newDrill(); void playHand()",5000)
        c=await pg.evaluate("(()=>{const c={}; for(const r of LOG){const k=(typeof r.s==='number'?'post':r.s)+' '+r.m+' '+r.n; c[k]=(c[k]||0)+1;} return c;})()"); print(c)
        for k in ('post s 9','post s 6','p s 9','p s 6','h s 9','h s 6','post t 2'):
            if not c.get(k): bad.append(('fehlt',k))
        if any(k.endswith('undefined') for k in c): bad.append('Eintrag ohne Spielerzahl')
        # 3. Filter in der Oberfläche: Summe der Gruppen = Alle, jeder Tab zeichnet
        await pg.evaluate("location.hash='#statistik'; 0"); await pg.wait_for_timeout(400)
        want=await pg.evaluate("(()=>{const o={all:0,9:0,8:0,5:0,2:0}; for(const r of LOG) if(r.s!=='h'){o.all++; o[r.n>=9?9:r.n>=6?8:r.n>=3?5:2]++;} return o;})()")
        for v in ('all','9','8','5','2'):
            await pg.click('#s-tab [data-v=ov]'); await pg.click(f'#s-sz [data-v="{v}"]')
            got=await pg.evaluate("(()=>{const k=[...document.querySelectorAll('#s-body .kpi')].find(x=>x.querySelector('span').textContent==='Entscheidungen'); return k?+k.querySelector('b').textContent.replace(/\\D/g,'')||0:0;})()")
            print(v,got,want[v])
            if got!=want[v]: bad.append(('Anzahl',v,got,want[v]))
            if v=='8': await pg.screenshot(path=cc.out('sz_ov.png'))
            for t in ('pre','post','hud'):
                await pg.click(f'#s-tab [data-v={t}]')
                if t=='hud':
                    for h in ('r','s','d'):
                        await pg.click(f'#s-hsrc [data-v={h}]')
                        if h=='s' and v in('9','8'):
                            q=await pg.evaluate("[...document.querySelectorAll('#s-body .hudt tbody tr:first-child td')].reduce((a,x)=>a+(+x.textContent),0)"); w=await pg.evaluate("n=>LOG.filter(r=>r.m==='s'&&r.s!=='h'&&r.n===n).length",9 if v=='9' else 6)
                            if q!=w: bad.append(('Je Street',v,q,w))
                            if v=='8': await pg.screenshot(path=cc.out('sz_hud.png'))
        # 4. Review: echte Spielerzahl
        await pg.set_viewport_size({'width':390,'height':844}); await pg.click('#s-tab [data-v=ov]'); await pg.screenshot(path=cc.out('sz_phone.png'))
        if await pg.evaluate("document.documentElement.scrollWidth>innerWidth"): bad.append('Handy zu breit')
        print('ALLES OK' if not bad and not errs else ('FEHLER',bad,errs)); await b.close()
asyncio.run(main())
