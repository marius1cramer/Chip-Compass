#!/usr/bin/env python3
"""Setzt die gemessene Realisierungstabelle (calib/eqr.json) in den Chart-Generator (sv/refs.js)
und in die App (realz in der HTML) ein. Beide nutzen danach dieselbe Funktion:
Messwert je Handklasse und Rolle, nach SPR interpoliert, bei wenig Daten zur Schätzung gezogen."""
import json, re, sys

eqr = json.load(open('/home/claude/pt/calib/eqr.json'))
TAB = json.dumps(eqr, separators=(',', ':'))

MEAS = r'''
/* Gemessene Equity-Realisierung je Handklasse (Solver-Kalibrierung, tools/calib):
   srp = Single-Raised-Pot (100 bb, SPR ~16; srp40: 40 bb, SPR ~7), p3 = 3-Bet-Pot (SPR ~4–6), ip/oop = Position */
const EQR_T=__TAB__;
function eqrMeas(i,role,spr,p3){
  const pick=k=>{const t=EQR_T[k]; if(!t||t.eqr[i]==null||!(t.w[i]>0)) return null; return [t.eqr[i],t.w[i]];};
  const ip=role==='ip';
  if(p3){const a=pick(ip?'p3_ip':'p3_oop'); if(!a) return null;
    const k=Math.max(0,Math.min(1,spr/4.5)); return [1-(1-a[0])*k,a[1]];}      /* 4-Bet-Pots: kleiner SPR → Richtung 1 */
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
