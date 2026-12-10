const {JSDOM}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync('/mnt/user-data/outputs/chip-compass.html','utf8');
const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://x.test/#charts',beforeParse(w){w.__fast=true;w.scrollTo=()=>{};}});
const w=dom.window;
setTimeout(()=>{console.log(w.eval(`(()=>{setPlayers(9); return at(40,()=>{const o=rfi(0),j=vs3betSpot(0,3).r,rng=o.map((x,i)=>x*j[i]);
 const hand=[48+2,44+3]; /* A♥ K♠? Karten-Kodierung unbekannt: nimm zwei Karten mit cls AKo */
 let h=null; for(let a=0;a<52&&!h;a++) for(let b=a+1;b<52;b++) if(cls([a,b])===13){h=[a,b];break;}
 const used=new Uint8Array(52); h.forEach(x=>used[x]=1);
 const eq=heroEquity(h,combosOf(rng,used),[],20000);
 return 'AKo eq vs UTG jam range: '+eq.toFixed(3)+' (nötig 32,5/81,5 = 0,399)';});})()`)); process.exit(0);},50);
