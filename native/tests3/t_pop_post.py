# Exploit-Modus postflop mit dem Server: Drill nur River/Turn, prüfen, dass die Bewertung gegen die Population kommt
import asyncio, time
from playwright.async_api import async_playwright
URL='http://127.0.0.1:8377/'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1280,'height':1000}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(URL+'#drill'); await pg.wait_for_timeout(2000)
        await pg.evaluate("()=>{SET.L.d.pop=true; SET.L.d.auto=false; saveSet(); return 1;}")
        # Straßen: nur Turn und River
        await pg.evaluate("""()=>{const bs=[...document.querySelectorAll('#d-streets .chip')]; bs.filter(b=>/Turn|River/.test(b.textContent)&&b.getAttribute('aria-pressed')!=='true').forEach(b=>b.click()); bs.filter(b=>/Preflop|Flop/.test(b.textContent)&&b.getAttribute('aria-pressed')==='true').forEach(b=>b.click()); return 1;}""")
        await pg.wait_for_timeout(1500)
        print('Auswahl:',await pg.inner_text('#d-sel-sum'))
        t=time.time(); n=0; pop=0; samples=[]
        while time.time()-t<170 and n<10:
            r=await pg.evaluate("""()=>{const bs=[...document.querySelectorAll('#d-acts button')].filter(b=>!b.disabled);
              const nx=bs.find(b=>/Nächste|Weiter/.test(b.textContent)); if(nx){nx.click(); return 'next';}
              const real=bs.filter(b=>!/Nächste|Weiter/.test(b.textContent)); if(real.length){real[Math.floor(Math.random()*real.length)].click(); return 'act';} return 'none';}""")
            if r=='act':
                await pg.wait_for_timeout(500)
                for _ in range(120):
                    fb=await pg.inner_text('#d-fb')
                    if 'rechnet' not in fb: break
                    await pg.wait_for_timeout(500)
                if 'Lösung' in fb:
                    n+=1
                    if 'gegen die Population' in fb: pop+=1; samples.append(fb[fb.find('Exploit gegen'):][:330].replace('\n',' | '))
            await pg.wait_for_timeout(300)
        print('Postflop-Bewertungen',n,'davon gegen die Population',pop)
        for s in samples[:2]: print(' -',s)
        await pg.screenshot(path='/home/claude/work/pop_post.png')
        print('errors',errs[:5]); await b.close()
asyncio.run(main())
