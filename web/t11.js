const {JSDOM}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync('/mnt/user-data/outputs/chip-compass.html','utf8');
(async()=>{
for(const [n,stack,mine,close,rand,ms] of [[6,100,false,true,true,25000],[9,100,true,false,true,25000],[7,10,false,false,true,12000],[6,3,false,true,false,6000],[6,10,true,false,false,6000],[6,25,false,true,false,6000],[8,30,true,false,false,6000],[6,40,false,false,false,6000],[6,100,false,true,false,6000]]){
 const errs=[];
 const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://x.test/',beforeParse(w){w.__fast=true;w.scrollTo=()=>{};w.localStorage.setItem('pokertrainer-set',JSON.stringify({n,close,mine,pct:20,stack,rand}));w.addEventListener('error',e=>errs.push(e.message+' '+(e.error&&e.error.stack||'').slice(0,400)));}});
 const w=dom.window,d=w.document;
 let t0=Date.now(),neg=0,samples=[],maxLag=0,last=Date.now(),lastPH=0,bigWin=0;
 for(let i=0;i<60000;i++){
  for(const id of ['#p-acts','#d-acts']){const bs=d.querySelectorAll(id+' button');if(bs.length){bs[Math.floor(Math.random()*bs.length)].click();}}
  for(const p of d.querySelectorAll('#p-table .pill small')) if(/−|-/.test(p.textContent)) {if(!/All-in/.test(p.textContent)) neg++;}
  if(i%400===7&&samples.length<5) samples.push(d.querySelector('#p-info').textContent+' ['+[...d.querySelectorAll('#p-acts button')].map(b=>b.textContent).join('/')+'] stacks '+[...d.querySelectorAll('#p-table .pill small')].map(x=>x.textContent.replace(' bb','')).join(' '));
  const m=d.querySelector('#p-info').textContent.match(/Ergebnis: ([+−])([\d,]+)/); if(m){const x=parseFloat(m[2].replace(',','.')); if(x>101.6) bigWin++;}
  await new Promise(r=>setTimeout(r,0));
  const now=Date.now(); if(i>50) maxLag=Math.max(maxLag,now-last); last=now;
  if(errs.length||now-t0>ms)break;
 }
 const st=JSON.parse(w.localStorage.getItem('pokertrainer-v1')||'{}');
 console.log(`N${n} S${stack} mine${+mine} close${+close} rand${+rand}: hands ${st.ph} bb/h ${(st.pbb/st.ph).toFixed(2)} drill ${st.dn} ok ${(st.dp/st.dn).toFixed(2)} neg ${neg} big ${bigWin} maxLag ${maxLag}ms | ${d.querySelector('#p-loc summary').textContent} | ${d.querySelector('#d-info').textContent.slice(0,80)} errs`,errs.slice(0,2));
 if(rand&&n!==7) console.log('    '+samples.join('\n    '));
 w.close();
}
process.exit(0)})();
