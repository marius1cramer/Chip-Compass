import json, itertools
from treys import Card, Evaluator
E=Evaluator()
R='23456789TJQKA'; S='cdhs'
tc=lambda c: Card.new(R[c>>2]+S[c&3])
d=json.load(open('/tmp/vroot.json')); v=d['v']; board=d['board']
h0=v['h0']; h1=v['h1']; r1=v['reach1']
for i in [0,57,200,400]:
    a,b=h0[2*i],h0[2*i+1]
    rest=[c for c in range(52) if c not in board and c not in (a,b)]
    num=den=0
    for t,r in itertools.combinations(rest,2):
        bd=[tc(x) for x in board+[t,r]]
        hs=E.evaluate(bd,[tc(a),tc(b)])
        for j in range(len(r1)):
            c,e=h1[2*j],h1[2*j+1]; w=r1[j]
            if w==0 or len({a,b,t,r,c,e})<6: continue
            os=E.evaluate(bd,[tc(c),tc(e)])
            num+=w*(1 if hs<os else 0.5 if hs==os else 0); den+=w
    print(R[a>>2]+S[a&3]+R[b>>2]+S[b&3], round(num/den,4), v['eq0'][i])
