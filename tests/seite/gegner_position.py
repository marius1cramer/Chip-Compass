"""Drill Chip-EV: „Position des Gegners“ wählen. Jede gezogene Paarung passt, unmögliche sind gesperrt, Auswahl bleibt gespeichert."""
import cc
import asyncio
from playwright.async_api import async_playwright


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1280, 'height': 1000})
        errs, bad = [], []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE + '#drill')
        await pg.wait_for_timeout(500)
        await pg.evaluate("()=>{SET.solver=false; window.__fast=1; Object.assign(SET.L.d,{real:false,full:false,rand:false,stack:100,auto:false}); if(SET.icm) SET.icm.on=false; saveSet(); applySet();}")

        # Bedienung: wählen, sperren, merken
        await pg.click('[data-ovl=d-set]')
        await pg.select_option('#d-vpos', label='BB')
        await pg.select_option('#d-pos', label='BTN')
        r = await pg.evaluate("[SET.dsel.vpos,SET.dsel.pos,$('#d-sel-sum').textContent,[...$('#d-vpos').options].filter(o=>o.disabled).map(o=>o.text),[...$('#d-pos').options].filter(o=>o.disabled).map(o=>o.text)]")
        print(r)
        if 'gegen BB' not in r[2] or r[3] != ['BTN'] or r[4] != ['BB']:
            bad.append(('Auswahl', r))
        await pg.locator('#d-vpos').scroll_into_view_if_needed()
        await pg.screenshot(path=cc.out('gegner_position.png'))
        await pg.reload()
        await pg.wait_for_timeout(500)
        if await pg.evaluate("$('#d-vpos').selectedOptions[0].text") != 'BB':
            bad.append('nicht gemerkt')
        # nur Open-Raise: gegen den BB nur im Small Blind; BTN gegen BB fällt auf „Alle“ zurück
        r = await pg.evaluate("""()=>{document.querySelectorAll('#d-types .chip').forEach(b=>b.setAttribute('aria-pressed',b.dataset.t==='rfi')); newDrill();
          const a=$('#d-vpos').value; $('#d-pos').value=N-2; newDrill(); return [a,[...$('#d-vpos').options].filter(o=>!o.disabled).map(o=>o.text)];}""")
        if r != ['-1', ['Alle', 'BB']]:
            bad.append(('nur Open', r))

        # Preflop: alle Paare und Spot-Arten, bei 6 und 9 Spielern
        for n in (6, 9):
            r = await pg.evaluate("""async n=>{SET.n=n; SET.dsel={streets:['pre'],types:['rfi','open','3bet','4bet'],pot:['srp'],tex:{},pos:'-1',vpos:'-1'}; saveSet(); applySet();
              const o={ok:0,falsch:[]}, alt=preSpot; let S=null; preSpot=(...a)=>S=alt(...a);
              for(const rand of [false,true]) for(let h=-1;h<N;h++) for(let v=0;v<N;v++) for(const t of ['rfi','open','3bet','4bet']){
                if(h===v) continue; SET.L.d.rand=rand; $('#d-pos').value=h; $('#d-vpos').value=v;
                document.querySelectorAll('#d-types .chip').forEach(b=>b.setAttribute('aria-pressed',b.dataset.t===t));
                const geht=drillFits(h,v); S=null; newDrill(); await 0;
                if(!geht){ if($('#d-vpos').value!=='-1') o.falsch.push([h,v,t,'nicht gesperrt']); continue; }
                const g=S&&(S.t==='rfi'?(S.h===N-2?N-1:-1):S.v);
                if(!S||g!==v||(h>=0&&S.h!==h)||S.t!==t) o.falsch.push([h,v,t,S&&[S.h,S.v,S.t]]); else o.ok++; }
              preSpot=alt; SET.L.d.rand=false; return o;}""", n)
            print(n, 'Preflop', r['ok'], r['falsch'][:5])
            if r['falsch'] or r['ok'] < 60:
                bad.append(('Preflop', n, r['falsch'][:5]))
            # Flop: Pots zu zweit und zu dritt
            r = await pg.evaluate("""()=>{const o={ok:0,falsch:[],leer:[]}, sel={hi:'any',suit:'any',struct:'any'};
              for(const e of [20,40,100,200]) for(const pt of ['srp','3b','4b','mw']) for(let h=-1;h<N;h++) for(let v=0;v<N;v++){ if(h===v||(pt!=='srp'&&e<40)) continue;
                const z=pt==='mw'?spot3(e,h,sel,v):potSpot(pt,pt==='srp'?srpStack(e,h,v):e,h,v);
                if(h<0&&pt==='srp'&&e<40) continue; /* zufällige eigene Position: drillPost zieht bei leerer Range neu */
                if(!z||(pt!=='mw'&&(!z.hR.some(x=>x>0)||!z.vR.some(x=>x>0)))){o.leer.push([e,pt,POS[h]||'alle',POS[v]].join(' ')); continue;}
                if((h>=0&&z.h!==h)||(pt==='mw'?!z.trio.includes(v)||z.h===v:z.v!==v||z.h===v)) o.falsch.push([e,pt,h,v]); else o.ok++; }
              return o;}""")
            print(n, 'Flop', r['ok'], r['falsch'][:5], 'leer', len(r['leer']), r['leer'][:60])
            if r['falsch'] or r['leer']:
                bad.append(('Flop', n, r))

        # „Preflop realistisch“: nur Hände gegen den gewählten Gegner
        r = await pg.evaluate("""async()=>{const o={n:0,falsch:[]}; SET.dsel={streets:['pre'],types:['open'],pot:['srp'],tex:{},pos:'-1',vpos:'-1'}; SET.L.d.real=true; saveSet(); applySet();
          for(const [h,v] of [[-1,6],[8,6],[6,8],[-1,8],[7,8],[8,7],[3,0]]) for(let i=0;i<9;i++){ $('#d-pos').value=h; $('#d-vpos').value=v; LOG.length=0; newDrill();
            for(let k=0;k<60;k++){ await new Promise(r=>setTimeout(r,8)); const bs=[...document.querySelectorAll('#d-acts button')]; if(bs.some(b=>/Nächster/.test(b.textContent))) break;
              const x=bs.find(b=>/^(Raise|3-Bet|4-Bet)/.test(b.textContent.trim()))||bs[bs.length-1]; if(x) x.click(); }
            for(const l of LOG) if(l.s==='p'){ o.n++; const pos=l.p; if((h>=0&&pos!==POS[h])||(l.v&&l.v!==POS[v])||pos===POS[v]) o.falsch.push([h,v,l]); } }
          SET.L.d.real=false; return o;}""")
        print('realistisch', r['n'], r['falsch'][:3])
        if r['falsch'] or r['n'] < 55:
            bad.append(('realistisch', r['n'], r['falsch'][:3]))

        # ganzer Ablauf ab dem Flop im Browser, danach zählt der Gegner im Tisch
        await pg.evaluate("()=>{SET.dsel={streets:['pre','0'],types:['rfi'],pot:['srp','3b'],tex:{},pos:'6',vpos:'3'}; saveSet(); applySet();}")
        for _ in range(8):
            await pg.wait_for_selector('#d-acts button:not(.next)')
            r = await pg.evaluate("[drillMeta.post,drillMeta.pos===POS[6],$('#d-table').innerText.includes(POS[3])]")
            if r != [True, True, True]:
                bad.append(('Flop-Ablauf', r))
            await pg.evaluate("void newDrill()")
            await pg.wait_for_timeout(50)
        print('Seitenfehler', errs)
        print('FEHLGESCHLAGEN' if bad or errs else 'ok', bad)
        await b.close()
asyncio.run(main())
