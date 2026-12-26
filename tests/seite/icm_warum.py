# Version 139: „Warum?“ nach Turnier-Entscheidungen. Preflop über viele Situationen gegen die Lösung geprüft, ab dem Flop im Browser-Solver
import cc
import asyncio
import re
from playwright.async_api import async_playwright

# Jede Situation, jeder Spot, einige Hände: Texte ohne Lücken, und die Zahlen passen zu den EVs der Lösung
PRE = """()=>{
  const ids=Object.keys(ICMD.sc).filter((_,i)=>i%9===0), bad=[], shown=[], n={texte:0,allin:0,bluff:0,call:0,folds:0,dreht:0}; let ms=0;
  const zahl=(t,re)=>{const m=re.exec(t); return m?+m[1]/100:null};
  for(const id of ids){
    const X=icmLoad(id);
    let t0=performance.now(); const C=icmChips(X); ms=Math.max(ms,performance.now()-t0);
    for(let h=0;h<X.n;h++) for(const S of icmSpots(X,h,['rfi','open','3bet','4bet'])){
      if(S.w<1e-3) continue;
      const vil=S.t==='rfi'?-1:h===S.o?S.k:S.o, T=atN(X.n,()=>newTable(h,X.d.st)), st=X.d.st, cap=(p,x)=>Math.min(x,st[p]-(p===X.n-1?1:0)), put=(p,to)=>{T.pot+=to-T.seats[p].bet;T.seats[p].bet=to};
      T.pot=2.5; if(S.t!=='rfi') put(S.o,S.a.jam?cap(S.o,1e9):S.a.os); if(S.t==='3bet') put(S.k,S.key[0]==='J'?cap(S.k,1e9):S.x.tb); if(S.t==='4bet'){put(S.k,S.x.tb);put(S.o,cap(S.o,1e9))}
      const nd=icmNode(X,S,h,T), V=X.val[S.key].u, bb=icmBB(X.tr,h);
      for(const i of [0,14,40,70,95,113,140,168]){
        for(const o of nd.opts){
          const html=nd.judge(i,o).html, t=html.slice(html.indexOf('class="why"')).replace(/<[^>]*>/g,' ').replace(/\\s+/g,' ');
          n.texte++; if(/In Chips (wäre|läge)/.test(t)) n.dreht++;
          if(!html.includes('class="why"')||/NaN|undefined|Infinity|null|–/.test(t)) bad.push([id,S.key,i,t.slice(0,300)]);
          const need=zahl(t,/Dafür brauchst du (-?\\d+) %/), eq=zahl(t,/gegen seine Range (\\d+) %/);
          if(need!==null){ n.allin++; const ev=(V[1][i]-V[0][i])/bb, hinten=S.t==='open'&&S.x.nb>0;
            if(need<0||need>1.0001) bad.push(['nötige Equity',id,S.key,i,t]);
            if(!hinten&&Math.abs(eq-need)>0.012&&(eq>need)!==(ev>0)) bad.push(['Equity passt nicht zum EV',id,S.key,i,ev,t]);
            const cn=zahl(t,/in Chips (\\d+) %/), ce=C.val[S.key][1][i]-C.val[S.key][0][i];
            if(cn!==null&&!hinten&&Math.abs(eq-cn)>0.012&&(eq>cn)!==(ce>0)) bad.push(['Chips passen nicht',id,S.key,i,ce,t]); }
          const cn=zahl(t,/musst du im Schnitt (\\d+) % vom Pot/), cm=zahl(t,/schafft geschätzt (\\d+) %/);
          if(cn!==null){ n.call++; const q=S.acts.indexOf('C'), ev=(V[q][i]-V[0][i])/bb, hinten=S.t==='open'&&S.x.nb>0;
            if(!hinten&&cm>0&&cm<1&&Math.abs(cm-cn)>0.012&&(cm>cn)!==(ev>0)) bad.push(['Potanteil passt nicht zum EV',id,S.key,i,ev,t]); }
          const nf=zahl(t,/nötig wären (\\d+) %/), ff=zahl(t,/folde[nt] zu (\\d+) %/);
          if(nf!==null&&'RTJ'.includes(o.q)){ n.folds++; const ev=(V[o.qi][i]-V[0][i])/bb; if(nf>1.0001||Math.abs(nf-ff)>0.012&&(ff>nf)!==(ev>0)) bad.push(['Folds passen nicht zum EV',id,S.key,i,ev,nf,ff,t]); }
          /* SB All-in gegen BB: Folds × Pot + Rest × Showdown muss den EV ergeben */
          if(S.t==='rfi'&&h===X.n-2&&o.q==='J'){ n.bluff++; const r=whyReply(X,S,'J',i), A=X.tr.opens[h].acts.find(y=>y.a==='J'), x=A.k[X.n-1];
            const v=r.fold*A.steal[h]+(1-r.fold)*(x.AK[h]+(r.eq||0)*(x.AO[h]-x.AK[h])), u=V[o.qi][i];
            if(Math.abs(v-u)/bb>0.02) bad.push(['All-in Rechnung',id,S.key,i,v/bb,u/bb]); }
          if(shown.length<400&&Math.random()<0.02) shown.push([X.d.ph,S.t,TABLES[X.n][h],clsName(i),o.label,t]);
        }
      }
    }
  }
  return {n,ms:Math.round(ms),bad:bad.slice(0,6),nbad:bad.length,shown};
}"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs, bad = [], []
        pg = await b.new_page(viewport={'width': 1600, 'height': 900})
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto(cc.PAGE + '#drill')
        await pg.wait_for_timeout(700)
        r = await pg.evaluate(PRE)
        print(r['n'], 'Chips je Situation höchstens', r['ms'], 'ms', 'Fehler', r['nbad'])
        for x in r['shown'][::max(1, len(r['shown']) // 25)]:
            print('  ', x)
        if r['nbad'] or r['n']['allin'] < 100 or r['n']['dreht'] < 20:
            bad.append(r['bad'])
        # Drill: preflop und ab dem Flop, Bewertung mit „Warum?“
        await pg.evaluate("window.__fast=true; SET.L.d.auto=true; ICMS().on=true; saveSet(); syncSetUI(); void newDrill()")
        for s, want in (('pre', 12), ('0', 4), ('1', 6), ('2', 8)):
            await pg.evaluate(f"ICMS().st=['{s}']; saveSet(); icmUI(); void newDrill()")
            for i in range(want):
                await pg.wait_for_selector('#d-acts button:not(.next)', timeout=45000)
                bs = await pg.query_selector_all('#d-acts button')
                await bs[i % len(bs)].click()
                await pg.wait_for_selector('#d-acts button.next', timeout=45000)
                t = await pg.inner_text('#d-fb')
                if not re.search(r'EV-Verlust: [\d,]+ bb.* mit ICM', t) or 'Warum?' not in t or re.search('NaN|undefined|Infinity', t):
                    bad.append((s, t[:400]))
                if i < 2:
                    print(s, t.split('Warum?')[-1].replace('\n', ' '))
                    await pg.screenshot(path=cc.out(f'warum_{s}_{i}.png'))
                await pg.click('#d-acts button.next')
        # Cash-Drill ohne „Warum?“
        await pg.click('#d-game [data-g=cash]')
        await pg.wait_for_selector('#d-acts button:not(.next)')
        await pg.click('#d-acts button')
        await pg.wait_for_selector('#d-acts button.next')
        if 'Warum?' in await pg.inner_text('#d-fb'):
            bad.append('Warum im Cash-Drill')
        # Tab „ICM“: Erklärung statt „So wird bewertet“
        await pg.evaluate("location.hash='#spielen'; SET.skipEq=0; ")
        await pg.wait_for_timeout(500)
        await pg.evaluate('void playHand()')
        await pg.wait_for_selector('#p-table .icmh')
        why = None
        for i in range(400):   # Text und Zustand in einem Schritt lesen, sonst ist die nächste Hand schon dran
            await pg.wait_for_selector('#p-acts button', timeout=45000)
            why = await pg.evaluate("()=>{const w=document.querySelector('#p-fb .why'); return w&&w.offsetParent?w.innerText:null}")
            if why:
                break
            await pg.click('#p-acts button:last-child')
            await pg.wait_for_timeout(100)
        await pg.screenshot(path=cc.out('warum_tab.png'), full_page=True)
        if not why or not why.startswith('Warum?') or await pg.is_visible('#v-spielen summary:has-text("So wird bewertet")'):
            bad.append(('Tab ICM', why))
        print('ALLES OK' if not bad and not errs else 'FEHLGESCHLAGEN', bad[:4], errs[:3])
        await b.close()

asyncio.run(main())
