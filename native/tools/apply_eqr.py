#!/usr/bin/env python3
"""Setzt die gemessene Realisierungstabelle (calib/eqr.json) in den Chart-Generator (sv/refs.js)
und in die App (realz in der HTML) ein. Beide nutzen danach dieselbe Funktion:
Messwert je Handklasse und Rolle, nach SPR interpoliert, bei wenig Daten zur Schätzung gezogen."""
import json, re, sys

eqr = json.load(open('/home/claude/pt/calib/eqr.json'))
TAB = json.dumps(eqr, separators=(',', ':'))

MEAS = r'''
/* Gemessene Equity-Realisierung je Handklasse (Solver-Kalibrierung, tools/calib):
   srp = Single-Raised-Pot (100 bb, SPR ~16; srp40: 40 bb, SPR ~7), p3 = 3-Bet-Pot (SPR ~4–6), p4 = 4-Bet-Pot (SPR ~0,85 / ~1,9 / ~3,8–4,85; geglättet nach Handgruppen), ip/oop = Position */
const EQR_T=__TAB__;
function eqrMeas(i,role,spr,p3){
  const pick=k=>{const t=EQR_T[k]; if(!t||t.eqr[i]==null||!(t.w[i]>0)) return null; return [t.eqr[i],t.w[i]];};
  const ip=role==='ip';
  if(p3){ /* 3-/4-Bet-Pots: Messpunkte nach SPR (50-bb-4-Bet ~0,85, 100-bb-4-Bet ~1,7–2,2, 3-Bet ~4,5), dazwischen linear.
             p3='c': Caller im 4-Bet-Pot, p3='a': 4-Bettor; sonst gemischte Tabellen */
    const r4=p3==='c'||p3==='a',r=r4?'p4'+p3:'p4',sd=ip?'_ip':'_oop',an=ks=>ks.map(k=>{const v=pick(k); return v&&[EQR_T[k].spr||4.5,v];}).filter(Boolean).sort((x,y)=>x[0]-y[0]);
    let A=r4?an([r+sd+'_lo',r+sd,r+sd+'_hi']):an([r+sd+'_lo',r+sd,'p3'+sd]);   /* 4-Bet-Pots: nur 4-Bet-Messungen (50/100/200 bb), 3-Bet-Pot nur als Ersatz */
    if(!A.length&&r4) A=an(['p3'+sd]);
    if(!A.length) return null;
    const s0=A[0][0],v0=A[0][1][0];
    if(spr<=s0) return [v0>1?1+(v0-1)*spr/s0:1-(1-v0)*Math.min(1,spr/0.85),A[0][1][1]];   /* Mehrwert schrumpft mit dem SPR, der Abschlag erst unter 0,85 */
    for(let j=0;j+1<A.length;j++) if(spr<=A[j+1][0]){const [sa,va]=A[j],[sb,vb]=A[j+1],t=(spr-sa)/(sb-sa); return [va[0]+(vb[0]-va[0])*t,Math.min(va[1],vb[1])];}
    return A[A.length-1][1];}
  const hi=pick(ip?'srp_ip':'srp_oop'),lo=pick(ip?'srp40_ip':'srp40_oop');
  let a=null; const t=Math.max(0,Math.min(1,(spr-6.8)/(16-6.8)));
  if(hi&&lo) a=[lo[0]+(hi[0]-lo[0])*t,Math.min(hi[1],lo[1])]; else a=hi||lo;
  if(a&&role==='sb') a=[a[0]-0.04,a[1]];
  return a;}
'''.replace('__TAB__', TAB)

def patch(path, fname_old, fname_new, sig):
    s = open(path, encoding='utf8').read()
    # alte Tabelle entfernen (bei erneutem Lauf)
    s = re.sub(r'\n/\* Gemessene Equity-Realisierung.*?\nfunction eqrMeas\(.*?\n  return a;}\n', '\n', s, flags=re.S)
    if fname_new + '(' not in s:
        s = s.replace(f'function {fname_old}(', f'function {fname_new}(', 1)
        wrapper = (f"\nfunction {fname_old}({sig}){{const h={fname_new}({sig}),m=eqrMeas({sig});"
                   " if(!m) return h; const K=3; return (m[1]*Math.max(0.3,Math.min(1.35,m[0]))+K*h)/(m[1]+K);}\n")
        i = s.index(f'function {fname_new}(')
        s = s[:i] + MEAS.strip() + wrapper + s[i:]
    else:
        i = s.index(f'function {fname_new}(')
        j = s.rfind('\nfunction ' + fname_old + '(', 0, i)
        s = s[:j] + '\n' + MEAS.strip() + s[j:]
    open(path, 'w', encoding='utf8').write(s)

patch('/home/claude/src/sv/refs.js', 'R', 'Rheur', 'i,role,spr,p3')
patch(sys.argv[1] if len(sys.argv) > 1 else '/mnt/user-data/outputs/chip-compass.html', 'realz', 'realzHeur', 'i,role,spr,p3')
print('EQR-Tabelle eingesetzt')
