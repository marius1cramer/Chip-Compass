# Version 141: Tab „ICM“ mit Chart und Range, Einstellungen im Kopf, Drill nach Positionen (z. B. BTN gegen BB)
import cc
import asyncio
from playwright.async_api import async_playwright

LAGE = """a=>{const c=document.querySelector('#'+a+'-chart'); return {sol:!!c.querySelector('.icmsol'),hl:c.querySelectorAll('.icmsol .hl').length,opp:!!c.querySelector('.opprng'),
  txt:c.innerText.slice(0,400),n:document.querySelectorAll('#'+a+'-acts button').length,nx:!!document.querySelector('#'+a+'-acts button.next'),
  sit:document.querySelector('#'+a+'-sit').innerText,board:document.querySelectorAll('#'+a+'-table .board .card:not(.ph)').length}}"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs, bad = [], []
        pg = await b.new_page(viewport={'width': 1600, 'height': 900})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE + '#spielen')
        await pg.wait_for_selector('#p-table .icmh')
        await pg.evaluate("window.__fast=true; SET.solver=false; saveSet()")

        # Einstellungen des Bereichs stehen im Kopf direkt neben „Einstellungen“, immer nur die passenden
        for view, on, off in [('spielen', 'p-set', 'd-set'), ('drill', 'd-set', 'p-set'), ('charts', None, 'p-set')]:
            await pg.evaluate(f"location.hash='{view}'")
            await pg.wait_for_timeout(100)
            if on:
                r = await pg.evaluate(f"()=>{{const a=document.querySelector('[data-ovl={on}]').getBoundingClientRect(),z=document.querySelector('#set-btn').getBoundingClientRect(); return [a.right<=z.left,z.left-a.right<30,Math.abs(a.top+a.height/2-z.top-z.height/2)<4,a.width>60]}}")
                if not all(r):
                    bad.append(('Kopf', view, r))
            if await pg.is_visible(f'[data-ovl={off}]'):
                bad.append(('Kopf zeigt falschen Bereich', view))
        await pg.evaluate("location.hash='spielen'")
        await pg.click('[data-ovl=p-set]')
        if not await pg.is_visible('#p-icmsel'):
            bad.append('ICM-Einstellungen gehen nicht auf')

        # Tab ICM: ohne Haken Chart und Range erst nach der Entscheidung, mit Haken schon davor
        for vor in (False, True):
            await pg.evaluate(f"ICMS().vor={'true' if vor else 'false'}; saveSet(); syncSetUI(); ovlArea('p-set',false); void playHand()")
            sah = {'sol': 0, 'opp': 0, 'flop': 0}
            for i in range(30):
                for step in range(40):
                    await pg.wait_for_selector('#p-acts button', timeout=20000)
                    r = await pg.evaluate(LAGE, 'p')
                    if r['nx']:
                        await pg.click('#p-acts button')
                        break
                    if step == 0 and r['sol'] != vor:
                        bad.append(('vor der Entscheidung', vor, r))
                    if r['board'] and vor and not r['opp']:
                        bad.append(('Flop ohne Range', r))
                    pre = not r['board']
                    await (await pg.query_selector_all('#p-acts button'))[-1 if i % 3 == 0 else (i + step) % r['n']].click()
                    if pre:
                        s = await pg.evaluate(LAGE, 'p')
                        if not s['nx'] and s['n'] and not s['sol']:
                            continue
                        if s['nx'] or s['sol']:
                            sah['sol'] += s['sol']
                            sah['opp'] += s['opp']
                            if s['sol'] and (s['hl'] != 1 or 'Was du machen sollst' not in s['txt']):
                                bad.append(('Chart', s))
                    elif r['board']:
                        sah['flop'] += 1
                    if i == 4 and step == 0:
                        await pg.screenshot(path=cc.out(f'icm_chart_{vor}.png'))
            print('vorher zeigen', vor, sah)
            if sah['sol'] < 10 or sah['opp'] < 3:
                bad.append(('zu selten gezeigt', sah))
        # Rückblick auf eine frühere Hand zeigt deren Chart
        await pg.wait_for_selector('#p-srow .sbox[data-i]')
        await pg.evaluate("histGo('p',{spot:0})")
        if not await pg.evaluate("P.chart.innerHTML===ARCHS.p[0].chart"):
            bad.append('Rückblick ohne Chart')
        await pg.evaluate("histGo('p','last')")

        # Drill nach Positionen: Auswahl über die Knöpfe
        await pg.evaluate("location.hash='drill'; ICMS().on=true; ICMS().ph=['ft','itm','bub','pbub','sat']; saveSet(); syncSetUI(); void newDrill()")
        await pg.wait_for_selector('#d-table .icmh')
        await pg.click('[data-ovl=d-set]')
        await pg.click('#d-icmsel [data-ik=hp] [data-v=BTN]')
        await pg.click('#d-icmsel [data-ik=vp] [data-v=BB]')
        r = await pg.evaluate("[ICMS().hp,ICMS().vp,document.querySelector('#d-icmsel [data-ik=vp] [data-v=BTN]').disabled,document.querySelector('#d-sel-sum').textContent]")
        print(r)
        if r[:3] != [['BTN'], ['BB'], True] or 'du BTN' not in r[3] or 'gegen BB' not in r[3]:
            bad.append(('Auswahl', r))
        await pg.screenshot(path=cc.out('icm_positionen.png'))
        await pg.click('#d-icmsel [data-ik=hp] [data-v=""]')
        if await pg.evaluate("ICMS().hp.length"):
            bad.append('„Alle“ setzt nicht zurück')
        await pg.evaluate("ovlArea('d-set',false)")
        # alle Paare: der gezogene Spot passt immer; unmögliche sind gesperrt
        r = await pg.evaluate("""()=>{const I=ICMS(),PS=TABLES[9],o={ok:0,leer:[],falsch:[],ms:0,gesperrt:0};
          for(const a of PS) for(const v of PS) for(const t of ['rfi','open','3bet','4bet']){ I.st=['pre']; I.t=[t]; I.hp=[a]; I.vp=[v]; const go=icmFits(I);
            const t0=performance.now(), s=icmPickSpot(); o.ms=Math.max(o.ms,performance.now()-t0);
            if(!go){o.gesperrt++; if(s) o.falsch.push([a,v,t,'gesperrt, aber da']); continue;}
            if(!s){o.leer.push([a,v,t].join(' ')); continue;}
            const T=TABLES[s.X.n], g=s.S.t==='rfi'?s.X.n-1:(s.h===s.S.o?s.S.k:s.S.o); if(T[s.h]!==a||T[g]!==v||s.S.t!==t) o.falsch.push([a,v,t,T[s.h],T[g],s.S.t]); else o.ok++; }
          return o;}""")
        print('Preflop', r)
        if r['falsch'] or r['ok'] < 100:
            bad.append(('Preflop-Paare', r))
        r = await pg.evaluate("""()=>{const I=ICMS(),o={ok:0,leer:[],falsch:[],ms:0}; I.st=['0'];
          for(const [a,v] of [['BTN','BB'],['BB','BTN'],['SB','BB'],['BB','SB'],['CO','BTN'],['BB','UTG'],['UTG','BB'],['HJ','CO'],['BB','CO'],['LJ','BB'],['BB','UTG+2']]) for(let i=0;i<6;i++){ I.hp=[a]; I.vp=[v];
            const t0=performance.now(), D=icmDeal(); o.ms=Math.max(o.ms,performance.now()-t0); if(!D){o.leer.push([a,v].join(' ')); continue;}
            const T=TABLES[ICMD.sc[D.id].st.length]; if(T[D.h]!==a||T[D.v]!==v) o.falsch.push([a,v,T[D.h],T[D.v]]); else o.ok++; }
          I.hp=[]; I.vp=['BB']; for(let i=0;i<20;i++){const D=icmDeal(); if(!D||TABLES[ICMD.sc[D.id].st.length][D.v]!=='BB') o.falsch.push('nur Gegner');}
          I.hp=['CO']; I.vp=[]; for(let i=0;i<20;i++){const D=icmDeal(); if(!D||TABLES[ICMD.sc[D.id].st.length][D.h]!=='CO') o.falsch.push('nur du');}
          return o;}""")
        print('Flop', r)
        if r['falsch'] or r['leer']:
            bad.append(('Flop-Paare', r))
        # nur Open: kein Gegner wählbar; Heads-up: nur SB und BB
        r = await pg.evaluate("""()=>{const I=ICMS(),k=(a)=>[...document.querySelectorAll('#d-icmsel [data-ik='+a+'] .chip:not(:disabled)')].map(b=>b.dataset.v).join(' ').trim(), o={};
          I.st=['pre']; I.t=['rfi','open']; I.hp=['BTN']; I.vp=['CO']; I.t=['rfi']; icmPosFix(I,'t'); icmUI(); o.open=[I.vp.length,document.querySelector('#d-icmsel [data-ib=vp]').style.display];
          I.t=['rfi','open','3bet','4bet']; I.ph=['ft']; I.fn=['2']; icmPosFix(I,'ph'); icmUI(); o.hu=[I.hp.length,k('hp'),k('vp')]; return o;}""")
        print(r)
        if r != {'open': [0, 'none'], 'hu': [0, 'SB BB', 'SB BB']}:
            bad.append(('Sperren', r))
        # ein paar Spots wirklich spielen
        await pg.evaluate("Object.assign(ICMS(),{st:['pre'],ph:['ft','itm','bub','pbub'],fn:['9','8'],hp:['BB'],vp:['BTN']}); saveSet(); syncSetUI(); void newDrill()")
        for i in range(8):
            await pg.wait_for_selector('#d-acts button:not(.next)')
            r = await pg.evaluate(LAGE, 'd')
            if 'Du: BB' not in r['sit'] or 'BTN' not in r['sit']:
                bad.append(('falscher Spot', r['sit']))
            await (await pg.query_selector_all('#d-acts button'))[i % r['n']].click()
            await pg.wait_for_selector('#d-acts button.next')
            r = await pg.evaluate(LAGE, 'd')
            if not r['sol'] or not r['opp'] or 'Range von BTN' not in await pg.inner_text('#d-chart'):
                bad.append(('Drill-Chart', r))
            if i == 1:
                await pg.screenshot(path=cc.out('icm_drill_btn_bb.png'))
            await pg.click('#d-acts button.next')
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN', bad[:5], errs[:3])
        await b.close()


asyncio.run(main())
