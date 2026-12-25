import cc
import asyncio, random, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1400,'height':950})
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE+'#drill'); await pg.wait_for_timeout(1200)
        await pg.click('[data-ovl="d-set"]'); await pg.wait_for_timeout(300)
        for sel,want in [('1',True),('pre',False)]:
            el=await pg.query_selector(f"#d-streets button.chip[data-s='{sel}']")
            if el and (await el.get_attribute('aria-pressed')=='true')!=want: await el.click(); await pg.wait_for_timeout(300)
        await pg.click('#d-set [data-close]')
        await pg.evaluate("SET.L.d.full=true; SET.L.d.auto=false; saveSet(); void newDrill(); 0"); await pg.wait_for_timeout(500)
        print('vorher Hände',await pg.evaluate("ST.ph"),'Bilanz',await pg.evaluate("ST.pbb"))
        t0=time.time(); n=0
        while n<6 and time.time()-t0<150:
            nx=await pg.query_selector('#d-acts button.next')
            if nx: n+=1; await nx.click(); await pg.wait_for_timeout(300); continue
            bs=await pg.query_selector_all('#d-acts button.act:not([disabled])')
            if bs: await random.choice(bs).click()
            await pg.wait_for_timeout(250)
        print('Drill-Spots',n,'nachher Hände',await pg.evaluate("ST.ph"),'Bilanz',await pg.evaluate("Math.round(ST.pbb*10)/10"),'Positionen',await pg.evaluate("JSON.stringify(ER.hp)"))
        await pg.goto(cc.PAGE+'#spielen'); await pg.wait_for_timeout(800)
        print('Spielen-Kopf:',(await pg.inner_text('#p-stats'))[:40].replace('\n',' '),'| Fehler',errs[:3])
asyncio.run(main())
