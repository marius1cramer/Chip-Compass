# Flop mit 10-%-Bet: Gegner bekommt gegen die kleine Bet eine Raise-Option; EV-Vergleich der Größen
import json, urllib.request, itertools
U='http://127.0.0.1:8377'; R='23456789TJQKA'; S='cdhs'
card=lambda s:R.index(s[0])*4+S.index(s[1])
def post(p,b):
    r=urllib.request.Request(U+p,data=json.dumps(b).encode(),headers={'Content-Type':'application/json'}); return json.load(urllib.request.urlopen(r,timeout=900))
get=lambda p:json.load(urllib.request.urlopen(U+p,timeout=900))
board=[card(x) for x in ['Ks','7d','2c']]; deck=[c for c in range(52) if c not in board]
rng=lambda f:[[a,b,1.0] for a,b in itertools.combinations(deck,2) if f(max(a>>2,b>>2),min(a>>2,b>>2),(a&3)==(b&3))]
H0=rng(lambda a,b,s: a==b or b>=8 or (s and (a==12 or a-b<=2)) or a==12)
H1=rng(lambda a,b,s: (a==b) or (b>=7) or (s and a-b<=3) or (a>=10 and b>=5))
pot=17; amts=[max(1,round(pot*f*2)/2) for f in (0.1,0.33,0.75)]
b={'board':board,'pot':pot,'stack':[85,85],'bet':[0,0],'raises':0,'heroIP':True,'checked':True,
   'opts':[{'a':'check'}]+[{'a':'bet','amt':a} for a in amts],'H0':H0,'H1':H1,'hero':[card('Ad'),card('Qh')],'budgetMs':20000,'quality':'normal','study':True}
j=post('/api/solve',b); r=get(f"/api/result?id={j['id']}&mode=final")
print('Größen',amts,'| Range-Häufigkeit', [round(sum(x)/len(x),3) for x in r['strat']],'| EV A♦Q♥',[round(x,2) for x in r['ev']],'| expl',round(r['expl'],2))
# Antwort des Gegners auf die 10-%-Bet (Knoten nach Aktion 1)
n=post('/api/node',{'id':j['id'],'path':[1]})
print('Gegner gegen 10 %:',[a.get('label') or a for a in n.get('acts',[])][:6])
