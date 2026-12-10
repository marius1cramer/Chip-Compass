const {JSDOM}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync('/mnt/user-data/outputs/chip-compass.html','utf8');
(async()=>{
for(const [stack,rand,hash] of [[100,true,'#'],[100,true,'#drill']]){
 const errs=[];
 const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://x.test/'+hash,beforeParse(w){w.__fast=true;w.scrollTo=()=>{};w.localStorage.setItem('pokertrainer-set',JSON.stringify({n:6,pct:20,stack:100,solver:true,skipEq:3,L:{s:{close:false,mine:false,rand,hs:['s','m','b'],stack},d:{close:false,mine:false,rand,hs:['s','m','b'],stack,full:false}}}));w.addEventListener('error',e=>errs.push(e.message+' '+(e.error&&e.error.stack||'').slice(0,300)));w.addEventListener('unhandledrejection',e=>errs.push('rej '+(e.reason&&e.reason.stack||e.reason)));}});
 const w=dom.window,d=w.document,$=s=>d.querySelector(s);
 await new Promise(r=>setTimeout(r,10));
 const pre=hash==='#'?'p':'d'; let t0=Date.now(),cnt={},fbs={},neg=0;
 for(let i=0;i<60000;i++){
  const bs=[...d.querySelectorAll(`#${pre}-acts button`)];
  if(bs.length){const info=$(`#${pre}-info`).textContent; const pf=!/^(Flop|Turn|River)/.test(info)&&!bs[0].classList.contains('next');
    if(pf){const k=bs.map(b=>b.textContent.replace(/\d.*$/,'').replace(/(Call|Limp|Raise|All-in|Fold|3-Bet|4-Bet).*/,'$1')).join('/'); cnt[k]=(cnt[k]||0)+1;}
    if(bs.some(x=>/ist dann All-in|deckt alle/.test(x.textContent))) cnt.AIRAISE=(cnt.AIRAISE||0)+1; const b=bs[Math.floor(Math.random()*bs.length)]; const lab=b.textContent; b.click();
    if(pf&&/Limp|All-in/.test(lab)){await new Promise(r=>setTimeout(r,0)); const f=$(`#${pre}-fb`).textContent; const k=lab.replace(/[^A-Za-z-].*$/,'')+': '+f.split('Lösung')[0].trim(); fbs[k]=(fbs[k]||0)+1;}}
  for(const p of d.querySelectorAll(`#${pre}-table .pill small`)) if(/−|-/.test(p.textContent)&&!/All-in/.test(p.textContent)) neg++;
  await new Promise(r=>setTimeout(r,0)); if(errs.length||Date.now()-t0>8000)break;}
 const st=w.eval('ST');
 console.log(`${hash} S${stack} rand${+rand}: Optionen`,JSON.stringify(cnt),'| Limp/All-in Bewertungen',JSON.stringify(fbs),'| hands',st.ph,'bb/h',(st.pbb/Math.max(1,st.ph)).toFixed(1),'neg',neg,'errs',errs.slice(0,2));
 w.close();}
process.exit(0)})();
