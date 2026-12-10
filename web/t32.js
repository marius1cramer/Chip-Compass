const {JSDOM}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync('/mnt/user-data/outputs/chip-compass.html','utf8');
(async()=>{
 const errs=[];
 const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://x.test/#drill',beforeParse(w){w.__fast=true;w.scrollTo=()=>{};w.addEventListener('error',e=>errs.push(e.message+' '+(e.error&&e.error.stack||'').slice(0,200)));}});
 const w=dom.window,d=w.document,$=s=>d.querySelector(s),T=()=>new Promise(r=>setTimeout(r,5));
 const key=k=>d.dispatchEvent(new w.KeyboardEvent('keydown',{key:k,bubbles:true}));
 await T();
 for(let k=0;k<3;k++){const bs=[...d.querySelectorAll('#d-acts button')]; bs[0].click(); await T(); $('#d-acts button.next').click(); await T();}
 const info0=$('#d-info').textContent,dn0=w.eval('ST.dn');
 d.querySelector('#d-srow .sbox[data-i="1"]').click(); await T();
 console.log('Replay: gesperrt',$('#d-acts').classList.contains('locked'),'| Hinweis sichtbar',!$('#d-lock').hidden,'| Knöpfe disabled',[...d.querySelectorAll('#d-acts button')].every(b=>b.disabled));
 [...d.querySelectorAll('#d-acts button')][0].click(); key('1'); key('2'); await T();
 console.log('Nach Klick und Tasten im Replay: Spot unverändert',$('#d-info').textContent===info0,'| keine neue Entscheidung',w.eval('ST.dn')===dn0,'| noch im Replay',$('#d-nav .hpos').textContent);
 $('#d-lock button').click(); await T();
 console.log('Zurück: gesperrt',$('#d-acts').classList.contains('locked'),'| Hinweis',$('#d-lock').hidden?'aus':'an');
 key('1'); await T(); console.log('Taste 1 jetzt wirksam:',w.eval('ST.dn')===dn0+1);
 // Schritt zurück innerhalb des aktuellen Spots sperrt ebenfalls
 $('#d-acts button.next')&&$('#d-acts button.next').click(); await T();
 // Spot mit mehreren Schritten suchen
 for(let i=0;i<50&&w.eval('HIST.d.snaps.length')<2;i++){const bs=[...d.querySelectorAll('#d-acts button')]; bs[0].click(); await T(); const n=$('#d-acts button.next'); if(n) n.click(); await T();}
 key('ArrowLeft'); console.log('← im aktuellen Spot: gesperrt',$('#d-acts').classList.contains('locked'),$('#d-nav .hpos').textContent); key('End');
 console.log('End: gesperrt',$('#d-acts').classList.contains('locked'),'errs',errs);
 process.exit(0)})();
