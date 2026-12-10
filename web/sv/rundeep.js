/* Erzeugt sv/pre_deep.json: Referenz-Charts für tiefe Stacks (125/150/175/200 bb), 6–9 Spieler.
   Danach: python3 sv/insert_pre.py --merge sv/pre_deep.json <html> (ergänzt PRE, die Tiefen bis 100 bb bleiben unverändert). */
const {build}=require('./refs.js');const fs=require('fs');
const q=a=>{let s='',prev='',n=0; const flush=()=>{if(n) s+=prev+(n>2?n:prev.repeat(n-1));};
  for(const v of a){const c=String.fromCharCode(65+Math.round(Math.max(0,Math.min(1,v))*20)); if(c===prev) n++; else {flush(); prev=c; n=1;}} flush(); return s;};
const out={};
for(const S of [125,150,175,200]) for(const N of [6,7,8,9]){
  const t0=Date.now(),r=build(N,S),o={f:r.rfi.map(q),p:{}};
  for(const k in r.pair){const p=r.pair[k]; o.p[k]=[p.open.r,p.open.c,p.v3.r,p.v3.c,p.v4.r,p.v4.c,p.v5.c].map(q).join(',');}
  out[N+'|'+S]=o; console.log(N,S,Date.now()-t0,'ms');
  fs.writeFileSync(__dirname+'/pre_deep.json',JSON.stringify(out));}
