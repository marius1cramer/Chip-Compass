# Version 126: Drill „Turnier (ICM)“ – Kopf, Bewertung, Statistik getrennt, alle Spot-Arten, danach Cash wieder normal
import cc
import asyncio
from playwright.async_api import async_playwright
SZ=[(1600,900,'pc'),(1366,768,'laptop')]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]; bad=[]
        for w,h,nm in SZ:
            pg=await b.new_page(viewport={'width':w,'height':h}); pg.on('pageerror',lambda e: errs.append(str(e)))
            await pg.goto(cc.PAGE+'#drill'); await pg.wait_for_timeout(700)
            await pg.click('#d-game [data-g=icm]'); await pg.wait_for_selector('#d-table .icmh')
            await pg.evaluate("window.__fast=true; SET.L.d.auto=true; saveSet();")
            types=['rfi','open','3bet','4bet'] if nm=='pc' else ['open']
            for t in types:
                await pg.evaluate(f"ICMS().t=['{t}']; saveSet(); icmUI(); void newDrill();")
                for i in range(25 if nm=='pc' else 3):
                    await pg.wait_for_selector('#d-acts button:not(.next)',timeout=15000)
                    if i==1:
                        r=await pg.evaluate("""()=>{const a=document.querySelector('#d-table .seat.me .hole').getBoundingClientRect(),d=document.querySelector('#v-drill .pdec').getBoundingClientRect();return {karten:Math.round(a.bottom),leiste:Math.round(d.top),breit:document.documentElement.scrollWidth}}""")
                        print(nm,t,r); await pg.screenshot(path=cc.out(f'icm_{nm}_{t}.png'))
                        if r['breit']>w: bad.append((nm,'zu breit'))
                        if nm!='handy' and r['karten']>r['leiste']: bad.append((nm,'Karten verdeckt'))
                    txt=await pg.evaluate("""()=>{const bs=[...document.querySelectorAll('#d-acts button')];return document.querySelector('#d-info').textContent+' ['+bs.map(x=>x.innerText.replace(/\\n/g,' ')).join('|')+'] '+document.querySelector('.icmk').innerText.replace(/\\n/g,' ')}""")
                    bs=await pg.query_selector_all('#d-acts button'); await bs[i%len(bs)].click(); await pg.wait_for_selector('#d-acts button.next')
                    fb=await pg.inner_text('#d-fb')
                    if 'NaN' in fb+txt or 'undefined' in fb+txt: bad.append((t,txt,fb))
                    if i<2 and nm=='pc': print('  ',txt,'\n     ',fb.replace('\n',' ')); 
                    if i==1: await pg.screenshot(path=cc.out(f'icm_{nm}_{t}_fb.png'),full_page=nm=='handy')
                    await pg.click('#d-acts button.next')
            r=await pg.evaluate("()=>({i:ST.sb.i&&ST.sb.i[0].n,d:(ST.sb.d||[{}])[0].n||0,log:LOG.filter(r=>r.m==='i').length,n:N})"); print(nm,r)
            if r['d'] or r['i']!=r['log'] or r['n']!=9: bad.append((nm,r))
            await pg.click('#d-game [data-g=cash]'); await pg.wait_for_selector('#d-acts button:not(.next)')
            if await pg.query_selector('#d-table .icmh'): bad.append('Kopf bleibt im Cash Game')
            await pg.evaluate("ovlArea('d-set',true)"); await pg.close()
        # Handy: kein Turnier, auch wenn es am PC eingeschaltet war
        pg=await b.new_page(viewport={'width':390,'height':844}); pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE); await pg.wait_for_timeout(500)
        await pg.evaluate("ICMS().on=true; ICMS().onP=true; saveSet();"); await pg.reload(); await pg.wait_for_selector('#p-acts button')
        r=await pg.evaluate("()=>({an:SET.icm.on&&SET.icm.onP,aktiv:icmOn()||icmPOn(),knopf:[...document.querySelectorAll('.dgame')].some(x=>x.offsetParent),kopf:document.querySelectorAll('.icmh').length,pay:document.querySelectorAll('.ptt').length})"); print('Handy',r)
        if not r['an'] or r['aktiv'] or r['knopf'] or r['kopf'] or r['pay']: bad.append(('Handy',r))
        await pg.set_viewport_size({'width':1600,'height':900}); await pg.wait_for_selector('#p-table .icmh',timeout=5000)
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN',bad[:4],errs[:3]); await b.close()
asyncio.run(main())
