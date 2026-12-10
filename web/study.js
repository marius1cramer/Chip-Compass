/*STUDY-START*/
/* ================= Study-Modus (wie GTO Wizard): fertige Lösungen durchblättern =================
   Spot wählen (Pot-Art, Positionen, Stack, Flop) → der Solver rechnet einmal den ganzen Baum →
   jeden Knoten ansehen: Strategie je Hand, Ranges beider Spieler, Equity, EV, Hand-Kategorien. */
const SYK='pokertrainer-study';
const SY=(()=>{let o={}; try{o=JSON.parse(localStorage.getItem(SYK)||'{}')||{};}catch(e){}
  return Object.assign({mode:'sol',pt:'srp',o:-1,v:-1,stack:100,flop:[],q:'normal',tab:'strat',color:'strat',nf:25,rside:'root',rsort:'flop',rdir:1,reports:{}},o);})();
const SYS={job:null,path:[],trail:[],node:null,sel:-1,busy:false,spot:null,poll:0,rep:null};
function sySave(){const o={}; for(const k of ['mode','pt','o','v','stack','flop','q','tab','color','nf','rside','rsort','rdir','reports']) o[k]=SY[k];
  try{localStorage.setItem(SYK,JSON.stringify(o));}catch(e){}}
const syPR=p=>p>=N-2?p-(N-2):p+2;   /* Reihenfolge nach dem Flop: SB, BB, UTG … BTN */
const SYQ={fast:{t:1.0,ms:20000,l:'Schnell'},normal:{t:0.5,ms:60000,l:'Normal'},high:{t:0.25,ms:240000,l:'Genau'}};
const SYPT={srp:'Single Raised',  '3b':'3-Bet-Pot','4b':'4-Bet-Pot'};

/* Preflop-Ranges für den Spot (aus denselben Charts wie im Trainer) */
function sySpot(pt,o,v,e){
  return at(e,()=>{
    let oR,vR,put,line;
    if(pt==='srp'){oR=baseRfi(o).r; vR=baseOpen(v,o).c; put=openSize(o); line=`${POS[o]} raist auf ${fmt(put)} bb, ${POS[v]} callt`;}
    else{
      const os=o===N-2?3:2.5,tb=Math.min(e,v>=N-2?10:7.5),fb=Math.min(e,tb>=10?23:18);
      const oS=vsOpenSpot(v,o),tS=vs3betSpot(o,v);
      if(pt==='3b'){oR=tS.c; vR=oS.r; put=tb; line=`${POS[o]} raist auf ${fmt(os)}, ${POS[v]} 3-bettet auf ${fmt(tb)}, ${POS[o]} callt`;}
      else{const x=vs4Spot(v,o),v4c=x.callEq?x.r:x.c; oR=tS.r; vR=oS.r.map((w,i)=>w*v4c[i]); put=fb;
        line=`${POS[o]} raist, ${POS[v]} 3-bettet, ${POS[o]} 4-bettet auf ${fmt(fb)}, ${POS[v]} callt`;}
    }
    const sbIn=o===N-2||v===N-2,bbIn=o===N-1||v===N-1;
    const pot=2*put+(sbIn?0:0.5)+(bbIn?0:1);
    const oopIsO=syPR(o)<syPR(v);
    return {pt,o,v,e,put,pot,line,oop:oopIsO?o:v,ip:oopIsO?v:o,rO:oopIsO?oR:vR,rI:oopIsO?vR:oR,stack:e-put};
  });
}
function syValidV(pt,o){const out=[]; for(let v=o+1;v<N;v++){
  if(pt==='srp'){const c=at(SY.stack,()=>baseOpen(v,o).c); if(!c.some(x=>x>0)) continue;}
  out.push(v);} return out;}
function syCombos(w,dead){const cs=combosOf(w,dead); let mx=0; for(const c of cs) if(c.w>mx) mx=c.w;
  return cs.filter(c=>c.w>=mx*0.003).map(c=>[c.a,c.b,Math.round(c.w*1e4)/1e4]);}
function syBody(sp,flop,q,extra){
  const dead=new Uint8Array(52); flop.forEach(c=>dead[c]=1);
  const Q=SYQ[q]||SYQ.normal;
  return Object.assign({board:flop,pot:sp.pot,stack:[sp.stack,sp.stack],bet:[0,0],raises:0,heroIP:false,checked:false,opts:[],
    H0:syCombos(sp.rO,dead),H1:syCombos(sp.rI,dead),budgetMs:Math.round(Q.ms*(SET.solverT||1)),target:Q.t,maxIt:20000,quality:'normal'},extra||{});
}
const syPost=(u,b)=>fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(r=>r.json()).then(d=>{if(d&&d.error) throw new Error(d.error); return d;});
const syGet=u=>fetch(u,{cache:'no-store'}).then(r=>r.json()).then(d=>{if(d&&d.error) throw new Error(d.error); return d;});

/* ---------- Karten ---------- */
const SYSUIT='shdc';   /* Eingabe: s ♠, h ♥, d ♦, c ♣ (wie die Kartenfarben der Oberfläche) */
function syParse(t){const out=[],s=t.replace(/[\s,]/g,'').replace(/10/g,'T');
  for(let i=0;i+1<s.length;i+=2){const r='23456789TJQKA'.indexOf(s[i].toUpperCase()),u=SYSUIT.indexOf(s[i+1].toLowerCase());
    if(r<0||u<0) return null; out.push(r*4+u);}
  return new Set(out).size===out.length?out:null;}
