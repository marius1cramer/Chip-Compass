const {JSDOM}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync('/mnt/user-data/outputs/chip-compass.html','utf8');
(async()=>{
for(const [n,stack,rand,streets,pots,types] of [[6,100,false,['pre'],[],null],[6,100,true,['pre'],[],null],[9,25,false,['pre'],[],null],[6,10,false,['pre'],[],null],[6,100,false,['pre'],[],['3bet','4bet']],[6,100,false,['0','1','2'],['srp','3b','4b'],null],[7,100,true,['pre','0','2'],['srp','3b'],null]]){
 const errs=[];
 const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://x.test/#drill',beforeParse(w){w.__fast=true;w.scrollTo=()=>{};w.localStorage.setItem('pokertrainer-set',JSON.stringify({n,pct:20,stack:100,solver:true,L:{s:{close:true,mine:false,rand:false,hs:['s','m','b'],stack:100},d:{close:false,mine:n===9,rand,hs:['s','m','b'],stack,full:true}}}));w.addEventListener('error',e=>errs.push(e.message+' '+(e.error&&e.error.stack||'').slice(0,400)));}});
 const w=dom.window,d=w.document,$=s=>d.querySelector(s),T=()=>new Promise(r=>setTimeout(r,5));
 await T();
 const setChips=async(id,attr,want)=>{for(const b of d.querySelectorAll(id+' .chip')){if(want.includes(b.dataset[attr])&&b.getAttribute('aria-pressed')!=='true'){b.click();await T();}} for(const b of d.querySelectorAll(id+' .chip')){if(!want.includes(b.dataset[attr])&&b.getAttribute('aria-pressed')==='true'){b.click();await T();}}};
 await setChips('#d-streets','s',streets); if(pots.length) await setChips('#d-pot','s',pots); if(types) await setChips('#d-types','t',types);
 const p0=JSON.parse(w.localStorage.getItem('pokertrainer-v1')||'{"ph":0}').ph;
 let t0=Date.now(),spots=0,ends={},firsts={},lines=[],cur=[],maxDec=0,dec=0,neg=0;
 for(let i=0;i<40000;i++){
  const bs=d.querySelectorAll('#d-acts button');
  if(bs.length){ const info=$('#d-info').textContent;
    if(bs[0].textContent==='Nächster Spot'){spots++; const k=info.includes('Showdown')?'showdown':info.includes('foldest')?'hero fold':info.includes('foldet')||info.includes('Alle folden')?'villain fold':'other:'+info.slice(0,40); ends[k]=(ends[k]||0)+1; maxDec=Math.max(maxDec,dec); if(lines.length<3&&dec>=3){lines.push(cur.join('  →  ')+'  ⇒  '+info);} cur=[]; dec=0; bs[0].click();}
    else{ if(dec===0){const k=info.includes('Pot.')?'postflop':info.includes('4-bettet')?'vs4bet':info.includes('Du hast am')?'vs3bet':info.match(/raist|All-in/)?'vsOpen':'rfi'; firsts[k]=(firsts[k]||0)+1;}
      dec++; const b=bs[1+Math.floor(Math.random()*(bs.length-1))]||bs[0]; cur.push(info.slice(0,70)+' ['+b.textContent+']'); b.click();}
  }
  for(const p of d.querySelectorAll('#d-table .pill small')) if(/−|-/.test(p.textContent)&&!/All-in/.test(p.textContent)) neg++;
  const pb=d.querySelectorAll('#p-acts button'); // Spielen laeuft parallel nicht weiter
  await new Promise(r=>setTimeout(r,0)); if(errs.length||Date.now()-t0>8000)break;}
 const st=JSON.parse(w.localStorage.getItem('pokertrainer-v1')||'{}');
 console.log(`N${n} S${stack} rand${+rand} ${streets} ${pots} ${types||''}: spots ${spots} ends`,JSON.stringify(ends),'first',JSON.stringify(firsts),'maxDecisions',maxDec,'drillN',st.dn,'playHandsDelta',(st.ph||0)-p0,'neg',neg,'errs',errs.slice(0,2));
 for(const l of lines.slice(0,2)) console.log('    '+l);
 w.close();
}
process.exit(0)})();
