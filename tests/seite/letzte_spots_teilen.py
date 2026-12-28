"""„Letzte Spots“: Eine Hand, die vor dem Flop beginnt und weitergespielt wird, bekommt ein Feld unter Preflop und eins unter Postflop,
jedes mit der Bewertung seiner eigenen Entscheidungen. Ein Klick springt zur passenden Entscheidung."""
import cc
import asyncio
import time
from playwright.async_api import async_playwright

# beste Wahl aus Sicht des Tests: weiterspielen, nie Fold; jede vierte Hand foldet vor dem Flop
ZUG = """(fold)=>{const bs=[...document.querySelectorAll('#d-acts button')].filter(b=>!b.disabled); if(!bs.length) return 'none';
  if(bs[0].classList.contains('next')) return 'next';
  const f=bs.find(b=>/^Fold/.test(b.textContent.trim())), w=bs.find(b=>/^(Call|Check)/.test(b.textContent.trim()))||bs.find(b=>/^(Raise|3-Bet|Bet)/.test(b.textContent.trim()));
  (fold&&f||w||bs[bs.length-1]).click(); return 'act';}"""
# Soll aus dem Verlauf der Hand: Bewertungen vor und ab dem Flop
SOLL = """()=>{const w=a=>['best','ok','bad'].filter(g=>a.includes(g)).pop()||null, o={pre:[],post:[]};
  for(const s of HIST.d.snaps) if(s.dec&&s.dec.g){const t=document.createElement('div'); t.innerHTML=s.html; o[t.querySelectorAll('.board .card:not(.ph)').length?'post':'pre'].push(s.dec.g);}
  return {pre:w(o.pre),post:w(o.post),n:ARCH.length,np:o.post.length}}"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        bad, errs = [], []

        async def lauf(blind):
            pg = await b.new_page(viewport={'width': 1600, 'height': 900})
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(cc.PAGE + '#drill')
            await pg.wait_for_selector('#d-acts button')
            await pg.evaluate("""bl=>{window.__fast=true; SET.solver=false; SET.L.d.full=true; SET.L.d.blind=bl; SET.L.d.auto=false; ICMS().on=false;
              document.querySelectorAll('#d-streets [data-s]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.s==='pre')); saveSet(); void newDrill()}""", blind)
            t0, hand, geteilt, nur_pre, mehrere, rueck = time.time(), 0, 0, 0, 0, False
            while time.time() - t0 < 50 and (geteilt < 5 or nur_pre < 2 or mehrere < 1 or (blind and not rueck)):
                r = await pg.evaluate(ZUG, hand % 4 == 3)
                if r == 'act' and blind and geteilt and not rueck:
                    # mitten in der verdeckten Hand einen alten Spot ansehen: dessen Bewertung ist sichtbar, die laufende bleibt verdeckt
                    await pg.wait_for_timeout(60)
                    if await pg.evaluate("BLIND.on"):
                        await pg.evaluate("histGo('d',{spot:ARCH.length-1})")
                        s = await pg.evaluate("[!!$('#d-fb').offsetParent, (t=>{t.innerHTML=ARCH[ARCH.length-1].fb; return t.textContent===$('#d-fb').textContent})(document.createElement('div')), BLIND.on]")
                        await pg.evaluate("histGo('d','last')")
                        s.append(await pg.evaluate("!BLIND.on||!$('#d-fb').offsetParent"))
                        if not all(s):
                            bad.append(('Rückblick in verdeckter Hand', s))
                        rueck = True
                if r != 'next':
                    await pg.wait_for_timeout(30)
                    continue
                w = await pg.evaluate(SOLL)
                await pg.click('#d-acts button.next')
                await pg.wait_for_timeout(30)
                neu = await pg.evaluate("n=>ARCH.slice(n).map(A=>({post:A.post,g:A.g,label:A.label,cls:A.cls,fb:!!A.fb}))", w['n'])
                hand += 1
                ist = {('post' if x['post'] else 'pre'): x['g'] for x in neu}
                soll = {k: w[k] for k in ('pre', 'post') if w[k]}
                if ist != soll or len(neu) != len(soll) or not all(x['fb'] for x in neu):
                    bad.append((blind, 'Felder', soll, neu))
                if len(soll) == 2:
                    geteilt += 1
                    mehrere += w['np'] > 1
                    for k in (1, 2):   # Klick: richtige Street, deine Wahl mit der Farbe des Feldes, eigene Bewertung
                        r = await pg.evaluate("""k=>{const i=ARCH.length-k, A=ARCH[i]; document.querySelector(`#d-srow .sbox[data-i="${i}"]`).click();
                          const c=document.querySelectorAll('#d-table .board .card:not(.ph)').length, w=document.querySelector('#d-acts .picked');
                          const o=[A.post===(c>0), !!w&&w.classList.contains('g-'+A.g), $('#d-fb').classList.contains(A.g), !!$('#d-fb').offsetParent, $('#d-fb').innerText.length>10];
                          histGo('d','last'); return o}""", k)
                        if not all(r):
                            bad.append((blind, 'Klick', k, r))
                    if geteilt == 3 and blind:
                        await pg.evaluate("histGo('d',{spot:ARCH.length-1})")
                        await pg.screenshot(path=cc.out('letzte_spots_teilen.png'))
                        await pg.evaluate("histGo('d','last')")
                else:
                    nur_pre += 'pre' in soll
            print('verdeckt' if blind else 'sofort', {'Hände': hand, 'geteilt': geteilt, 'nur Preflop': nur_pre, 'mehrere ab Flop': mehrere, 'Rückblick': rueck})
            if geteilt < 3 or nur_pre < 1 or mehrere < 1 or (blind and not rueck):
                bad.append((blind, 'zu wenig gesehen'))

        await asyncio.gather(lauf(True), lauf(False))
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN', bad[:5], errs[:3])
        await b.close()


asyncio.run(main())
