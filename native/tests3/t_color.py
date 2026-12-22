# Version 122: Überschrift einer Einzelbewertung in der Hand-Auswertung hat ihre eigene Farbe (nicht die der Gesamtwertung)
import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); res=[]
        for scheme in ['light','dark']:
            pg=await b.new_page(color_scheme=scheme); await pg.goto('file:///mnt/user-data/outputs/chip-compass.html#drill'); await pg.wait_for_timeout(1000)
            r=await pg.evaluate("""()=>{BLIND.on=true; BLIND.items=[{g:'best',html:'<strong>Bester Zug</strong><p>x</p>',chart:'',at:'Flop'},{g:'ok',html:'<strong>Ungenauigkeit</strong>',chart:'',at:'Turn'}];
              BLIND.on=true; blindFinish(); const cs=s=>getComputedStyle(document.querySelector(s)).color,v=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
              const c=x=>{const d=document.createElement('i'); d.style.color=x; document.body.appendChild(d); const r=getComputedStyle(d).color; d.remove(); return r;};
              return [cs('#d-fb .bdec .fb.best>strong')===c(v('--good')), cs('#d-fb .bdec .fb.ok>strong')===c(v('--mid')), cs('#d-fb>strong')===c(v('--mid'))];}""")
            res.append((scheme,r)); await pg.close()
        print(res); print('ALLES OK' if all(all(r) for _,r in res) else 'FEHLGESCHLAGEN'); await b.close()
asyncio.run(main())
