"""Spot-Bibliothek mit gewähltem Gegner: die Oberfläche errät den Gegner aus dem Startwert, gespielt wird nur der richtige."""
import cc
import asyncio, sqlite3
from playwright.async_api import async_playwright


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1280, 'height': 900})
        errs, bad = [], []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.SERVER + '/#drill')
        await pg.wait_for_timeout(1000)
        await pg.evaluate("()=>{PREF.busy=true; SET.solver=true; Object.assign(SET.L.d,{real:false,full:false,rand:false,stack:100,auto:false}); if(SET.icm) SET.icm.on=false; SET.dsel={streets:['0','1'],types:['open'],pot:['srp','3b','4b'],tex:{},pos:'-1',vpos:'-1'}; saveSet(); applySet();}")
        # Zeilen wie von libFill: wahrer Gegner über potSpot, 150 Startwerte (Lösung nur als Platzhalter)
        rows = await pg.evaluate("""()=>{const o=[]; for(let i=0;i<150;i++){const seed=1000+i*37; Math.random=seededRandom(seed>>>0); const pt=['srp','3b','4b'][rnd(3)], z=potSpot(pt,100,-1); Math.random=RANDOM0; o.push([pt,z.h,seed,z.v]);} return {sett:libSett(),o};}""")
        c = sqlite3.connect(cc.DATA + '/poker_trainer.db')
        cols = [r[1:4] for r in c.execute('PRAGMA table_info(solve_cache)')]
        for i, (pt, h, seed, v) in enumerate(rows['o']):
            c.execute(f"INSERT INTO solve_cache({','.join(x[0] for x in cols)}) VALUES({','.join('?' * len(cols))})", [f'k{i}' if x[0] == 'key' else 0 for x in cols])
            c.execute("INSERT INTO spot_lib(sett,street,pt,pos,tex,seed,e0,gen,keyhash,ts) VALUES(?,0,?,?,0,?,100,'{\"sel\":{\"hi\":\"any\",\"suit\":\"any\",\"struct\":\"any\"},\"pf\":-1,\"pots\":[\"srp\",\"3b\",\"4b\"]}',?,0)", (rows['sett'], pt, h, seed, f'k{i}'))
        c.commit()
        wahr = {s: v for _, _, s, v in rows['o']}
        for vf in (8, 3, 6):
            soll = sum(v == vf for v in wahr.values())
            got = await pg.evaluate("async v=>{$('#d-vpos').value=v; dselSave(); const l=await libListe(v), e=await libPick(); return {n:l.l.length,seed:e.seed,match:e.match,total:e.total};}", vf)
            print(vf, soll, got)
            if got['n'] != soll or wahr[got['seed']] != vf or got['total'] < 150:
                bad.append((vf, soll, got))
        # Falsch geschätzter Gegner (Startwerte gegen Position 3, gewählt ist der BB): gezeigt wird trotzdem nur ein Spot gegen den BB
        falsch = [s for s, v in wahr.items() if v == 3][:4]
        r = await pg.evaluate("""async seeds=>{$('#d-vpos').value=8; document.querySelectorAll('#d-streets .chip').forEach(b=>b.setAttribute('aria-pressed',b.dataset.s==='2')); dselSave();
          const altP=libPick, altS=drillSteps, o=[]; let v=-1, q=[]; drillSteps=(h,g,...a)=>{v=g; return altS(h,g,...a);};
          libPick=async()=>q.length?{id:999999,street:2,e0:100,seed:q.pop(),gen:{sel:{hi:'any',suit:'any',struct:'any'},pf:-1,pots:['srp','3b','4b']}}:{};
          for(const s of seeds){ q=[s]; PREF.q=[]; void newDrill(); await new Promise(r=>setTimeout(r,50));
            for(let i=0;i<250&&!document.querySelector('#d-acts button');i++) await new Promise(r=>setTimeout(r,100)); o.push([v,q.length,document.querySelectorAll('#d-acts button').length>0]); }
          libPick=altP; drillSteps=altS; return o;}""", falsch)
        print('falsch geschätzt', r)
        if any(x[0] != 8 or not x[2] for x in r) or all(x[1] for x in r):   # x[1]: ein Spot kam aus der Vorausrechnung
            bad.append(r)
        print('Seitenfehler', errs)
        print('FEHLGESCHLAGEN' if bad or errs else 'ok', bad)
        await b.close()
asyncio.run(main())
