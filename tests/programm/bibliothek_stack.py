"""Spot-Bibliothek: bei zufälligen Stacks kommen nur Spots aus den gewählten Stack-Bereichen."""
import cc
import sqlite3, time
from pathlib import Path
cc.api('/api/lib/count',{'sett':'t'})
db=next(Path(cc.DATA).glob('*.db')); c=sqlite3.connect(db,timeout=20)
print([r[1] for r in c.execute('PRAGMA table_info(solve_cache)')])
cols=[r[1:4] for r in c.execute('PRAGMA table_info(solve_cache)')]
for i,e in enumerate([20,20,25,45,50,75,100,150,200]):
    c.execute(f"INSERT INTO solve_cache({','.join(x[0] for x in cols)}) VALUES({','.join('?'*len(cols))})",[f'k{i}' if x[0]=='key' else 0 for x in cols])
    c.execute("INSERT INTO spot_lib(sett,street,pt,pos,tex,seed,e0,gen,keyhash,ts) VALUES('t',0,'srp',1,0,1,?,'{}',?,0)",(e,f'k{i}'))
c.commit()
def n(e0): return cc.api('/api/lib/count',{'sett':'t','streets':[0],'pts':['srp'],'pos':-1,'tex':0,'e0':e0})['match']
got=[n([]),n([[20,20]]),n([[20,29]]),n([[125,200]]),n([[20,20],[125,200]]),n([[30,49],[80,124]])]
print(got); assert got==[9,2,3,2,4,2],got
for _ in range(10):
    e=cc.api('/api/lib/pick',{'sett':'t','streets':[0],'pts':['srp'],'pos':-1,'tex':0,'e0':[[125,200]]}); assert e['e0']>=125,e
print('ok')
