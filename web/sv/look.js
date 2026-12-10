const {solve,NC}=require('./pre.js');
const N=+process.argv[2],S=+process.argv[3],o=+process.argv[4],k=+process.argv[5];
const r=solve(N,S,+process.argv[6]||300),p=r.pair[o+'-'+k];
const NM=['A','K','Q','J','T','9','8','7','6','5','4','3','2'],nm=i=>{const a=(i/13)|0,b=i%13; return a===b?NM[a]+NM[a]:a<b?NM[a]+NM[b]+'s':NM[b]+NM[a]+'o';};
const show=a=>[...a].map((v,i)=>[v,i]).filter(x=>x[0]>0.04).sort((x,y)=>y[0]-x[0]).map(([v,i])=>nm(i)+(v<0.95?':'+v.toFixed(2):'')).join(' ');
console.log('RFI',show(r.rfi[o]));console.log('3B',show(p.open.r));console.log('C',show(p.open.c));
console.log('v3 4b/jam',show(p.v3.r),'jam4',p.jam4);console.log('v3 call',show(p.v3.c));console.log('v4 r',show(p.v4.r));console.log('v4 c',show(p.v4.c));
{const fs=require('fs');const html=fs.readFileSync('/mnt/user-data/outputs/chip-compass.html','utf8');
const EQ=Buffer.from(html.match(/const EQ_B64="([^"]+)"/)[1],'base64');
// WM aus pre.js nicht exportiert: einfache Kombozahl mit Blockern grob über NC
const ako=1*13+0; // Zeile K (1), Spalte A (0) => offsuit AKo
let tw=0,te=0; for(let i=0;i<169;i++){const w=r.rfi[o][i]*p.v3.r[i]*NC(i); if(w>0){tw+=w; te+=w*EQ[ako*169+i]/255;}}
console.log('AKo eq vs jam (ohne Blocker)',(te/tw).toFixed(3),'Kombos',tw.toFixed(1));}
