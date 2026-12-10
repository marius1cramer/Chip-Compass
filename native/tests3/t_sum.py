import json, urllib.request, time
B='http://127.0.0.1:8377'
def post(p,b):
    r=urllib.request.Request(B+p,data=json.dumps(b).encode(),headers={'Content-Type':'application/json','Origin':B}); return json.load(urllib.request.urlopen(r,timeout=600))
def get(p): return json.load(urllib.request.urlopen(B+p,timeout=600))
R='23456789TJQKA'
def card(s): return R.index(s[0])*4+'shdc'.index(s[1])
board=[card('As'),card('Ks'),card('Js')]
def rng(minr):
    return [[a,b,1.0] for a in range(52) for b in range(a+1,52) if a not in board and b not in board and ((a>>2)==(b>>2) or min(a>>2,b>>2)>=minr)]
for pre,study in [(True,False),(False,True)]:
    q=dict(board=board,pot=5.5,stack=[97.5,97.5],bet=[0,0],raises=0,heroIP=False,checked=False,opts=[],H0=rng(6),H1=rng(7),summary=True,budgetMs=8000,target=1,maxIt=20000,quality='normal',study=study)
    if pre: q['prefetch']=True
    r=post('/api/solve',q); res=get(f"/api/result?id={r['id']}&mode=final&wait=60000")
    s=res['summary']; print('pre',pre,'it',res['it'],'ev',s['ev'],'sum',sum(s['ev']),'pot',s['pot'],'eq',s['eq'])
    if study:
        v=post('/api/node',{'id':r['id'],'path':[]})
        w=lambda p: sum(a*b for a,b in zip(v['reach%d'%p],v['ev%d'%p]))/sum(v['reach%d'%p])
        print('node ev',w(0),w(1))
