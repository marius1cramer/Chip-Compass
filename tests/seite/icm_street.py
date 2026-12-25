# Version 136: Turnier-Drill mit Auswahl der Street; Protokoll danach mit werkzeuge/icm/protokoll_pruefen.js prüfen
import cc
import asyncio,os,time
from playwright.async_api import async_playwright
URL=cc.PAGE; SOLV=bool(os.environ.get('ICM_SOLVER')); OUT=os.environ.get('ICM_OUT',cc.out('prot_street.json')); SEK=int(os.environ.get('ICM_SEK','12'))
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]; bad=[]; pg=await b.new_page(viewport={'width':1366,'height':768},accept_downloads=True); pg.on('pageerror',lambda e: errs.append(str(e)[:200]))
        await pg.goto(URL+'#drill'); await pg.wait_for_timeout(700)
        await pg.evaluate("window.__fast=%s; SET.solver=%s; SET.solverT=%s; SET.L.d.auto=true; ICMS().on=true; saveSet(); syncSetUI(); void newDrill()"%('false' if SOLV else 'true','true',os.environ.get('ICM_T','0.3')))
        await pg.click('[data-ovl=d-set]'); await pg.wait_for_timeout(200)
        print('Auswahl:',(await pg.inner_text('#d-icmsel [data-ib=st]')).replace('\n',' ')); await pg.screenshot(path=cc.out('str_set.png'))
        for s in ['0','1','2']: await pg.click(f'#d-icmsel [data-ik=st] [data-v="{s}"]')
        await pg.click('#d-icmsel [data-ik=st] [data-v=pre]'); await pg.wait_for_timeout(100)
        if await pg.is_visible('#d-icmsel [data-ib=t]'): bad.append('Preflop-Spots noch sichtbar')
        n0=await pg.evaluate("ICMLOG.L.length")
        for s,nb in [('0',3),('1',4),('2',5)]:
            await pg.evaluate(f"ICMS().st=['{s}']; saveSet(); icmUI(); ovlArea('d-set',false); void newDrill()"); await pg.wait_for_timeout(50); t0=time.time(); n=0; mx=0; k=0; w=[]
            while time.time()-t0<SEK:
                t1=time.time()
                try: await pg.wait_for_selector('#d-acts button:not(.next)',timeout=45000)
                except Exception: bad.append((s,'kein Spot',await pg.inner_text('#d-info'))); break
                w.append(round(time.time()-t1,1))
                r=await pg.evaluate("()=>({b:document.querySelectorAll('#d-table .board .card:not(.ph)').length,n:document.querySelectorAll('#d-acts button').length,i:document.querySelector('#d-info').textContent,sit:document.querySelector('#d-sit').innerText,kopf:!!document.querySelector('#d-table .icmh'),pay:!!document.querySelector('#d-pay .ptt'),w:document.documentElement.scrollWidth,sn:HIST.d.snaps.length,kb:Math.round(document.querySelector('#d-table .seat.me .hole').getBoundingClientRect().bottom),dt:Math.round(document.querySelector('#v-drill .pdec').getBoundingClientRect().top)})")
                if r['b']!=nb or not r['kopf'] or not r['pay'] or r['w']>1366 or r['sn']<3 or r['kb']>r['dt']: bad.append((s,r))
                if n==0: print(s,r); await pg.screenshot(path=cc.out(f'str_{s}.png'))
                bs=await pg.query_selector_all('#d-acts button'); await bs[(n*2+1)%len(bs)].click(); await pg.wait_for_selector('#d-acts button.next',timeout=45000)
                fb=await pg.inner_text('#d-fb')
                if any(x in fb+r['i'] for x in ('NaN','undefined','Infinity')): bad.append(fb[:200])
                if n==0: print('  ',fb.replace('\n',' ')[:300]); await pg.screenshot(path=cc.out(f'str_{s}_fb.png'))
                n+=1; await pg.click('#d-acts button.next')
            print('Street',s,'Spots',n,'Wartezeiten',w[:14],'Serie/Stat',await pg.evaluate("[ST.is,ST.sb.i.map(o=>o.n||0),(ST.sb.d||[]).map(o=>o.n||0),SET.dsel&&1,ICMP_Q.q.length]"))
            if n<3 and not SOLV or n<1: bad.append((s,'zu wenige Spots',n))
        # gemischt mit Preflop
        await pg.evaluate("ICMS().st=['pre','0']; saveSet(); icmUI(); void newDrill()"); seen=set()
        for i in range(14):
            await pg.wait_for_selector('#d-acts button:not(.next)',timeout=45000); seen.add(await pg.evaluate("document.querySelectorAll('#d-table .board .card:not(.ph)').length")); await pg.click('#d-acts button'); await pg.wait_for_selector('#d-acts button.next',timeout=45000); await pg.click('#d-acts button.next')
        print('gemischt',seen,await pg.inner_text('#d-sel-sum'))
        if seen!={0,3}: bad.append(('gemischt',seen))
        async with pg.expect_download() as d: await pg.evaluate("icmLogFile()")
        await (await d.value).save_as(OUT)
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN',bad[:4],errs[:3]); await b.close()
asyncio.run(main())