const syTxt=c=>'23456789TJQKA'[c>>2]+SYSUIT[c&3];
const syCardsHTML=(cs,k)=>cs.map(c=>card(c,k||'sm')).join('');
function syPicker(sel,avail,onPick){   /* 52 Karten: Zeilen = Farben, Spalten = Ränge A … 2 */
  let h='<div class="sypick">';
  for(let u=0;u<4;u++) for(let r=12;r>=0;r--){const c=r*4+u,on=sel.includes(c),ok=!avail||avail(c);
    h+=`<button class="pk s${u}${on?' on':''}" data-c="${c}" ${ok?'':'disabled'} aria-pressed="${on}" aria-label="${'23456789TJQKA'[r]+SUIT[u]}">${'23456789TJQKA'[r]}<i>${SUIT[u]}</i></button>`;}
  h+='</div>';
  const box=document.createElement('div'); box.innerHTML=h;
  box.querySelectorAll('.pk').forEach(b=>b.onclick=()=>onPick(+b.dataset.c));
  return box.firstChild;
}

/* ---------- Aktionen: Beschriftung und Farbe wie bei GTO Wizard (Check/Call grün, Bets rot von hell nach dunkel, All-in lila, Fold blau) ---------- */
function syActs(node){
  const A=node.acts,sized=A.map((o,k)=>(o.a==='bet'||o.a==='raise')&&!o.allin?k:-1).filter(k=>k>=0);
  return A.map((o,k)=>{
    let label,col;
    if(o.a==='fold'){label='Fold'; col='var(--fold)';}
    else if(o.a==='check'){label='Check'; col='var(--call)';}
    else if(o.a==='call'){label=`Call ${fmt(o.add)}`; col='var(--call)';}
    else if(o.allin){label=`All-in ${fmt(o.add)}`; col='var(--allin)';}
    else{const i=sized.indexOf(k),t=sized.length>1?i/(sized.length-1):0.5;
      col=`color-mix(in srgb, #F09A82 ${Math.round((1-t)*100)}%, #9A231C)`;
      label=o.a==='bet'?`Bet ${fmt(o.add)} <small>${Math.round(o.add/node.pot*100)} %</small>`:`Raise ${fmt(o.to)}`;}
    const plain=label.replace(/\s*<small>.*<\/small>/,'').replace(/<[^>]+>/g,'');
    return {label,plain,col,o};
  });
}

/* ---------- Hand-Kategorien (wie GTO Wizard: gemachte Hände und Draws) ---------- */
const SYMADE=['Flush oder besser','Straße','Set','Trips','Zwei Paare','Overpair','Top Pair','Pocket Pair unter Top','Mittleres Paar','Schwaches Paar','Ass-hoch','Kein Paar'];
const SYDRAW=['Combo-Draw','Flush-Draw','Open-Ender','Gutshot','Kein Draw'];
function syCat(h,board){
  const all=[h[0],h[1],...board],v=evalHand(all),cat=(v/M)|0,bcat=(evalHand(board)/M)|0;
  const br=[...new Set(board.map(c=>c>>2))].sort((x,y)=>y-x),r0=h[0]>>2,r1=h[1]>>2,pp=r0===r1;
  let m;
  if(cat>=5&&cat>bcat) m=0;
  else if(cat===4&&bcat<4) m=1;
  else if(cat===3&&bcat<3) m=pp?2:3;
  else if(cat===2&&bcat===0) m=4;
  else{
    /* höchstens ein eigenes Paar (Board-Paare zählen nicht) */
    const mine=pp?r0:br.includes(r0)?r0:br.includes(r1)?r1:-1;
    if(mine<0) m=(r0===12||r1===12)?10:11;
    else if(pp) m=r0>br[0]?5:r0>(br[1]??-1)?7:r0>(br[2]??-1)?8:9;
    else m=mine===br[0]?6:mine===br[1]?8:9;
  }
  let d=4;
  if(board.length<5&&m>1){
    const sc=[0,0,0,0]; for(const c of all) sc[c&3]++;
    let fd=false; for(let s=0;s<4;s++) if(sc[s]===4&&((h[0]&3)===s||(h[1]&3)===s)) fd=true;
    let bits=0,bb=0; for(const c of all) bits|=1<<(c>>2); for(const c of board) bb|=1<<(c>>2);
    let outs=0; if(m>1) for(let x=0;x<13;x++){ if(bits&(1<<x)) continue; if(strHigh(bits|(1<<x))>=0&&strHigh(bb|(1<<x))<0) outs++; }
    const sd=outs>=2?2:outs===1?1:0;
    d=fd&&sd?0:fd?1:sd===2?2:sd===1?3:4;
  }
  return {m,d};
}

