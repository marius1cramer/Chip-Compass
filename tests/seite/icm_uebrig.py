# Version 142: verbleibende Spieler groß und nach Abstand zur Bubble gefärbt; Rückblick zeigt die Auszahlung des alten Spots
import cc
import asyncio
from playwright.async_api import async_playwright


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs, bad = [], []
        pg = await b.new_page(viewport={'width': 1600, 'height': 900})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE + '#drill')
        await pg.evaluate("window.__fast=true; SET.solver=false; ICMS().on=true; ICMS().ph=['ft','itm','bub','pbub','sat']; saveSet(); syncSetUI(); void newDrill()")
        await pg.wait_for_selector('#d-table .icmh')
        # alle Situationen: Zahl, Rest bis zum Geld und Farbe passen zusammen
        r = await pg.evaluate("""()=>{const f=[],o={},e=document.createElement('div'); for(const [id,d] of Object.entries(ICMD.sc)){ const X=icmLoad(id), paid=X.pay.length, w=d.left-paid, N0=icmStart(X); e.innerHTML=icmHead(X,0);
          const t=e.querySelector('.icmt').textContent, hue=+/hsl\\((\\d+)/.exec(icmHeatCss(icmHeat(d.left,paid,N0)))[1]; if(e.querySelector('.icmn').firstChild.textContent!==String(d.left)) f.push([id,'Zahl',t]);
          if(N0<d.left||N0<paid||/NaN|undefined/.test(e.textContent)) f.push([id,'Feld',N0,t]);
          if(w>0 ? !t.includes('noch '+w+' bis') : !t.includes('alle im Geld')) f.push([id,'Text',t]);
          if(w<=0&&hue!==135||w>0&&Math.abs(hue-(2+133*Math.min(1,w/N0/0.1)))>1) f.push([id,'Farbe',hue]); (o[d.ph]=o[d.ph]||[]).push(hue); }
          for(const k in o) o[k]=[Math.min(...o[k]),Math.max(...o[k])]; return {f,o};}""")
        print(r)
        if r['f'] or r['o']['bub'][0] > 10 or r['o']['pbub'][0] < 120:
            bad.append(r)
        # Rückblick: Auszahlung gehört zum gezeigten Spot, danach wieder zum aktuellen
        for a, view, start in [('d', 'drill', 'newDrill'), ('p', 'spielen', 'playHand')]:
            await pg.evaluate(f"location.hash='{view}'; void {start}()")
            pays = []
            for i in range(4):
                for step in range(40):
                    await pg.wait_for_selector(f'#{a}-acts button', timeout=20000)
                    nx = await pg.query_selector(f'#{a}-acts button.next')
                    if nx:
                        pays.append(await pg.inner_html(f'#{a}-pay'))
                        await nx.click()
                        break
                    await pg.click(f'#{a}-acts button')
            await pg.wait_for_selector(f'#{a}-acts button:not(.next)')
            live = await pg.inner_html(f'#{a}-pay')
            n = await pg.evaluate(f"ARCHS.{a}.length")
            for j in range(4):
                await pg.evaluate(f"histGo('{a}',{{spot:{n - 4 + j}}})")
                if await pg.inner_html(f'#{a}-pay') != pays[j]:
                    bad.append((view, 'falsche Auszahlung im Rückblick', j))
            await pg.evaluate(f"histGo('{a}','last')")
            if await pg.inner_html(f'#{a}-pay') != live or len(set(pays + [live])) < 3:
                bad.append((view, 'aktuelle Auszahlung fehlt'))
        # Bilder: Bubble, Pre-Bubble, im Geld
        for th in ('light', 'dark'):
            for w, h in [(1000, 768), (1600, 900)]:
                await pg.set_viewport_size({'width': w, 'height': h})
                for ph in ('bub', 'pbub', 'sat', 'ft'):
                    await pg.evaluate(f"document.documentElement.dataset.theme='{th}'; location.hash='drill'; ICMS().ph=['{ph}']; void newDrill()")
                    await pg.wait_for_selector('#d-acts button:not(.next)')
                    await (await pg.query_selector('#d-table .icmh')).screenshot(path=cc.out(f'uebrig_{th}_{w}_{ph}.png'))
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN', bad[:4], errs[:3])
        await b.close()


asyncio.run(main())
