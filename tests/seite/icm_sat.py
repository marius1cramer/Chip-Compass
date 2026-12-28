# Version 134: Satellites und wechselnde Auszahlungen
import cc
import asyncio,os
from playwright.async_api import async_playwright
URL=cc.PAGE
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]; bad=[]
        for w,h,nm in [(1600,900,'pc'),(1366,768,'laptop')]:
            pg=await b.new_page(viewport={'width':w,'height':h}); pg.on('pageerror',lambda e: errs.append(str(e)))
            # alte Einstellungen aus Version 133: neue Phase und neue Auszahlungen kommen dazu
            await pg.goto(URL+'#spielen'); await pg.wait_for_selector('#p-table .icmh')
            await pg.evaluate("SET.icm={on:true,ph:['bub'],pv:['pb'],t:['rfi','open','3bet','4bet']}; saveSet();"); await pg.reload(); await pg.wait_for_selector('#p-table .icmh')
            r=await pg.evaluate("[ICMS().ph,ICMS().pv]"); print(r)
            if r!=[['bub','sat','pbub'],['pb','e1','zz']]: bad.append(('Umstellung',r))
            await pg.evaluate("ICMS().ph=['ft','itm','bub','pbub','sat']; ICMS().pv=[]; window.__fast=true; SET.solver=false; saveSet()")
            # nie zweimal hintereinander dieselbe Auszahlung, alle Phasen, Tickets 5 bis 25
            r=await pg.evaluate("""()=>{let l='',g=0; const ph={},t=new Set(),s=new Set(); for(let i=0;i<4000;i++){const id=icmPick(),k=icmPk(id),d=ICMD.sc[id]; if(k===l) g++; l=k; s.add(k); ph[d.ph]=(ph[d.ph]||0)+1; if(d.ph==='sat'){const X=icmLoad(id); t.add(X.pay.length); if(X.pay.some(x=>x!==X.pay[0])||d.left<=X.pay.length) t.add('falsch '+id);}} return {gleich:g,ph,versch:s.size,tickets:[...t].sort((a,b)=>a-b)}}"""); print(nm,r)
            if r['gleich'] or len(r['ph'])!=5 or any(isinstance(x,str) or x<5 or x>25 for x in r['tickets']): bad.append(r)
            if os.environ.get('VOLL') and r['tickets']!=list(range(5,26)): bad.append(('Tickets',r['tickets']))
            await pg.evaluate("ICMS().ph=['sat']; saveSet(); syncSetUI(); void newDrill(); void playHand()"); seen=set(); vor=None; gl=0
            for i in range(40 if nm=='pc' else 8):
                for step in range(40):
                    await pg.wait_for_selector('#p-acts button',timeout=20000)
                    r=await pg.evaluate("()=>({nx:!!document.querySelector('#p-acts button.next'),n:document.querySelectorAll('#p-acts button').length,tx:document.querySelector('#p-info').textContent,fb:document.querySelector('#p-fb').innerText,hd:document.querySelector('#p-table .icmh').innerText,pay:document.querySelector('#p-pay').innerText,w:document.documentElement.scrollWidth})")
                    a=' '.join([r['tx'],r['fb'],r['hd'],r['pay']])
                    if 'NaN' in a or 'undefined' in a or 'Infinity' in a or '∞' in a: bad.append(a[:300])
                    if r['w']>w: bad.append((nm,'zu breit'))
                    if step==0 and i==0: print(r['hd'].replace('\n',' '),'|',r['pay'].replace('\n',' ')); await pg.screenshot(path=cc.out(f'sat_{nm}.png'))
                    if step==0: gl+=r['pay']==vor; vor=r['pay']
                    if r['nx']:
                        k=r['tx'].split('bb.')[-1][:22]
                        if k not in seen and nm=='pc': print('  ',r['tx'])
                        seen.add(k); await pg.click('#p-acts button'); break
                    j=(i*7+step*3)%r['n']
                    if step==0 and j==0 and i%4: j=r['n']-1 if i%3 else 1
                    await (await pg.query_selector_all('#p-acts button'))[j].click()
            if gl: bad.append(('gleiche Auszahlung nacheinander',gl))
            await pg.evaluate("location.hash='drill'"); await pg.evaluate("ICMS().on=true; saveSet(); syncSetUI(); void newDrill()"); await pg.wait_for_selector('#d-table .icmh')
            for i in range(20 if nm=='pc' else 4):
                await pg.wait_for_selector('#d-acts button:not(.next)'); bs=await pg.query_selector_all('#d-acts button'); await bs[i%len(bs)].click(); await pg.wait_for_selector('#d-acts button.next'); fb=await pg.inner_text('#d-fb')
                if any(x in fb for x in ('NaN','undefined','Infinity')): bad.append(fb[:300])
                if i<4: print('  D',fb.replace('\n',' ')[:420])
                if i==1: await pg.screenshot(path=cc.out(f'satd_{nm}.png'))
                await pg.click('#d-acts button.next')
            await pg.evaluate("location.hash='spielen'"); await pg.evaluate("ICMS().ph=['ft','sat']; saveSet(); syncSetUI(); SET.L.s.close=true; ovlArea('p-set',true)"); await pg.wait_for_timeout(200); await pg.screenshot(path=cc.out(f'sats_{nm}.png'))
            await pg.close()
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN',bad[:5],errs[:3]); await b.close()
asyncio.run(main())
