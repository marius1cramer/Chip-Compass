"""Fehler-Export (Version 156): viele zufällig gespielte Hände, die mitgeschriebenen Züge müssen zum Pot passen; Datei, Neuladen, Zurücksetzen."""
import asyncio
import time
from pathlib import Path

import cc
from playwright.async_api import async_playwright

schlecht = 0
# merkt sich zu jeder Hand den letzten Pot am Tisch
PROBE = """()=>{ window.__fast=true; window.__h={}; const alt=hvEnde;
  hvEnde=(a,t)=>{ const R=HV[a]; if(R&&R.i===HAND.i&&/Ergebnis:/.test(t)&&R.ev.some(e=>e.w)) { const H=hvBauen(R); __h[H.i]={H, pot:R.ev.filter(e=>e.s).pop().pot}; } alt(a,t); } }"""


def ok(was, gut, mehr=''):
    global schlecht
    schlecht += not gut
    print('ok ' if gut else 'FEHLGESCHLAGEN', was, mehr if not gut else '')


def einsaetze(H, bezahlt):
    """Pot aus den Zügen, mit oder ohne den Teil, den niemand gecallt hat"""
    n, tot = H['n'], H.get('p0', H['an'])
    for s in range(4):
        e = [0.0] * n
        if s == 0 and 'p0' not in H:
            e[n - 2], e[n - 1] = 0.5, min(1, H['st'][n - 1])
        for a in H['a']:
            if a[0] == s and a[3]:
                e[a[1]] = a[3]
        tot += sum(min(x, sorted(e)[-2]) for x in e) if bezahlt else sum(e)
    return tot


async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()

        async def spielen(name, start, knoepfe, sek):
            pg = await (await b.new_context(viewport={'width': 1500, 'height': 950})).new_page()
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
            await pg.goto(cc.PAGE)
            await pg.wait_for_timeout(500)
            await pg.evaluate(PROBE)
            await pg.evaluate(start)
            t = time.time()
            while time.time() - t < sek:
                await pg.evaluate(cc.CLICK, knoepfe)
                await pg.wait_for_timeout(30)
            r = await pg.evaluate('({h:Object.values(__h), g:[...HVS.map.keys()], f:[...new Set(LOG.filter(r=>r.s!=="h"&&r.q>=3&&r.gs&&r.gs!=="X").map(r=>r.i))]})')
            falsch = [x for x in r['h'] if min(abs(einsaetze(x['H'], z) - x['pot']) for z in (True, False)) > 0.06]
            ok(f'{name}: Züge passen zum Pot', len(r['h']) >= 5 and not falsch, [len(r['h']), falsch[:1]])
            ok(f'{name}: eigene Entscheidungen richtig zugeordnet', all(x['H']['a'][d['a']][1] == x['H']['h'] for x in r['h'] for d in x['H']['d']))
            ok(f'{name}: jeder Fehler mit Hand gespeichert', set(r['f']) == set(r['g']) and r['f'], [len(r['f']), len(r['g'])])
            return pg

        pg, _ = await asyncio.gather(
            spielen('Spielen', "()=>{SET.solver=false;Object.assign(SET.L.s,{full:true,rand:true});saveSet();location.hash='#spielen'}", '#p-acts', 40),
            spielen('Drill', "()=>{SET.solver=false;ICMS().on=false;Object.assign(SET.L.d,{full:true,rand:true});saveSet();location.hash='#drill'}", '#d-acts', 40))

        # Neuladen behält die Hände, die Datei enthält alle Fehler
        n = await pg.evaluate('HVS.map.size')
        await pg.reload()
        await pg.wait_for_timeout(700)
        ok('nach dem Neuladen noch da', await pg.evaluate('HVS.map.size') == n, n)
        await pg.evaluate("location.hash='#statistik'")
        await pg.click('#s-ex')
        await pg.click('#s-exu [data-v="alles"]')
        await pg.screenshot(path=cc.out('st_fehler_export.png'))
        async with pg.expect_download() as d:
            await pg.click('#s-exf')
        d = await d.value
        t = Path(await d.path()).read_text(encoding='utf-8-sig')
        ok('Datei mit allen Händen', t.count('--- Hand ') == n and d.suggested_filename.startswith('chip-compass-fehler-alles-') and d.suggested_filename.endswith('.txt'), [t.count('--- Hand '), n, d.suggested_filename])
        f = await pg.evaluate("LOG.filter(r=>r.s!=='h'&&r.q>=3&&r.gs&&r.gs!=='X').length")
        ok('alle Fehler markiert', t.count('  >> ') == f, [t.count('  >> '), f])
        ok('keine Lücken im Text', not any(x in t for x in ('NaN', 'undefined', 'null', 'Infinity')))
        await pg.click('#s-reset')
        ok('Zurücksetzen löscht die Hände', await pg.evaluate('HVS.map.size') == 0)
        await pg.reload()
        await pg.wait_for_timeout(500)
        ok('auch nach dem Neuladen leer', await pg.evaluate('HVS.map.size') == 0 and await pg.evaluate('LOG.length') == 0)
        ok('keine Fehler der Seite', not errs, errs)
        await b.close()
    print('alles in Ordnung' if not schlecht else f'{schlecht} FEHLGESCHLAGEN')


asyncio.run(main())
