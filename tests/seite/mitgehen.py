"""Mehrere Spieler hinter dir gehen bei All-ins mit (Version 169): Side Pots, EV gegen mehrere All-ins, ganze Hände."""
import asyncio

import cc
from playwright.async_api import async_playwright

RECHNUNG = """()=>{const bad=[],out=[]; setPlayers(6);
  const gl=(a,b,t)=>{if(a.some((x,i)=>Math.abs(x-b[i])>1e-9)) bad.push(t+' '+a.join('/'));};
  /* Platz 0 gefoldet mit 2; 1 = 5 bb beste Hand, 2 = 10 bb zweitbeste, 3 = 20 bb: Rest geht zurück */
  gl(sidePots([2,5,10,20],[1,2,3],{1:9,2:5,3:1}),[0,17,10,10],'Side Pots');
  gl(sidePots([1,8,8,8],[1,2,3],{1:7,2:7,3:1}),[0,12.5,12.5,0],'geteilt');
  /* zu zweit muss die Simulation zur genauen Equity-Tabelle passen */
  tables(); const ix=n=>{for(let i=0;i<169;i++) if(clsName(i)===n) return i;}, R=at(10,()=>solvePush(2)).push.r;
  const e=eqVs(R)[ix('TT')], soll=e*21-10+0.5, ist=mitEV(4,[32,33],[{p:2,r:R,z:10}],[10,10,10,10,10,10],[0,0,10,0,0.5,1],40000);
  out.push('TT im SB gegen 10 bb: Tabelle '+(e*21-10+0.5).toFixed(2)+', simuliert '+ist.toFixed(2)); if(Math.abs(soll-ist)>0.35) bad.push('mitEV zu zweit');
  const t0=performance.now(), a=mitRange(4,[{p:2,r:R,z:10},{p:3,r:R,z:10}],Array(6).fill(10),[0,0,10,10,0.5,1]); out.push('Range gegen zwei All-ins: '+(pctOf(a)*100).toFixed(1)+' % in '+Math.round(performance.now()-t0)+' ms');
  function pctOf(r){let s=0;for(let i=0;i<169;i++){const x=(i/13)|0,y=i%13;s+=r[i]*(x===y?6:x<y?4:12);}return s/1326;}
  if(!(a[ix('AA')]===1&&a[ix('72o')]===0&&pctOf(a)<0.25)) bad.push('Range gegen zwei');
  return {out,bad};}"""

# ganze Hände: immer eine der offensiveren Aktionen, ohne Pausen
SPIEL = """async()=>{const n={h:0,viele:0,drei:[],alt:0}, bad=[]; window.setTimeout=(f=>(g,ms,...a)=>f(g,0,...a))(window.setTimeout);
  SET.icm.onP=false; SET.icm.on=false; Object.assign(SET.L.s,{rand:true,stack:12,close:false,all:true,flop:false}); setPlayers(9); playHand();
  const t0=performance.now();
  while(performance.now()-t0<60000){await new Promise(r=>setTimeout(r,0)); const nx=document.querySelector('#p-acts button.act.next');
    if(nx){n.h++; if(n.h%12===0) SET.L.s.stack=[7,12,18,30][n.h/12%4]; const t=document.querySelector('#p-info').textContent, l=[...document.querySelectorAll('#p-log li')].map(z=>z.textContent).join(' | '); if(/NaN|undefined/.test(t+l)) bad.push(t+l);
      if(/Showdown zu/.test(t)){n.viele++; if(n.drei.length<4) n.drei.push(l.replace(/\\n+/g,' | '));}
      nx.click(); continue;}
    const b=[...document.querySelectorAll('#p-acts button.act:not([disabled])')]; if(!b.length) continue;
    const w=n.h%2?/Call/:/All-in/, k=b.filter(x=>w.test(x.innerText)); if(!k.length) k.push(...b.filter(x=>/All-in|Call/.test(x.innerText))); (k.length?k[Math.random()*k.length|0]:b[0]).click();}
  return {n,bad:bad.slice(0,3)};}"""

# dasselbe im Turnier: Chips bleiben erhalten, Texte vollständig
ICM = """async()=>{const n={h:0,viele:0,dec:0,drei:[]}, bad=[]; Object.assign(SET.L.s,{close:false,all:true,flop:false}); saveSet(); playHand();
  const t0=performance.now();
  while(performance.now()-t0<60000){await new Promise(r=>setTimeout(r,0)); const nx=document.querySelector('#p-acts button.act.next');
    if(nx){n.h++; const t=document.querySelector('#p-info').textContent, l=[...document.querySelectorAll('#p-log li')].map(z=>z.textContent).join(' | '), L=ICMLOG.L[ICMLOG.L.length-1];
      const S=x=>x.reduce((a,b)=>a+b,0), st=ICM_KEEP.map(x=>S(x.d.st)); if(L&&L.end&&!st.some(x=>Math.abs(x-S(L.end.fin))<0.05)) bad.push('Chips '+JSON.stringify(L.end)+l);
      if(/NaN|undefined/.test(t+l)) bad.push(t+l); if(L&&L.end&&L.end.fin.some(x=>x<-0.01)) bad.push('minus '+l);
      if(/mehrere|gehen mit/.test(document.querySelector('#p-chart').textContent)) n.dec++;
      if(/Showdown zu/.test(t)){n.viele++; if(n.drei.length<12) n.drei.push(l);} nx.click(); continue;}
    const b=[...document.querySelectorAll('#p-acts button.act:not([disabled])')]; if(!b.length) continue;
    const w=n.h%2?/Call/:/All-in/, k=b.filter(x=>w.test(x.innerText)); if(!k.length) k.push(...b.filter(x=>/All-in|Call/.test(x.innerText))); (k.length?k[Math.random()*k.length|0]:b[0]).click();}
  return {n,bad:bad.slice(0,3)};}"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 420, 'height': 900})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE + '#spielen')
        await pg.wait_for_timeout(800)
        r = await pg.evaluate(RECHNUNG)
        print('\n'.join(r['out']))
        bad = r['bad']
        s = await pg.evaluate(SPIEL)
        print(s['n']['h'], 'Hände, davon', s['n']['viele'], 'mit mindestens drei Spielern im Showdown')
        print('\n'.join(s['n']['drei']))
        bad += s['bad']
        if not s['n']['viele']:
            bad.append('nie zu dritt')
        await pg.set_viewport_size({'width': 1400, 'height': 1000})
        await pg.wait_for_timeout(1000)
        s = await pg.evaluate(ICM)
        print('Turnier:', s['n']['h'], 'Hände, davon', s['n']['viele'], 'mit mindestens drei Spielern im Showdown')
        print('\n'.join(s['n']['drei']))
        bad += s['bad']
        if not s['n']['viele']:
            bad.append('Turnier: nie zu dritt')
        if errs or bad:
            print('FEHLGESCHLAGEN', bad, errs[:3])
        await b.close()

asyncio.run(main())
