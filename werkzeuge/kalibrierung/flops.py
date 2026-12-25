#!/usr/bin/env python3
"""80 repräsentative Flops (Version 109): alle Flops nach Farb-Symmetrie zusammengefasst (1755 Klassen mit Gewicht),
nach Textur und Höhe sortiert und systematisch nach Gewicht gezogen. Jeder gezogene Flop zählt gleich (Gewicht 1)."""
import itertools, json, sys
R='23456789TJQKA'; S='cdhs'
def canon(cards):
    best=None
    for perm in itertools.permutations(range(4)):
        k=tuple(sorted(((c//4), perm[c%4]) for c in cards))
        if best is None or k<best: best=k
    return best
cls={}
for f in itertools.combinations(range(52),3):
    k=canon(f); cls.setdefault(k,[f,0]); cls[k][1]+=1
def tex(f):
    r=sorted((c//4 for c in f),reverse=True); s=len({c%4 for c in f})
    return (0 if len(set(r))<3 else 1, s, r[0], r[1], r[2])
L=sorted(cls.values(),key=lambda x:tex(x[0]))
tot=sum(w for _,w in L); n=int(sys.argv[1]) if len(sys.argv)>1 else 80
step=tot/n; pos=step/2; acc=0; out=[]
for f,w in L:
    while acc<=pos<acc+w and len(out)<n: out.append([f[0],f[1],f[2],1]); pos+=step
    acc+=w
print(json.dumps(out))
print(len(cls),'Klassen,',len(out),'Flops:',' '.join(''.join(R[c//4]+S[c%4] for c in f[:3]) for f in out[:12]),'…',file=sys.stderr)
