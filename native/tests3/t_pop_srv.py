# Server-Test Population-Modell: River-Spot, Gegner am Zug (pop "v") und Nutzer am Zug (pop "h")
import json, urllib.request, itertools
U='http://127.0.0.1:8377'
R='23456789TJQKA'; S='cdhs'
def card(s): return R.index(s[0])*4+S.index(s[1])
def post(p,b):
    r=urllib.request.Request(U+p,data=json.dumps(b).encode(),headers={'Content-Type':'application/json'}); return json.load(urllib.request.urlopen(r,timeout=600))
def get(p): return json.load(urllib.request.urlopen(U+p,timeout=600))
board=[card(x) for x in ['Kh','9d','5c','2s','7h']]
deck=[c for c in range(52) if c not in board]
def rng(f):
    out=[]
    for a,b in itertools.combinations(deck,2):
        ra,rb=max(a>>2,b>>2),min(a>>2,b>>2)
        if f(ra,rb,(a&3)==(b&3)): out.append([a,b,1.0])
    return out
# breite Ranges: Paare, Broadways, Kx, suited Connectors, ein paar Luft-Hände
wide=lambda ra,rb,s: ra==rb or rb>=8 or ra==11 or (s and ra-rb<=2) or (ra==12)
H=rng(wide)
def solve(pop,hero_first=True,hero=None):
    b={'board':board,'pot':20,'stack':[80,80],'bet':[0,0],'raises':0,'heroIP':False,'checked':False,
       'opts':[{'a':'check'},{'a':'bet','amt':15}],'H0':H,'H1':H,'hero':hero or H[0][:2],'budgetMs':4000,'quality':'normal'}
    if pop: b['pop']=pop
    j=post('/api/solve',b); return get(f"/api/result?id={j['id']}&mode=final")
g=solve(None); v=solve('v')
# Hände nach Stärke: einfache Klassen
def name(h): return R[h[0]>>2]+S[h[0]&3]+R[h[1]>>2]+S[h[1]&3]
diff=[(name(H[i]),g['strat'][1][i],v['strat'][1][i]) for i in range(len(H)) if abs(g['strat'][1][i]-v['strat'][1][i])>0.02]
print('Gegner am Zug: Hände mit geänderter Bet-Frequenz',len(diff),'von',len(H))
print(' Beispiele (GTO → Population):',[(n,round(a,2),round(c,2)) for n,a,c in diff[:8]])
tot=lambda r:sum(r['strat'][1])/len(H)
print(' Bet-Anteil gesamt GTO %.3f  Population %.3f'%(tot(g),tot(v)))
assert tot(v)<tot(g)
# Nutzer am Zug mit einem Bluff-Catcher (9x): EV gegen Population
hero=[card('9s'),card('8s')]
gh=solve(None,hero=hero); ph=solve('h',hero=hero)
print('Nutzer 98s: GTO ev',[round(x,2) for x in gh['ev']],'freq',[round(x,2) for x in gh['freq']])
print('            Pop ev',[round(x,2) for x in ph['ev']],'evG',[round(x,2) for x in ph['evG']],'freq',ph['freq'],'pop',ph.get('pop'))
assert ph.get('pop') and 'evG' in ph and abs(sum(ph['freq'])-1)<1e-6
print('ok')
