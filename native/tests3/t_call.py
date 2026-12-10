import json, urllib.request
B='http://127.0.0.1:8377'
def post(p,b):
    r=urllib.request.Request(B+p,data=json.dumps(b).encode(),headers={'Content-Type':'application/json','Origin':B}); return json.load(urllib.request.urlopen(r,timeout=600))
def get(p): return json.load(urllib.request.urlopen(B+p,timeout=600))
R='23456789TJQKA'
def card(s): return R.index(s[0])*4+'shdc'.index(s[1])
board=[card('Js'),card('Ac'),card('2h')]
def combos(hands):
    out=[]
    for a in range(52):
        for b in range(a+1,52):
            if a in board or b in board: continue
            ra,rb=R[a>>2],R[b>>2]; hi,lo=(ra,rb) if (a>>2)>(b>>2) else (rb,ra)
            s=(a&3)==(b&3); name=hi+lo+('' if ra==rb else ('s' if s else 'o'))
            if name in hands or (hi+lo) in hands: out.append([a,b,1.0])
    return out
hero=combos({'AA','KK','QQ','AK','AQs','KQs','A5s','A4s','JJ'})
vil=combos({'TT','JJ','QQ','AQ','AJs','KQs','KJs','QJs','99','ATs'})
h=[card('Qh'),card('Kh')]
q=dict(board=board,pot=62.5,stack=[17,1.5],bet=[0,15.5],raises=1,heroIP=True,checked=False,opts=[{'a':'fold'},{'a':'call'},{'a':'raise','to':17}],H0=hero,H1=vil,hero=sorted(h),budgetMs=8000,quality='normal',maxIt=int(__import__('os').environ.get('MAXIT','1000')))
r=post('/api/solve',q); res=get(f"/api/result?id={r['id']}&mode=final&wait=60000")
hi=None
for i,c in enumerate(hero):
    if sorted(c[:2])==sorted(h): hi=i
print('it',res.get('it'),'expl',res.get('expl'))
print('strat KQhh',[round(x[hi],3) for x in res['strat']],'ev',[round(x[hi],2) for x in res['ev']] if isinstance(res['ev'][0],list) else res.get('ev'))
print(list(res.keys()))
