# Version 139: Zahlen für „Warum?“ aus dem Programm. All-in des Ersten: Folds und Equity müssen den EV ergeben, mit ICM und in Chips; dazu der Drill
import cc
import asyncio
import random
import re
from playwright.async_api import async_playwright

random.seed(7)
bad = []


def at(u, y, tot):
    m = len(u) - 1
    x = max(0, min(1, y / tot)) * m
    i = min(int(x), m - 1)
    return u[i] + (x - i) * (u[i + 1] - u[i])


def solve(board, icm):
    pot, st = 10, 14
    tot = pot + 2 * st
    u = [round(30 * (i / 128) ** 0.6, 5) for i in range(129)]
    deck = [c for c in range(52) if c not in board]
    combos = [[a, b, 1.0] for i, a in enumerate(deck) for b in deck[i + 1:]]
    h0, h1 = random.sample(combos, 160), random.sample(combos, 160)
    body = dict(board=board, pot=pot, stack=[st, st], bet=[0, 0], raises=0, heroIP=False, checked=False, H0=h0, H1=h1, hero=h0[0][:2], budgetMs=2500,
                opts=[{'a': 'check'}, {'a': 'bet', 'amt': 5}, {'a': 'bet', 'amt': st}])
    if icm:
        body['icm'] = [u, u]
    r = cc.api(f"/api/result?id={cc.api('/api/solve', body)['id']}&mode=final&wait=0")
    if not icm:
        if 'evC' in r:
            bad.append('evC ohne ICM')
        return
    f, q = r['fold'][2], r['eqC'][2]
    v = lambda net: at(u, st + net, tot) - at(u, st, tot)
    # am River gibt es Splits, dort nur eine Näherung; sonst exakt bis auf die Rundung (Equity mittelt über Runouts)
    ev = f * v(pot) + (1 - f) * (q * v(pot + st) + (1 - q) * v(-st))
    ch = f * pot + (1 - f) * (q * (pot + st) - (1 - q) * st)
    print(len(board), 'Folds', r['fold'], 'Equity', r['eqC'], 'EV', r['ev'][2], ev, 'Chips', r['evC'][2], ch)
    if abs(ev - r['ev'][2]) > (0.15 if len(board) == 5 else 0.01) or abs(ch - r['evC'][2]) > 0.03 or r['fold'][0] is not None or not 0 <= r['fold'][1] <= 1:
        bad.append((board, r['fold'], r['eqC'], r['ev'], ev, r['evC'], ch))


for n in (3, 4, 5, 5):
    solve(random.sample(range(52), n), True)
solve(random.sample(range(52), 5), False)


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        pg = await b.new_page(viewport={'width': 1366, 'height': 768})
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto(cc.SERVER + '/#drill')
        await pg.wait_for_timeout(700)
        await pg.evaluate("SET.solver=true; SET.solverT=0.3; SET.L.d.auto=false; ICMS().on=true; ICMS().st=['1','2']; saveSet(); syncSetUI(); void newDrill()")
        for i in range(6):
            await pg.wait_for_selector('#d-acts button:not(.next)', timeout=90000)
            bs = await pg.query_selector_all('#d-acts button')
            await bs[i % len(bs)].click()
            await pg.wait_for_selector('#d-acts button.next', timeout=45000)
            t = await pg.inner_text('#d-fb')
            print(t.split('Warum?')[-1].replace('\n', ' ')[:700])
            if 'Warum?' not in t or ('in Chips' not in t.replace('In', 'in') and 'dasselbe wie Chips' not in t) or re.search('NaN|undefined|Infinity', t):
                bad.append(t[:400])
            if i < 2:
                await pg.screenshot(path=cc.out(f'warum_programm_{i}.png'))
            await pg.click('#d-acts button.next')
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN', bad[:4], errs[:3])
        await b.close()

asyncio.run(main())
