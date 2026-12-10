/* Erzeugt pre_out.json aus den Referenz-Charts (refs.js) für 6–9 Spieler und 40/50/60/75/100 bb */
const {build}=require('./refs.js');const fs=require('fs');
const q=a=>{let s='',prev='',n=0; const flush=()=>{if(n) s+=prev+(n>2?n:prev.repeat(n-1));};
  for(const v of a){const c=String.fromCharCode(65+Math.round(Math.max(0,Math.min(1,v))*20)); if(c===prev) n++; else {flush(); prev=c; n=1;}} flush(); return s;};
const out={};
for(const S of [100,75,60,50,40]) for(const N of [6,7,8,9]){
  const t0=Date.now(),r=build(N,S),o={f:r.rfi.map(q),p:{}};
  for(const k in r.pair){const p=r.pair[k]; o.p[k]=[p.open.r,p.open.c,p.v3.r,p.v3.c,p.v4.r,p.v4.c,p.v5.c].map(q).join(',');}
  out[N+'|'+S]=o; console.log(N,S,Date.now()-t0,'ms');}
fs.writeFileSync('sv/pre_out.json',JSON.stringify(out));
