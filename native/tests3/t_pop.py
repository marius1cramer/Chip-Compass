# Exploit-Modus Preflop: Exploit-Charts gegen GTO vergleichen, Drill mit der Einstellung durchklicken
import asyncio, time
from playwright.async_api import async_playwright
URL='file:///mnt/user-data/outputs/chip-compass.html'
JS="""()=>{setPlayers(6); setStack(100); const W=i=>(((i/13)|0)===i%13)?6:((i/13)|0)<i%13?4:12;
  const sh=(sp)=>{let r=0,c=0,t=0; for(let i=0;i<169;i++){r+=sp.r[i]*W(i); c+=(sp.c?sp.c[i]:0)*W(i); t+=W(i);} return [Math.round(r/t*1000)/10,Math.round(c/t*1000)/10];};
  const out={}, P=(name,sp)=>{const ps=popSpot(sp,{S:100}); out[name]={gto:sh(sp),pop:sh(ps)};};
  P('RFI BTN',rfiSpot(3)); P('RFI SB',rfiSpot(4)); P('RFI UTG',rfiSpot(0));
  P('BTN gegen CO-Open',vsOpenSpot(3,2)); P('BB gegen BTN-Open',vsOpenSpot(5,3));
  P('CO-Open gegen BTN-3-Bet',vs3betSpot(2,3)); P('UTG-Open gegen BB-3-Bet',vs3betSpot(0,5));
  P('BTN-3-Bet gegen CO-4-Bet',vs4Spot(3,2));
  const ps=popSpot(vs4Spot(3,2),{S:100}); const name=i=>clsName(i);
  const callJJ=[name(42),ps.r[42],ps.c[42]],callAQs=[name(2),ps.r[2],ps.c[2]];
  return {out,callJJ,callAQs};}"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1280,'height':1000}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto(URL+'#drill'); await pg.wait_for_timeout(1200)
        r=await pg.evaluate(JS)
        print('Raise % / Call % (GTO → Population-Exploit):')
        for k,v in r['out'].items(): print(f'  {k:28s} GTO {v["gto"]}  Exploit {v["pop"]}')
        print('  gegen 4-Bet JJ',r['callJJ'],' AQs',r['callAQs'])
        print('nav:',await pg.evaluate("()=>[...document.querySelectorAll('nav a')].map(a=>a.textContent).join(' ')"))
        # Drill mit Exploit-Einstellung: Einstellung über die Oberfläche setzen
        await pg.evaluate("()=>{document.querySelector('#d-loc').open=true; return 1;}")
        await pg.click('#d-loc input[data-k="pop"]'); await pg.wait_for_timeout(800)
        print('Einstellung:',await pg.evaluate("()=>[SET.L.d.pop, document.querySelector('#d-loc summary').textContent]"))
        t=time.time(); n=0; notes=0
        while time.time()-t<45:
            r=await pg.evaluate("""()=>{const bs=[...document.querySelectorAll('#d-acts button')].filter(b=>!b.disabled);
              const nx=bs.find(b=>/Nächste|Weiter/.test(b.textContent)); if(nx){nx.click(); return 'next';}
              if(bs.length){bs[Math.floor(Math.random()*bs.length)].click(); return 'act';} return 'none';}""")
            await pg.wait_for_timeout(250)
            if r=='act':
                n+=1
                if 'Exploit gegen die Population' in (await pg.inner_text('#d-fb')): notes+=1
        print('Drill-Entscheidungen',n,'davon mit Exploit-Hinweis',notes)
        await pg.screenshot(path='/home/claude/work/pop_drill.png')
        print('errors',errs[:5]); await b.close()
asyncio.run(main())
