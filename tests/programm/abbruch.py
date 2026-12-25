# Version 135: eine Rechnung wird von einer anderen verdrängt (leere Antwort) – Drill und Spielen müssen weiterlaufen und neu rechnen
# ICM_URL = Programm; ALT_HTML = andere HTML statt der eingebauten (zum Nachstellen des alten Fehlers)
import cc
import asyncio,os,json,time
from playwright.async_api import async_playwright
URL=cc.SERVER+'/'; ALT=os.environ.get('ALT_HTML'); ART=os.environ.get('ART','leer')
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]; bad=[]; pg=await b.new_page(viewport={'width':1600,'height':900}); pg.on('pageerror',lambda e: errs.append(str(e)[:150]))
        if ALT: await pg.add_init_script('window.ptNative=true;window.ptThreads=4'); h=open(ALT,encoding='utf8').read(); await pg.route(URL,lambda r: r.fulfill(body=h,content_type='text/html'))
        st={'n':0,'leer':0}
        async def res(r):
            st['n']+=1
            if ART=='leer' and 'mode=final' in r.request.url and st['n']%3==1: st['leer']+=1; await r.fulfill(body='{"done":true}' if ALT else '{"done":true,"pr":true,"error":"Rechnung abgebrochen"}',content_type='application/json')
            else: await r.continue_()
        await pg.route('**/api/result*',res)
        await pg.goto(URL+'#drill'); await pg.wait_for_timeout(1200)
        await pg.evaluate("ICMS().on=false; SET.solver=true; SET.solverT=0.3; saveSet(); syncSetUI();")
        await pg.evaluate("document.querySelectorAll('#d-streets [data-s]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.s==='1'||x.dataset.s==='2')); void newDrill()")
        if ART=='echt':   # echte Verdrängung: alle 1,5 s eine dringende fremde Rechnung
            await pg.evaluate("""()=>{let k=0; window.__q=setInterval(()=>fetch('/api/solve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({board:[0,5,10,15,20],pot:5+(++k)/100,stack:[30,30],bet:[0,0],raises:0,heroIP:true,opts:[{a:'check'},{a:'bet',amt:3}],H0:[[1,2,1],[6,7,1]],H1:[[11,12,1],[16,17,1]],hero:[1,2],budgetMs:300})}).then(r=>r.json()).then(d=>{window.__fremd=(window.__fremd||0)+(d.id?1:0); if(d.error) window.__fe=d.error;}),1500)}""")
        n=0; t0=time.time(); bew=0; ohne=0
        while time.time()-t0<55:
            r=await pg.evaluate("""()=>{const nx=document.querySelector('#d-acts button.next')||document.querySelector('#d-next'),bs=[...document.querySelectorAll('#d-acts button:not([disabled])')]; const fb=document.querySelector('#d-fb').innerText; if(!bs.length) return null; const nxt=bs.length===1&&bs[0].classList.contains('next'); bs[Math.floor(Math.random()*bs.length)].click(); return {nxt,fb}}""")
            if r and r['nxt']: n+=1; bew+='EV' in r['fb']
            await pg.wait_for_timeout(150)
        print('Hände beendet',n,'mit EV-Bewertung',bew,'Anfragen',st,'fremd',await pg.evaluate("[window.__fremd,window.__fe]"),'Text',(await pg.inner_text('#d-acts'))[:60].replace('\n',' '))
        if n<1: bad.append('Drill bleibt hängen')
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN',bad,errs[:3]); await b.close()
asyncio.run(main())
