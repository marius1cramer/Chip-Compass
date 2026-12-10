const {JSDOM}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync('/mnt/user-data/outputs/chip-compass.html','utf8');
(async()=>{
for(const hash of ['#drill','#']){
 const errs=[];
 const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://x.test/'+hash,beforeParse(w){w.__fast=true;w.scrollTo=()=>{};w.localStorage.setItem('pokertrainer-set',JSON.stringify({n:6,pct:20,stack:100,solver:true,skipEq:3,L:{s:{close:false,mine:false,rand:false,hs:['s','m','b'],stack:25},d:{close:false,mine:false,rand:false,hs:['s','m','b'],stack:25,full:false,auto:true}}}));w.addEventListener('error',e=>errs.push(e.message+' '+(e.error&&e.error.stack||'').slice(0,200)));w.addEventListener('unhandledrejection',e=>errs.push('rej '+e.reason));}});
 const w=dom.window,d=w.document,$=s=>d.querySelector(s);
 await new Promise(r=>setTimeout(r,10));
 const pre=hash==='#'?'p':'d',opt={},gr={}; let ex=[]; const t0=Date.now();
 for(let i=0;i<40000;i++){const bs=[...d.querySelectorAll(`#${pre}-acts button`)]; if(bs.length&&!bs[0].classList.contains('next')){
     const k=bs.map(b=>b.textContent.replace(/[\d,]+ bb|\d+$/g,'').replace(/^\d/,'')).join('/'); if(/3-Bet/.test(k)) opt[k]=(opt[k]||0)+1;
     const s3=bs.find(b=>/3-Bet/.test(b.textContent)&&!/4-Bet/.test(b.textContent)); const b=s3&&Math.random()<0.6?s3:bs[Math.floor(Math.random()*bs.length)]; const lab=b.textContent; b.click(); await new Promise(r=>setTimeout(r,0));
     if(/3-Bet/.test(lab)&&b===s3){const st=$(`#${pre}-fb strong`); if(st){gr[st.textContent]=(gr[st.textContent]||0)+1; if(ex.length<2) ex.push($(`#${pre}-fb`).textContent.slice(0,180));}}}
   else if(bs.length) bs[0].click();
   await new Promise(r=>setTimeout(r,0)); if(errs.length||Date.now()-t0>10000) break;}
 console.log(hash,'Optionen',JSON.stringify(opt),'| Bewertung kleiner 3-Bet',JSON.stringify(gr)); for(const x of ex) console.log('  ',x); console.log('  errs',errs.slice(0,2),'| Hände',w.eval('ST.ph'));
 w.close();}
process.exit(0)})();
