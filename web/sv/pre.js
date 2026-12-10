/* Preflop-CFR-Solver: Eröffner gegen jeden Spieler dahinter (Open → 3-Bet → 4-Bet → 5-Bet-Jam).
   Postflop wird über Equity mit Realisierungsfaktor (Position, SPR, Spielbarkeit) bewertet. */
const fs=require('fs');
const html=fs.readFileSync('/mnt/user-data/outputs/chip-compass.html','utf8');
const b64=html.match(/const EQ_B64="([^"]+)"/)[1];
const EQ=Buffer.from(b64,'base64');
const H=169,HH=H*H;
function clsOf(a,c){const ra=a>>2,rc=c>>2,s=(a&3)===(c&3); const x=12-Math.max(ra,rc),y=12-Math.min(ra,rc); return x===y?x*13+x:s?x*13+y:y*13+x;}
/* Karten: rank r (0=2..12=A) = card>>2 */
const WM=new Float32Array(HH); {
  const all=[]; for(let a=0;a<52;a++) for(let c=a+1;c<52;c++) all.push([a,c,clsOf(a,c)]);
  for(let i=0;i<H;i++){const x=(i/13)|0,y=i%13;
    /* ein Beispiel-Combo der Klasse i */
    const r1=12-x,r2=12-y; let c1,c2;
    if(x===y){c1=r1*4;c2=r1*4+1;} else if(x<y){c1=r1*4;c2=r2*4;} else {c1=r2*4;c2=r1*4+1;}
    for(const [a,c,k] of all) if(a!==c1&&a!==c2&&c!==c1&&c!==c2) WM[i*H+k]++;}
}
const NC=i=>{const a=(i/13)|0,b=i%13; return a===b?6:a<b?4:12;};
const tot=new Float32Array(H); for(let i=0;i<H;i++){let s=0; for(let j=0;j<H;j++) s+=WM[i*H+j]; tot[i]=s;}
const A=new Float32Array(HH); for(let k=0;k<HH;k++) A[k]=WM[k]*EQ[k]/255;
function mv(M,x,out){for(let r=0;r<H;r++){let s=0; const b=r*H; for(let c=0;c<H;c++) s+=M[b+c]*x[c]; out[r]=s;} return out;}
/* Spielbarkeit: Paare und suited/verbundene Hände realisieren mehr, unverbundene Offsuit-Hände weniger */
function play(i){const a=(i/13)|0,b=i%13; if(a===b) return 0.03;
  const gap=Math.abs(a-b)-1,su=a<b,hi=12-Math.min(a,b);
  if(su) return gap===0?0.07:gap===1?0.055:gap===2?0.04:0.025;
  return (gap===0?0:gap===1?-0.03:gap===2?-0.06:-0.1)+(hi>=12&&gap<=3?0.03:0);}
const PL=Float32Array.from({length:H},(_,i)=>play(i));

