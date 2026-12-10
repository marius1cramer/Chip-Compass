/*REVIEW-START*/
/* ================= Review: eigene Turnier-Hände aus GGPoker-Hand-Historien =================
   Import (.txt, mehrere Dateien), Nachspielen am Tisch, Bewertung jeder Entscheidung:
   preflop mit den Charts (ohne Antes, Chip-EV), ab dem Flop heads-up mit dem Solver (Ranges aus der Preflop-Linie,
   über die Aktionen der Hand eingeengt). Multiway-Pots nach dem Flop und Limp-Pots werden nur gezeigt. */
const RVKEY='pokertrainer-review';
let RV=(()=>{try{const x=JSON.parse(localStorage.getItem(RVKEY)); if(x&&x.t&&x.res) return x;}catch(e){} return {t:{},res:{}};})();
const rvSave=()=>{try{localStorage.setItem(RVKEY,JSON.stringify(RV)); return true;}catch(e){return false;}};
const RVS={tid:null,hid:null,step:0,filter:'play',run:false,stop:false,sim:null};
const rvNum=s=>+String(s).replace(/,/g,'');
const ggCard=s=>{const r='23456789TJQKA'.indexOf(s[0]),u='shdc'.indexOf(s[1]); return r<0||u<0?-1:r*4+u;};
/* N und Positionen kurz auf die Tischgröße der Hand umstellen (Charts, Tisch-Darstellung) */
function withN(n,f){const o=N; if(o===n) return f(); setPlayers(n); try{return f();}finally{setPlayers(o);}}

