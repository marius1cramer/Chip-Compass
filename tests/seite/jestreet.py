# Version 132: Tabelle „Je Street“ nach Spielern am Tisch aufteilen (Spielen, Drill, Freizeit-Tisch)
import cc
import asyncio,os
from playwright.async_api import async_playwright
URL=cc.PAGE
ROW="sel=>[...document.querySelectorAll(sel+' .hudt tbody tr:first-child td')].map(x=>+x.textContent)"
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]; bad=[]
        for vw,vh in ((1600,900),(1366,768),(390,844)):
            pg=await b.new_page(viewport={'width':vw,'height':vh}); pg.on('pageerror',lambda e: errs.append(str(e)))
            await pg.goto(URL+'#spielen'); await pg.wait_for_timeout(500)
            await pg.evaluate("""()=>{window.__fast=true; SET.solver=false; SET.decR=0; SET.stOpen={p:true,d:true,f:true,t:true,i:true}; ST.sb={}; LOG.length=0;
              let i=0; for(const m of ['s','d','f','t','i']) for(const n of [9,9,9,8,7,6,5,3,2]) for(const s of ['p',0,1,2]){ if(m==='i'&&s!=='p') continue; const q=i++%3?0:3; LOG.push({s,m,n,q,l:0.1,lp:s==='p'?undefined:0.02,ts:Date.now()-1000}); stAdd(m==='s'?'p':m,s==='p'?0:s+1,q?'bad':'best',0.1,s==='p'?null:0.02);} ICMS().on=ICMS().onP=false; saveSet(); stats(); }""")
            for tab,sel in (('spielen','#v-spielen'),('drill','#v-drill')):
                await pg.evaluate(f"location.hash='#{tab}'; 0"); await pg.wait_for_timeout(300)
                if tab=='drill': await pg.evaluate("window.__dFreeze=false; stats()")
                for v,w in (('all',9),('9',3),('8',3),('5',2),('2',1)):
                    await pg.click(f'{sel} [data-decn="{v}"]:visible'); z=await pg.evaluate(ROW,sel)
                    if z[:4]!=[w]*4: bad.append((vw,tab,v,z))
                await pg.click(f'{sel} [data-decn="8"]:visible'); await pg.screenshot(path=cc.out(f'js_{tab}_{vw}.png'))
                g=await pg.evaluate("s=>{const v=x=>x.offsetParent,t=[...document.querySelectorAll(s+' .hudt')].find(v),b=[...document.querySelectorAll(s+' .szseg .chip')].filter(v).map(x=>x.getBoundingClientRect().top),q=t.parentElement.parentElement.getBoundingClientRect(); return [Math.round(t.getBoundingClientRect().right-q.right),Math.max(...b)-Math.min(...b)];}",sel)
                if g[0]>0 or g[1]>2: bad.append((vw,tab,'Tabelle ragt heraus oder Auswahl nicht in einer Zeile',g))
                if await pg.evaluate("document.documentElement.scrollWidth>innerWidth"): bad.append((vw,tab,'zu breit'))
                await pg.click(f'{sel} .decr:visible'); z=await pg.evaluate(ROW,sel)
                if z[:4]!=[3]*4: bad.append((vw,tab,'letzte 100',z))
                await pg.evaluate("SET.decR=0; SET.decN='all'; saveSet(); stats()")
            # verdeckte Drill-Hand: Stand vom Handbeginn bleibt, Umschalter wirkt
            await pg.evaluate("window.__dFreeze=false; stats(); blindSet(true)"); await pg.wait_for_timeout(5)
            await pg.evaluate("LOG.push({s:0,m:'d',n:9,q:4,ts:Date.now()}); stAdd('d',1,'bad',1,0.5); stats()")
            for v,w in (('9',3),('all',9)):
                await pg.click(f'#v-drill [data-decn="{v}"]:visible'); z=await pg.evaluate(ROW,'#v-drill')
                if z[:4]!=[w]*4: bad.append((vw,'verdeckt',v,z))
            await pg.evaluate("blindSet(false)"); z=await pg.evaluate(ROW,'#v-drill')
            if z[1]!=10: bad.append((vw,'nach Hand',z))
            if vw>1000:
                await pg.evaluate("ICMS().on=ICMS().onP=true; saveSet(); syncSetUI(); newDrill(); void playHand()"); await pg.wait_for_timeout(700)
                for tab,sel in (('spielen','#v-spielen'),('drill','#v-drill')):
                    await pg.evaluate(f"location.hash='#{tab}'; 0"); await pg.wait_for_timeout(300)
                    if tab=='drill': await pg.evaluate("window.__dFreeze=false; stats()")
                    await pg.click(f'{sel} [data-decn="5"]:visible'); z=await pg.evaluate(ROW,sel); print(vw,'Turnier',tab,z)
                    if z[0]!=2: bad.append((vw,'icm',tab,z))
                    await pg.evaluate("scrollTo(0,0)"); await pg.screenshot(path=cc.out(f'js_icm_{tab}_{vw}.png'))
            if vw>=1000:   # ab Version 133 am PC nur ICM, kein Freizeit-Tisch
                await pg.close(); continue
            await pg.evaluate("ICMS().on=ICMS().onP=false; SET.pmode='fz'; SET.decN='all'; saveSet(); location.hash='#spielen'; route(); stats(); 0"); await pg.wait_for_timeout(300)
            if await pg.is_visible('#f-stats [data-decn="2"]'):
                await pg.click('#f-stats [data-decn="2"]'); z=await pg.evaluate(ROW,'#f-stats')
                if z!=[1]*4: bad.append((vw,'Freizeit',z))
            else: bad.append((vw,'Freizeit nicht sichtbar'))
            await pg.close()
        print('ALLES OK' if not bad and not errs else ('FEHLER',bad,errs)); await b.close()
asyncio.run(main())
