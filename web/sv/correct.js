/* Gleicht die Charts in PRE mit dem EV-Modell der App ab (dieselbe Rechnung wie die Bewertung) und schreibt PRE zurück. */
const {JSDOM}=require('/home/claude/src/node_modules/jsdom');const fs=require('fs');
const file=process.argv[2]||'/mnt/user-data/outputs/chip-compass.html',TOL=+(process.argv[3]||0.15),ROUNDS=+(process.argv[4]||4);
const html=fs.readFileSync(file,'utf8');
const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://x.test/#charts',beforeParse(w){w.__fast=true;w.scrollTo=()=>{};}});
const w=dom.window;
setTimeout(()=>{
  const out=w.eval(`(()=>{const TOL=${TOL},ROUNDS=${ROUNDS},log=[];
  const enc=a=>{let s='',prev='',n=0; const fl=()=>{if(n) s+=prev+(n>2?n:prev.repeat(n-1));};
    for(const v0 of a){let v=Math.round(Math.max(0,Math.min(1,v0))*20); if(v<=1) v=0; if(v>=19) v=20; const c=String.fromCharCode(65+v); if(c===prev) n++; else {fl(); prev=c; n=1;}} fl(); return s;};
  /* Häufigkeiten einer Hand Richtung beste Aktion verschieben */
  const adj=(F,E,i)=>{/* F: {a:[array]} Häufigkeits-Arrays je Aktion (ohne fold), E: {a:ev-array} inkl. fold */
    const acts=Object.keys(E); let best=-1e9; for(const a of acts) best=Math.max(best,E[a][i]);
    let fr={}; let rest=1; for(const a in F){fr[a]=F[a][i]; rest-=fr[a];} fr.fold=Math.max(0,rest);
    let moved=0; for(const a of acts){if(fr[a]>0&&E[a][i]<best-TOL){const m=fr[a]*0.6; fr[a]-=m; moved+=m;}}
    if(moved>0){const good=acts.filter(a=>E[a][i]>=best-TOL),tot=good.reduce((s,a)=>s+fr[a],0);
      for(const a of good) fr[a]+=tot>0?moved*fr[a]/tot:moved/good.length;}
    for(const a in F) F[a][i]=fr[a]; return moved;};
  const res={};
  for(const n of [6,7,8,9]){ setPlayers(n);
   for(const S of PRE_D){ at(S,()=>{
    const P=preGet(); for(let o=0;o<N-1;o++) for(let k=o+1;k<N;k++) prePair(o,k);
    let mv=0;
    for(let r=0;r<ROUNDS;r++){ mv=0;
      for(let o=0;o<N-1;o++) for(let k=o+1;k<N;k++){
        const x=prePair(o,k),W=rfi(o);
        _evc.clear(); let e=evNode(x.open.node); for(let i=0;i<169;i++) mv+=adj({raise:x.open.r,call:x.open.c},{fold:e.fold,call:e.call,raise:e.raise},i);
        _evc.clear(); e=evNode(x.v3.node); for(let i=0;i<169;i++) if(W[i]>0) mv+=adj({raise:x.v3.r,call:x.v3.c},{fold:e.fold,call:e.call,raise:e.raise},i);
        _evc.clear(); e=evNode(x.v4.node); for(let i=0;i<169;i++) if(x.open.r[i]>0) mv+=x.j4?adj({raise:x.v4.r},{fold:e.fold,raise:e.call},i):adj({raise:x.v4.r,call:x.v4.c},{fold:e.fold,call:e.call,raise:e.raise},i);
        if(!x.j4){_evc.clear(); e=evNode(x.v5.node); for(let i=0;i<169;i++) if(W[i]*x.v3.r[i]>0) mv+=adj({call:x.v5.c},{fold:e.fold,call:e.call},i);}
      }
      for(let p=0;p<N-1;p++){_evc.clear(); const sp=rfiSpot(p),e=evNode(sp.node); for(let i=0;i<169;i++) mv+=adj({raise:sp.r},{fold:e.fold,raise:e.raise},i);}
      log.push(N+'|'+S+' Runde '+r+' verschoben '+mv.toFixed(1));
    }
    const o2={f:P.f.map(enc),p:{}};
    for(let o=0;o<N-1;o++) for(let k=o+1;k<N;k++){const x=prePair(o,k),raw=P.raw.p[o+'-'+k].split(',');
      const arr=x.j4?[x.open.r,x.open.c,x.v3.r,x.v3.c,null,x.v4.r,null]:[x.open.r,x.open.c,x.v3.r,x.v3.c,x.v4.r,x.v4.c,x.v5.c];
      o2.p[o+'-'+k]=arr.map((a,j)=>a?enc(a):raw[j]).join(',');}
    res[N+'|'+S]=o2; }); }}
  return JSON.stringify({res,log});})()`);
  const {res,log}=JSON.parse(out); console.log(log.filter(l=>l.startsWith("9|100")||l.startsWith("9|40")).join('\n'));
  let s=fs.readFileSync(file,'utf8'); const a=s.indexOf('PRE_D=[40,50,60,75,100],PRE=')+'PRE_D=[40,50,60,75,100],PRE='.length,b=s.indexOf(';\nconst _pre=new Map();',a);
  s=s.slice(0,a)+JSON.stringify(res)+s.slice(b); fs.writeFileSync(file,s); console.log('PRE geschrieben',JSON.stringify(res).length); process.exit(0);
},50);
