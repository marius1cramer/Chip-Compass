# Welche Population-Regel macht am Flop die Bet besser als den Check? (A♦Q♥ auf 9♠6♦3♣, OOP, Pot 17)
import json, urllib.request, itertools, sys
U='http://127.0.0.1:8377'; R='23456789TJQKA'; S='cdhs'
card=lambda s:R.index(s[0])*4+S.index(s[1])
def post(p,b):
    r=urllib.request.Request(U+p,data=json.dumps(b).encode(),headers={'Content-Type':'application/json'}); return json.load(urllib.request.urlopen(r,timeout=900))
get=lambda p:json.load(urllib.request.urlopen(U+p,timeout=900))
board=[card(x) for x in ['9s','6d','3c']]; deck=[c for c in range(52) if c not in board]
def rng(f):
    return [[a,b,1.0] for a,b in itertools.combinations(deck,2) if f(max(a>>2,b>>2),min(a>>2,b>>2),(a&3)==(b&3))]
H0=rng(lambda a,b,s: a==b or b>=8 or (s and (a==12 or a-b<=2)) or a==12)          # OOP (Aggressor-ähnlich)
H1=rng(lambda a,b,s: (a==b) or (b>=7) or (s and a-b<=3) or (a>=10 and b>=5))       # IP Caller
b={'board':board,'pot':17,'stack':[85,85],'bet':[0,0],'raises':0,'heroIP':False,'checked':False,
   'opts':[{'a':'check'},{'a':'bet','amt':5.5},{'a':'bet','amt':12.5}],'H0':H0,'H1':H1,'hero':[card('Ad'),card('Qh')],'budgetMs':int(sys.argv[2]),'quality':'normal','pop':'h'}
j=post('/api/solve',b); r=get(f"/api/result?id={j['id']}&mode=final")
f=lambda v:' / '.join('%+.2f'%x for x in v)
print(f"Regeln {sys.argv[1]:>2}: GTO-EV {f(r['evG'])} | Pop-EV {f(r['ev'])} | Gewinn {f([a-g for a,g in zip(r['ev'],r['evG'])])} | GTO-Freq {f(r['freqG'])} | expl {r.get('expl')}")
