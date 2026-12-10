const {JSDOM}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync('/mnt/user-data/outputs/chip-compass.html','utf8');
(async()=>{
for(const [streets,full] of [[['pre'],false],[['0','2'],false],[['pre'],true]]){
 const errs=[];
 const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://x.test/#drill',beforeParse(w){w.__fast=true;w.scrollTo=()=>{};w.localStorage.setItem('pokertrainer-set',JSON.stringify({n:6,pct:20,stack:100,solver:true,skipEq:3,L:{s:{},d:{close:false,mine:false,rand:false,hs:['s','m','b'],stack:100,full,auto:true}}}));w.addEventListener('error',e=>errs.push(e.message+' '+(e.error&&e.error.stack||'').slice(0,200)));}});
 const w=dom.window,d=w.document,$=s=>d.querySelector(s),T=()=>new Promise(r=>setTimeout(r,5));
 const key=k=>d.dispatchEvent(new w.KeyboardEvent('keydown',{key:k,bubbles:true}));
 await T(); for(const b of d.querySelectorAll('#d-streets .chip')){if(streets.includes(b.dataset.s)!==(b.getAttribute('aria-pressed')==='true')){b.click(); await T();}}
 let spots=0;
 for(let i=0;i<4000&&spots<20;i++){const bs=[...d.querySelectorAll('#d-acts button')]; if(bs.length){ if(bs[0].classList.contains('next')) spots++; bs[Math.floor(Math.random()*bs.length)].click();} await new Promise(r=>setTimeout(r,0));}
 const boxes=[...d.querySelectorAll('#d-srow .sbox')].map(b=>b.classList.contains('empty')?'·':(b.className.split(' ')[1]+':'+b.textContent));
 console.log(`${streets} full${+full}: Spots ${spots}, ARCH ${w.eval('ARCH.length')}, Kästchen:`,boxes.join(' '));
 d.querySelectorAll("#d-srow .sbox[data-i]")[1].click(); await T();
 console.log('  Klick auf 4. Kästchen →',$('#d-nav .hpos').textContent,'| cap:',$('#d-cap').textContent.slice(0,80),'| fb:',$('#d-fb strong')&&$('#d-fb strong').textContent,'| pressed',d.querySelectorAll("#d-srow .sbox[data-i]")[1].getAttribute('aria-pressed'),'| now enabled',!$('#d-strip-now').disabled);
 key('ArrowLeft'); console.log('  ←',$('#d-nav .hpos').textContent); key('Home'); key('ArrowLeft'); console.log('  Home+← bleibt im Spot:',$('#d-nav .hpos').textContent);
 $('#d-strip-now').click(); await T(); console.log('  Aktueller Spot →',$('#d-nav').hidden?'(Navigation aus)':$('#d-nav .hpos').textContent,'| cap hidden',$('#d-cap').hidden,'| now disabled',$('#d-strip-now').disabled,'errs',errs.slice(0,2));
 w.close();}
process.exit(0)})();