function solve(N,S,ITER){
  const posted=q=>q===N-2?0.5:q===N-1?1:0;
  const osz=p=>p===N-2?3:2.5, tsz=k=>k>=N-2?10:7.5;
  const res={rfi:[],pair:{}};
  for(let o=0;o<N-1;o++){
    const ks=[]; for(let k=o+1;k<N;k++) ks.push(k);
    const os=osz(o);
    /* Bäume je Paar */
    const P=ks.map(k=>{
      const tb=Math.min(S,tsz(k)); let fb=Math.min(S,tb>=10?23:18); const jam4=fb>=0.45*S; if(jam4) fb=S;
      const D=1.5-posted(o)-posted(k);
      /* wer hat Position nach dem Flop? */
      const kIP=k<=N-3||(o===N-2&&k===N-1);
      const PRM=global.PRM||{};
      const GAM=PRM.gam??1.35,IPG=PRM.ipg??0.15,OPG=PRM.opg??0.6,SQ=PRM.sq??0.07,AGB=PRM.agb??0.03;
      const nb=N-1-k,qS=k>=N-1?0:1-Math.pow(1-SQ,nb); /* Wahrscheinlichkeit, dass hinter dem Caller jemand squeezt */
      const mk=(c,agg)=>{ /* Share-Matrizen für Flop nach Pot c; agg: wer zuletzt erhöht hat ('o'|'k') */
        const pot=2*c+D,spr=(S-c)/pot,g=Math.min(0.24,0.02+0.016*spr),sc=g/0.24,gm=1+(GAM-1)*Math.max(sc,PRM.gfl??0.6);
        const ipR=1+IPG*g,oopR=1-OPG*g,ab=AGB*sc;
        const XO=new Float32Array(HH),XK=new Float32Array(HH);
        for(let i=0;i<H;i++){const rO=(kIP?oopR:ipR)+PL[i]*sc+(agg==='o'?ab:0);
          for(let j=0;j<H;j++){const rK=(kIP?ipR:oopR)+PL[j]*sc+(agg==='k'?ab:0);
            const e0=EQ[i*H+j]/255,e=Math.pow(e0,gm),f=Math.pow(1-e0,gm),sh=e*rO/(e*rO+f*rK+1e-9);
            XO[i*H+j]=WM[i*H+j]*sh; XK[j*H+i]=WM[j*H+i]*(1-sh);}}
        return {XO,XK,pot};};
      const t={k,tb,fb,jam4,D,qS,srp:mk(os,'o'),b3:mk(tb,'k'),b4:mk(fb,'o')};
      const R=n=>({reg:new Float32Array(H*n),avg:new Float64Array(H*n),n});
      t.R0=R(3); t.O3=R(3); t.R4=R(3); t.O5=R(2); t.R4a=R(2);
      return t;});
    const regOpen=new Float32Array(H*2),avgOpen=new Float64Array(H*2);
    const strat=(nd,out)=>{const n=nd.n; for(let i=0;i<H;i++){let s=0; for(let a=0;a<n;a++) s+=nd.reg[i*n+a]; for(let a=0;a<n;a++) out[a][i]=s>0?nd.reg[i*n+a]/s:1/n;} return out;};
    const vec=()=>new Float32Array(H),tmp1=vec(),tmp2=vec();
    let it;
    /* Endknoten */
    const termC=(a,b,rO,rK)=>{const uO=mv(WM,rK,vec()),uK=mv(WM,rO,vec()); for(let x=0;x<H;x++){uO[x]*=a; uK[x]*=b;} return [uO,uK];};
    const termF=(m,c,rO,rK)=>{const uO=mv(m.XO,rK,vec()),uK=mv(m.XK,rO,vec()),wk=mv(WM,rK,tmp1),wo=mv(WM,rO,tmp2);
      for(let x=0;x<H;x++){uO[x]=m.pot*uO[x]-c*wk[x]; uK[x]=m.pot*uK[x]-c*wo[x];} return [uO,uK];};
    const termS=(pot,c,rO,rK)=>{const uO=mv(A,rK,vec()),uK=mv(A,rO,vec()),wk=mv(WM,rK,tmp1),wo=mv(WM,rO,tmp2);
      for(let x=0;x<H;x++){uO[x]=pot*uO[x]-c*wk[x]; uK[x]=pot*uK[x]-c*wo[x];} return [uO,uK];};
    /* Entscheidungsknoten: who 'O'|'K', kids: Funktionen (rO,rK)=>[uO,uK] */
    const W=()=>Math.max(1,it-ITER*0.15);
    const node=(nd,who,kids,rO,rK,ext)=>{
      const n=nd.n,s=strat(nd,Array.from({length:n},vec)),U=[];
      for(let a=0;a<n;a++){
        if(who==='K'){const r=vec(); for(let x=0;x<H;x++) r[x]=rK[x]*s[a][x]; U.push(kids[a](rO,r));}
        else{const r=vec(); for(let x=0;x<H;x++) r[x]=rO[x]*s[a][x]; U.push(kids[a](r,rK));}}
      const uO=vec(),uK=vec(),me=who==='K'?1:0;
      for(let a=0;a<n;a++) for(let x=0;x<H;x++){ if(me){uO[x]+=U[a][0][x]; uK[x]+=s[a][x]*U[a][1][x];} else {uK[x]+=U[a][1][x]; uO[x]+=s[a][x]*U[a][0][x];}}
      const w=W(),own=me?rK:rO;
      for(let x=0;x<H;x++){const v=me?uK[x]:uO[x],sc=me?1:ext[x];
        for(let a=0;a<n;a++){const q=x*n+a; nd.reg[q]=Math.max(0,nd.reg[q]+sc*((me?U[a][1][x]:U[a][0][x])-v)); nd.avg[q]+=w*own[x]*s[a][x];}}
      return [uO,uK];};
    const sub=(t,cont,rO,ext)=>{
      const rK=new Float32Array(H).fill(1),pk=posted(t.k),c0=os;
      const O5=(a,b)=>node(t.O5,'O',[(x,y)=>termC(-t.fb,t.fb+t.D,x,y),(x,y)=>termS(2*S+t.D,S,x,y)],a,b,ext);
      const R4=(a,b)=>node(t.R4,'K',[(x,y)=>termC(t.tb+t.D,-t.tb,x,y),(x,y)=>termF(t.b4,t.fb,x,y),O5],a,b,ext);
      const R4a=(a,b)=>node(t.R4a,'K',[(x,y)=>termC(t.tb+t.D,-t.tb,x,y),(x,y)=>termS(2*S+t.D,S,x,y)],a,b,ext);
      const O3=(a,b)=>node(t.O3,'O',[(x,y)=>termC(-os,os+t.D,x,y),(x,y)=>termF(t.b3,t.tb,x,y),t.jam4?R4a:R4],a,b,ext);
      const fold0=(x,y)=>{const uO=mv(WM,y,vec()),uK=mv(WM,x,vec()); for(let q=0;q<H;q++){uO[q]*=cont[q]; uK[q]*=-pk;} return [uO,uK];};
      const callS=(x,y)=>{const [uO,uK]=termF(t.srp,c0,x,y); if(!t.qS) return [uO,uK]; const wk=mv(WM,y,vec()),wo=mv(WM,x,vec());
        for(let q=0;q<H;q++){uO[q]=(1-t.qS)*uO[q]-t.qS*os*wk[q]; uK[q]=(1-t.qS)*uK[q]-t.qS*os*wo[q];} return [uO,uK];};
      return node(t.R0,'K',[fold0,callS,O3],rO,rK,ext);};
    const sOpen=[vec(),vec()];
    for(it=1;it<=ITER;it++){
      strat({reg:regOpen,n:2},sOpen);
      /* Foldwahrscheinlichkeiten der Spieler dahinter */
      const fp=P.map(t=>{const s=strat(t.R0,[vec(),vec(),vec()]); const f=mv(WM,s[0],vec()); for(let x=0;x<H;x++) f[x]/=tot[x]; return f;});
      const pre=[new Float32Array(H).fill(1)]; for(let q=0;q<P.length;q++){const v=vec(); for(let x=0;x<H;x++) v[x]=pre[q][x]*fp[q][x]; pre.push(v);}
      let cont=new Float32Array(H).fill(1.5-posted(o));
      for(let q=P.length-1;q>=0;q--){
        const rO=vec(); for(let x=0;x<H;x++) rO[x]=sOpen[1][x]*pre[q][x];
        const [uO]=sub(P[q],cont,rO,pre[q]);
        const c=vec(); for(let x=0;x<H;x++) c[x]=uO[x]/tot[x]; cont=c;}
      const w=W();
      for(let x=0;x<H;x++){const vf=-posted(o),vo=cont[x],v=sOpen[0][x]*vf+sOpen[1][x]*vo;
        regOpen[x*2]=Math.max(0,regOpen[x*2]+vf-v); regOpen[x*2+1]=Math.max(0,regOpen[x*2+1]+vo-v);
        avgOpen[x*2]+=w*sOpen[0][x]; avgOpen[x*2+1]+=w*sOpen[1][x];}
    }
    const fin=(nd)=>{const n=nd.n,out=Array.from({length:n},()=>new Float32Array(H)),reach=new Float32Array(H);
      for(let i=0;i<H;i++){let s=0; for(let a=0;a<n;a++) s+=nd.avg[i*n+a]; reach[i]=s; for(let a=0;a<n;a++) out[a][i]=s>0?nd.avg[i*n+a]/s:0;} return {out,reach};};
    res.rfi[o]=fin({avg:avgOpen,n:2}).out[1];
    for(const t of P){const R0=fin(t.R0),O3=fin(t.O3),R4=fin(t.jam4?t.R4a:t.R4),O5=fin(t.O5);
      const mx=a=>Math.max(...a),cut=(f,r)=>{const m=mx(r); return f.map((v,i)=>r[i]>m*1e-3?v:0);};
      res.pair[o+'-'+t.k]={jam4:t.jam4,
        open:{r:R0.out[2],c:R0.out[1]},
        v3:{r:cut(O3.out[2],O3.reach),c:cut(O3.out[1],O3.reach)},
        v4:t.jam4?{r:new Float32Array(H),c:cut(R4.out[1],R4.reach)}:{r:cut(R4.out[2],R4.reach),c:cut(R4.out[1],R4.reach)},
        v5:{c:cut(O5.out[1],O5.reach)}};}
  }
  return res;
}
module.exports={solve,NC,H};
if(require.main===module){
  const N=+process.argv[2]||6,S=+process.argv[3]||100,IT=+process.argv[4]||200;
  const t0=Date.now(),r=solve(N,S,IT);
  const NM=['A','K','Q','J','T','9','8','7','6','5','4','3','2'],nm=i=>{const a=(i/13)|0,b=i%13; return a===b?NM[a]+NM[a]:a<b?NM[a]+NM[b]+'s':NM[b]+NM[a]+'o';};
  const pct=a=>(a.reduce((s,v,i)=>s+v*NC(i),0)/1326*100).toFixed(1)+'%';
  const show=(a,lim=40)=>[...a].map((v,i)=>[v,i]).filter(x=>x[0]>0.05).sort((x,y)=>y[0]-x[0]).slice(0,lim).map(([v,i])=>nm(i)+(v<0.95?':'+v.toFixed(2):'')).join(' ');
  console.log('Zeit',Date.now()-t0,'ms');
  for(let o=0;o<N-1;o++) console.log('RFI',o,pct(r.rfi[o]));
  const sh=(k,lab)=>{const p=r.pair[k]; console.log('\n'+lab,k,'3bet',pct(p.open.r),'call',pct(p.open.c),'\n  3B:',show(p.open.r,25),'\n  C:',show(p.open.c,60),
    '\n vs3bet 4b',show(p.v3.r,20),'\n   call',show(p.v3.c,50),'\n vs4bet jam',show(p.v4.r,15),'call',show(p.v4.c,15),'\n vs5 call',show(p.v5.c,15));};
  sh('0-'+(N-3),'UTG vs BTN'); sh((N-3)+'-'+(N-1),'BTN vs BB'); sh((N-2)+'-'+(N-1),'SB vs BB');
}