function parseGG(text){
  const out=[];
  for(const b of String(text).split(/\r?\n(?=Poker Hand #)/)){
    const L=b.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    const m=L[0]&&L[0].match(/^Poker Hand #(\S+): Tournament #(\d+), (.*?) Hold'em No Limit - Level(\d+)\(([\d,.]+)\/([\d,.]+)(?:\(([\d,.]+)\))?\) - (.+)$/);
    if(!m) continue;
    const H={id:m[1],tid:m[2],tn:m[3].trim(),lv:+m[4],sb:rvNum(m[5]),bb:rvNum(m[6]),an:m[7]?rvNum(m[7]):0,ts:m[8],btn:0,pl:[],hero:-1,hc:null,a:[],bd:[],sh:{},won:{}};
    const idx=n=>H.pl.findIndex(p=>p.n===n);
    let st=-1,phase=0;
    for(let i=1;i<L.length;i++){
      const s=L[i]; let x;
      if(x=s.match(/Seat #(\d+) is the button/)){H.btn=+x[1]; continue;}
      if(s.startsWith('*** SUMMARY')){phase=2; continue;}
      if(phase===2) continue;
      if(phase===0&&(x=s.match(/^Seat (\d+): (.+) \(([\d,]+) in chips\)/))){H.pl.push({s:+x[1],n:x[2],c:rvNum(x[3])}); continue;}
      if(x=s.match(/^(.+): posts the ante ([\d,]+)/)){H.a.push([-1,idx(x[1]),'ante',rvNum(x[2])]); continue;}
      if(x=s.match(/^(.+): posts small blind ([\d,]+)/)){H.a.push([-1,idx(x[1]),'sb',rvNum(x[2])]); continue;}
      if(x=s.match(/^(.+): posts big blind ([\d,]+)/)){H.a.push([-1,idx(x[1]),'bb',rvNum(x[2])]); continue;}
      if(s.startsWith('*** HOLE CARDS')){st=0; phase=1; continue;}
      if(x=s.match(/^Dealt to (.+?) \[(\w\w) (\w\w)\]/)){H.hero=idx(x[1]); H.hc=[ggCard(x[2]),ggCard(x[3])]; continue;}
      if(x=s.match(/^\*\*\* (FLOP|TURN|RIVER) \*\*\* (.*)$/)){st={FLOP:1,TURN:2,RIVER:3}[x[1]];
        H.bd=[...x[2].matchAll(/\[([^\]]+)\]/g)].flatMap(g=>g[1].split(' ')).map(ggCard); H.a.push([st,-1,'st',0]); continue;}
      if(x=s.match(/^Uncalled bet \(([\d,]+)\) returned to (.+)$/)){H.a.push([st,idx(x[2]),'ret',rvNum(x[1])]); continue;}
      if(x=s.match(/^(.+?): shows \[([^\]]+)\]/)){const p=idx(x[1]),cs=x[2].split(' ').map(ggCard); if(p>=0&&cs.length===2&&!H.sh[p]) H.sh[p]=cs; continue;}
      if(x=s.match(/^(.+) collected ([\d,]+) from pot/)){const p=idx(x[1]); if(p>=0) H.won[p]=(H.won[p]||0)+rvNum(x[2]); continue;}
      if(x=s.match(/^(.+?): (folds|checks|calls ([\d,]+)|bets ([\d,]+)|raises ([\d,]+) to ([\d,]+))( and is all-in)?$/)){
        const p=idx(x[1]); if(p<0||st<0) continue; const ai=x[7]?1:0;
        if(x[2]==='folds') H.a.push([st,p,'f',0]); else if(x[2]==='checks') H.a.push([st,p,'x',0]);
        else if(x[3]) H.a.push([st,p,'c',rvNum(x[3]),ai]); else if(x[4]) H.a.push([st,p,'b',rvNum(x[4]),ai]); else H.a.push([st,p,'r',rvNum(x[6]),ai]);
      }
    }
    if(H.hero<0||!H.hc||H.hc.some(c=>c<0)||H.pl.length<2||!(H.bb>0)) continue;
    out.push(H);
  }
  return out;
}

/* Positionen: SB und BB aus den Blinds, davor im Uhrzeigersinn bis zum Button. Weniger als 6 Spieler: wie 6-max, die frühen Plätze bleiben leer. */
function rvPos(H){
  const n=H.pl.length,Nr=Math.min(9,Math.max(6,n));
  const order=H.pl.map((p,i)=>({i,s:p.s})).sort((a,b)=>a.s-b.s);
  let k0=order.findIndex(x=>x.s>H.btn); if(k0<0) k0=0;
  const ord=[...order.slice(k0),...order.slice(0,k0)].map(x=>x.i);   /* nach dem Button im Uhrzeigersinn, Button zuletzt */
  const bbp=(H.a.find(a=>a[2]==='bb')||[])[1],sbp=(H.a.find(a=>a[2]==='sb')||[])[1];
  const pos=new Array(n).fill(-1);
  if(n===2){const btn=H.pl.findIndex(p=>p.s===H.btn); pos[btn]=Nr-2; pos[1-btn]=Nr-1; return {N:Nr,pos,hu:true};}
  let bi=ord.indexOf(bbp); if(bi<0) bi=Math.min(1,ord.length-1);
  if(sbp!=null&&sbp!==bbp) pos[sbp]=Nr-2;
  pos[ord[bi]]=Nr-1;
  const rest=ord.slice(bi+1).filter(i=>pos[i]<0),m=rest.length;
  rest.forEach((i,j)=>{pos[i]=Nr-2-m+j;});
  ord.forEach(i=>{if(pos[i]<0) pos[i]=Nr-2;});   /* Sonderfall: toter Small Blind */
  return {N:Nr,pos};
}

/* ---------- Hand durchspielen: Tischbilder, Texte, Entscheidungen ---------- */
function rvSim(H){
  const P=rvPos(H),Nr=P.N,bb=H.bb,hp=H.hero,hi=P.pos[hp],seatOf=i=>P.pos[i];
  const T={hero:hi,board:[],pot:0,seats:Array.from({length:Nr},()=>({folded:true,bet:0,stack:0,cards:null,empty:true}))};
  const start=new Array(Nr).fill(0);
  H.pl.forEach((p,i)=>{const s=T.seats[seatOf(i)]; s.folded=false; s.empty=false; s.stack=p.c/bb; s.cards=i===hp?H.hc.slice():'back'; start[seatOf(i)]=p.c/bb;});
  const snaps=[],decs=[],NM=['Preflop','Flop','Turn','River'];
  const snap=(text,dec)=>snaps.push({T:JSON.parse(JSON.stringify(T)),text,dec:dec==null?-1:dec});
  let inv=0,st=0,maxBet=0;
  const name=i=>i===hp?'Du':POS[seatOf(i)]||'?';
  const verb=(i,du,er)=>i===hp?du:er;
  const pre=[];   /* Preflop-Aktionen (ohne Blinds und Antes) */
  for(let k=0;k<H.a.length;k++){
    const a=H.a[k],[s0,pi,ty,amt0]=a,amt=amt0/bb,seat=pi>=0?T.seats[seatOf(pi)]:null;
    if(ty==='ante'){seat.stack-=amt; T.pot+=amt; if(pi===hp) inv+=amt; continue;}
    if(ty==='sb'||ty==='bb'){seat.stack-=amt; seat.bet+=amt; T.pot+=amt; maxBet=Math.max(maxBet,seat.bet); if(pi===hp) inv+=amt;
      if(ty==='bb'||!H.a.some(x=>x[2]==='bb')) snap(`Blinds ${fmt(H.sb/bb)}/1 bb${H.an?`, Ante ${fmt(H.an/bb)} bb`:''}. Du hast ${shortHand(H.hc)} am ${POS[hi]}.`); continue;}
    if(ty==='st'){st=s0; T.seats.forEach(s=>s.bet=0); maxBet=0; T.board=H.bd.slice(0,st===1?3:st===2?4:5);
      snap(`${NM[st]}: ${(st===1?T.board:T.board.slice(-1)).map(cardTxt).join(' ')}`); continue;}
    if(ty==='ret'){seat.bet-=amt; seat.stack+=amt; T.pot-=amt; if(pi===hp) inv-=amt; continue;}
    if(pi===hp){decs.push({k,st,snap:snaps.length}); snap(`Du bist dran (${NM[st]}).`,decs.length-1);}
    if(st===0) pre.push(a);
    let t='';
    if(ty==='f'){seat.folded=true; if(pi!==hp) seat.cards=null; t=`${name(pi)} ${verb(pi,'foldest','foldet')}.`;}
    else if(ty==='x') t=`${name(pi)} ${verb(pi,'checkst','checkt')}.`;
    else if(ty==='c'){seat.bet+=amt; seat.stack-=amt; T.pot+=amt; if(pi===hp) inv+=amt; t=`${name(pi)} ${verb(pi,'callst','callt')} ${fmt(r1(amt))} bb${a[4]?' (All-in)':''}.`;}
    else if(ty==='b'){seat.bet+=amt; seat.stack-=amt; T.pot+=amt; if(pi===hp) inv+=amt; maxBet=seat.bet; t=`${name(pi)} ${verb(pi,'setzt','setzt')} ${fmt(r1(amt))} bb${a[4]?' (All-in)':''}.`;}
    else if(ty==='r'){const add=amt-seat.bet; seat.bet=amt; seat.stack-=add; T.pot+=add; if(pi===hp) inv+=add; maxBet=amt; t=`${name(pi)} ${verb(pi,'raist','raist')} auf ${fmt(r1(amt))} bb${a[4]?' (All-in)':''}.`;}
    if(pi===hp) decs[decs.length-1].t=t;
    snap(`${NM[st]}: ${t}`);
  }
  /* Showdown und Gewinn */
  const won=(H.won[hp]||0)/bb,net=Math.round((won-inv)*100)/100;
  let sd=false; for(const k in H.sh){const s=T.seats[seatOf(+k)]; if(s&&+k!==hp){s.cards=H.sh[k]; sd=true;}}
  T.seats.forEach(s=>s.bet=0);
  for(const k in H.won){const s=T.seats[seatOf(+k)]; if(s) s.stack+=H.won[k]/bb;} T.pot=0;
  const ws=Object.keys(H.won).map(k=>+k===hp?'du':POS[seatOf(+k)]);
  snap(`${sd?'Showdown. ':''}${ws.length?ws.join(' und ')+(ws.length>1?' gewinnen':ws[0]==='du'?' gewinnst':' gewinnt')+' den Pot. ':''}Ergebnis: ${signed(net)} bb.`);
  return {P,Nr,hi,start,snaps,decs,pre,net};
}
const r1=x=>Math.round(x*10)/10;

/* ---------- Preflop-Bewertung mit den Charts ---------- */
function rvGradePre(H,S,d){try{return rvGradePre0(H,S,d);}catch(e){return {na:'Dieser Spot ist nicht in den Charts.'};}}
function rvGradePre0(H,S,d){
  const {P,Nr,hi,start}=S,hp=H.hero,hc=cls(H.hc),hn=clsName(hc),a=H.a[d.k],ty=a[2],amt=a[3]/H.bb,ai=!!a[4];
  const before=S.pre.slice(0,S.pre.findIndex(x=>x===a)),posOf=i=>P.pos[i];
  const raises=before.filter(x=>x[2]==='r'),mine=before.filter(x=>x[1]===hp);
  const stk=start,E1=p=>{let m=0; for(let q=p+1;q<Nr;q++) m=Math.max(m,stk[q]); return Math.min(stk[p],m);};
  const firstR=before.findIndex(x=>x[2]==='r'),limps=before.filter((x,i)=>x[2]==='c'&&(firstR<0||i<firstR)).length;
  const callsAfter=firstR<0?0:before.filter((x,i)=>i>firstR&&x[2]==='c'&&x[1]!==hp).length;
  const no=why=>({na:why});
  if(S.P.hu) return no('Heads-up-Spots sind nicht in den Charts.');
  let sp,ext={},act,rl='Raise',ty2,e;
  const R=x=>x[3]/H.bb;
  if(!mine.length&&!raises.length){
    if(limps) return no('Vor dir wurde gelimpt: Limp-Pots sind nicht in den Charts.');
    if(hi===Nr-1) return null;   /* Big Blind ohne Raise: Check, keine Entscheidung */
    e=E1(hi); const short=e<PF; sp=at(e,()=>spRfi(hi,false)); ty2='rfi'; rl=short?'All-in':'Raise';
    ext={S:e,sbLimp:hi===Nr-2,pushOK:!short&&e<40&&at(e,()=>solvePush(hi).push).r[hc]>=0.5,pushA:!short&&e>=PF&&e<PUSHMIX?at(e,()=>rfiMix(hi)).a[hc]:null};
    act=ty==='f'?'fold':ty==='c'?'limp':ty==='r'?(short?'raise':ai?'allin':'raise'):null;
  }else if(!mine.length&&raises.length===1){
    if(limps) return no('Vor dem Raise wurde gelimpt: dieser Spot ist nicht in den Charts.');
    if(callsAfter) return no('Vor dir hat schon jemand gecallt (Multiway): dieser Spot ist nicht in den Charts.');
    const v=posOf(raises[0][1]),os=R(raises[0]),e1=E1(v); e=Math.min(stk[hi],stk[v]); ext={S:e}; ty2='open';
    if(e1<PF||(raises[0][4]&&e<40)){
      sp=at(e,()=>solvePush(v).call[hi===Nr-2?1:hi===Nr-1?2:0]); rl='All-in';
      if(ty==='r'){sp=isoSpot(sp); act='raise'; ext.iso=true; ext.commit=true;} else act=ty==='f'?'fold':ty==='c'?'call':null;
    }else if(raises[0][4]) return no('Open-Shove mit tiefem Stack: nicht in den Charts.');
    else if(e<40){sp=at(e,()=>solveReshove(v,hi,os).open); rl='All-in';
      act=ty==='f'?'fold':ty==='c'?'call':ty==='r'?(ai||amt>=e*0.8?'raise':'raise3'):null;
      if(act==='raise3') ext.r3={h:hi,v,os,t3:amt,S:e};}
    else{sp=at(e,()=>vsOpenSpot(hi,v)); rl='3-Bet'; act=ty==='f'?'fold':ty==='c'?'call':ty==='r'?(ai?'allin':'raise'):null;}
  }else if(mine.length===1&&mine[0][2]==='r'&&raises.length===2&&raises[0][1]===hp){
    const v=posOf(raises[1][1]),os=R(raises[0]); e=Math.min(stk[hi],stk[v]); ext={S:e}; ty2='3bet';
    if(before.some((x,i)=>i>before.indexOf(raises[0])&&x[2]==='c')) return no('Nach deinem Raise wurde gecallt (Multiway): nicht in den Charts.');
    if(raises[1][4]&&e<40){sp=at(e,()=>solveReshove(hi,v,os).call); rl='All-in'; act=ty==='f'?'fold':'call';}
    else if(e>=40){sp=at(e,()=>vs3betSpot(hi,v)); rl='4-Bet'; act=ty==='f'?'fold':ty==='c'?'call':ty==='r'?(ai?'allin':'raise'):null;}
    else return no('3-Bet bei weniger als 40 bb ohne All-in: nicht in den Charts.');
  }else if(mine.length===1&&mine[0][2]==='r'&&raises.length===3&&raises[1][1]===hp&&raises[0][1]!==hp&&raises[2][1]===raises[0][1]){
    const v=posOf(raises[2][1]); e=Math.min(stk[hi],stk[v]); ext={S:e}; ty2='4bet';
    if(e<40) return no('4-Bet bei weniger als 40 bb: nicht in den Charts.');
    sp=at(e,()=>vs4Spot(hi,v)); rl='All-in'; act=ty==='f'?'fold':ty==='c'?'call':'raise';
  }else if(mine.length===2&&raises.length===4&&raises[0][1]===hp&&raises[2][1]===hp&&raises[3][1]===raises[1][1]){
    const v=posOf(raises[3][1]); e=Math.min(stk[hi],stk[v]); ext={S:e}; ty2='4bet';
    if(e<40) return no('Bei weniger als 40 bb nicht in den Charts.');
    sp=at(e,()=>vs5Spot(hi,v)); rl='Raise'; act=ty==='f'?'fold':'call';
  }else return no('Diese Preflop-Linie (Limps, mehrere Raises oder Calls) ist nicht in den Charts.');
  if(!sp||!act) return no('Diese Aktion lässt sich nicht zuordnen.');
  const res=gradeMine(sp,hc,act,ext),{g,q,fr}=res;
  const html=`<p>Lösung für ${hn} am ${POS[hi]}, effektiv ${fmt(r1(e))} bb (Charts ohne Antes):</p>`+mixHTML(fr,rl)+evLine(res,rl)+extraNote(act,q,ext)+
    `<p style="margin-top:12px">Chart für diesen Spot:</p><div class="key">${sp.r.some(x=>x>0)?`<span style="--c:var(--raise)">${rl}</span>`:''}${sp.c.some(x=>x>0)?'<span style="--c:var(--call)">Call</span>':''}<span style="--c:var(--fold)">Fold</span></div><div class="grid">${chartHTML(sp,hc,rl)}</div>`;
  return {g,q,t:QN[q],html,loss:res.loss,st:0,log:{ty:ty2,pos:POS[hi],hc,act,q,fr,close:!!closeSet(sp)[hc],e,loss:res.loss}};
}

/* ---------- Postflop: Ranges aus der Preflop-Linie, Entscheidungen heads-up für den Solver vorbereiten ---------- */
function rvPostCtx(H,S){try{return rvPostCtx0(H,S);}catch(e){return {list:[],na:'Preflop-Linie nicht in den Charts: nach dem Flop nicht bewertet.'};}}
/* Range eines Spielers aus der Preflop-Linie. Charts, wo es sie gibt; sonst Näherungen (Limp, Iso-Raise, Cold-Call). */
const RV_PREM=(()=>{const x=new Float32Array(169); for(let i=0;i<169;i++){const a=(i/13)|0,b=i%13; if((a===b&&a<=4)||(a===0&&b<=3)||(a===1&&b===2)||(b===0&&a<=2)) x[i]=1;} return x;})();   /* 99+, AJs+, KQs, AQo+ */
function rvLimp(Nr){const btn=baseRfi(Nr-3).r,x=new Float32Array(169); for(let i=0;i<169;i++) x[i]=(0.15+0.85*btn[i])*(RV_PREM[i]?0.3:1); return x;}
function rvRange(H,S,i){
  const {P,Nr,start}=S,pre=S.pre,p=P.pos[i],stk=start,raises=pre.filter(a=>a[2]==='r'),nR=raises.length;
  const pos=j=>P.pos[j],eD=q=>Math.max(40,Math.min(100,Math.min(stk[p],stk[q])));
  const E1=x=>{let m=0; for(let q=x+1;q<Nr;q++) m=Math.max(m,stk[q]); return Math.min(stk[x],m);};
  const strong=f=>{const x=new Float32Array(169); for(let k=0;k<169;k++) x[k]=f(k)?1:0; return x;};
  const tight=()=>strong(k=>RV_PREM[k]>0);
  const firstR=pre.findIndex(a=>a[2]==='r'),limpedBefore=j=>pre.some((a,n)=>a[1]===j&&a[2]==='c'&&(firstR<0||n<firstR));
  try{
    if(!nR) return p===Nr-1?Float32Array.from({length:169},(_,k)=>RV_PREM[k]?0.3:1):rvLimp(Nr);
    const last=raises[nR-1][1];
    if(i===last){
      if(nR===1){const lim=pre.slice(0,firstR).some(a=>a[2]==='c'); return lim?at(Math.max(40,E1(p)),()=>baseRfi(p)).r:at(E1(p),()=>baseRfi(p)).r;}
      const o=pos(raises[0][1]);
      if(nR===2) return o<p?at(eD(raises[0][1]),()=>vsOpenSpot(p,o)).r:tight();
      if(nR===3){const t=pos(raises[1][1]); return p<t&&raises[0][1]===i?at(eD(raises[1][1]),()=>vs3betSpot(p,t)).r:tight();}
      return tight();
    }
    /* hat den letzten Raise gecallt (oder vorher gelimpt und dann gecallt) */
    const r=pos(last);
    if(nR===1) return p>r?at(eD(last),()=>baseOpen(p,r)).c:rvLimp(Nr);
    if(nR===2){const o=raises[0][1]; if(o===i&&p<r) return at(eD(last),()=>vs3betSpot(p,r)).c; return tight();}
    if(nR===3){const t=raises[1][1]; if(t===i) {const o=pos(raises[0][1]); return o<p?at(eD(raises[0][1]),()=>vs4Spot(p,o)).c:tight();} return tight();}
    return tight();
  }catch(e){return tight();}
}
function rvPostCtx0(H,S){
  const {P,Nr}=S,hp=H.hero,bb=H.bb;
  const fi=H.a.findIndex(a=>a[2]==='st'&&a[0]===1); if(fi<0) return {list:[]};
  const folded=new Set(); H.a.slice(0,fi).forEach(a=>{if(a[2]==='f') folded.add(a[1]);});
  const alive=H.pl.map((_,i)=>i).filter(i=>!folded.has(i));
  if(!alive.includes(hp)) return {list:[]};
  if(S.P.hu) return {list:[],na:'Heads-up-Tisch: nach dem Flop nicht bewertet.'};
  if(alive.length>3) return {list:[],na:`Flop mit ${alive.length} Spielern: ab 4 Spielern wird nicht bewertet (nur gezeigt).`};
  const fs=S.snaps.find(s=>s.T.board.length===3); if(!fs) return {list:[]};
  const raises=S.pre.filter(a=>a[2]==='r'),agg=raises.length?raises[raises.length-1][1]:-1;
  const pt=alive.length>2?'mw':!raises.length?'limp':raises.length===1?'srp':raises.length===2?'3b':'4b';
  const R={}; for(const i of alive){let r=rvRange(H,S,i); if(!r||!r.some(x=>x>0)) return {list:[],na:'Keine Range für diesen Spot.'}; R[i]=Float32Array.from(r);}
  const hc=cls(H.hc); if(!(R[hp][hc]>0)) R[hp][hc]=0.3;
  const act=new Set(alive),stack={},bet={},C={};
  alive.forEach(i=>{stack[i]=fs.T.seats[P.pos[i]].stack; bet[i]=0;});
  let pot=fs.T.pot,st=-1,raisesN=0,checks=0,board=[],acted=new Set();
  const list=[];
  for(let k=fi;k<H.a.length;k++){
    const a=H.a[k],[s0,pi,ty,amt0]=a,amt=amt0/bb;
    if(ty==='st'){st=s0-1; board=H.bd.slice(0,s0===1?3:s0===2?4:5); act.forEach(i=>bet[i]=0); raisesN=0; checks=0; acted=new Set();
      const dead=new Uint8Array(52); board.forEach(c=>dead[c]=1);
      for(const i of act) C[i]=C[i]?C[i].filter(x=>!dead[x.a]&&!dead[x.b]):combosOf(R[i],dead);
      continue;}
    if(ty==='ret'){if(bet[pi]!=null){bet[pi]-=amt; stack[pi]+=amt;} pot-=amt; continue;}
    if(!act.has(pi)||st<0) continue;
    let maxB=0; act.forEach(i=>maxB=Math.max(maxB,bet[i]));
    const toCall=Math.max(0,maxB-bet[pi]);
    if(pi===hp){const cp={}; act.forEach(i=>cp[i]=C[i].map(x=>({a:x.a,b:x.b,w:x.w})));
      list.push({k,st,board:board.slice(),pot,act:[...act],bet:{...bet},stack:{...stack},raises:raisesN,checks,acted:[...acted],toCall,C:cp,ty,amt,ai:!!a[4],agg:agg===hp,pt,maxB});}
    /* Range des Handelnden einengen (gleiche Faustregel wie im Drill; gegen mehrere Gegner gegen deren gemeinsame Range) */
    const O=[]; act.forEach(j=>{if(j!==pi) O.push(...C[j]);});
    const X=C[pi],str=strengths(X,O,board);
    const cc={toCall,pot,street:st,agg:agg===pi,canRaise:raisesN<2&&stack[pi]>toCall};
    const key=toCall>0?(ty==='f'?'fold':ty==='c'?'call':'raise'):(ty==='x'?'check':amt/pot<=0.5?'betS':'betB');
    for(let n=0;n<X.length;n++){const pol=policy(str[n],cc); if(pol[key]!=null) X[n].w*=Math.max(0.03,pol[key]);}
    let add=0;
    if(ty==='x') checks++;
    else if(ty==='c') add=Math.min(toCall,stack[pi]);
    else if(ty==='b') add=amt;
    else if(ty==='r'){add=amt-bet[pi]; raisesN++;}
    else if(ty==='f') act.delete(pi);
    bet[pi]+=add; stack[pi]-=add; pot+=add; acted.add(pi);
    if((pi===hp&&ty==='f')||act.size<2) break;
  }
  return {list};
}

/* Optionen wie im Drill, dazu deine tatsächliche Größe */
function rvOpts(c){
  const {pot,toCall}=c,hs=c.stack[0],vs=c.stack[1],hb=c.bet[0],vb=c.bet[1],opts=[];
  const r5=x=>Math.max(0.5,Math.round(x*2)/2);
  if(toCall<=0){
    opts.push({k:'call',a:'check',label:'Check'}); let last=0;
    for(const [f,l] of [[0.33,'⅓ Pot'],[0.5,'½ Pot'],[0.75,'¾ Pot'],[1.25,'1¼ Pot'],[2.5,'2½ Pot']]){const am=Math.min(hs,r5(pot*f)); if(am>last){last=am; opts.push({k:'raise',a:'bet',amt:am,label:am>=hs?'All-in':'Bet '+fmt(am),sub:am>=hs?fmt(am)+' bb':l});}}
    if(hs>last&&hs<=pot*4) opts.push({k:'raise',a:'bet',amt:hs,label:'All-in',sub:fmt(r1(hs))+' bb'});
  }else{
    opts.push({k:'fold',a:'fold',label:'Fold'},{k:'call',a:'call',label:'Call',sub:fmt(r1(Math.min(toCall,hs)))+' bb'});
    const cap=hb+hs; let lastR=vb;
    if(c.raises<2&&vs>0) for(const m of [2.5,4,999]){const R=m>100?(cap<=(pot+toCall)*3?cap:0):Math.min(r5(vb*m),cap); if(R>lastR){lastR=R; opts.push({k:'raise',a:'raise',to:R,label:R>=cap?'All-in':'Raise',sub:'auf '+fmt(R)+' bb'});}}
  }
  /* deine Aktion */
  let ci=-1;
  if(c.ty==='f') ci=opts.findIndex(o=>o.a==='fold');
  else if(c.ty==='x') ci=opts.findIndex(o=>o.a==='check');
  else if(c.ty==='c') ci=opts.findIndex(o=>o.a==='call');
  else if(c.ty==='b'||c.ty==='r'){
    const isB=c.ty==='b'&&toCall<=0,val=isB?c.amt:(c.ty==='b'?hb+c.amt:c.amt),key=isB?'amt':'to',tol=Math.max(0.25,val*0.06);
    ci=opts.findIndex(o=>o.a===(isB?'bet':'raise')&&Math.abs(o[key]-val)<=tol);
    if(ci<0){const o={k:'raise',a:isB?'bet':'raise'}; o[key]=val; const allin=val>=(isB?hs:hb+hs)-0.01;
      o.label=allin?'All-in':isB?'Bet '+fmt(r1(val)):'Raise'; o.sub=isB?(allin?fmt(r1(val))+' bb':pct(val/pot)+' Pot'):'auf '+fmt(r1(val))+' bb'; o.mine=true;
      opts.push(o); const fx=opts.filter(x=>x.a!==o.a),gx=opts.filter(x=>x.a===o.a).sort((x,y)=>x[key]-y[key]); opts.length=0; opts.push(...fx,...gx); ci=opts.indexOf(o);}
  }
  return {opts,ci};
}

/* Entscheidung ab dem Flop bewerten: heads-up mit dem normalen Solver, zu dritt mit dem 3-Wege-Solver */
async function rvGradePost(H,S,c){
  const P=S.P,Nr=S.Nr,hp=H.hero,ip=i=>(P.pos[i]+2)%Nr;
  if(c.act.length===3) return rvGrade3(H,S,c);
  const v=c.act.find(i=>i!==hp),E=Math.min(c.stack[hp]+c.bet[hp],c.stack[v]+c.bet[v]);
  const hc={...c,stack:[Math.max(0,E-c.bet[hp]),Math.max(0,E-c.bet[v])],bet:[c.bet[hp],c.bet[v]],heroIP:ip(hp)>ip(v),checked:c.checks>0,hC:c.C[hp],vC:c.C[v],eff:E};
  return rvGradeHU(H,hc);
}
async function rvGradeHU(H,c){
  const {opts,ci}=rvOpts(c); if(ci<0) return {na:'Aktion ließ sich nicht zuordnen.'};
  const o=opts[ci],eq=heroEquity(H.hc,c.vC,c.board);
  const sq={board:c.board,street:c.st,pot:c.pot,stack:c.stack,bet:c.bet,raises:c.raises,heroIP:c.heroIP,checked:c.checked,opts,hC:c.hC,vC:c.vC,hero:H.hc.slice(),prefetch:true};
  let f=null,keep=null;
  const job=SET.solver?startSolve(sq):null;
  if(job){let res=null; try{res=await job.finish(ci);}catch(e){} if(res&&res.freq&&res.ev){const cb=c.heroIP&&c.agg; f=solverGrade(res,opts,o,eq,c.st,c.pot,H.hc,cb);
    keep={o:opts.map(x=>({k:x.k,a:x.a,amt:x.amt,to:x.to,label:x.label,sub:x.sub})),ci,fr:res.freq.map(x=>Math.round(x*1e4)/1e4),ev:res.ev.map(x=>Math.round(x*1e3)/1e3),x:res.expl,eq,pot:c.pot,cb};}}
  if(!f){f=gradePost(o.a,eq,c.toCall,c.pot,c.st,c.heroIP,o.a==='bet'?o.amt/c.pot:0,c.agg); if(f.q===undefined) f.q=f.g==='best'?0:f.g==='ok'?2:3; f.html=f.html||`<p>${f.d||''}</p><p class="lbl">Ohne Solver bewertet (Faustregel).</p>`;}
  return rvResult(H,c,f,o,keep);
}
function rvResult(H,c,f,o,keep){
  return {g:f.g,q:f.q,t:f.tt||f.t||QN[f.q],html:keep?null:f.html,keep,loss:f.loss,st:c.st+1,
    log:{s:c.st,pt:c.pt,ip:c.heroIP?1:0,ag:c.agg?1:0,fb:c.toCall>0?1:0,tx:texOf(c.board.slice(0,3)),hs:(evalHand([...H.hc,...c.board])/M)|0,sp:(c.stack[0]||0)/c.pot<2?0:(c.stack[0]||0)/c.pot<6?1:2,k:grp(c.eff||0),m:'r',q:f.q,kd:f.q>0&&f.t!=='Beste Aktion'?f.t:'',l:f.loss,lp:f.loss!==undefined?f.loss/c.pot:undefined,a:actBucket(o,c.pot)}};
}
/* 3-Wege: Startpunkt genau an deiner Entscheidung, deine echte Größe als Option */
async function rvGrade3(H,S,c){
  if(!window.ptNative||!SET.solver) return {na:'3-Wege-Pots brauchen den Solver im PC-Programm.'};
  const P=S.P,Nr=S.Nr,hp=H.hero,ord=i=>(P.pos[i]-(Nr-2)+Nr)%Nr,so=c.act.slice().sort((x,y)=>ord(x)-ord(y)),me=so.indexOf(hp);
  const E=Math.min(...so.map(i=>c.stack[i]+c.bet[i])),bets=so.map(i=>c.bet[i]),stks=bets.map(b=>Math.max(0,E-b)),maxB=Math.max(...bets),toCall=Math.max(0,maxB-bets[me]);
  const myS=stks[me],pot0=c.pot-bets.reduce((x,y)=>x+y,0),opts=[],near=(x,y)=>Math.abs(x-y)<=Math.max(0.25,y*0.06);
  const r5=x=>Math.max(0.5,Math.round(x*2)/2);
  if(toCall<=0){opts.push({k:'call',a:'check',label:'Check'});
    for(const f of [0.33,0.75]){const am=Math.min(myS,r5(c.pot*f)); if(am>0&&!opts.some(o=>o.amt&&near(o.amt,am))) opts.push({k:'raise',a:'bet',amt:am,label:am>=myS?'All-in':'Bet '+fmt(am),sub:am>=myS?fmt(r1(am))+' bb':pct(am/c.pot)+' Pot'});}}
  else{opts.push({k:'fold',a:'fold',label:'Fold'},{k:'call',a:'call',label:'Call',sub:fmt(r1(Math.min(toCall,myS)))+' bb'});
    const R=Math.min(bets[me]+myS,r5(maxB*3)); if(R>maxB&&myS>toCall) opts.push({k:'raise',a:'raise',to:R,label:R>=bets[me]+myS?'All-in':'Raise',sub:'auf '+fmt(r1(R))+' bb'});}
  let ci=-1;
  if(c.ty==='f') ci=opts.findIndex(o=>o.a==='fold'); else if(c.ty==='x') ci=opts.findIndex(o=>o.a==='check'); else if(c.ty==='c') ci=opts.findIndex(o=>o.a==='call');
  else{const isB=toCall<=0,val=isB?c.amt:c.amt,key=isB?'amt':'to'; ci=opts.findIndex(o=>o.a===(isB?'bet':'raise')&&near(o[key],val));
    if(ci<0){const o={k:'raise',a:isB?'bet':'raise'}; o[key]=Math.min(val,isB?myS:bets[me]+myS); const allin=o[key]>=(isB?myS:bets[me]+myS)-0.01;
      o.label=allin?'All-in':isB?'Bet '+fmt(r1(o[key])):'Raise'; o.sub=isB?pct(o[key]/c.pot)+' Pot':'auf '+fmt(r1(o[key]))+' bb'; opts.push(o);
      const sz=x=>x.a==='bet'?x.amt:x.a==='raise'?x.to:-1; opts.sort((x,y)=>(sz(x)<0&&sz(y)<0)?0:sz(x)-sz(y)); ci=opts.indexOf(o);}}
  if(ci<0) return {na:'Aktion ließ sich nicht zuordnen.'};
  const need=so.reduce((m,i,j)=>m|((j===me||(stks[j]>0&&(bets[j]<maxB||!c.acted.includes(i))))?1<<j:0),0);
  const Hs=so.map(i=>{let mx=0; for(const x of c.C[i]) mx=Math.max(mx,x.w); const L=c.C[i].filter(x=>x.w>=mx*0.01).map(x=>[x.a,x.b,Math.round(x.w/mx*1e4)/1e4]);
    if(i===hp){const [a,b]=[Math.min(...H.hc),Math.max(...H.hc)]; if(!L.some(x=>x[0]===a&&x[1]===b)) L.push([a,b,0.05]);} return L;});
  const acts=opts.map(o=>o.a==='bet'?{a:'bet',amt:o.amt}:o.a==='raise'?{a:'raise',amt:o.to}:{a:o.a});
  const body={board:c.board,pot:pot0,stack:E,H:Hs,root:{bet:bets,stack:stks,toAct:me,active:7,need,raises:c.raises,acts},prefetch:true};
  let job,r,n;
  try{job=await api3('solve3',body);
    for(;;){const x=await fetch(`/api/result?id=${job.id}&mode=final&wait=600000`); r=await x.json(); if(r.error) throw new Error(r.error); if(r.done) break;}
    n=await api3('node3',{id:job.id,path:[],hand:H.hc,ev:true});
  }catch(e){return {na:'3-Wege-Solver: '+e.message};}
  const opp=[]; so.forEach(i=>{if(i!==hp) opp.push(...c.C[i]);});
  const eq=heroEquity(H.hc,opp,c.board),res={freq:n.strat,ev:n.ev,expl:r.expl};
  const cc={...c,stack:[myS],eff:E,heroIP:me===2};
  const f=solverGrade(res,opts,opts[ci],eq,c.st,c.pot,H.hc,false);
  const keep={o:opts.map(x=>({k:x.k,a:x.a,amt:x.amt,to:x.to,label:x.label,sub:x.sub})),ci,fr:n.strat.map(x=>Math.round(x*1e4)/1e4),ev:n.ev.map(x=>Math.round(x*1e3)/1e3),x:r.expl,eq,pot:c.pot,cb:false,mw:1};
  return rvResult(H,cc,f,opts[ci],keep);
}

/* ---------- Import ---------- */
function rvImport(texts){
  let nh=0,nt=0;
  for(const tx of texts){
    for(const H of parseGG(tx)){
      const T=RV.t[H.tid]||(RV.t[H.tid]={n:H.tn,d:H.ts,hands:[]});
      if(T.hands.some(x=>x.id===H.id)) continue;
      T.hands.push(H); nh++; if(H.ts<T.d) T.d=H.ts;
    }
  }
  for(const k in RV.t){RV.t[k].hands.sort((a,b)=>a.ts<b.ts?-1:a.ts>b.ts?1:0); nt++;}
  /* Preflop sofort bewerten */
  for(const k in RV.t) for(const H of RV.t[k].hands) rvPreAll(H);
  const ok=rvSave();
  return {nh,ok};
}
function rvPreAll(H){
  const R=RV.res[H.id]||(RV.res[H.id]={d:{},net:null});
  const S=withN(rvPos(H).N,()=>rvSim(H)); R.net=S.net; R.pos=POS.length&&TABLES[S.Nr][S.hi]; R.vp=S.pre.some(a=>a[1]===H.hero&&a[2]!=='f');
  R.post=H.a.some(a=>a[0]>=1&&a[1]===H.hero);
  withN(S.Nr,()=>{
    for(const d of S.decs){if(d.st!==0||R.d[d.k]) continue;
      const g=rvGradePre(H,S,d); if(!g) continue;
      R.d[d.k]=g.na?{na:g.na,st:0}:{g:g.g,q:g.q,t:g.t,loss:g.loss,st:0};   /* Text wird beim Anzeigen neu erzeugt (spart Speicher) */
      if(!g.na&&!R.logged0){const L=g.log; logPre(L.ty,L.pos,L.hc,L.act,L.q,L.fr,L.close,L.e,'r',L.loss);}
    }
  });
  R.logged0=true;
  if(R.post){const S2=withN(S.Nr,()=>rvPostCtx(H,S)); R.pna=S2.na||null; R.npost=S2.list.length;}
}
/* Analyse ab dem Flop: läuft automatisch im Hintergrund über alle Turniere (ausgewähltes zuerst) */
const rvPending=H=>{const R=RV.res[H.id]; return R&&R.post&&!R.pdone&&R.npost>0;};
async function rvAnalyzeAll(){
  if(RVS.run||!window.ptNative||!SET.solver) return;
  RVS.run=true; RVS.stop=false; rvTSum();
  try{
    for(;;){
      const ks=Object.keys(RV.t).sort((a,b)=>(b===RVS.tid)-(a===RVS.tid)||(RV.t[b].d<RV.t[a].d?-1:1));
      const tid=ks.find(k=>RV.t[k].hands.some(rvPending)); if(!tid||RVS.stop) break;
      await rvAnalyzeT(tid);
    }
  }finally{RVS.run=false;}
  rvProgress(RVS.stop?'Analyse angehalten.':'Analyse ab dem Flop fertig.'); rvTours(); rvList();
}
async function rvAnalyzeT(tid){
  const T=RV.t[tid],todo=T.hands.filter(rvPending),nm=T.n.replace(/^DE EXKLUSIV - /,'');
  let i=0;
  for(const H of todo){
    if(RVS.stop) break; i++;
    rvProgress(`Analyse ab dem Flop: ${nm}, Hand ${i} von ${todo.length} …`);
    const R=RV.res[H.id],S=withN(rvPos(H).N,()=>rvSim(H)),C=withN(S.Nr,()=>rvPostCtx(H,S));
    R.pna=C.na||null; R.npost=C.list.length;
    for(const c of C.list){
      if(RVS.stop) break;
      if(R.d[c.k]&&!R.d[c.k].na) continue;
      const g=await withNAsync(S.Nr,()=>rvGradePost(H,S,c));
      R.d[c.k]=g.na?{na:g.na,st:c.st+1}:Object.assign({g:g.g,q:g.q,t:g.t,loss:g.loss,st:g.st},g.keep?{s:g.keep}:{html:g.html});
      if(!g.na) withN(S.Nr,()=>logPost(g.log));
      rvSave(); if(RVS.hid===H.id) rvShowHand(H.id,true); if(RVS.tid===tid){rvList(); rvTSum();}
    }
    if(!RVS.stop){R.pdone=true; rvSave();}
  }
}
/* Version 84: Limp- und 3-Wege-Pots werden jetzt auch ab dem Flop bewertet → betroffene Hände neu vormerken */
function rvMigrate(){
  if(RV.v===2) return; let n=0;
  for(const k in RV.t) for(const H of RV.t[k].hands){const R=RV.res[H.id]; if(!R||!R.post) continue;
    if(R.pna||!R.npost){delete R.pdone; R.pna=null; try{const S=withN(rvPos(H).N,()=>rvSim(H)),C=withN(S.Nr,()=>rvPostCtx(H,S)); R.pna=C.na||null; R.npost=C.list.length;}catch(e){} n++;}}
  RV.v=2; rvSave(); return n;
}
/* Solver-Anfrage braucht N nur beim Aufbau (synchron); das Warten läuft mit dem normalen N */
async function withNAsync(n,f){const o=N; setPlayers(n); let p; try{p=f();}finally{setPlayers(o);} return p;}

/* ---------- Oberfläche ---------- */
const RVE={top:$('#r-top'),tours:$('#r-tours'),hands:$('#r-hands'),table:$('#r-table'),info:$('#r-info'),log:$('#r-log'),fb:$('#r-fb'),prog:$('#r-prog'),pos:$('#r-nav .hpos')};
function rvProgress(t){RVE.prog.textContent=t||'';}
function rvWorst(H){const R=RV.res[H.id]; if(!R) return null; let w=-1,na=0,n=0; for(const k in R.d){const x=R.d[k]; if(x.na) na++; else{n++; w=Math.max(w,x.q);}} return {w,n,na,pend:R.post&&!R.pdone&&R.npost>0};}
function rvTours(){
  const ks=Object.keys(RV.t).sort((a,b)=>RV.t[b].d<RV.t[a].d?-1:1);
  if(!ks.length){RVE.tours.innerHTML='<p class="lbl">Noch keine Hände geladen.</p>'; RVE.hands.innerHTML=''; return;}
  if(!RVS.tid||!RV.t[RVS.tid]) RVS.tid=ks[0];
  RVE.tours.innerHTML=`<select id="r-tsel">${ks.map(k=>{const T=RV.t[k]; return `<option value="${k}"${k===RVS.tid?' selected':''}>${T.d.slice(5,10).replace('/','.')}. ${T.n.replace(/^DE EXKLUSIV - /,'')} (${T.hands.length} Hände)</option>`;}).join('')}</select>`;
  $('#r-tsel').onchange=e=>{RVS.tid=e.target.value; RVS.hid=null; rvList(); rvTSum(); const b=RVE.hands.querySelector('.rh'); if(b) rvShowHand(b.dataset.h);};
  rvTSum();
}
function rvTSum(){
  const T=RV.t[RVS.tid]; if(!T) return;
  let nd=0,nb=0,loss=0,net=0,pend=0;
  for(const H of T.hands){const R=RV.res[H.id]; if(!R) continue; net+=R.net||0; if(rvPending(H)) pend++;
    for(const k in R.d){const x=R.d[k]; if(x.na) continue; nd++; if(x.q>=3) nb++; if(x.loss) loss+=x.loss;}}
  $('#r-tsum').innerHTML=`<div class="kpis rk"><div class="kpi"><b>${T.hands.length}</b><span>Hände</span></div><div class="kpi"><b>${signed(Math.round(net*10)/10)}</b><span>bb Ergebnis</span></div><div class="kpi"><b>${nd}</b><span>bewertet</span></div><div class="kpi"><b>${nb}</b><span>Fehler/Patzer</span></div><div class="kpi"><b>${fmt(Math.round(loss*10)/10)}</b><span>bb EV-Verlust</span></div></div>`+
    `<div class="rrow"><span class="lbl">${RVS.run?'Analyse ab dem Flop läuft im Hintergrund.':pend?`${pend} Hände ab dem Flop noch offen.`:'Ab dem Flop fertig analysiert.'}</span><button class="chip" id="r-run"${RVS.run||!pend?' hidden':''}>Analyse fortsetzen</button><button class="chip" id="r-stop"${RVS.run?'':' hidden'}>Anhalten</button><button class="linkbtn" id="r-del">Turnier entfernen</button></div>`;
  $('#r-run').onclick=()=>{rvAnalyzeAll();};
  $('#r-stop').onclick=()=>{RVS.stop=true; setTimeout(rvTSum,50);};
  $('#r-del').onclick=()=>{if(!confirm('Dieses Turnier aus dem Review entfernen?')) return; for(const H of T.hands) delete RV.res[H.id]; delete RV.t[RVS.tid]; RVS.tid=null; RVS.hid=null; rvSave(); rvTours(); rvList(); RVE.table.innerHTML=''; RVE.fb.innerHTML=''; RVE.log.innerHTML='';};
}
function rvList(){
  const T=RV.t[RVS.tid]; if(!T){RVE.hands.innerHTML=''; return;}
  const f=RVS.filter;
  const rows=T.hands.filter(H=>{const R=RV.res[H.id]||{},w=rvWorst(H); return f==='all'||(f==='play'&&(R.vp||R.post))||(f==='bad'&&w&&w.w>=3);});
  const QL=['q0','q1','q2','q3','q4'];
  RVE.hands.innerHTML=`<div class="chips" id="r-filt">${[['play','Gespielt'],['bad','Fehler'],['all','Alle']].map(([k,l])=>`<button class="chip" data-f="${k}" aria-pressed="${k===f}">${l}</button>`).join('')}</div>`+
    (rows.length?`<ol class="rlist">${rows.map(H=>{const R=RV.res[H.id]||{},w=rvWorst(H),q=w&&w.n?w.w:-1;
      return `<li><button class="rh${H.id===RVS.hid?' on':''}" data-h="${H.id}"><span class="rt">${H.ts.slice(11,16)}</span><span class="rp">${R.pos||''}</span><b>${shortHand(H.hc)}</b><span class="rn ${(R.net||0)>0?'pos':(R.net||0)<0?'neg':''}">${signed(Math.round((R.net||0)*10)/10)}</span><i class="rq ${q>=0?QL[q]:w&&w.pend?'pend':''}" title="${q>=0?QN[q]:w&&w.pend?'Ab dem Flop noch nicht analysiert':'nicht bewertet'}"></i></button></li>`;}).join('')}</ol>`:'<p class="lbl">Keine Hände für diesen Filter.</p>');
  $('#r-filt').onclick=e=>{const b=e.target.closest('.chip'); if(!b) return; RVS.filter=b.dataset.f; rvList();};
  RVE.hands.querySelectorAll('.rh').forEach(b=>b.onclick=()=>rvShowHand(b.dataset.h));
}
function rvFind(hid){for(const k in RV.t){const H=RV.t[k].hands.find(x=>x.id===hid); if(H) return H;} return null;}
function rvShowHand(hid,keep){
  const H=rvFind(hid); if(!H) return;
  RVS.hid=hid; const S=withN(rvPos(H).N,()=>rvSim(H)); RVS.sim={H,S};
  if(!keep){RVS.step=S.snaps.length-1; const R=RV.res[H.id]; if(R){const k=S.decs.findIndex(d=>R.d[d.k]&&!R.d[d.k].na&&R.d[d.k].q>=2); if(k>=0) RVS.step=S.decs[k].snap;}}
  rvDraw(); RVE.hands.querySelectorAll('.rh').forEach(b=>b.classList.toggle('on',b.dataset.h===hid));
}
function rvDraw(){
  const {H,S}=RVS.sim||{}; if(!H) return;
  const s=S.snaps[RVS.step],R=RV.res[H.id]||{d:{}},NM=['Preflop','Flop','Turn','River'],QL=['q0','q1','q2','q3','q4'];
  withN(S.Nr,()=>renderTable(RVE.table,s.T));
  RVE.pos.textContent=`${RVS.step+1}/${S.snaps.length}`;
  RVE.info.textContent=`${H.ts.slice(11,16)} · Level ${H.lv} (${fmt(H.sb)}/${fmt(H.bb)}${H.an?`, Ante ${fmt(H.an)}`:''}) · ${s.text}`;
  /* Verlauf mit deinen Entscheidungen */
  let h='';
  S.snaps.forEach((x,i)=>{if(x.dec>=0) return; const d=S.decs.find(d=>d.snap===i-1),r=d&&R.d[d.k];
    h+=`<li class="${i===RVS.step||(S.snaps[RVS.step].dec>=0&&i===RVS.step+1)?'cur':''}${d?' h':''}" data-s="${d?d.snap:i}"><i class="${r&&!r.na?QL[r.q]:''}"></i><span>${x.text}</span></li>`;});
  RVE.log.innerHTML=h;
  RVE.log.querySelectorAll('li').forEach(li=>li.onclick=()=>{RVS.step=+li.dataset.s; rvDraw();});
  /* Bewertung, wenn du an der Reihe bist */
  const d=s.dec>=0?S.decs[s.dec]:null;
  if(d){const r=R.d[d.k];
    if(!r){RVE.fb.className='fb'; RVE.fb.innerHTML=`<strong>${NM[d.st]}: ${d.t||''}</strong><p>${d.st===0?'Keine Bewertung (zum Beispiel Big Blind ohne Raise).':RVS.run?'Wird gerade im Hintergrund analysiert, das dauert etwas.':'Noch nicht analysiert.'}</p>`;}
    else if(r.na){RVE.fb.className='fb'; RVE.fb.innerHTML=`<strong>${NM[d.st]}: ${d.t||''}</strong><p>Nicht bewertet: ${r.na}</p>`;}
    else{let html=r.html||'';
      if(d.st===0){const g=withN(S.Nr,()=>rvGradePre(H,S,d)); html=g&&g.html||'';}
      else if(r.s){const k=r.s; html=solverGrade({freq:k.fr,ev:k.ev,expl:k.x},k.o,k.o[k.ci],k.eq,d.st-1,k.pot,H.hc,k.cb).html;}
      RVE.fb.className='fb '+r.g; RVE.fb.innerHTML=`<strong>${r.t}</strong><p>${NM[d.st]}, ${d.t||''}</p>${html}`;}
  }else{
    const pna=R.pna&&R.post?`<p class="lbl">${R.pna}</p>`:'';
    RVE.fb.className='fb'; RVE.fb.innerHTML=`<strong>${shortHand(H.hc)} am ${R.pos||''}</strong><p>Ergebnis: ${signed(R.net||0)} bb. Klicke im Verlauf auf eine deiner Aktionen (fett) oder blättere mit ◀ ▶.</p>${pna}`;
  }
}
function rvGo(x){const S=RVS.sim&&RVS.sim.S; if(!S) return; const n=S.snaps.length;
  RVS.step=x==='first'?0:x==='last'?n-1:Math.max(0,Math.min(n-1,RVS.step+(+x))); rvDraw();}
$('#r-nav').onclick=e=>{const b=e.target.closest('.hb'); if(b) rvGo(b.dataset.go);};
document.addEventListener('keydown',e=>{if($('#v-review').hidden||e.target.closest('input,select,textarea')) return;
  if(e.key==='ArrowLeft'){rvGo(-1); e.preventDefault();} else if(e.key==='ArrowRight'){rvGo(1); e.preventDefault();}
  else if(e.key==='Home') rvGo('first'); else if(e.key==='End') rvGo('last');});
async function rvFiles(files){
  const texts=[]; for(const f of files) texts.push(await f.text());
  const {nh,ok}=rvImport(texts);
  rvProgress(nh?`${nh} neue Hände geladen.${ok?'':' Achtung: Der Speicher ist voll, entferne alte Turniere.'}`:'Keine neuen Hände gefunden. Lade die Hand-Historie (Zeilen mit „Poker Hand #TM…“), nicht die Turnier-Zusammenfassung.');
  rvTours(); rvList();
  setTimeout(rvAnalyzeAll,300);
}
$('#r-file').onchange=e=>{rvFiles([...e.target.files]); e.target.value='';};
{const z=$('#v-review'); z.addEventListener('dragover',e=>{e.preventDefault(); z.classList.add('drop');}); z.addEventListener('dragleave',()=>z.classList.remove('drop'));
 z.addEventListener('drop',e=>{e.preventDefault(); z.classList.remove('drop'); rvFiles([...e.dataTransfer.files].filter(f=>/\.txt$/i.test(f.name)));});}
function rvOpen(){rvMigrate(); rvTours(); rvList(); setTimeout(rvAnalyzeAll,500); if(RVS.hid) rvDraw(); else{const b=RVE.hands.querySelector('.rh'); if(b) rvShowHand(b.dataset.h);}}

/*REVIEW-END*/
