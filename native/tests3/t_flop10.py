# Drill nur Flop: Optionen prüfen (10 % Pot statt ½ Pot), ein paar Entscheidungen mit dem Server
import asyncio, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1280,'height':1000}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto('http://127.0.0.1:8377/#drill'); await pg.wait_for_timeout(2000)
        await pg.evaluate("()=>{SET.L.d.pop=false; SET.L.d.auto=false; saveSet(); return 1;}")
        await pg.evaluate("""()=>{const bs=[...document.querySelectorAll('#d-streets .chip')]; bs.filter(b=>/^Flop/.test(b.textContent.trim())&&b.getAttribute('aria-pressed')!=='true').forEach(b=>b.click()); bs.filter(b=>/Preflop|Turn|River/.test(b.textContent)&&b.getAttribute('aria-pressed')==='true').forEach(b=>b.click()); return 1;}""")
        await pg.wait_for_timeout(1500)
        seen=set(); n=0; t=time.time()
        while time.time()-t<200 and n<6:
            subs=await pg.evaluate("()=>[...document.querySelectorAll('#d-acts button')].map(b=>b.textContent.replace(/\\s+/g,' ').trim())")
            for x in subs: seen.add(x)
            r=await pg.evaluate("""()=>{const bs=[...document.querySelectorAll('#d-acts button')].filter(b=>!b.disabled);
              const nx=bs.find(b=>/Nächste|Weiter/.test(b.textContent)); if(nx){nx.click(); return 'next';}
              const bet=bs.find(b=>/10 % Pot|Min-Bet/.test(b.textContent)); if(bet){bet.click(); return 'bet10';}
              const real=bs.filter(b=>!/Nächste|Weiter/.test(b.textContent)); if(real.length){real[Math.floor(Math.random()*real.length)].click(); return 'act';} return 'none';}""")
            if r in ('bet10','act'):
                for _ in range(150):
                    fb=await pg.inner_text('#d-fb')
                    if 'rechnet' not in fb: break
                    await pg.wait_for_timeout(500)
                if 'Lösung' in fb: n+=1
                if r=='bet10': print('10-%-Bet bewertet:',fb[:160].replace('\n',' | '))
            await pg.wait_for_timeout(300)
        print('Knöpfe gesehen:',sorted(x for x in seen if 'Pot' in x or 'Bet' in x)[:12])
        print('Bewertungen',n,'errors',errs[:3]); await b.close()
asyncio.run(main())
