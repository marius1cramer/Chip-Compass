# Gegner-Rechnung am Flop: 3 Optionen (alt) gegen 7 Optionen (neu), gleiche Zeit; Iterationen und Genauigkeit
import json, urllib.request, itertools, time
U='http://127.0.0.1:8377'; R='23456789TJQKA'; S='cdhs'
card=lambda s:R.index(s[0])*4+S.index(s[1])
def post(p,b):
    r=urllib.request.Request(U+p,data=json.dumps(b).encode(),headers={'Content-Type':'application/json'}); return json.load(urllib.request.urlopen(r,timeout=900))
get=lambda p:json.load(urllib.request.urlopen(U+p,timeout=900))
board=[card(x) for x in ['Ks','7d','2c']]; deck=[c for c in range(52) if c not in board]
rng=lambda f:[[a,b,1.0] for a,b in itertools.combinations(deck,2) if f(max(a>>2,b>>2),min(a>>2,b>>2),(a&3)==(b&3))]
H0=rng(lambda a,b,s: a==b or b>=8 or (s and (a==12 or a-b<=2)) or a==12)
H1=rng(lambda a,b,s: (a==b) or (b>=7) or (s and a-b<=3) or (a>=10 and b>=5))
pot=6.5
for name,fr in [('alt 3',[0.33,0.75]),('neu 7',[0.1,0.33,0.75,1.25,2.5])]:
    opts=[{'a':'check'}]+[{'a':'bet','amt':max(1,round(pot*f*2)/2)} for f in fr]+([{'a':'bet','amt':97}] if len(fr)>2 else [])
    b={'board':board,'pot':pot,'stack':[97,97],'bet':[0,0],'raises':0,'heroIP':False,'checked':False,'opts':opts,'H0':H0,'H1':H1,'hero':[card('Ad'),card('Qh')],
       'budgetMs':6000,'cap':[110,110,200],'minIt':[25,20,60],'quality':'normal'}
    t=time.time(); j=post('/api/solve',b); r=get(f"/api/result?id={j['id']}&mode=final")
    print(name,'Optionen',len(opts),'| Zeit %.1fs'%(time.time()-t),'| Iterationen',r.get('it'),'| Abstand zu GTO %.2f %% Pot'%r['expl'],'| Knoten',r.get('nodes'),'| MB %.0f'%r.get('mb',0))
