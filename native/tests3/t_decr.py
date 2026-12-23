# Version 123: Tabelle „Je Street“ – Zeitraum alle / letzte 100 / letzte 500 je Street (Klick auf „Entscheidungen“)
import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); errs=[]
        pg=await b.new_page(viewport={'width':1400,'height':950}); pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#drill'); await pg.wait_for_timeout(1000)
        await pg.evaluate("""()=>{LOG=[]; SET.decR=0; const t=Date.now()-1e6;
          for(let i=0;i<300;i++) LOG.push({s:1,m:'d',q:i<200?3:0,l:i<200?2:0,lp:i<200?0.2:0,ts:t+i});   /* Turn: 200 schlecht, dann 100 gut */
          for(let i=0;i<50;i++) LOG.push({s:'p',m:'d',q:2,l:0.5,ts:t+400+i});
          for(let i=0;i<20;i++) LOG.push({s:2,m:'s',q:0,l:0,ts:t+500+i});   /* Spielen, darf nicht mitzählen */
          ST.sb=ST.sb||{}; ST.sb.d=[{n:7,p:7},{},{n:9,p:3},{}]; stats(); document.querySelector('#d-stats .stdet').open=true;}""")
        cell=lambda: pg.evaluate("[...document.querySelectorAll('#d-stats .hudt tbody tr')].map(tr=>[...tr.querySelectorAll('td')].map(td=>td.innerText))")
        a=await cell(); await pg.click('#d-stats .decr'); b100=await cell(); await pg.click('#d-stats .decr'); b500=await cell(); await pg.click('#d-stats .decr'); back=await cell()
        lab=await pg.evaluate("SET.decR")
        print('alle',a[0],a[1]); print('100',b100[0],b100[1],b100[2],b100[4]); print('500',b500[0],b500[1]); print('zurück',back[0],lab)
        ok=a[0]==['7','0','9','0'] and b100[0]==['50','0','100','0'] and b100[1][2]=='100 %' and b100[2][2]=='100 (100)' and b100[4][2].startswith('0,000') \
           and b500[0]==['50','0','300','0'] and b500[1][2]=='33 %' and back[0]==a[0] and lab==0 and not errs
        # Zurücksetzen: letzte 100 ignoriert ältere Einträge
        await pg.evaluate("SET.decR=100; saveSet(); $('#d-reset').click()"); r=await cell()
        print('nach Reset',r[0]); ok=ok and r[0]==['0','0','0','0']
        print('ALLES OK' if ok else 'FEHLGESCHLAGEN', errs[:2]); await b.close()
asyncio.run(main())
