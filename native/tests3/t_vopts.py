# Spielen: Gegner-Rechnungen mitschneiden (Optionen) und Gegner-Aktionen im Verlauf zählen
import asyncio, time, json, re
from playwright.async_api import async_playwright
exec(open('/home/claude/work/t_lossu.py').read().split('async def main')[0])
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1280,'height':1000}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.add_init_script("""(()=>{const f=window.fetch; window.__vo=[]; window.fetch=function(u,o){try{if(String(u).includes('/api/solve')&&o&&o.body){const b=JSON.parse(o.body); if(b.budgetMs) window.__vo.push({st:b.board.length,opts:b.opts.map(x=>x.a+(x.amt!=null?':'+x.amt:x.to!=null?':'+x.to:'')),pot:b.pot});}}catch(e){} return f.apply(this,arguments);};})()""")
        await pg.goto('http://127.0.0.1:8377/#spielen'); await pg.wait_for_timeout(2000)
        await pg.evaluate("()=>{SET.L.s.close=false; saveSet(); return 1;}")
        t=time.time()
        while time.time()-t<170:
            await pg.evaluate(CLICK,'#p-acts'); await pg.wait_for_timeout(250)
        vo=await pg.evaluate("()=>window.__vo")
        print('Gegner-Rechnungen',len(vo))
        for x in vo[:6]: print(' ',['Flop','Turn','River'][x['st']-3],'Pot',x['pot'],x['opts'])
        logs=await pg.evaluate("()=>document.body.innerText")
        bets=re.findall(r'(?:UTG\+?\d?|LJ|HJ|CO|BTN|SB|BB) (setzt|raist auf|geht All-in mit) ([\d,]+) bb',logs)
        print('Gegner-Bets/Raises im sichtbaren Verlauf:',bets[:10])
        print('errors',errs[:3]); await b.close()
asyncio.run(main())
