const {JSDOM}=require('/home/claude/src/node_modules/jsdom');const fs=require('fs');
const html=fs.readFileSync(process.argv[2]||'/mnt/user-data/outputs/chip-compass.html','utf8');
const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://x.test/#charts',beforeParse(w){w.__fast=true;w.scrollTo=()=>{};}});
const w=dom.window;
setTimeout(()=>{console.log(w.eval(`(()=>{const NM=['A','K','Q','J','T','9','8','7','6','5','4','3','2'],nm=i=>{const a=(i/13)|0,b=i%13; return a===b?NM[a]+NM[a]:a<b?NM[a]+NM[b]+'s':NM[b]+NM[a]+'o';};
 const L=[]; const Nn=+${process.argv[3]||9}; setPlayers(Nn);
 for(const S of [100,60,40]){ const st={}; const ex={};
  const add=(t,a,l,lab)=>{const k=t+':'+a; st[k]=st[k]||[0,0,0]; st[k][0]++; if(l>0.35) st[k][1]++; if(l>1) st[k][2]++; if(l>0.35){(ex[k]=ex[k]||[]).push(lab+' '+l.toFixed(1));}};
  at(S,()=>{
   const nodes=[]; for(let p=0;p<N-1;p++) nodes.push(['rfi',rfiSpot(p),'p'+p]);
   for(let o=0;o<N-1;o++) for(let k=o+1;k<N;k++){const x=prePair(o,k); nodes.push(['open',x.open,o+'-'+k],['v3',x.v3,o+'-'+k],['v4',x.v4,o+'-'+k]); if(!x.j4) nodes.push(['v5',x.v5,o+'-'+k]);}
   for(const [t,sp,lab] of nodes){const ev=evNode(sp.node); const W=t==='v3'||t==='v5'?rfi(sp.node.o):null;
     for(let i=0;i<169;i++){ if(W&&!W[i]) continue; if(t==='v4'){const x=prePair(sp.node.o,sp.node.k); if(!x.open.r[i]) continue;}
       const fr={raise:sp.r[i],call:sp.c[i],fold:1-sp.r[i]-sp.c[i]}; const best=Math.max(...['fold','call','raise'].filter(a=>ev[a]).map(a=>ev[a][i]));
       for(const a of ['fold','call','raise']) if(ev[a]&&fr[a]>=0.25) add(t,a,best-ev[a][i],lab+' '+nm(i)+' '+a+(fr[a]<0.95?'('+fr[a].toFixed(2)+')':''));}}
  });
  L.push('S'+S+' '+Object.entries(st).map(([k,v])=>k+' n'+v[0]+' >0.35:'+v[1]+' >1:'+v[2]).join(' | '));
  for(const k in ex) L.push('   '+k+': '+ex[k].slice(0,14).join(', '));
 }
 return L.join('\\n');})()`)); process.exit(0);},50);
