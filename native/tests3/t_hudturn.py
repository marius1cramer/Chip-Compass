"""Version 114: Turn-C-Bet nach dem Aggressor der Vor-Street; Hinweis, wie viele Turn-Entscheidungen in die C-Bet-Werte eingehen."""
import asyncio, sys
from playwright.async_api import async_playwright
URL='file://'+(sys.argv[1] if len(sys.argv)>1 else '/mnt/user-data/outputs/chip-compass.html')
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
          const S=hudFromLog('s'); const h=hudRender(S,'Test');
          LOG.length=0; keep.forEach(x=>LOG.push(x));
          return {cb:S.cb[2],fcb:S.fcb[2],dec:S.dec[2],txt:(h.match(/<p class="hudn">[^<]*Turn[^<]*/)||[''])[0].replace('<p class="hudn">','')};}""")
        print(r); print('Fehler',errs); await b.close()
asyncio.run(main())
