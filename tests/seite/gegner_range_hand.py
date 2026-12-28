# Version 162: Range des Gegners bei Chip-EV nach jeder Entscheidung, preflop bis River: ganze Hand im Drill, Realistisch, „Spielen“
import cc
import asyncio, random, time
from collections import Counter
from playwright.async_api import async_playwright

ST = ['Preflop', 'Flop', 'Turn', 'River']
# Lage vor dem Klick: Street, hat ein Gegner schon mehr als die Blinds gesetzt oder gecheckt (dann gibt es eine Range)?
VOR = """a=>{const t=document.querySelector('#'+a+'-table'),n=t.querySelectorAll('.board .card:not(.ph)').length;
  return {n:n>=3?n-2:0, sit:(document.querySelector('#'+a+'-sit').innerText||'')+' '+document.querySelector('#'+a+'-info').innerText}}"""
NACH = """a=>{const c=document.querySelector('#'+a+'-chart'),r=c.querySelectorAll('.opprng');
  return {n:r.length, txt:c.innerText.slice(0,260), voll:[...r].every(x=>x.querySelectorAll('.cell').length===169&&x.querySelectorAll('.cell:not(.out)').length>0)}}"""


async def spiele(pg, a, sek, soll):
    """Zufällig spielen; je Entscheidung prüfen, ob die Range da ist und zur Street gehört"""
    z, leer = Counter(), []
    t0 = time.time()
    while time.time() - t0 < sek and not all(z[s] >= soll for s in ST):
        bs = await pg.query_selector_all(f'#{a}-acts button:not([disabled])')
        if not bs:
            await pg.wait_for_timeout(60)
            continue
        if await bs[0].evaluate("b=>b.classList.contains('next')"):
            await bs[0].click()
            await pg.wait_for_timeout(120)
            if a == 'p' and await pg.evaluate("$('#p-acts button')&&!$('#p-acts button.next')&&$('#p-chart').innerText&&!$('#p-table .board .card:not(.ph)')&&!$('#p-fb').innerText"):
                leer.append('alte Range bei neuer Hand')
            continue
        v = await pg.evaluate(VOR, a)
        # möglichst weit kommen: selten folden, selten All-in
        texte = [await b.inner_text() for b in bs]
        gut = [b for b, t in zip(bs, texte) if t.startswith(('Check', 'Call'))] or [b for b, t in zip(bs, texte) if 'Fold' not in t and 'All-in' not in t] or bs
        await (random.choice(bs) if random.random() < 0.15 else random.choice(gut)).click()
        # die Bewertung (Solver) abwarten
        for _ in range(2400):
            await pg.wait_for_timeout(50)
            if await pg.evaluate("a=>document.querySelector('#'+a+'-acts button')&&!/Solver rechnet/.test(document.querySelector('#'+a+'-fb').innerText)", a):
                break
        n = await pg.evaluate(NACH, a)
        s = ST[v['n']]
        if not v['n'] and not any(w in v['sit'] for w in ('raist auf', 'All-in', '-bettet')):
            continue   # du eröffnest: noch kein Gegner
        if n['n'] and n['voll'] and (v['n'] == 0 or 'Entscheidung am' in n['txt']):
            z[s] += 1
        else:
            leer.append([s, v['sit'][:90], n])
    return dict(z), leer


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1800, 'height': 1000})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE + '#drill')
        await pg.wait_for_timeout(1000)
        ok = True
        await pg.evaluate("window.__fast=true; SET.L.d.auto=false; SET.L.d.full=true; SET.L.d.blind=false; saveSet(); void newDrill(); 0")
        for name, js in (('Ganze Hand', 'SET.L.d.real=false'), ('Realistisch', 'SET.L.d.real=true')):
            await pg.evaluate(js + "; saveSet(); void newDrill(); 0")
            await pg.wait_for_timeout(300)
            z, leer = await spiele(pg, 'd', 60, 2)
            print(name, z, 'ohne Range:', leer[:3])
            ok &= not leer and all(z.get(s) for s in ST)
        # Bewertung erst am Ende: während der Hand nichts zeigen, danach die Range zu jeder Entscheidung
        await pg.evaluate("SET.L.d.real=false; SET.L.d.blind=true; saveSet(); void newDrill(); 0")
        await pg.wait_for_timeout(300)
        t0, mehr, schlecht = time.time(), 0, []
        while mehr < 3 and time.time() - t0 < 60:
            bs = await pg.query_selector_all('#d-acts button:not([disabled])')
            if not bs:
                await pg.wait_for_timeout(60)
                continue
            if await bs[0].evaluate("b=>b.classList.contains('next')"):
                e = await pg.evaluate("""()=>({ent:[...document.querySelectorAll('#d-fb .bdec>summary b')].map(x=>x.textContent.replace(/^\\d+\\. /,'')),
                  r:[...document.querySelectorAll('#d-chart .oppalle>.bdec')].map(x=>[x.querySelector('summary').textContent,x.open]), eine:document.querySelectorAll('#d-chart .opprng').length,
                  sicht:[...document.querySelectorAll('#d-chart .opprng')].filter(x=>x.checkVisibility()).length,kopf:document.querySelector('#d-fb').innerText.slice(0,60)})""")
                post = [x for x in e['ent'] if not x.startswith('Preflop')]
                if len(post) > 1:
                    mehr += 1
                    if [x for x, _ in e['r'] if not x.startswith('Preflop')] != post or e['sicht'] != 1:
                        schlecht.append(e)
                    await pg.screenshot(path=cc.out('gegner_range_ende.png'))
                elif post and e['sicht'] != 1:
                    schlecht.append(e)
                await bs[0].click()
            else:
                if await pg.evaluate("!!$('#d-chart').innerText && $('#d-chart').offsetHeight>0"):
                    schlecht.append('Range vor dem Ende sichtbar')
                gut = [b for b in bs if (await b.inner_text()).startswith(('Check', 'Call'))] or bs[1:] or bs
                await random.choice(gut).click()
            await pg.wait_for_timeout(100)
        print('Am Ende der Hand:', mehr, 'Hände mit mehreren Entscheidungen, falsch:', [str(x)[:1500] for x in schlecht[:1]])
        ok &= mehr >= 2 and not schlecht
        # „Spielen“ als Cash Game gibt es nur auf schmalen Bildschirmen (am PC ist der Tab immer Turnier)
        await pg.close()
        pg = await b.new_page(viewport={'width': 900, 'height': 1000})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE + '#spielen')
        await pg.wait_for_timeout(1000)
        ok &= not await pg.evaluate('icmPOn()')
        await pg.evaluate('window.__fast=true; playHand(); 0')
        await pg.wait_for_timeout(300)
        z, leer = await spiele(pg, 'p', 70, 2)
        print('Spielen', z, 'ohne Range:', leer[:3])
        await pg.screenshot(path=cc.out('gegner_range_spielen.png'))
        ok &= not leer and all(z.get(s) for s in ST)
        print('Fehler', errs[:3])
        print('ALLES OK' if ok and not errs else 'FEHLGESCHLAGEN')
        await b.close()
asyncio.run(main())
