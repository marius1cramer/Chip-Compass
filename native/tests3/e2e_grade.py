import asyncio, random, time, json, urllib.request, sqlite3
from playwright.async_api import async_playwright
U='http://127.0.0.1:8377/'
def api(path,body): 
    r=urllib.request.Request(U+'api/lib/'+path,data=json.dumps(body).encode(),headers={'Content-Type':'application/json'}); return json.load(urllib.request.urlopen(r))
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        grades=[]; pg.on('request',lambda q: grades.append(q.post_data) if '/api/lib/grade' in q.url else None)
        await pg.goto(U+'#drill'); await pg.wait_for_timeout(1500)
        await pg.evaluate("SET.solverT=0.2; saveSet(); 0"); await pg.reload(); await pg.wait_for_timeout(1000)
        print('Standard-Obergrenze:',await pg.evaluate("SET.libMax??50000"))
        await pg.wait_for_timeout(45000)
        print('Bibliothek nach 45 s:',await pg.evaluate("LIB.total"))
        for sel,want in [('0',True),('1',True),('2',True),('pre',False)]:
            await pg.evaluate(f"(()=>{{const el=document.querySelector(\"#d-streets button.chip[data-s='{sel}']\"); if(el&&(el.getAttribute('aria-pressed')==='true')!=={str(want).lower()}) el.click();}})()"); await pg.wait_for_timeout(200)
        await pg.wait_for_timeout(1000)
        done=0; t0=time.time()
        await pg.evaluate("PREF.q=[]; void newDrill(); 0")
        while done<3 and time.time()-t0<200:
            nx=await pg.query_selector('#d-acts button.next')
            if nx:
                await pg.evaluate("PREF.q=[]"); await nx.click(); await pg.wait_for_timeout(300); continue
            bs=await pg.query_selector_all('#d-acts button.act:not(.next)')
            if len(bs)>1: await random.choice(bs).click(); done+=1; await pg.wait_for_timeout(1500)
            await pg.wait_for_timeout(200)
        print('Gemeldete Bewertungen:',grades)
        sett=sqlite3.connect('/tmp/ntest/poker_trainer.db').execute('select sett from spot_lib limit 1').fetchone()[0]
        flt={'sett':sett,'streets':[0,1,2],'pts':['srp','3b','4b'],'pos':-1,'tex':0}
        e=api('pick',flt); sid=e['id']; n0=e['total']
        r1=api('grade',{'id':sid,'good':True}); r2=api('grade',{'id':sid,'good':False}); r3=api('grade',{'id':sid,'good':True}); r4=api('grade',{'id':sid,'good':True})
        print('nach gut, Fehler, gut, gut:',r1.get('good'),r2.get('good'),r3.get('good'),r4.get('good'),'entfernt' if r4.get('removed') else 'noch drin')
        r5=api('grade',{'id':sid,'good':True}); print('drittes gut in Folge:',r5.get('good'),'entfernt' if r5.get('removed') else 'noch drin')
        print('Bibliothek vorher/nachher:',n0,api('count',flt)['total'])
        print('Fehler',errs[:3])
asyncio.run(main())
