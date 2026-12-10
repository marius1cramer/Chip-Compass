const {JSDOM}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync('/mnt/user-data/outputs/chip-compass.html','utf8');
const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://x.test/#charts',beforeParse(w){w.__fast=true;w.scrollTo=()=>{};}});
const w=dom.window;
setTimeout(()=>{const r=w.eval(`(()=>{const NM=['A','K','Q','J','T','9','8','7','6','5','4','3','2'],nm=i=>{const a=(i/13)|0,b=i%13; return a===b?NM[a]+NM[a]:a<b?NM[a]+NM[b]+'s':NM[b]+NM[a]+'o';};
 const nc=i=>{const a=(i/13)|0,b=i%13; return a===b?6:a<b?4:12;},pct=a=>(a.reduce((s,v,i)=>s+v*nc(i),0)/13.26).toFixed(1)+'%';
 const L=[]; setPlayers(9);
 for(const S of [100,75,40]){ at(S,()=>{ L.push('S'+S+' RFI '+[...Array(8).keys()].map(p=>POS[p]+' '+pct(rfi(p))).join(' | '));
   const v=vs3betSpot(0,6); L.push(' UTG vs BTN-3bet: 4b '+pct(v.r)+' call '+pct(v.c)+' aiEq '+v.aiEq+' AQs c'+v.c[2].toFixed(2)+' AKs r'+v.r[1].toFixed(2)+'/c'+v.c[1].toFixed(2));
   const o=vsOpenSpot(8,6); L.push(' BB vs BTN: 3b '+pct(o.r)+' call '+pct(o.c));});}
 return L.join('\\n');})()`); console.log(r); process.exit(0);},50);
