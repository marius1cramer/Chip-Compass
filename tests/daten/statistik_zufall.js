(()=>{ // erfundene Testdaten für tests/seite/statistik.py, fester Zufall
 let s=7; const R=()=>(s=(s*16807)%2147483647)/2147483647; const out=[]; const t0=Date.now()-60*864e5;
 const PS=TABLES[6];
 for(let i=0;i<5000;i++){ const ts=t0+i*60*864e5/5000,id='x'+i, h=clsName(Math.floor(Math.sqrt(R())*0+R()*169)), p=PS[Math.floor(R()*5)],t=R()<.55?'rfi':R()<.75?'open':'3bet';
  const st=(()=>{const i=stIdx(h);const a=i/13|0,b=i%13;return 1-(a+b)/24})(); const lage=PS.indexOf(p)/5;
  const g0=Math.max(0,Math.min(1,(st-(.75-lage*.45)-(t==='rfi'?0:.12))*6)), g1=t==='rfi'?0:Math.max(0,Math.min(1-g0,.35*st));
  let pr=g0+(p==='CO'&&t==='rfi'?-.3:p==='BTN'?.15:0)+(R()-.5)*.1; const u=R(); const a=u<pr?'raise':u<pr+g1?'call':'fold';
  const ga=a==='raise'?g0:a==='call'?g1:1-g0-g1; const q=ga>.45?0:ga>.05?1:R()<.5?2:R()<.7?3:4; const l=[0,.03,.2,.6,1.6][q];
  out.push({s:'p',m:i%3?'d':'s',ts,i:id,t,p:t==='open'&&p==='UTG'?'BB':p,h,a,q,l,n:6,e:100,k:2,g:[+g0.toFixed(2),+g1.toFixed(2)],gs:'N',d:q>=2?(a==='fold'?0:a==='raise'?1:2):-1,z:i%2,v:t==='rfi'?'':'BTN'});
  if(i%3===0){ let ag=R()<.5?1:0; for(let k=0;k<3;k++){ if(R()<.25*k) break; const fb=ag?0:(R()<.6?1:0), ip=R()<.5?1:0; const x=R(); const A=fb?(x<.5?'Fold':x<.88?'Call':'Raise'):(x<[.62,.4,.3][k]?'Bet bis ½ Pot':'Check'); const q2=[0,0,0,1,1,2,3,4][Math.floor(R()*8)];
    out.push({s:k,m:'s',ts:ts+k+1,i:id,h,p,a:A,q:q2,l:[0,.05,.4,1.5,4][q2],n:6,e:97,k:2,pt:R()<.8?'srp':'3b',ip,fb,la:ag,ag,g:fb?[.12,.45]:[.55,.45],gs:'B',tx:['trocken'],hs:'Top Pair',kd:q2>2?'zu loose gecallt':undefined}); } }
  if(i%3===0) out.push({s:'h',m:'s',ts:ts+9,i:id,h,net:(R()-.5)*20*(R()<.2?3:.3),sf:R()<.3?1:0,sd:R()<.4?1:0,vp:1,pr:1,n:6,e:100,k:2,p});
 }
 return out;})()
