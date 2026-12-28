"""Training aus den eigenen Fehlern ab dem Flop (Version 166): Der Solver löst eine neue Lage für alle Hände, daraus kommt eine Hand, die zum Muster passt."""
import asyncio

import cc
from playwright.async_api import async_playwright

FEHLER = """()=>{ const t=Date.now();
  LOG.push(...['96o','J5o','Q8o','T4s','K6o'].map((h,i)=>({m:'d',n:9,k:3,q:4,h,p:'BB',v:'BTN',l:1,gs:'B',g:[0,1],s:1+i%2,a:'Bet bis ½ Pot',pt:'srp',ip:0,fb:0,hs:0,eq:.15,tx:['a','two','dry'],e:60,ts:t-1e6+i,i:'x'+i}))); saveLOG(true);
  SET.L.d.auto=false; SET.solverT=0.5; saveSet(); trStartKz('chip'); }"""
BAU = """async()=>{ const P=kzProfilVon('chip'), o=[], T0=performance.now(); KZ.busy=true; KZ.lauf++;
  const z=()=>({id:'bs|0',art:'fehler',von:'bs|0',keim:P.K['bs|0'].E[0].x});
  while(performance.now()-T0<(o.length<2?150000:30000)&&o.length<3){ const y=await kzPostCash(z(),P,KZ.lauf);
    if(y){ KZ.q.push(y); o.push({id:y.z.id,h:y.k.h,eq:y.k.eq,hs:y.k.hs,st:y.k.st,doppelt:[...y.hh,...y.sq.board].length!==new Set([...y.hh,...y.sq.board]).size}); } }
  KZ.busy=false; return o; }"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1500, 'height': 950})
        errs, schlecht = [], 0
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.SERVER + '/#charts')
        await pg.wait_for_timeout(1500)
        await pg.evaluate(FEHLER)
        o = await pg.evaluate(BAU)

        def ok(was, gut, mehr=''):
            nonlocal schlecht
            schlecht += not gut
            print('ok ' if gut else 'FEHLGESCHLAGEN', was, mehr if not gut else '', flush=True)

        ok('Spots ab dem Flop entstehen', len(o) >= 2, o)
        ok('Muster passt überwiegend', sum(x['id'].startswith('b') for x in o) >= len(o) / 2, o)
        ok('schwache Hände beim Bluff-Muster', all(x['eq'] < 0.4 or x['hs'] < 3 for x in o if x['id'].startswith('bs')), o)
        ok('keine Karte doppelt', not any(x['doppelt'] for x in o), o)
        for i in range(min(2, len(o))):
            await pg.evaluate('void newDrill()')
            await pg.wait_for_selector('#d-acts button.act:not([disabled])', timeout=40000)
            da = await pg.evaluate("KZ.akt&&KZ.akt.art==='post'&&KZ.akt.k.h===clsName(cls(KZ.akt.hh))")
            await (await pg.query_selector_all('#d-acts button.act:not([disabled])'))[-1].click()
            await pg.wait_for_selector('#d-fb .kznach', timeout=40000)
            r = await pg.evaluate('LOG.at(-1)')
            ok('gespielt und bewertet', da and r['gs'] == 'B' and str(r['tr']).startswith('kz|') and r.get('eq') is not None, r)
        await pg.screenshot(path=cc.out('konzept_postflop.png'))
        # Auswertung danach (Version 167)
        r = await pg.evaluate("(()=>{const f=LOG.filter(r=>r.tr&&r.q>=3).length;trEnde();return [f,TRB.size,SET.train]})()")
        await pg.click('#tr-teil [data-v="fehler"]')
        ok('Auswertung mit allen Fehlern', r[0] == r[1] and await pg.locator('#tr-body .trtisch').count() == r[0] and 'Deine echten Fehler dazu' in await pg.inner_text('#tr-body'), r)
        await pg.screenshot(path=cc.out('konzept_postflop_aus.png'))
        ok('keine Fehler der Seite', not errs, errs[:4])
        await b.close()

asyncio.run(main())
