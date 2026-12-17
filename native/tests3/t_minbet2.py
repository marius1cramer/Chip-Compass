# Version 108: gleiche Raise-Regeln für alle Flop-Bets, Weiterrechnen bei großem Abstand (Budget 15 s wie im Drill)
import json, urllib.request, itertools, time, sys
exec(open('/home/claude/work/t_minbet.py').read().split("budget=int")[0])
pot=5.5; amts=[]
for f in [0.1,0.33,0.75,1.25,2.5]:
    a=max(1,round(pot*f*2)/2)
    if not amts or a>amts[-1]: amts.append(a)
opts=[{'a':'check'}]+[{'a':'bet','amt':a} for a in amts]
for hero in (['Ks','5s'],['Ts','9s']):
    b={'board':board,'pot':pot,'stack':[97.25,97.25],'bet':[0,0],'raises':0,'heroIP':False,'checked':False,'opts':opts,'H0':BB,'H1':BTN,'hero':[card(h) for h in hero],'budgetMs':15000,'quality':'normal'}
    t=time.time(); j=post('/api/solve',b); r=get(f"/api/result?id={j['id']}&mode=final"); ev=r['ev']
    print(f"{''.join(hero)}: EV ggü Check {[round(x-ev[0],2) for x in ev]} | Freq {[round(x,2) for x in r['freq']]} | it {r.get('it')} | Abstand {r['expl']:.1f} % Pot | {time.time()-t:.0f}s (Budget 15 s)")
