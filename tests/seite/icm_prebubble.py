# Version 140: Phase „Pre-Bubble“ – noch 10 % der gestarteten Spieler bis zum Geld, in „ICM“ und Drill
import cc
import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]; bad=[]
        pg=await b.new_page(viewport={'width':1600,'height':900}); pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE+'#spielen'); await pg.wait_for_selector('#p-table .icmh')
        # alte Einstellungen bekommen die Phase einmal dazu, danach bleibt die Wahl des Nutzers
        await pg.evaluate("SET.icm={on:true,ph:['bub'],v134:1}; saveSet()"); await pg.reload(); await pg.wait_for_selector('#p-table .icmh')
        r=await pg.evaluate("ICMS().ph"); print(r)
        if r!=['bub','pbub']: bad.append(('Umstellung',r))
        await pg.evaluate("ICMS().ph=['pbub']; window.__fast=true; SET.solver=false; saveSet()"); await pg.reload(); await pg.wait_for_selector('#p-table .icmh')
        if await pg.evaluate("ICMS().ph")!=['pbub']: bad.append('Auswahl nicht gespeichert')
        # Spielerzahl, Lösungen vollständig (auf 5 % gerundet gespeichert), jede Preisverteilung vertreten
        r=await pg.evaluate("""()=>{const o={n:0,pk:{},falsch:[]}; for(const [id,d] of Object.entries(ICMD.sc)){ if(d.ph!=='pbub'||d.pv&&d.pv.eigen) continue; o.n++; o.pk[d.pk]=(o.pk[d.pk]||0)+1; const X=icmLoad(id);
            if(d.left!==X.pay.length+Math.round(d.ent/10)||d.left!==d.st.length+d.field.length) o.falsch.push([id,'Spielerzahl']);
            if(X.pay.length>=d.left||(d.pv&&d.pv.ent!==d.ent)) o.falsch.push([id,'Plätze']);
            for(const k in X.val) for(const u of X.val[k].u) for(const v of u) if(!isFinite(v)){o.falsch.push([id,k]);break;}
            for(const k in X.str) for(let i=0;i<169;i++){let z=0; for(const a of X.str[k]) z+=a[i]; if(Math.abs(z-1)>0.11){o.falsch.push([id,k,i,z]);break;}} } return o;}"""); print(r)
        if r['n']!=40 or len(r['pk'])!=9 or r['falsch']: bad.append(r)
        # Kopf und Auszahlung, ganze Hände im Tab „ICM“, dann Drill
        await pg.evaluate("syncSetUI(); void playHand()")
        for i in range(25):
            for step in range(40):
                await pg.wait_for_selector('#p-acts button',timeout=20000)
                r=await pg.evaluate("()=>({nx:!!document.querySelector('#p-acts button.next'),n:document.querySelectorAll('#p-acts button').length,hd:document.querySelector('#p-table .icmh').innerText,t:['#p-info','#p-fb','#p-pay'].map(x=>document.querySelector(x).innerText).join(' '),w:document.documentElement.scrollWidth})")
                if any(x in r['hd']+r['t'] for x in ('NaN','undefined','Infinity')): bad.append(r)
                if 'PRE-BUBBLE' not in r['hd'].upper() or 'Starter' not in r['hd'] or 'bis zum Geld' not in r['hd'] or r['w']>1600: bad.append(r)
                if step==0 and i==0: print(r['hd'].replace('\n',' ')); await pg.screenshot(path=cc.out('prebubble.png'))
                bs=await pg.query_selector_all('#p-acts button')
                if r['nx']: await bs[0].click(); break
                await bs[(i*7+step*3)%len(bs)].click()
        await pg.evaluate("location.hash='drill'"); await pg.evaluate("ICMS().on=true; saveSet(); syncSetUI(); void newDrill()"); await pg.wait_for_selector('#d-table .icmh')
        for i in range(25):
            await pg.wait_for_selector('#d-acts button:not(.next)'); bs=await pg.query_selector_all('#d-acts button'); await bs[i%len(bs)].click(); await pg.wait_for_selector('#d-acts button.next'); fb=await pg.inner_text('#d-fb')
            if any(x in fb for x in ('NaN','undefined','Infinity')) or 'Warum?' not in fb: bad.append(fb[:300])
            if i<3: print('  D',fb.replace('\n',' ')[:500])
            if i==1: await pg.screenshot(path=cc.out('prebubble_drill.png'))
            await pg.click('#d-acts button.next')
        await pg.evaluate("ovlArea('d-set',true)"); await pg.wait_for_timeout(200); await pg.screenshot(path=cc.out('prebubble_auswahl.png'))
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN',bad[:4],errs[:3]); await b.close()
asyncio.run(main())
