# Setzt sv/pre_out.json (aus runrefs.js) in chip-compass.html ein: Snap (<=5% -> 0, >=95% -> 1) und RLE neu kodieren.
# Mit --merge <datei> (z. B. sv/pre_deep.json aus rundeep.js) werden nur diese Einträge ergänzt/ersetzt, der Rest von PRE bleibt.
# PRE_D (Liste der Tiefen) wird aus den Schlüsseln neu geschrieben.
import json,re,sys
args=sys.argv[1:]
merge=None
if '--merge' in args:
  i=args.index('--merge'); merge=args[i+1]; del args[i:i+2]
html=args[0] if args else '/mnt/user-data/outputs/chip-compass.html'
def dec(s):
  out=[]
  for c,n in re.findall(r'([A-U])(\d*)',s): out+=[ord(c)-65]*(int(n) if n else 1)
  assert len(out)==169; return out
def enc(a):
  s='';i=0
  while i<len(a):
    j=i
    while j<len(a) and a[j]==a[i]: j+=1
    n=j-i; s+=chr(65+a[i])+(str(n) if n>2 else chr(65+a[i])*(n-1)); i=j
  return s
sn=lambda a:[0 if v<=1 else 20 if v>=19 else v for v in a]
def snap(d):
  for k,o in d.items():
    o['f']=[enc(sn(dec(x))) for x in o['f']]
    o['p']={pk:','.join(enc(sn(dec(x))) for x in pv.split(',')) for pk,pv in o['p'].items()}
  return d
s=open(html,encoding='utf8').read()
m=re.search(r'PRE_D=\[[\d,]*\],PRE=',s); a=m.end(); b=s.index(';\nconst _pre=new Map();',a)
if merge:
  d=json.loads(s[a:b]); d.update(snap(json.load(open(merge))))
else:
  d=snap(json.load(open('sv/pre_out.json')))
depths=sorted({int(k.split('|')[1]) for k in d})
js=json.dumps(d,separators=(',',':'))
s=s[:m.start()]+'PRE_D=['+','.join(map(str,depths))+'],PRE='+js+s[b:]
open(html,'w',encoding='utf8').write(s); print('ok',len(js),'Tiefen',depths)
