const {JSDOM}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync('/mnt/user-data/outputs/chip-compass.html','utf8');
(async()=>{
for(const [streets,pots,types,full] of [[['pre'],[],['3bet'],false],[['pre'],[],['4bet'],false],[['pre'],[],['open'],false],[['1'],['srp'],null,false],[['0'],['3b'],null,false],[['2'],['4b'],null,false],[['pre'],[],['4bet'],true]]){
 const errs=[];
 const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://x.test/#drill',beforeParse(w){w.__fast=true;w.scrollTo=()=>{};w.localStorage.setItem('pokertrainer-set',JSON.stringify({n:6,pct:20,stack:100,solver:true,L:{s:{close:false,mine:false,rand:false,hs:['s','m','b'],stack:100},d:{close:false,mine:false,rand:false,hs:['s','m','b'],stack:100,full}}}));w.addEventListener('error',e=>errs.push(e.message+' '+(e.error&&e.error.stack||'').slice(0,300)));}});
 const w=dom.window,d=w.document,$=s=>d.querySelector(s),T=()=>new Promise(r=>setTimeout(r,5));
 const key=k=>d.dispatchEvent(new w.KeyboardEvent('keydown',{key:k,bubbles:true}));
 await T();
 const setChips=async(id,attr,want)=>{for(const b of d.querySelectorAll(id+' .chip')){if(want.includes(b.dataset[attr])&&b.getAttribute('aria-pressed')!=='true'){b.click();await T();}} for(const b of d.querySelectorAll(id+' .chip')){if(!want.includes(b.dataset[attr])&&b.getAttribute('aria-pressed')==='true'){b.click();await T();}}};
 await setChips('#d-streets','s',streets); if(pots.length) await setChips('#d-pot','s',pots); if(types) await setChips('#d-types','t',types);
 await T(); await T();
 const n=w.eval('HIST.d').snaps.length; const steps=[];
 key('Home'); for(let i=0;i<n;i++){steps.push(($('#d-cap').hidden?$('#d-info').textContent:$('#d-cap').textContent).slice(0,70)+' {pot '+$('#d-table .pot').textContent.replace('Pot ','')+', bets '+([...d.querySelectorAll('#d-table .bet')].map(b=>b.textContent).join('/')||'-')+', aktiv '+d.querySelectorAll('#d-table .seat:not(.out)').length+'}'); key('ArrowRight');}
 console.log(`${streets} ${pots} ${types||''} full${+full}: ${n} Schritte`,'errs',errs.slice(0,1)); for(const x of steps) console.log('   ',x);
 w.close();
}
process.exit(0)})();
