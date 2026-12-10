import json, urllib.request, time, itertools, random, subprocess, os, sys
B='http://127.0.0.1:8377'
def post(p,b): 
    r=urllib.request.Request(B+p,data=json.dumps(b).encode(),headers={'Content-Type':'application/json','Origin':B}); return json.load(urllib.request.urlopen(r,timeout=600))
def get(p): return json.load(urllib.request.urlopen(B+p,timeout=600))
R='23456789TJQKA'
def card(s): return R.index(s[0])*4+'cdhs'.index(s[1])
board=[card(x) for x in sys.argv[1].split()] if len(sys.argv)>1 else [card('Ks'),card('7h'),card('2d')]
def rng(minr):
    out=[]
    for a in range(52):
        for b in range(a+1,52):
            if a in board or b in board: continue
            ra,rb=a>>2,b>>2
            if ra==rb or min(ra,rb)>=minr: out.append([a,b,1.0])
    return out
H0=rng(7);H1=rng(8)
q=dict(board=board,pot=6,stack=[97,97],bet=[0,0],raises=0,heroIP=False,checked=False,opts=[],H0=H0,H1=H1,study=True,summary=True,budgetMs=20000,target=0.5,maxIt=300)
t=time.time(); r=post('/api/solve',q); jid=r['id']
res=get(f'/api/result?id={jid}&mode=final&wait=60000'); print('solve',round(time.time()-t,1),'s it',res.get('it'),'expl',res.get('expl'))
print('summary',json.dumps(res.get('summary'))[:400])
t=time.time(); v=post('/api/node',{'id':jid,'path':[]}); print('root',round(time.time()-t,2),'s',v['type'],v['player'],v['acts'],len(v['h0']),len(v['h1']))
# sanity: weighted EV sums ~ pot
import statistics
def avg(v,k,p): 
    w=v['reach'+str(p)]; x=v[k+str(p)]; return sum(a*b for a,b in zip(w,x))/sum(w)
print('avg eq',avg(v,'eq',0),avg(v,'eq',1),'avg ev',avg(v,'ev',0),avg(v,'ev',1),'pot',v['pot'])
# brute force equity for one hand on full flop runouts vs reach1
h=v['h0']; i=h.index(card('Ah')) if False else 0
hand=(h[2*i],h[2*i+1])
json.dump({'v':v,'board':board,'hand':hand},open('/tmp/vroot.json','w'))
v2=post('/api/node',{'id':jid,'path':[0]}); print('after a0',v2['type'],v2['player'],v2['acts'])
v3=post('/api/node',{'id':jid,'path':[0,0]}); print('after a0 a0',v3['type'],len(v3.get('cards',[])),v3['board'])
t=time.time(); v4=post('/api/node',{'id':jid,'path':[0,0,0]}); print('turn',round(time.time()-t,2),v4['type'],v4['board'],v4['acts'])
