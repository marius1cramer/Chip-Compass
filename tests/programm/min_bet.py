# Flop-Spot wie im Screenshot (OOP zuerst, Pot 5,5): EVs der Bet-Größen, Iterationen und Genauigkeit
import cc
import json, urllib.request, itertools, time, sys
U=cc.SERVER; R='23456789TJQKA'; S='cdhs'
card=lambda s:R.index(s[0])*4+S.index(s[1])
def post(p,b):
    r=urllib.request.Request(U+p,data=json.dumps(b).encode(),headers={'Content-Type':'application/json'}); return json.load(urllib.request.urlopen(r,timeout=900))
get=lambda p:json.load(urllib.request.urlopen(U+p,timeout=900))
board=[card(x) for x in ['Kd','8c','3h']]; deck=[c for c in range(52) if c not in board]
rng=lambda f:[[a,b,1.0] for a,b in itertools.combinations(deck,2) if f(max(a>>2,b>>2),min(a>>2,b>>2),(a&3)==(b&3))]
BB=rng(lambda a,b,s: a==b or (s) or b>=6 or (a>=10 and b>=3))          # breite BB-Verteidigung
BTN=rng(lambda a,b,s: a==b or (s and (a>=8 or a-b<=2)) or b>=7 or (a==12 and b>=3))
ART=sys.argv[1] if len(sys.argv)>1 else 'neu'; budget=int(sys.argv[2]) if len(sys.argv)>2 else 6000; pot=5.5
fr=[0.1,0.33,0.75,1.25,2.5] if ART=='neu' else [0.33,0.5,0.75,1.25,2.5]
amts=[]
for f in fr:
    a=max(1,round(pot*f*2)/2)
    if not amts or a>amts[-1]: amts.append(a)
opts=[{'a':'check'}]+[{'a':'bet','amt':a} for a in amts]
for hero in (['Ks','5s'],['Ts','9s'],['Ks','Qs']):
    b={'board':board,'pot':pot,'stack':[97.25,97.25],'bet':[0,0],'raises':0,'heroIP':False,'checked':False,'opts':opts,'H0':BB,'H1':BTN,'hero':[card(h) for h in hero],'budgetMs':budget,'quality':'normal'}
    t=time.time(); j=post('/api/solve',b); r=get(f"/api/result?id={j['id']}&mode=final")
    ev=r['ev']; print(f"{ART:4s} {''.join(hero)}: Größen {amts} | EV ggü Check {[round(x-ev[0],2) for x in ev]} | Freq {[round(x,2) for x in r['freq']]} | it {r.get('it')} | Abstand {r['expl']:.1f} % Pot | {time.time()-t:.0f}s")
