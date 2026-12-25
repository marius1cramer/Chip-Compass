# Version 127: „Spielen“ als Turnier (ICM) – ganze Hände, Preistabelle, Chips-Bilanz, Statistik getrennt, Drill daneben ungestört
import cc
import asyncio
from playwright.async_api import async_playwright
SZ=[(1600,900,'pc'),(1920,1000,'breit'),(1366,768,'laptop')]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]; bad=[]
        for w,h,nm in SZ:
            pg=await b.new_page(viewport={'width':w,'height':h}); pg.on('pageerror',lambda e: errs.append(str(e)))
            await pg.goto(cc.PAGE+'#spielen'); await pg.wait_for_timeout(700)
            await pg.evaluate("window.__fast=true; SET.solver=false; SET.skipEq=0; saveSet();")
            await pg.evaluate('syncSetUI(); void playHand()'); await pg.wait_for_selector('#p-table .icmh')   # seit Version 133 ohne Auswahl, der Tab heißt „ICM“
            if await pg.inner_text('nav a[aria-current]')!='ICM' or await pg.is_visible('#p-game'): bad.append((nm,'Tab ICM'))
            ends={}; flops=0; seen=set(); N=60 if nm=='pc' else 6
            await pg.evaluate("window.__inv=[]; const o=logHandRow; logHandRow=(m,p,s,net,x)=>{window.__inv.push([m,p,s,net,x.sd]); return o(m,p,s,net,x);}; void 0;")
            for i in range(N):
                for step in range(40):
                    await pg.wait_for_selector('#p-acts button',timeout=20000)
                    r=await pg.evaluate("""()=>{const bs=[...document.querySelectorAll('#p-acts button')];return {next:bs.length===1&&bs[0].classList.contains('next'),n:bs.length,l:bs.map(x=>x.querySelector('span').textContent),info:document.querySelector('#p-info').textContent,fb:document.querySelector('#p-fb').textContent,sit:document.querySelector('#p-sit').innerText,pay:document.querySelector('#p-pay').innerText,board:document.querySelectorAll('#p-table .board .card:not(.ph)').length,wide:document.documentElement.scrollWidth}}""")
                    tx=r['info']+r['fb']+r['sit']+r['pay']
                    if 'NaN' in tx or 'undefined' in tx: bad.append(tx[:300])
                    if r['wide']>w: bad.append((nm,'zu breit',r['wide']))
                    if i==1 and step==0:
                        await pg.wait_for_timeout(150); await pg.screenshot(path=cc.out(f'ip_{nm}.png'))
                        if nm=='handy': await pg.screenshot(path=cc.out(f'ip_{nm}_voll.png'),full_page=True)
                        q=await pg.evaluate("""()=>({karten:Math.round(document.querySelector('#p-table .seat.me .hole').getBoundingClientRect().bottom),leiste:Math.round(document.querySelector('#v-spielen .pdec').getBoundingClientRect().top),hoch:document.documentElement.scrollHeight})"""); print(nm,q)
                        if nm!='handy' and q['karten']>q['leiste']: bad.append((nm,'Karten verdeckt'))
                    if r['next']:
                        k=r['info'].split(' Ergebnis')[0][:28]; ends[k]=ends.get(k,0)+1
                        if len(ends)<9 and ends[k]==1 and nm=='pc': print('  ',r['info'])
                        await pg.click('#p-acts button'); break
                    if r['board']>=3:
                        flops+=1
                        if flops==1: await pg.screenshot(path=cc.out(f'ip_{nm}_flop.png'))
                    j=(i*7+step*3)%r['n']
                    if step==0 and r['l'][j]=='Fold' and i%4: j=(j+1)%r['n']
                    seen.add(r['l'][j]); await (await pg.query_selector_all('#p-acts button'))[j].click()
                else: bad.append('Hand endet nicht')
            r=await pg.evaluate("()=>({h:ST.th,bb:Math.round(ST.tbb*100)/100,sum:Math.round(__inv.reduce((a,b)=>a+b[3],0)*100)/100,cash:ST.ph,p:sumSb('p').n,t:sumSb('t').n,log:LOG.filter(r=>r.m==='t'&&r.s!=='h').length,modi:[...new Set(LOG.map(r=>r.m))],zuviel:__inv.filter(x=>x[3]<-x[2]-0.01||x[3]>x[2]*1.0+13).length,n:N})")
            print(nm,r,'Flops',flops,sorted(seen),len(ends))
            if r['h']!=N or abs(r['bb']-r['sum'])>0.05 or r['cash'] or r['p'] or r['t']!=r['log'] or r['modi']!=['t'] or r['zuviel'] or r['n']!=9: bad.append((nm,r))
            # Nur ab dem Flop: jede Entscheidung liegt am Flop oder später, keine Preflop-Bewertung
            c0=await pg.evaluate("()=>{const c=ST.sb.t[0].n; SET.L.s.close=true; ovlArea('p-set',true); return c;}"); await pg.click('#p-icmsel [data-iflop]'); await pg.wait_for_timeout(150)
            if nm=='pc': await pg.screenshot(path=cc.out('ip_flopset.png'))
            await pg.evaluate("ovlArea('p-set',false)"); h0=await pg.evaluate("ST.th"); pots=set(); H=30 if nm=='pc' else 4; mx=0
            for i in range(H):
                t0=asyncio.get_event_loop().time()
                for step in range(40):
                    await pg.wait_for_function("document.querySelector('#p-acts button')",timeout=20000)
                    if step==0: mx=max(mx,asyncio.get_event_loop().time()-t0)
                    r=await pg.evaluate("()=>({b:document.querySelectorAll('#p-table .board .card:not(.ph)').length,n:document.querySelectorAll('#p-acts button').length,nx:!!document.querySelector('#p-acts button.next'),sit:document.querySelector('#p-sit').innerText,pay:!!document.querySelector('#p-pay .ptt'),hd:!!document.querySelector('#p-table .icmh'),log:document.querySelector('#p-log').textContent})")
                    if r['nx']: await pg.click('#p-acts button'); break
                    if step==0:
                        for k in ['3-Bet-Pot','Open-Raise-Pot','Limp-Pot']:
                            if k in r['sit']: pots.add(k)
                        q=await pg.evaluate("()=>[Math.round(document.querySelector('#p-table .seat.me .pill').getBoundingClientRect().bottom),Math.round(document.querySelector('#v-spielen .pdec').getBoundingClientRect().top)]")
                        if q[0]>q[1]+4: bad.append((nm,'eigener Stack verdeckt',q))
                        if r['b']!=3 or not r['pay'] or not r['hd']: bad.append(('nicht am Flop',r))
                        if i==0: print('  ',r['log']); await pg.screenshot(path=cc.out(f'ip_{nm}_nurflop.png'))
                    await (await pg.query_selector_all('#p-acts button'))[(i+step)%r['n']].click()
            r=await pg.evaluate("()=>[ST.sb.t[0].n,ST.th]"); print(nm,'nur Flop',c0,h0,r,pots,'längste Suche',round(mx,2),'s')
            if r[0]!=c0 or r[1]!=h0+H: bad.append(('Zählung nur Flop',c0,h0,r))
            await pg.close()
        # Handy: kein Turnier, auch wenn es am PC eingeschaltet war
        pg=await b.new_page(viewport={'width':390,'height':844}); pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE); await pg.wait_for_timeout(500)
        await pg.evaluate("ICMS().on=true; ICMS().onP=true; saveSet();"); await pg.reload(); await pg.wait_for_selector('#p-acts button')
        r=await pg.evaluate("()=>({an:SET.icm.on&&SET.icm.onP,aktiv:icmOn()||icmPOn(),knopf:[...document.querySelectorAll('.dgame')].some(x=>x.offsetParent),kopf:document.querySelectorAll('.icmh').length,pay:document.querySelectorAll('.ptt').length})"); print('Handy',r)
        if not r['an'] or r['aktiv'] or r['knopf'] or r['kopf'] or r['pay']: bad.append(('Handy',r))
        await pg.set_viewport_size({'width':1600,'height':900}); await pg.wait_for_selector('#p-table .icmh',timeout=5000)
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN',bad[:5],errs[:3]); await b.close()
asyncio.run(main())
