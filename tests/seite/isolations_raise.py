"""Gegen einen Open-All-in mit Spielern dahinter (Version 168): Call, Raise und All-in haben je einen eigenen EV, in dem die Spieler hinter
dir stecken. Prüft den Spot aus der Meldung des Nutzers, die Rechnung gegen eine Simulation, die Grenzen der Raise-Größe, Drill und „Spielen“."""
import asyncio

import cc
from playwright.async_api import async_playwright

RECHNUNG = """()=>{const bad=[],out=[]; setPlayers(9);
  const ix=n=>{for(let i=0;i<169;i++) if(clsName(i)===n) return i;};
  /* LJ 10 bb All-in, du am BTN mit 35 bb, SB 4, BB 20 */
  const st=[35,35,35,10,35,35,35,4,20], S=preSpot('open',6,st,3), alt=at(10,()=>solvePush(3)).call[0], i=ix('77');
  out.push('77 ohne Spieler dahinter '+alt.ev.call[i].toFixed(2)+', Call '+S.sp.ev.call[i].toFixed(2)+', All-in '+S.sp.ev.raise[i].toFixed(2));
  if(!(S.sp.ev.call[i]<alt.ev.call[i]-0.2)) bad.push('Spieler dahinter fehlen im Call');
  if([...S.sp.ev.call].every((x,k)=>Math.abs(x-S.sp.ev.raise[k])<1e-6)) bad.push('Call und All-in gleich');
  if(!(S.sp.weiter.call>S.sp.weiter.raise)) bad.push('nach dem Call geht öfter jemand mit');
  /* tief: Raise und All-in getrennt, zu großes All-in kostet */
  const T=preSpot('open',1,[10,100,99,98,97,96,95,94,93],0), e=T.sp.ev, j=ix('TT');
  out.push('TT tief: '+['call','raise','allin'].map(a=>a+' '+e[a][j].toFixed(2)).join(', '));
  if(!(e.call[j]>e.allin[j]+0.3)) bad.push('All-in tief zu gut');
  if(preSpotOptions(T).opts.map(o=>o.a).join()!=='fold,call,raise,allin') bad.push('Knöpfe tief');
  /* hinten hat niemand mehr als der All-in: Raise wäre dasselbe wie ein Call */
  if(preSpotOptions(preSpot('open',7,[35,35,35,10,35,35,35,35,9],3)).opts.length!==2) bad.push('Raise ohne Sinn');
  if(Math.abs(preSpot('open',8,Array(9).fill(12),3).sp.ev.call[i]-at(12,()=>solvePush(3)).call[2].ev.call[i])>0.02) bad.push('BB: niemand dahinter');
  /* Simulation: dieselben Strategien, echte Karten */
  for(const [n,a] of [['77','call'],['77','allin'],['AQo','call']]){const g=S.sp,x=g.zug.find(z=>z.a===a),h=ix(n),P=at(10,()=>solvePush(3)).push.r; let s=0,s2=0,c=0;
    for(let t=0;t<900000;t++){const u=new Set(),d=()=>{let k;do k=Math.random()*52|0;while(u.has(k));u.add(k);return k;};
      const x1=(h/13)|0,y1=h%13,H=x1===y1?[(12-x1)*4,(12-x1)*4+1]:[(12-Math.min(x1,y1))*4,(12-Math.max(x1,y1))*4+(x1<y1?0:1)]; H.forEach(k=>u.add(k));
      const O=[d(),d()]; if(Math.random()>=P[cls(O)]) continue;
      const pr={3:10,6:x.z},K={3:O,6:H}; let f=false; const L=x.m.map(()=>[d(),d()]);
      for(let q=0;q<L.length;q++){const m=x.m[q],k=cls(L[q]),r=Math.random();
        if(r<m.C[k]){pr[m.q]=m.zC;K[m.q]=L[q];break;} if(r<m.C[k]+m.J[k]){pr[m.q]=m.e;K[m.q]=L[q];if(Math.random()<m.k[h])pr[6]=m.e;else f=true;break;}}
      let v=-pr[6]; if(!f){const B=[d(),d(),d(),d(),d()],p=Object.keys(pr).map(Number); let vor=0,tot=1.5-p.reduce((w,y)=>w+posted(y),0);
        const R=Object.fromEntries(p.map(y=>[y,evalHand([...K[y],...B])]));
        for(const l of [...new Set(p.map(y=>pr[y]))].sort((w,y)=>w-y)){const I=p.filter(y=>pr[y]>=l); tot+=(l-vor)*I.length; vor=l;
          const mx=Math.max(...I.map(y=>R[y])),W=I.filter(y=>R[y]===mx); if(W.includes(6)) v+=tot/W.length; tot=0;}}
      s+=v;s2+=v*v;c++;}
    const m=s/c,se=Math.sqrt((s2/c-m*m)/c); out.push(`${n} ${a}: gerechnet ${x.u[h].toFixed(2)}, simuliert ${m.toFixed(2)} ± ${se.toFixed(2)}`);
    if(Math.abs(m-x.u[h])>0.2+3*se) bad.push('Simulation '+n+' '+a);}
  /* viele zufällige Tische: Zahlen und Anteile in Ordnung, Bewertung ohne Lücken */
  let mx=0; for(let t=0;t<120;t++){setPlayers(6+t%4); const v=Math.random()*(N-1)|0,h=v+1+(Math.random()*(N-1-v)|0),s=Array.from({length:N},()=>Math.round(3+Math.random()*(t%2?100:25))); s[v]=5+Math.random()*9|0;
    const t0=performance.now(),Q=preSpot('open',h,s,v); mx=Math.max(mx,performance.now()-t0);
    for(let k=0;k<169;k++){const r=Q.sp.r[k],c=Q.sp.c[k],z=Q.sp.k?Q.sp.k[k]:0; if(!(r>=0&&c>=0&&r+c<=1.051&&z<=r+1e-6)) bad.push(['Anteile',s,v,h,k,r,c,z]);
      if(k%12===0) for(const o of preSpotOptions(Q).opts){const X=preSpotExt(Q,k),g=gradeMine(Q.sp,k,o.a,X),ht=evLine(g,Q.rl)+extraNote(o.a,g.q,X)+mixHTML(g.fr,Q.rl,Q.sp.kl)+chartKeySp(Q.sp,Q.rl);
        if(!(g.loss>=0)||/NaN|undefined/.test(ht)) bad.push(['Bewertung',s,v,h,k,o.a,ht.slice(0,300)]);}}}
  out.push('langsamster Spot '+Math.round(mx)+' ms'); setPlayers(6);
  return {out,bad:bad.slice(0,6)};}"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1700, 'height': 1000})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(cc.PAGE + '#drill')
        await pg.wait_for_timeout(1000)
        r = await pg.evaluate(RECHNUNG)
        for l in r['out']:
            print(l)
        bad = r['bad']
        # Drill mit genau diesem Spot
        await pg.evaluate("""()=>{setPlayers(9); let i=0; while(clsName(i)!=='77') i++; const S=preSpot('open',6,[35,35,35,10,35,35,35,4,20],3);
          document.querySelector('#d-acts').innerHTML=''; drillId++; void drillPre(drillId,0,{S,hand:[20,21],idx:i,close:true});}""")
        await pg.click('#d-acts button:has-text("Call")')
        await pg.wait_for_timeout(400)
        t = await pg.inner_text('#v-drill')
        await pg.screenshot(path=cc.out('spieler_dahinter.png'))
        if 'Die Spieler hinter dir sind eingerechnet' not in t:
            bad.append('Hinweis fehlt')
        # „Spielen“ mit kurzen Stacks, damit oft jemand vor dir All-in geht
        await pg.evaluate("SET.icm.on=false; SET.L.s.rand=true; SET.L.s.stack=30; saveSet(); show('spielen')" if await pg.evaluate("typeof show==='function'") else "location.hash='spielen'")
        await pg.wait_for_timeout(500)
        for _ in range(60):
            await pg.evaluate(cc.CLICK, '#p-acts')
            await pg.wait_for_timeout(60)
        if errs or bad:
            print('FEHLGESCHLAGEN', bad, errs)
        await b.close()


asyncio.run(main())