/* ---------- Ansicht aufbauen ---------- */
function syInit(){
  const V=$('#v-study'); if(!V||V.dataset.init) return; V.dataset.init='1';
  $('#sy-mode').onclick=e=>{const b=e.target.closest('[data-v]'); if(!b) return; SY.mode=b.dataset.v; sySave(); syRender();};
  $('#sy-go').onclick=()=>SY.mode==='rep'?syRepRun():sySolve();
  $('#sy-in').onchange=()=>{const c=syParse($('#sy-in').value); if(c&&c.length===3){SY.flop=c; sySave();} syRenderSetup();};
  $('#sy-rnd').onclick=()=>{const u=new Uint8Array(52),f=genFlop({hi:'any',suit:'any',struct:'any'},u); SY.flop=f; sySave(); syRenderSetup();};
}
function syOpen(){
  syInit();
  if(!window.ptNative){$('#sy-need').hidden=false; $('#sy-main').hidden=true; return;}
  $('#sy-need').hidden=true; $('#sy-main').hidden=false;
  if(SY.o<0||SY.o>N-2) SY.o=Math.max(0,N-3);
  syRender();
}
function syRender(){
  document.querySelectorAll('#sy-mode [data-v]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===SY.mode));
  syRenderSetup();
  $('#sy-sol').hidden=SY.mode!=='sol'||!SYS.node;
  $('#sy-rep').hidden=SY.mode!=='rep';
  if(SY.mode==='rep') syRepRender();
  else if(SYS.node) syRenderNode();
}
function syChips(el,items,cur,on){
  el.innerHTML=items.map(([v,l,dis])=>`<button class="chip" data-v="${v}" aria-pressed="${String(v)===String(cur)}"${dis?' disabled':''}>${l}</button>`).join('');
  el.onclick=e=>{const b=e.target.closest('[data-v]'); if(!b||b.disabled) return; on(b.dataset.v);};
}
function syRenderSetup(){
  syChips($('#sy-pt'),Object.entries(SYPT),SY.pt,v=>{SY.pt=v; if(v!=='srp'&&SY.stack<40) SY.stack=100; sySave(); syRenderSetup();});
  const os=[]; for(let p=0;p<N-1;p++) os.push([p,POS[p]]);
  syChips($('#sy-o'),os,SY.o,v=>{SY.o=+v; sySave(); syRenderSetup();});
  const vs=syValidV(SY.pt,SY.o); if(!vs.includes(SY.v)) SY.v=vs.includes(N-1)?N-1:vs[0]??-1;
  syChips($('#sy-v'),vs.map(v=>[v,POS[v]]),SY.v,v=>{SY.v=+v; sySave(); syRenderSetup();});
  $('#sy-vl').textContent=SY.pt==='srp'?'Callt':'3-Bet von';
  syChips($('#sy-stk'),[40,60,100,150,200].map(s=>[s,s+' bb']),SY.stack,v=>{SY.stack=+v; sySave(); syRenderSetup();});
  syChips($('#sy-q'),Object.entries(SYQ).map(([k,o])=>[k,o.l]),SY.q,v=>{SY.q=v; sySave(); syRenderSetup();});
  const rep=SY.mode==='rep';
  $('#sy-boardbox').hidden=rep; $('#sy-repbox').hidden=!rep;
  syChips($('#sy-nf'),[[25,'25 Flops'],[49,'49 Flops'],[95,'95 Flops']],SY.nf,v=>{SY.nf=+v; sySave(); syRenderSetup(); syRepRender();});
  $('#sy-flop').innerHTML=SY.flop.length===3?syCardsHTML(SY.flop,''):'<span class="muted">Noch kein Flop gewählt</span>';
  if(document.activeElement!==$('#sy-in')) $('#sy-in').value=SY.flop.map(syTxt).join('');
  const pk=$('#sy-pickbox'); pk.innerHTML='';
  pk.appendChild(syPicker(SY.flop,null,c=>{const i=SY.flop.indexOf(c); if(i>=0) SY.flop.splice(i,1); else if(SY.flop.length<3) SY.flop.push(c); else SY.flop=[c]; sySave(); syRenderSetup();}));
  const sp=SY.v>=0?sySpot(SY.pt,SY.o,SY.v,SY.stack):null;
  $('#sy-line').textContent=sp?`${sp.line}. Pot ${fmt(sp.pot)} bb, Stacks ${fmt(sp.stack)} bb. ${POS[sp.oop]} ist out of position.`:'';
  $('#sy-go').textContent=rep?'Report rechnen':'Lösen';
  $('#sy-go').disabled=SYS.busy||!sp||(!rep&&SY.flop.length!==3);
}

/* ---------- Lösen ---------- */
async function sySolve(){
  if(SYS.busy||SY.flop.length!==3||SY.v<0) return;
  const sp=sySpot(SY.pt,SY.o,SY.v,SY.stack),flop=SY.flop.slice();
  await syStartSolve(sp,flop,SY.q);
}
async function syStartSolve(sp,flop,q){
  SYS.busy=true; syRenderSetup();
  const st=$('#sy-status');
  st.innerHTML='Lösung wird gestartet …';
  try{
    const r=await syPost('/api/solve',syBody(sp,flop,q,{study:true}));
    const id=r.id; SYS.job=id;
    st.innerHTML=`<span id="sy-prog">Rechnet …</span> <button class="linkbtn" id="sy-fin">Jetzt anzeigen</button>`;
    $('#sy-fin').onclick=()=>syPost('/api/stop',{id,finish:true}).catch(()=>{});
    for(;;){
      const p=await syGet('/api/progress?id='+id);
      if(SYS.job!==id) return;
      if(p.done) break;
      const s=Math.round((p.ms||0)/1000);
      $('#sy-prog').textContent=p.queued?'Wartet auf den Solver …':`Rechnet … ${s} s von höchstens ${Math.round(p.budgetMs/1000)} s`+(p.expl>=0?` · Genauigkeit ${fmt(p.expl)} % vom Pot (Ziel ${fmt(p.target)} %)`:'');
      await new Promise(r=>setTimeout(r,700));
    }
    const fin=await syGet('/api/progress?id='+id);
    SYS.spot=Object.assign({},sp,{flop,expl:fin.expl,it:fin.it});
    SYS.path=[]; SYS.trail=[{l:'Flop '+flop.map(c=>'23456789TJQKA'[c>>2]+SUIT[c&3]).join(''),n:0}];
    st.innerHTML=`Fertig: ${fin.it} Iterationen, Genauigkeit ${fmt(fin.expl)} % vom Pot.`+(fin.expl>3?' <b>Noch ungenau:</b> die Strategie kann stark vom echten GTO abweichen. Mit „Genau“ rechnet der Solver länger.':fin.expl>1?' Für genauere Werte „Genau“ wählen.':'');
    await syGo([]);
  }catch(e){st.textContent='Fehler: '+e.message;}
  finally{SYS.busy=false; syRenderSetup();}
}
async function syGo(path){
  const st=$('#sy-nodeinfo'); if(st) st.textContent='Lade Knoten …';
  SYS.loading=true;
  try{
    const n=await syPost('/api/node',{id:SYS.job,path,ev:true,eq:true});
    SYS.node=n; SYS.path=path; SYS.sel=-1; SYS.trail=SYS.trail.slice(0,path.length+1);
    SY.mode='sol'; syRender();
    const S=$('#sy-sol'); if(S&&path.length===0) S.scrollIntoView({behavior:'smooth',block:'start'});
  }catch(e){if(st) st.textContent='Fehler: '+e.message;}
  SYS.loading=false;
}

/* ---------- Knoten anzeigen ---------- */
const syPN=p=>p===0?POS[SYS.spot.oop]:POS[SYS.spot.ip];
function syHands(n,p){const h=n['h'+p],out=[]; for(let i=0;i<h.length;i+=2) out.push([h[i],h[i+1]]); return out;}
function syAgg(n,p){   /* je Hand-Klasse: Gewicht, Kombos, Strategie, Equity, EV */
  const H=syHands(n,p),R=n['reach'+p],E=n['eq'+p]||[],V=n['ev'+p]||[],S=n.player===p&&n.strat?n.strat:null,A=S?S.length:0;
  const bd=new Set(n.board),C=[];
  for(let k=0;k<169;k++) C.push({w:0,n:0,s:new Float64Array(A),eq:0,ev:0,i:[]});
  /* mögliche Kombos je Klasse (ohne Boardkarten) */
  for(let a=0;a<52;a++){if(bd.has(a)) continue; for(let b=a+1;b<52;b++){if(bd.has(b)) continue; C[cls([a,b])].n++;}}
  let tot=0,te=0,tv=0;
  H.forEach((h,i)=>{const w=R[i]; const c=C[cls(h)]; c.i.push(i); if(w<=0) return; c.w+=w; tot+=w; c.eq+=w*(E[i]||0); c.ev+=w*(V[i]||0); te+=w*(E[i]||0); tv+=w*(V[i]||0);
    for(let a=0;a<A;a++) c.s[a]+=w*S[a][i];});
  const fr=new Float64Array(A); C.forEach(c=>{for(let a=0;a<A;a++) fr[a]+=c.s[a];});
  return {C,tot,eq:tot?te/tot:0,ev:tot?tv/tot:0,freq:Array.from(fr,x=>tot?x/tot:0),H,R,E,V,S};
}
function syRenderNode(){
  const n=SYS.node,sp=SYS.spot; if(!n||!sp) return;
  $('#sy-sol').hidden=false;
  /* Verlauf */
  $('#sy-trail').innerHTML=SYS.trail.map((t,i)=>i===SYS.trail.length-1?`<b>${t.l}</b>`:`<button class="linkbtn" data-i="${i}">${t.l}</button>`).join(' <span class="muted">›</span> ');
  $('#sy-trail').onclick=e=>{const b=e.target.closest('[data-i]'); if(!b||SYS.loading) return; const i=+b.dataset.i; syGo(SYS.path.slice(0,i));};
  const toCall=Math.abs(n.spent[0]-n.spent[1]);
  $('#sy-board').innerHTML=syCardsHTML(n.board,'')+`<span class="sypot">Pot ${fmt(n.pot)} bb<small>${POS[sp.oop]} ${fmt(sp.stack-n.spent[0])} · ${POS[sp.ip]} ${fmt(sp.stack-n.spent[1])} bb Stack</small></span>`;
  const A0=syAgg(n,0),A1=syAgg(n,1);
  const sum=(A,p)=>`<div class="kpi"><span>${syPN(p)} ${p===0?'(OOP)':'(IP)'}</span><b>${(A.eq*100).toFixed(1).replace('.',',')} %</b><small>Equity · EV ${fmt(A.ev)} bb (${Math.round(A.ev/n.pot*100)} % vom Pot) · EQR ${A.eq>0?Math.round(A.ev/n.pot/A.eq*100):0} % · ${fmt(A.tot)} Kombos</small></div>`;
  $('#sy-kpis').innerHTML=sum(A0,0)+sum(A1,1);
  const info=$('#sy-nodeinfo');
  const acts=$('#sy-acts'),tabs=$('#sy-tabs'),body=$('#sy-body');
  if(n.type==='chance'){
    info.textContent=`${n.street===1?'Turn':'River'}: Wähle eine Karte.`+(n.cardW?' Karten gleichen Rangs ohne Flush-Bedeutung sind zusammengefasst (sie spielen sich gleich).':'');
    acts.innerHTML=''; acts.style.removeProperty('--n');
    const ok=new Set(n.cards),rep=c=>{if(ok.has(c)) return c; if(!n.cardW) return -1; const k=n.cards.findIndex((x,j)=>(x>>2)===(c>>2)&&n.cardW[j]>1); return k>=0?n.cards[k]:-1;};
    const pk=syPicker([],c=>!n.board.includes(c)&&rep(c)>=0,c=>{const r=rep(c); if(r<0||SYS.loading) return; const k=n.cards.indexOf(r);
      SYS.trail=SYS.trail.slice(0,SYS.path.length+1); SYS.trail.push({l:(n.street===1?'Turn ':'River ')+'23456789TJQKA'[r>>2]+SUIT[r&3]}); syGo([...SYS.path,k]);});
    acts.appendChild(pk);
  }else if(n.type==='player'){
    const p=n.player,A=p===0?A0:A1,L=syActs(n);
    info.innerHTML=`<b>${syPN(p)}</b> ist am Zug`+(toCall>0?`, muss ${fmt(toCall)} bb callen.`:'.');
    acts.style.setProperty('--n',L.length);
    acts.innerHTML=L.map((x,k)=>`<button class="act syact" data-k="${k}" style="background:${x.col}">${x.label.replace(/<small>.*<\/small>/,'')}<small>${pct(A.freq[k])}${x.o.a==='bet'&&!x.o.allin?' · '+Math.round(x.o.add/n.pot*100)+' % Pot':''}</small></button>`).join('');
    acts.onclick=e=>{const b=e.target.closest('[data-k]'); if(!b||SYS.loading) return; const k=+b.dataset.k;
      SYS.trail=SYS.trail.slice(0,SYS.path.length+1); SYS.trail.push({l:`${syPN(p)} ${L[k].plain}`}); syGo([...SYS.path,k]);};
  }else{
    acts.innerHTML=''; acts.style.removeProperty('--n');
    info.textContent=n.type==='fold'?`${syPN(n.player)} foldet. Die Hand ist vorbei.`:n.type==='allin'?'Beide sind All-in. Die restlichen Karten werden ausgeteilt.':'Showdown.';
  }
  const TABS=[['strat',n.type==='player'?'Strategie':'Range'],['rng','Ranges'],['eq','Equity'],['cat','Kategorien']];
  syChips(tabs,TABS,SY.tab,v=>{SY.tab=v; sySave(); syRenderNode();});
  if(SY.tab==='strat') body.innerHTML=syStratHTML(n,n.type==='player'?n.player:0,A0,A1);
  else if(SY.tab==='rng') body.innerHTML=syRangesHTML(n,A0,A1);
  else if(SY.tab==='eq') body.innerHTML=syEqHTML(n,A0,A1);
  else body.innerHTML=syCatHTML(n,A0,A1);
  body.onclick=e=>{const c=e.target.closest('[data-i]'); if(c){SYS.sel=+c.dataset.i; syRenderNode(); const d=$('#sy-detail'); if(d) d.scrollIntoView({block:'nearest',behavior:'smooth'}); return;}
    const b=e.target.closest('[data-color]'); if(b){SY.color=b.dataset.color; sySave(); syRenderNode(); return;}
    const w=e.target.closest('[data-who]'); if(w){SYS.who=+w.dataset.who; syRenderNode();}};
}
/* Farbskala für Equity/EV: rot (schlecht) → gelb → grün (gut) */
const syHeat=x=>{x=Math.max(0,Math.min(1,x)); return `color-mix(in srgb, ${x<0.5?'#C2413A':'#2C8956'} ${Math.round(Math.abs(x-0.5)*200)}%, #D9B44A)`;};
function syGrid(A,colorOf,hl){
  let h='<div class="grid sygrid">';
  for(let k=0;k<169;k++){const c=A.C[k],f=c.n?Math.min(1,c.w/c.n):0;
    h+=`<div class="cell${k===hl?' hl':''}${f<=0.001?' out':f<0.5?' lo':''}" data-i="${k}"><span class="fill" style="height:${Math.max(f>0.001?8:0,f*100)}%;background:${f>0.001?colorOf(c,k):'transparent'}"></span><b>${clsName(k)}</b></div>`;}
  return h+'</div>';
}
function syMix(S,cols){   /* waagrechter Farbverlauf aus Aktionsanteilen */
  let x=0; const parts=[]; const tot=S.reduce((a,b)=>a+b,0)||1;
  S.forEach((s,a)=>{const w=s/tot*100; parts.push(`${cols[a]} ${x}% ${x+w}%`); x+=w;});
  return `linear-gradient(90deg,${parts.join(',')})`;
}
function syStratHTML(n,p,A0,A1){
  const A=p===0?A0:A1,act=n.type==='player',L=act?syActs(n):[],cols=L.map(x=>x.col);
  const pot=n.pot;
  const color=act?SY.color:SY.color==='strat'?'eq':SY.color;
  const colorOf=color==='strat'?(c=>syMix(Array.from(c.s),cols)):color==='eq'?(c=>syHeat(c.eq/c.w)):(c=>syHeat((c.ev/c.w)/pot*0.8));
  let h=`<div class="chips sycol">${act?`<button class="chip" data-color="strat" aria-pressed="${color==='strat'}">Strategie</button>`:''}<button class="chip" data-color="eq" aria-pressed="${color==='eq'}">Equity</button><button class="chip" data-color="ev" aria-pressed="${color==='ev'}">EV</button></div>`;
  h+=`<p class="lbl">Range von ${syPN(p)}${act?'':' (nicht am Zug)'} · Höhe der Füllung = Anteil der Kombos in der Range</p>`;
  if(act) h+=`<div class="key">${L.map((x,k)=>`<span style="--c:${x.col}">${x.plain} ${pct(A.freq[k])}</span>`).join('')}</div>`;
  else h+=`<div class="key"><span style="--c:#C2413A">wenig</span><span style="--c:#D9B44A">mittel</span><span style="--c:#2C8956">viel ${color==='eq'?'Equity':'EV'}</span></div>`;
  h+=syGrid(A,colorOf,SYS.sel);
  h+=syDetailHTML(n,p,A,L);
  return h;
}
function syDetailHTML(n,p,A,L){
  const k=SYS.sel;
  if(k<0) return '<p class="cdetail" id="sy-detail">Tippe auf eine Hand für die einzelnen Kombos mit Strategie, EV und Equity.</p>';
  const c=A.C[k],rows=c.i.filter(i=>A.R[i]>0.0005).sort((x,y)=>(A.E[y]||0)-(A.E[x]||0));
  let h=`<div class="sydet" id="sy-detail"><h3>${clsName(k)} <small>${fmt(c.w)} von ${c.n} Kombos in der Range${c.w>0?` · Equity ${pct(c.eq/c.w)} · EV ${fmt(c.ev/c.w)} bb`:''}</small></h3>`;
  if(!rows.length) return h+'<p class="muted">Nicht in der Range.</p></div>';
  h+='<table class="sytab"><thead><tr><th>Kombo</th><th>Gewicht</th>'+(A.S?L.map(x=>`<th><i class="dot" style="background:${x.col}"></i>${x.plain}</th>`).join(''):'')+'<th>EV</th><th>Equity</th></tr></thead><tbody>';
  for(const i of rows){const hh=A.H[i];
    h+=`<tr><td>${syCardsHTML(hh,'sm')}</td><td>${Math.round(A.R[i]*100)} %</td>`;
    if(A.S) h+=L.map((x,a)=>`<td>${pct(A.S[a][i])}${n.evA?`<small>${fmt(n.evA[a][i])}</small>`:''}</td>`).join('');
    h+=`<td>${fmt(A.V[i]||0)}</td><td>${pct(A.E[i]||0)}</td></tr>`;}
  h+='</tbody></table>'+(A.S&&n.evA?'<p class="muted small">Unter jedem Anteil steht der EV dieser Aktion in bb (Anteil am Pot ab hier).</p>':'')+'</div>';
  return h;
}
function syRangesHTML(n,A0,A1){
  const col=c=>`color-mix(in srgb, var(--brass) ${Math.round(40+60*Math.min(1,c.w/c.n))}%, transparent)`;
  let h='<p class="lbl">Ranges beider Spieler an diesem Knoten. Füllhöhe = Anteil der Kombos, die noch in der Range sind.</p><div class="sytwo">';
  for(const [p,A] of [[0,A0],[1,A1]]) h+=`<div><h3 class="sub">${syPN(p)} ${p===0?'(OOP)':'(IP)'} <small>${fmt(A.tot)} Kombos · Equity ${pct(A.eq)}</small></h3>${syGrid(A,col,-1).replace(/data-i="\d+"/g,'')}</div>`;
  return h+'</div>';
}
function syEqHTML(n,A0,A1){
  /* Equity-Verteilung: Kombos nach Equity sortiert, x = Anteil der Range, y = Equity */
  const curve=A=>{const it=[]; A.H.forEach((h,i)=>{if(A.R[i]>0) it.push([A.E[i]||0,A.R[i]]);}); it.sort((a,b)=>b[0]-a[0]);
    let x=0; const pts=[[0,it.length?it[0][0]:0]]; for(const [e,w] of it){x+=w/A.tot; pts.push([x,e]);} return pts;};
  const W=560,H=260,L=40,B=30,T=12,R=12,px=x=>L+x*(W-L-R),py=y=>T+(1-y)*(H-T-B);
  const path=pts=>pts.map(([x,y],i)=>(i?'L':'M')+px(x).toFixed(1)+' '+py(y).toFixed(1)).join(' ');
  const c0=curve(A0),c1=curve(A1),C0='#3B6EA8',C1='#C77A2A';
  let svg=`<svg viewBox="0 0 ${W} ${H}" class="syeq" role="img" aria-label="Equity-Verteilung beider Ranges">`;
  for(const y of [0,0.25,0.5,0.75,1]) svg+=`<line x1="${L}" x2="${W-R}" y1="${py(y)}" y2="${py(y)}" class="gl"/><text x="${L-6}" y="${py(y)+4}" text-anchor="end">${y*100} %</text>`;
  for(const x of [0,0.25,0.5,0.75,1]) svg+=`<text x="${px(x)}" y="${H-8}" text-anchor="middle">${x*100} %</text>`;
  svg+=`<path d="${path(c0)}" fill="none" stroke="${C0}" stroke-width="2"/><path d="${path(c1)}" fill="none" stroke="${C1}" stroke-width="2"/></svg>`;
  const bk=A=>{const b=[0,0,0,0]; A.H.forEach((h,i)=>{const w=A.R[i]; if(w<=0) return; const e=A.E[i]||0; b[e>=0.75?0:e>=0.5?1:e>=0.25?2:3]+=w;}); return b.map(x=>A.tot?x/A.tot:0);};
  const B0=bk(A0),B1=bk(A1),BL=['über 75 %','50–75 %','25–50 %','unter 25 %'];
  let h=`<p class="lbl">Equity-Verteilung: jede Range von der stärksten zur schwächsten Hand sortiert (waagrecht = Anteil der Range).</p>
    <div class="key"><span style="--c:${C0}">${syPN(0)} (OOP) Ø ${pct(A0.eq)}</span><span style="--c:${C1}">${syPN(1)} (IP) Ø ${pct(A1.eq)}</span></div>${svg}
    <p class="lbl">Equity-Bereiche (Anteil der Range)</p><table class="sytab"><thead><tr><th>Equity</th><th>${syPN(0)}</th><th>${syPN(1)}</th></tr></thead><tbody>`;
  BL.forEach((l,i)=>h+=`<tr><td>${l}</td><td>${pct(B0[i])}</td><td>${pct(B1[i])}</td></tr>`);
  return h+'</tbody></table>';
}
function syCatHTML(n,A0,A1){
  const act=n.type==='player',L=act?syActs(n):[];
  const who=SYS.who===0||SYS.who===1?SYS.who:(act?n.player:0);
  const run=A=>{const made=SYMADE.map(()=>({w:0,e:0,s:new Float64Array(L.length)})),draw=SYDRAW.map(()=>({w:0,e:0,s:new Float64Array(L.length)}));
    A.H.forEach((h,i)=>{const w=A.R[i]; if(w<=0) return; const k=syCat(h,n.board);
      for(const [arr,j] of [[made,k.m],[draw,k.d]]){const x=arr[j]; x.w+=w; x.e+=w*(A.E[i]||0); if(A.S) for(let a=0;a<L.length;a++) x.s[a]+=w*A.S[a][i];}});
    return {made,draw};};
  const A=who===0?A0:A1,R=run(A),cols=L.map(x=>x.col),show=act&&who===n.player;
  let h=`<div class="chips"><button class="chip" data-who="0" aria-pressed="${who===0}">${syPN(0)} (OOP)</button><button class="chip" data-who="1" aria-pressed="${who===1}">${syPN(1)} (IP)</button></div>`;
  if(show) h+=`<div class="key" style="margin-top:8px">${L.map(x=>`<span style="--c:${x.col}">${x.plain}</span>`).join('')}</div>`;
  const tab=(title,names,arr)=>{let t=`<p class="lbl">${title}</p><table class="sytab sycat"><thead><tr><th>Kategorie</th><th>Anteil</th><th>Equity</th>${show?'<th>Strategie</th>':''}</tr></thead><tbody>`;
    names.forEach((nm,j)=>{const x=arr[j]; if(x.w<=0.0001) return;
      t+=`<tr><td>${nm}</td><td>${pct(x.w/A.tot)}</td><td>${pct(x.e/x.w)}</td>${show?`<td><span class="sybar" style="background:${syMix(Array.from(x.s),cols)}" title="${L.map((l,a)=>l.plain+' '+pct(x.s[a]/x.w)).join(', ')}"></span><small>${L.map((l,a)=>x.s[a]/x.w>=0.05?l.plain.split(' ')[0]+' '+pct(x.s[a]/x.w):'').filter(Boolean).join(' · ')}</small></td>`:''}</tr>`;});
    return t+'</tbody></table>';};
  h+=tab('Gemachte Hände',SYMADE,R.made);
  if(n.board.length<5) h+=tab('Draws',SYDRAW,R.draw);
  return h;
}

/* ================= Flop-Reports: Strategie über viele Flops =================
   Teilmengen der 1755 strategisch verschiedenen Flops, gleichmäßig über die Flop-Höhe verteilt; jeder Flop zählt
   mit seinem Anteil an allen 22.100 Flops. Gerechnet wird mit niedriger Priorität, fertige Flops bleiben gespeichert. */
let SYFLOPS=null;
function syCanon(){
  if(SYFLOPS) return SYFLOPS;
  const perms=[]; const P=(a,u)=>{if(!a.length){perms.push(u); return;} for(let i=0;i<a.length;i++) P(a.filter((_,j)=>j!==i),[...u,a[i]]);}; P([0,1,2,3],[]);
  const M2=new Map();
  for(let a=0;a<52;a++) for(let b=a+1;b<52;b++) for(let c=b+1;c<52;c++){
    let best=null;
    for(const pm of perms){const f=[a,b,c].map(x=>(x&~3)|pm[x&3]).sort((x,y)=>y-x),k=f[0]*2704+f[1]*52+f[2]; if(best===null||k<best[0]) best=[k,f];}
    const e=M2.get(best[0]); if(e) e.n++; else M2.set(best[0],{f:best[1],n:1});
  }
  const su=f=>new Set(f.map(c=>c&3)).size;
  SYFLOPS=[...M2.values()].sort((x,y)=>(y.f[0]>>2)-(x.f[0]>>2)||(y.f[1]>>2)-(x.f[1]>>2)||(y.f[2]>>2)-(x.f[2]>>2)||su(y.f)-su(x.f));
  return SYFLOPS;
}
function sySubset(k){
  const all=syCanon(),tot=all.reduce((a,b)=>a+b.n,0),out=new Map();
  let cum=0,j=0;
  for(let i=0;i<k;i++){const target=(i+0.5)/k*tot;
    while(j<all.length-1&&cum+all[j].n<target){cum+=all[j].n; j++;}
    const key=all[j].f.join(','),e=out.get(key); if(e) e.w+=1/k; else out.set(key,{f:all[j].f,w:1/k});}
  return [...out.values()];
}
const syRepKey=()=>[N,SY.pt,SY.o,SY.v,SY.stack,SY.q].join('|');
const SYRQ={fast:{t:2,ms:30000},normal:{t:1.0,ms:90000},high:{t:0.5,ms:240000}};
async function syRepRun(){
  if(SYS.rep){SYS.rep.stop=true; return;}
  if(SY.v<0) return;
  const key=syRepKey(),sp=sySpot(SY.pt,SY.o,SY.v,SY.stack),list=sySubset(SY.nf),Q=SYRQ[SY.q]||SYRQ.normal;
  const R=SY.reports[key]||(SY.reports[key]={flops:{}});
  /* höchstens 6 gespeicherte Reports behalten */
  const ks=Object.keys(SY.reports); if(ks.length>6) for(const k of ks.slice(0,ks.length-6)) if(k!==key) delete SY.reports[k];
  const run=SYS.rep={stop:false,done:0,n:list.length,cur:null};
  $('#sy-go').textContent='Report anhalten'; $('#sy-go').disabled=false;
  try{
    for(const fl of list){
      if(run.stop) break;
      const fk=fl.f.join(',');
      if(R.flops[fk]){run.done++; continue;}
      run.cur=fl.f; syRepRender();
      let ok=false;
      for(let t=0;t<3&&!ok&&!run.stop;t++){
        const b=syBody(sp,fl.f,SY.q,{summary:true,prefetch:true,budgetMs:Math.round(Q.ms*(SET.solverT||1)),target:Q.t});
        const r=await syPost('/api/solve',b);
        let res;
        for(;;){res=await syGet(`/api/result?id=${r.id}&mode=final&wait=4000`).catch(()=>null);
          if(run.stop){syPost('/api/stop',{id:r.id}).catch(()=>{}); break;}
          if(res&&res.done) break;}
        if(res&&res.summary&&res.summary.root){R.flops[fk]={s:res.summary,x:res.expl}; ok=true;}
      }
      if(ok){run.done++; sySave();}
      syRepRender();
    }
  }catch(e){$('#sy-status').textContent='Fehler: '+e.message;}
  SYS.rep=null; syRenderSetup(); syRepRender();
}
function syRepRender(){
  const box=$('#sy-rep'); if(!box||SY.mode!=='rep') return;
  const key=syRepKey(),R=SY.reports[key],list=sySubset(SY.nf),run=SYS.rep;
  const st=$('#sy-status');
  if(run) st.innerHTML=`Report läuft: ${run.done} von ${run.n} Flops fertig, höchstens ${Math.round((SYRQ[SY.q]||SYRQ.normal).ms*(SET.solverT||1)/1000)} s je Flop`+(run.cur?` · rechnet ${syCardsHTML(run.cur,'sm')}`:'');
  else if(!SYS.busy) st.textContent='';
  if(run) {$('#sy-go').textContent='Report anhalten'; $('#sy-go').disabled=false;}
  const rows=list.map(fl=>({f:fl.f,w:fl.w,r:R&&R.flops[fl.f.join(',')]})).filter(x=>x.r);
  if(!rows.length){box.innerHTML=`<p class="info">Noch keine Daten für diesen Spot. „Report rechnen“ löst ${list.length} Flops nacheinander (mit niedriger Priorität, du kannst nebenher weiter trainieren). Fertige Flops bleiben gespeichert.</p>`; return;}
  const side=SY.rside==='ac'?'afterCheck':'root';
  const first=rows.find(x=>x.r.s[side]); if(!first){box.innerHTML='<p class="info">Keine Daten.</p>'; return;}
  const nd=first.r.s[side],fake={acts:nd.acts.map(o=>o.add==null?Object.assign({},o,{add:o.amt||o.to||0}):o),pot:first.r.s.pot};
  const L=syActs(fake),cols=L.map(x=>x.col),A=L.length;
  const fr=x=>x.r.s[side]?x.r.s[side].freq:new Array(A).fill(0);
  const avg=arr=>{const o=new Array(A).fill(0); let w=0,ev=0,eq=0; for(const x of arr){const f=fr(x); for(let a=0;a<A;a++) o[a]+=x.w*f[a]; w+=x.w; ev+=x.w*x.r.s.ev[0]/x.r.s.pot; eq+=x.w*x.r.s.eq[0];}
    return {f:o.map(v=>w?v/w:0),ev:w?ev/w:0,eq:w?eq/w:0,n:arr.length};};
  const tot=avg(rows);
  const pn=p=>{const sp=sySpot(SY.pt,SY.o,SY.v,SY.stack); return POS[p===0?sp.oop:sp.ip];};
  let h=`<div class="chips"><button class="chip" data-rs="root" aria-pressed="${side==='root'}">${pn(0)} (OOP) zuerst</button><button class="chip" data-rs="ac" aria-pressed="${side!=='root'}">${pn(1)} (IP) nach Check</button></div>`;
  h+=`<div class="key" style="margin-top:10px">${L.map((x,a)=>`<span style="--c:${x.col}">${x.plain} ${pct(tot.f[a])}</span>`).join('')}</div>`;
  const bad=rows.filter(x=>x.r.x>5).length;
  h+=`<p class="muted small">${rows.length} von ${list.length} Flops gerechnet${bad?`, davon ${bad} noch ungenau (über 5 %)`:''}. Durchschnitt gewichtet nach Häufigkeit der Flops. ${pn(0)} hat im Schnitt ${pct(tot.eq)} Equity und ${pct(tot.ev)} vom Pot als EV.</p>`;
  /* nach Board-Typ */
  const G=[['Höhe',[['a','Ass-hoch'],['k','K/Q/J-hoch'],['low','10 oder niedriger']],0],['Farben',[['rain','Regenbogen'],['two','Zwei einer Farbe'],['mono','Monoton']],1],['Struktur',[['pair','Gepaart'],['conn','Verbunden'],['dry','Unverbunden']],2]];
  h+='<p class="lbl">Nach Board-Typ</p><table class="sytab"><tbody>';
  for(const [gn,opts,ix] of G){h+=`<tr class="grp"><td colspan="3">${gn}</td></tr>`;
    for(const [k,l] of opts){const sub=rows.filter(x=>texOf(x.f)[ix]===k); if(!sub.length) continue; const a=avg(sub);
      h+=`<tr><td>${l} <small class="muted">(${sub.length})</small></td><td class="barcell"><span class="sybar wide" style="background:${syMix(a.f,cols)}"></span></td><td><small>${L.map((x,j)=>a.f[j]>=0.03?x.plain.split(' ')[0]+' '+pct(a.f[j]):'').filter(Boolean).join(' · ')}</small></td></tr>`;}}
  h+='</tbody></table>';
  /* je Flop, sortierbar */
  const sk=SY.rsort,dir=SY.rdir;
  const sorted=rows.slice().sort((x,y)=>{if(sk==='flop') return dir*((y.f[0]-x.f[0])||(y.f[1]-x.f[1])||(y.f[2]-x.f[2]));
    if(sk==='eq') return dir*(y.r.s.eq[0]-x.r.s.eq[0]); if(sk==='x') return dir*(y.r.x-x.r.x); if(sk==='ev') return dir*(y.r.s.ev[0]/y.r.s.pot-x.r.s.ev[0]/x.r.s.pot);
    const a=+sk; return dir*(fr(y)[a]-fr(x)[a]);});
  const th=(k,l)=>`<th><button class="linkbtn" data-sort="${k}">${l}${sk===k?(dir>0?' ▼':' ▲'):''}</button></th>`;
  h+=`<p class="lbl">Alle Flops (antippen zum Öffnen im Study-Modus)</p><div class="sywrap"><table class="sytab syrep"><thead><tr>${th('flop','Flop')}<th></th>${L.map((x,a)=>th(String(a),x.plain.split(' ')[0]+(x.o.a==='bet'&&!x.o.allin?' '+Math.round(x.o.add/fake.pot*100)+'%':''))).join('')}${th('eq','Equity')}${th('ev','EV')}${th('x','Genauigkeit')}</tr></thead><tbody>`;
  for(const x of sorted){const f=fr(x);
    h+=`<tr data-flop="${x.f.join(',')}"><td class="nowrap">${syCardsHTML(x.f,'sm')}</td><td class="barcell"><span class="sybar" style="background:${syMix(f,cols)}"></span></td>${f.map(v=>`<td>${pct(v)}</td>`).join('')}<td>${pct(x.r.s.eq[0])}</td><td>${pct(x.r.s.ev[0]/x.r.s.pot)}</td><td class="${x.r.x>5?'bad':''}">${fmt(x.r.x)} %</td></tr>`;}
  h+='</tbody></table></div><p class="muted small">Equity und EV gelten für '+pn(0)+' (OOP), EV als Anteil am Pot. Genauigkeit = wie viel ein perfekter Gegner gegen diese Lösung noch gewinnen könnte, in % vom Pot (unter 1 % ist sehr gut; über 5 % rot: ungenau, mit „Genau“ neu rechnen).</p>';
  box.innerHTML=h;
  box.onclick=e=>{
    const r=e.target.closest('[data-rs]'); if(r){SY.rside=r.dataset.rs; sySave(); syRepRender(); return;}
    const s=e.target.closest('[data-sort]'); if(s){const k=s.dataset.sort; if(SY.rsort===k) SY.rdir=-SY.rdir; else{SY.rsort=k; SY.rdir=1;} sySave(); syRepRender(); return;}
    const t=e.target.closest('[data-flop]'); if(t&&!SYS.busy){SY.flop=t.dataset.flop.split(',').map(Number); SY.mode='sol'; sySave(); syRender(); sySolve();}
  };
}
/*STUDY-END*/
