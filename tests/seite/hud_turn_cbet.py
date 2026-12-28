"""Version 114: Turn-C-Bet nach dem Aggressor der Vor-Street."""
import cc
import asyncio, sys
from playwright.async_api import async_playwright
URL=cc.PAGE
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(URL+'#statistik'); await pg.wait_for_timeout(1200)
        r=await pg.evaluate("""()=>{const keep=LOG.slice(); LOG.length=0;
          const add=o=>LOG.push(Object.assign({m:'s',pt:'srp',q:0},o));
          add({s:1,ag:1,la:1,fb:0,a:'Bet 5'});     // Turn-C-Bet nach Flop-C-Bet
          add({s:1,ag:1,la:-1,fb:0,a:'Check'});    // Flop wurde gecheckt: keine Turn-C-Bet-Gelegenheit
          add({s:1,ag:0,la:0,fb:1,a:'Fold'});      // gegen Turn-C-Bet
          add({s:1,ag:0,la:-1,fb:1,a:'Call'});     // gegen Bet nach gechecktem Flop: zählt nicht
          add({s:1,ag:1,fb:0,a:'Check'});          // alter Eintrag ohne la: wie bisher (Preflop-Aggressor)
          const S=stHud(LOG.map(stAusLog));
          LOG.length=0; keep.forEach(x=>LOG.push(x));
          return {cb:S.str[2].cb.alle,fcb:S.str[2].fcb.alle};}""")
        print(r,errs); assert (r['cb']['n'],r['cb']['o'],r['fcb']['n'],r['fcb']['o'])==(1,2,1,1) and not errs; await b.close()
asyncio.run(main())
