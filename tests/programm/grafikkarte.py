"""Ganzes Programm mit und ohne Grafikkarte: gleiche Antworten, Kartenfehler, Pause durch dringende Rechnung, Absturzschutz.
Ohne echte Karte rechnet Mesa llvmpipe, siehe CC_GPU_SOFT. Startet das Programm selbst."""
import cc
import json,os,random,shutil,subprocess,sys,tempfile,time,urllib.request
EXE=cc.EXE; U=cc.SERVER; bad=0
def ok(c,w):
    global bad; print('  ok    ' if c else '  FEHLER',w,flush=True); bad+=not c
def api(p,b=None):
    r=urllib.request.Request(U+p,None if b is None else json.dumps(b).encode(),{'Content-Type':'application/json'})
    return json.load(urllib.request.urlopen(r,timeout=170))
class Srv:
    def __init__(s,d=None,**env):
        s.d=d or tempfile.mkdtemp(); e=dict(os.environ,POKER_DATA_DIR=s.d,POKER_NO_SUPERVISOR='1',**env)
        s.p=subprocess.Popen([EXE,'--restart'],env=e,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        for _ in range(60):
            try: s.i=api('/api/info'); 
            except Exception: time.sleep(.1); continue
            if s.i.get('gpuWhy')!='wird gesucht': break
            time.sleep(.1)
    def quit(s,kill=False):
        if kill: s.p.kill()
        else: api('/api/quit',{})
        s.p.wait(10)
    def log(s):
        f=s.d+'/chip-compass-fehler.log'; return open(f).read() if os.path.exists(f) else ''
def spot(board,n,seed=1,**k):
    R='23456789TJQKA'; b=[R.index(board[i])*4+'cdhs'.index(board[i+1]) for i in range(0,len(board),2)]; rnd=random.Random(seed)
    al=[[y,x,1.0] for x in range(52) for y in range(x+1,52) if x not in b and y not in b]
    q=dict(board=b,pot=12,stack=[60,60],bet=[0,0],raises=0,heroIP=False,checked=False,opts=[{'a':'check'},{'a':'bet','amt':4},{'a':'bet','amt':9}],H0=rnd.sample(al,n),H1=rnd.sample(al,n),budgetMs=60000,quality='normal')
    q['hero']=q['H0'][0][:2]; q.update(k); return q
def solve(q): return api('/api/result?id=%d&mode=final'%api('/api/solve',q)['id'])
def near(a,b,t): return all(abs(x-y)<t for p,q in zip(a['strat'],b['strat']) for x,y in zip(p,q))
turn=spot('Ks7d2cQh',300,maxIt=12,target=0); flop=spot('5s3sJh',60,maxIt=8,target=0); river=spot('Ks7d2cQh5s',200); pop=spot('5s3sJh9c',300,maxIt=8,target=0,pop='h')
soft={'CC_GPU_SOFT':'1'}
print('nur Prozessor'); s=Srv(CC_NO_GPU='1'); ok(s.i['gpu']=='','keine Karte gemeldet: '+s.i['gpuWhy'])
C=[solve(q) for q in (turn,flop,river,pop)]; ok(not any(r.get('gpu') for r in C),'Prozessor rechnet'); s.quit()
print('mit Karte'); s=Srv(**soft); ok(s.i['gpu']!='','Karte: '+s.i['gpu'])
G=[solve(q) for q in (turn,flop,river,pop)]
ok([bool(r.get('gpu')) for r in G]==[True,True,False,True],'Turn und Flop auf der Karte, River auf dem Prozessor')
for n,a,b in zip(('Turn','Flop','River','Population'),C,G): ok(a['it']==b['it'] and near(a,b,.05) and abs(a['expl']-b['expl'])<.05*a['expl']+.01,f"{n}: gleiche Lösung ({a['expl']:.2f} / {b['expl']:.2f} %, {a['it']}/{b['it']} Durchgänge)")
r=solve(dict(spot('Ks7d2cQh',300,2,maxIt=12,target=0),gpu=False)); ok(not r.get('gpu'),'Einstellung Prozessor wird beachtet')
ok(solve(dict(turn,gpu=False))['expl']==G[0]['expl'],'Einstellung ändert den Cache-Schlüssel nicht')
u=[[round(40*(i/128)**k,4) for i in range(129)] for k in (.75,.6)]   # Turnier: feiner gerechnet als in Chips
a,b=solve(river),solve(dict(river,icm=u)); ok(b['expl']<=.1,f"River mit ICM bis 0,1 % ({b['expl']:.2f} %, in Chips {a['expl']:.2f} %)")
b=solve(dict(turn,icm=u)); ok(b.get('gpu'),'Turn mit ICM auf der Karte'); c=solve(dict(turn,icm=u,gpu=False)); ok(not c.get('gpu') and c['expl']!=b['expl'],'ICM ohne Karte ist eine eigene Rechnung')
print('Zwischenstand, Pause, Abbruch')
i=api('/api/solve',dict(spot('Ks7d2cQh',400,3,maxIt=60,target=0),prefetch=True))['id']; time.sleep(1)
n=api(f'/api/result?id={i}&mode=now'); ok(not n['done'] and n['it']>0 and n.get('gpu'),f"Zwischenstand nach {n['it']} Durchgängen")
u=solve(spot('Ks7d2cQh',300,4,maxIt=6,target=0)); ok(u.get('gpu') and not api(f'/api/result?id={i}&mode=now')['done'],'dringende Rechnung drängt sich vor')
f=api(f'/api/result?id={i}&mode=final'); ok(f['it']==60 and f.get('gpu'),f"angehaltene Rechnung zu Ende gerechnet ({f['expl']:.2f} %)")
i=api('/api/solve',spot('Ks7d2cQh',400,5,maxIt=900,target=0))['id']; time.sleep(1); t=time.time(); x=api(f'/api/result?id={i}&mode=stop'); ok(x['done'] and time.time()-t<6,f'Stopp nach {time.time()-t:.1f} s')
ok(not os.path.exists(s.d+'/chip-compass-grafikkarte.tmp'),'Wächter-Datei weg'); s.quit()
print('Kartenfehler mitten in der Rechnung'); s=Srv(CC_GPU_FAIL='3',**soft); r=solve(turn)
ok(r['it']==12 and not r.get('gpu') and near(r,C[0],1e-4),'Prozessor übernimmt, richtige Lösung'); ok('Testfehler' in s.log(),'steht im Protokoll')
r=solve(pop); ok(r.get('gpu'),'nächste Rechnung wieder auf der Karte')
print('Absturz während die Karte rechnet'); d=s.d; s.quit()
for k in range(2):
    s=Srv(d,**soft); ok(s.i['gpu']!='',f'Start {k+1}: Karte an'); api('/api/solve',spot('Ks7d2cQh',400,6+k,maxIt=900,target=0)); time.sleep(1.5); s.quit(kill=True)
s=Srv(d,**soft); ok(s.i['gpu']=='' and 'Abst' in s.i['gpuWhy'],'nach zwei Abstürzen aus: '+s.i['gpuWhy']); r=solve(spot('Ks7d2cQh',300,9,maxIt=6,target=0)); ok(r['it']==6 and not r.get('gpu'),'Prozessor rechnet weiter'); s.quit()
print('alles ok' if not bad else f'{bad} Fehler'); sys.exit(bad>0)
