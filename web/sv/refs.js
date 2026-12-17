/* Referenz-Charts mit GTO-Struktur.
   - RFI: von Hand nach Solver-Vorbild, je Anzahl Spieler dahinter (6- bis 9-max konsistent), Tiefenanpassung.
   - Gegen Open: Value-3-Bets (oben nach Equity gegen die weiterspielende Open-Range), Bluff-3-Bets aus
     Suited-Assen/-Königen/Connectors, Calls über Equity × Realisierung gegen den Preis.
   - Gegen 3-Bet: Value-4-Bets (Equity gegen den Value-Teil der 3-Bet), 4-Bet-Bluffs mit Ass-Blockern, Calls über Realisierung.
   - Alle All-in-Knoten (4-Bet-Jam, 5-Bet-Jam, Call gegen Jam) exakt: Fold Equity + Equity mit Card Removal, iteriert. */
const fs=require('fs');
const {repair}=require('./dom.js');
const HTML=process.env.PT_HTML||'/mnt/user-data/outputs/chip-compass.html';
const html=fs.readFileSync(HTML,'utf8');
const EQ=Buffer.from(html.match(/const EQ_B64="([^"]+)"/)[1],'base64');
const H=169,HH=H*H;
function clsOf(a,c){const ra=a>>2,rc=c>>2,s=(a&3)===(c&3); const x=12-Math.max(ra,rc),y=12-Math.min(ra,rc); return x===y?x*13+x:s?x*13+y:y*13+x;}
const WM=new Float32Array(HH);{
  const all=[]; for(let a=0;a<52;a++) for(let c=a+1;c<52;c++) all.push([a,c,clsOf(a,c)]);
  for(let i=0;i<H;i++){const x=(i/13)|0,y=i%13,r1=12-x,r2=12-y; let c1,c2;
    if(x===y){c1=r1*4;c2=r1*4+1;} else if(x<y){c1=r1*4;c2=r2*4;} else {c1=r2*4;c2=r1*4+1;}
    for(const [a,c,k] of all) if(a!==c1&&a!==c2&&c!==c1&&c!==c2) WM[i*H+k]++;}}
const NC=i=>{const a=(i/13)|0,b=i%13; return a===b?6:a<b?4:12;};
const RK='AKQJT98765432',rv=ch=>12-RK.indexOf(ch);
const nm=i=>{const a=(i/13)|0,b=i%13; return a===b?RK[a]+RK[a]:a<b?RK[a]+RK[b]+'s':RK[b]+RK[a]+'o';};
/* Hand-Merkmale: hi/lo als Rangwert 12=A..0=2 */
const F=Array.from({length:H},(_,i)=>{const a=(i/13)|0,b=i%13,pair=a===b,su=a<b,hi=12-Math.min(a,b),lo=12-Math.max(a,b); return {pair,su,off:!pair&&!su,hi,lo,gap:hi-lo-1};});
function parseRange(str){const a=new Float32Array(H);
  for(let tok of str.split(',')){tok=tok.trim(); if(!tok) continue; let w=1; const ci=tok.indexOf(':'); if(ci>=0){w=parseFloat(tok.slice(ci+1)); tok=tok.slice(0,ci);}
    const set=(hi,lo,t)=>{const i=12-hi,j=12-lo; a[t==='p'?i*13+i:t==='s'?i*13+j:j*13+i]=w;};
    if(tok.includes('-')){const [x,y]=tok.split('-');
      if(x[0]===x[1]){const lo=Math.min(rv(x[0]),rv(y[0])),hi=Math.max(rv(x[0]),rv(y[0])); for(let v=lo;v<=hi;v++) set(v,v,'p');}
      else{const h=rv(x[0]),lo=Math.min(rv(x[1]),rv(y[1])),hi=Math.max(rv(x[1]),rv(y[1])); for(let v=lo;v<=hi;v++) set(h,v,x[2]);}}
    else{const plus=tok.endsWith('+'); if(plus) tok=tok.slice(0,-1);
      if(tok[0]===tok[1]){const v0=rv(tok[0]); for(let v=v0;v<=(plus?12:v0);v++) set(v,v,'p');}
      else{const h=rv(tok[0]),l=rv(tok[1]); for(let v=l;v<=(plus?h-1:l);v++) set(h,v,tok[2]);}}}
  return a;}
const pct=r=>r.reduce((s,v,i)=>s+v*NC(i),0)/13.26;
const combos=r=>r.reduce((s,v,i)=>s+v*NC(i),0);
/* Equity jeder Hand gegen Range r (mit Card Removal) */
function eqv(r){const e=new Float32Array(H); for(let i=0;i<H;i++){let s=0,w=0; const b=i*H; for(let j=0;j<H;j++){const q=WM[b+j]*r[j]; w+=q; s+=q*EQ[b+j];} e[i]=w>0?s/w/255:0.5;} return e;}
/* Anteil der Kombos aus r, die bei Hand i auch in sub liegen (sub ⊂ r als Häufigkeit) */
function share(r,sub){const e=new Float32Array(H); for(let i=0;i<H;i++){let s=0,w=0; const b=i*H; for(let j=0;j<H;j++){const q=WM[b+j]*r[j]; w+=q; s+=q*sub[j];} e[i]=w>0?s/w:0;} return e;}
const mul=(a,b)=>a.map((v,i)=>v*b[i]);
const cl=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const sm=(x,w)=>cl(0.5+x/w);

/* ---------- RFI (100 bb, 2,5 bb Open, SB 3 bb raise-or-fold) je Anzahl Spieler dahinter ---------- */
const RFI100={
"8": "66+,55:0.6,44:0.4,33:0.2,22:0.2,ATs+,A9s:0.3,A5s:0.7,A4s:0.4,A3s:0.2,KTs+,K9s:0.2,QTs+,JTs,T9s:0.4,98s:0.1,AJo+,ATo:0.2,KQo,KJo:0.1",
"7": "55+,44:0.5,33:0.3,22:0.2,A9s+,A8s:0.4,A5s,A4s:0.6,A3s:0.4,A2s:0.2,KTs+,K9s:0.4,QTs+,Q9s:0.1,JTs,J9s:0.2,T9s:0.8,98s:0.3,AJo+,ATo:0.5,KQo,KJo:0.4,QJo:0.1",
"6": "44+,33:0.6,22:0.4,A8s+,A7s:0.5,A6s:0.3,A5s,A4s,A3s:0.6,A2s:0.4,K9s+,K8s:0.2,Q9s+,J9s+,T9s,T8s:0.2,98s:0.8,87s:0.3,76s:0.1,ATo+,KJo+,KTo:0.2,QJo:0.4",
"5": "33+,22:0.6,A2s+,K8s+,K7s:0.4,K6s:0.2,Q9s+,Q8s:0.2,J9s+,T8s+,98s,87s:0.8,76s:0.5,65s:0.3,54s:0.1,ATo+,KJo+,KTo:0.4,QJo:0.8,QTo:0.2,JTo:0.1",
"4": "22+,A2s+,K5s+,K4s:0.3,Q8s+,Q7s:0.2,J8s+,T8s+,97s+,87s,86s:0.5,76s,75s:0.3,65s,54s:0.6,A9o+,A8o:0.2,A5o:0.2,KTo+,K9o:0.1,QJo,QTo:0.6,JTo:0.5",
"3": "22+,A2s+,K3s+,K2s:0.6,Q6s+,Q5s:0.5,J7s+,T7s+,97s+,86s+,75s+,64s:0.5,65s,54s,53s:0.3,A9o+,A8o:0.7,A5o:0.6,A7o:0.2,KTo+,K9o:0.4,QTo+,Q9o:0.2,JTo,J9o:0.2,T9o:0.3",
"2": "22+,A2s+,K2s+,Q2s+,J4s+,J3s:0.5,J2s:0.3,T6s+,T5s:0.5,T4s:0.2,96s+,95s:0.3,85s+,84s:0.3,74s+,63s+,64s,53s+,43s,42s:0.1,A2o+,K8o+,K7o:0.5,K6o:0.3,K5o:0.1,Q9o+,Q8o:0.3,J9o+,J8o:0.3,T8o+,98o,97o:0.2,87o:0.2",
"1": "22+,A2s+,K2s+,Q3s+,Q2s:0.6,J5s+,J4s:0.5,T6s+,T5s:0.3,96s+,95s:0.3,85s+,84s:0.2,74s+,64s+,63s:0.3,53s+,43s,A2o+,K8o+,K7o:0.5,K6o:0.2,Q9o+,Q8o:0.4,J9o+,J8o:0.3,T8o+,98o,97o:0.1,87o:0.2"
};
const RFI_T={8:11,7:12.5,6:14.5,5:17.8,4:21.5,3:27.5,2:44,1:45};
/* Spekulative Hände (kleine Paare, Suited Connectors ohne Ass) verlieren mit kürzerem Stack an Wert, Offsuit-Broadways gewinnen */
let _rsc=null;
function rfiScore(){if(_rsc) return _rsc; const e=eqv(new Float32Array(H).fill(1)); _rsc=e.map((v,i)=>v*Rheur(i,'ip',10)); return _rsc;}   /* Faustformel: die Messtabellen gelten für Caller, nicht für den Eröffner */
/* Range auf Zielbreite trimmen: schwächste Hände (Equity × Realisierung) zuerst */
function trim(r,target){const sc=rfiScore(),idx=[...Array(H).keys()].filter(i=>r[i]>0).sort((a,b)=>sc[a]-sc[b]);
  let ex=(pct(r)-target)*13.26; for(const i of idx){if(ex<=0) break; const c=NC(i)*r[i]; if(c<=ex){ex-=c; r[i]=0;} else {r[i]-=ex/NC(i); ex=0;}} return r;}
function rfiAt(behind,S){const b=Math.min(8,behind),r=trim(parseRange(RFI100[b]),RFI_T[b]); const t=(100-S)/60;
  if(S>100){const u=cl((S-100)/100);   /* tiefer: Spekulative Hände öfter, Offsuit-Broadways und schwache Offsuit-Asse seltener (nur gemischte Hände) */
    for(let i=0;i<H;i++){const f=F[i]; if(!(r[i]>0&&r[i]<1)) continue;
      if((f.pair&&f.hi<=6)||(f.su&&f.hi<=11&&f.gap<=1)) r[i]=cl(r[i]+0.3*u);
      else if(f.off&&(f.lo>=8||f.hi===12)) r[i]=cl(r[i]-0.3*u);}
    return r;}
  if(t<=0) return r;
  for(let i=0;i<H;i++){const f=F[i];
    const spec=(f.pair&&f.hi<=5)||(f.su&&f.hi<=10&&f.hi!==12&&f.lo<=7);
    if(spec&&behind>=3) r[i]*=1-0.4*t*(behind>=5?1:0.6);
    if(f.off&&f.lo>=8&&r[i]>0&&r[i]<1) r[i]=cl(r[i]+0.3*t);
    if(f.off&&f.hi===12&&f.lo>=7&&r[i]>0&&r[i]<1) r[i]=cl(r[i]+0.3*t);}
  return r;}

/* ---------- Realisierung (Anteil der Equity, die eine Hand postflop einfährt) ---------- */
/* role: 'ip' | 'oop' | 'sb' (SB als Caller, OOP gegen zwei Spieler); spr: Stack-zu-Pot nach dem Call */
/* Messwerte je Handklasse sind verrauscht (wenige Flops, Range-Kontext): nur begrenzt beimischen, damit die Reihenfolge der Hände stabil bleibt */
const EQR_MIX=+(process.env.EQR_MIX??0.7),EQR_DEV=+(process.env.EQR_DEV??0.12);
/* Gemessene Equity-Realisierung je Handklasse (Solver-Kalibrierung, tools/calib):
   srp = Single-Raised-Pot (100 bb, SPR ~16; srp40: 40 bb, SPR ~7), p3 = 3-Bet-Pot (SPR ~4–6), p4 = 4-Bet-Pot (SPR ~0,85 bzw. ~1,9), ip/oop = Position */
const EQR_T={"srp_ip":{"eqr":[null,null,null,0.8411,0.8213,0.9161,1.0056,0.8583,0.8052,0.7448,1.0135,0.8293,0.7671,null,null,0.9162,1.2136,1.2294,1.0982,null,null,null,null,null,null,null,0.7577,0.7459,null,1.1834,1.1158,null,null,null,null,null,null,null,null,0.6744,1.0995,null,null,1.419,null,null,null,null,null,null,null,null,0.6562,null,null,null,null,1.3905,null,null,null,null,null,null,null,null,null,null,null,null,1.534,null,null,null,null,null,null,null,null,null,null,null,null,null,1.3804,null,null,null,null,null,null,null,null,null,null,null,null,null,1.215,null,null,null,null,null,null,null,null,null,null,null,null,null,1.1876,null,null,null,null,null,null,null,null,null,null,null,null,null,0.789,null,null,null,null,null,null,null,null,null,null,null,null,null,1.1338,null,null,null,null,null,null,null,null,null,null,null,null,null,1.1562,null,null,null,null,null,null,null,null,null,null,null,null,null,0.9605],"w":[0.0,0.0,0.0,24.307,36.762,58.7,56.0,57.6,57.5,29.65,28.55,30.365,31.798,0.0,0.0,28.75,28.7,57.5,11.06,0.0,0.0,0.0,0.0,0.0,0.0,0.0,66.649,172.5,0.0,29.85,29.3,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,114.021,40.466,0.0,0.0,29.25,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,60.408,0.0,0.0,0.0,0.0,18.941,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,7.018,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,51.171,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,83.4,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,83.1,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,88.5,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,81.9,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,84.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,84.0]},"srp_ip_opener":{"eqr":[1.6984,1.2053,1.0868,1.1238,1.1287,1.1384,1.1622,1.1072,1.0707,1.0229,1.1775,1.0534,1.0051,1.0808,1.6661,1.1531,1.2623,1.2685,1.1442,1.2982,1.1943,1.224,1.1246,1.1847,1.188,1.1359,0.9265,1.0324,1.5,1.1924,1.1876,1.1673,1.2273,1.1443,1.1512,1.1161,1.1327,1.1405,1.1032,0.9715,1.1587,1.0657,1.5076,1.3915,1.1928,1.4861,1.2218,1.2101,1.1867,1.2151,1.2763,1.1516,0.9679,1.1011,1.0499,1.2915,1.5241,1.3405,1.4248,1.3626,1.4397,1.2179,1.2355,null,null,0.9276,1.0366,1.0068,1.0892,1.2453,1.4915,1.5932,1.3596,1.3119,null,null,null,null,1.0291,1.1789,1.1087,null,null,null,1.4954,1.8491,1.4587,1.5121,null,null,null,0.9447,1.0802,null,null,null,null,null,1.48,1.4763,1.3608,null,null,null,0.8967,1.1099,null,null,null,null,null,null,1.4942,1.5671,null,null,null,0.8016,0.9951,null,null,null,null,null,null,null,1.1958,null,null,null,1.0107,null,null,null,null,null,null,null,null,null,1.4243,null,null,0.8386,null,null,null,null,null,null,null,null,null,null,1.4003,null,0.7931,null,null,null,null,null,null,null,null,null,null,null,1.3403],"w":[89.4,57.4,59.7,59.6,58.5,58.7,56.0,57.6,57.5,59.3,57.1,57.8,57.8,172.2,83.6,57.5,57.4,57.5,55.3,54.4,55.4,55.3,57.1,55.5,55.6,55.6,179.1,172.5,89.7,59.7,58.6,58.7,56.1,57.7,57.6,59.4,57.2,57.9,57.9,178.8,172.2,180.1,89.4,58.5,57.5,57.2,57.6,57.5,59.3,57.1,28.9,17.34,175.5,168.9,176.9,175.5,86.1,56.4,54.9,56.5,56.4,29.1,11.2,0.0,0.0,172.5,165.9,172.8,172.5,170.3,83.1,53.9,55.5,55.4,0.0,0.0,0.0,0.0,168.0,162.4,8.976,0.0,0.0,0.0,79.6,54.0,53.9,55.7,0.0,0.0,0.0,173.8,83.1,0.0,0.0,0.0,0.0,0.0,83.4,56.7,57.3,0.0,0.0,0.0,172.5,50.13,0.0,0.0,0.0,0.0,0.0,0.0,83.1,57.2,0.0,0.0,0.0,177.9,17.29,0.0,0.0,0.0,0.0,0.0,0.0,0.0,88.5,0.0,0.0,0.0,172.5,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,81.9,0.0,0.0,173.4,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,84.0,0.0,174.4,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,84.0]},"srp_oop":{"eqr":[1.6468,0.9549,0.8212,0.7913,0.8716,0.9083,0.8855,0.9066,0.8245,0.7472,0.99,0.7773,0.7539,0.871,1.5266,0.8177,0.9124,1.0831,0.8552,1.0679,0.9185,0.9321,0.732,0.8319,0.8254,0.7782,0.7023,0.7326,1.2861,0.9133,0.9286,0.9075,0.8147,0.7157,0.7122,0.6347,0.6964,0.6912,0.6624,0.6734,0.9065,0.7957,1.2886,1.1394,0.8741,1.318,0.7981,0.7669,0.6883,0.7765,0.8669,0.6831,0.731,0.8554,0.6484,0.9502,1.3401,1.058,0.9708,0.9718,1.0575,0.6476,0.7618,0.699,0.665,0.638,0.6911,0.5843,0.652,0.794,1.3455,1.1063,0.8545,0.8539,0.6389,0.688,0.6422,0.7435,0.713,0.8463,0.6625,1.1411,0.8409,0.9981,1.2925,1.3314,0.9976,0.9808,0.9161,1.0157,0.7955,0.6266,0.6876,0.545,null,null,0.7373,1.2574,1.3672,1.0244,0.7762,0.8591,1.0085,0.899,0.545,0.7416,0.5282,null,null,null,0.8967,0.781,1.2715,1.0529,1.0909,0.7828,1.0149,0.4438,0.5756,0.3897,null,null,null,null,null,0.9247,0.8563,0.9084,0.9481,0.7262,0.754,0.6012,null,null,null,null,null,null,null,0.7488,1.1664,0.8043,0.6683,0.4781,0.6497,null,null,null,null,null,null,null,null,null,1.0623,1.0736,0.4492,0.5687,null,null,null,null,null,null,null,null,null,null,1.124],"w":[89.4,57.4,59.7,59.6,77.894,107.104,100.31,108.586,110.025,112.096,108.771,115.6,115.6,172.2,83.6,63.778,64.33,115.0,82.95,81.6,49.86,38.71,28.569,27.75,55.6,55.6,179.1,194.422,89.7,84.56,105.588,88.547,28.443,30.296,57.6,59.4,57.2,57.9,57.9,178.8,344.4,234.13,89.4,98.225,86.25,28.6,57.6,57.5,59.3,57.1,57.8,57.8,131.019,84.45,176.9,175.5,86.1,104.402,27.45,28.532,56.4,58.2,56.0,56.7,56.7,172.5,165.9,172.8,172.5,170.3,83.1,26.95,27.75,55.4,57.2,55.0,55.7,55.7,168.0,162.4,123.726,33.295,149.626,162.7,79.6,27.0,26.95,55.7,54.1,50.83,46.781,173.8,166.2,68.855,0.0,0.0,80.816,138.793,108.519,28.422,29.263,55.1,55.8,37.291,172.5,167.1,50.694,0.0,0.0,0.0,35.444,94.065,135.244,29.39,29.078,55.7,46.106,88.95,172.9,22.585,0.0,0.0,0.0,0.0,0.0,57.974,161.209,29.798,57.5,57.5,172.5,160.305,0.0,0.0,0.0,0.0,0.0,0.0,0.0,29.011,163.8,55.3,55.3,173.4,141.883,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,168.0,56.0,174.4,116.382,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,84.0]},"srp40_ip_opener":{"eqr":[1.735,1.1972,1.0747,1.1057,1.1122,1.1064,1.1096,1.0948,1.0505,0.9937,1.1156,1.0067,0.9725,1.0991,1.6877,1.1819,1.2798,1.2666,1.1508,1.2658,1.1866,1.2016,1.0943,1.1511,1.1544,1.1033,0.9451,1.0866,1.5211,1.1888,1.1915,1.1727,1.2043,1.1489,1.154,1.116,1.1244,1.128,1.0931,0.9807,1.2009,1.084,1.5201,1.3871,1.2064,1.4789,1.2375,1.23,1.2072,1.2279,1.2836,1.1671,0.979,1.1285,1.0795,1.2955,1.5206,1.3459,1.3918,1.3676,1.4579,1.251,1.259,null,null,0.9392,1.0671,1.0385,1.1115,1.2569,1.4452,1.5004,1.3476,1.3226,null,null,null,null,1.0076,1.1771,1.116,null,null,null,1.4727,1.6762,1.4204,1.455,null,null,null,0.9693,1.1004,null,null,null,null,null,1.403,1.4812,1.3628,null,null,null,0.9145,1.1206,null,null,null,null,null,null,1.4131,1.5744,null,null,null,0.8176,0.9994,null,null,null,null,null,null,null,1.1202,null,null,null,0.988,null,null,null,null,null,null,null,null,null,1.347,null,null,0.8306,null,null,null,null,null,null,null,null,null,null,1.3051,null,0.8014,null,null,null,null,null,null,null,null,null,null,null,1.2876],"w":[89.4,57.4,59.7,59.6,58.5,58.7,56.0,57.6,57.5,59.3,57.1,57.8,57.8,172.2,83.6,57.5,57.4,57.5,55.3,54.4,55.4,55.3,57.1,55.5,55.6,55.6,179.1,172.5,89.7,59.7,58.6,58.7,56.1,57.7,57.6,59.4,57.2,57.9,57.9,178.8,172.2,180.1,89.4,58.5,57.5,57.2,57.6,57.5,59.3,57.1,28.9,17.34,175.5,168.9,176.9,175.5,86.1,56.4,54.9,56.5,56.4,29.1,11.2,0.0,0.0,172.5,165.9,172.8,172.5,170.3,83.1,53.9,55.5,55.4,0.0,0.0,0.0,0.0,168.0,162.4,8.976,0.0,0.0,0.0,79.6,54.0,53.9,55.7,0.0,0.0,0.0,173.8,83.1,0.0,0.0,0.0,0.0,0.0,83.4,56.7,57.3,0.0,0.0,0.0,172.5,50.13,0.0,0.0,0.0,0.0,0.0,0.0,83.1,57.2,0.0,0.0,0.0,177.9,17.29,0.0,0.0,0.0,0.0,0.0,0.0,0.0,88.5,0.0,0.0,0.0,172.5,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,81.9,0.0,0.0,173.4,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,84.0,0.0,174.4,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,84.0]},"srp40_oop":{"eqr":[null,null,null,null,1.0059,1.0084,0.8969,0.8451,0.7717,0.7223,0.9873,0.7444,0.7292,null,null,0.9862,1.13,1.0882,0.8502,0.984,0.8167,0.8533,0.6828,0.8129,0.8013,0.7468,null,0.8412,null,0.8893,0.8418,0.8246,0.7823,0.6745,0.6769,0.6015,0.6676,0.6667,0.6413,0.9317,1.0204,0.7386,null,1.0827,0.7945,1.2608,0.7838,0.7656,0.6957,0.7839,0.8516,0.7034,0.8231,0.8647,0.6597,0.9535,null,0.9562,0.9568,0.9169,1.0944,0.6748,0.7741,0.7285,0.706,0.7419,0.7269,0.5923,0.6527,0.8109,null,1.0683,0.8155,0.8325,0.6525,0.7629,0.6756,0.7603,0.7557,0.865,0.6541,1.1113,0.8305,0.9631,null,1.313,0.9533,0.943,0.9183,0.9998,0.8221,0.6769,0.675,0.5068,null,0.7946,0.6883,1.2376,null,1.0058,0.7506,0.8516,1.0468,0.9391,0.5696,0.7338,0.494,null,null,null,0.8389,0.7474,1.2497,1.0854,1.1025,0.7974,1.0252,0.4725,0.5549,0.3739,null,null,null,null,0.5766,0.9473,0.8003,0.8844,0.9288,0.7493,0.8294,0.608,0.5102,null,null,null,null,null,0.9843,0.7121,1.2171,0.8132,0.7049,0.4986,0.6584,0.4552,null,null,null,null,null,null,null,null,1.0401,1.131,0.5013,0.5665,0.396,null,null,null,null,null,null,null,null,null,1.0872],"w":[0.0,0.0,0.0,0.0,33.229,39.791,35.918,39.384,41.139,40.633,37.895,37.302,39.158,0.0,0.0,7.781,34.811,51.786,46.39,42.884,42.965,43.667,45.154,43.181,55.6,55.6,0.0,70.232,0.0,42.802,43.678,46.854,42.122,43.275,57.6,59.4,57.2,57.9,57.9,15.991,172.2,135.075,0.0,45.417,43.201,42.9,57.6,57.5,59.3,57.1,57.8,57.8,67.986,136.889,176.9,175.5,0.0,37.511,41.175,42.546,56.4,58.2,56.0,56.7,56.7,88.287,165.9,172.8,172.5,170.3,0.0,40.425,41.625,55.4,57.2,55.0,55.7,55.7,81.273,162.4,168.3,119.754,164.7,162.7,0.0,40.5,40.425,55.7,54.1,54.2,54.2,173.8,166.2,155.901,0.0,21.714,144.297,163.0,0.0,42.525,42.975,55.1,55.8,49.872,172.5,167.1,136.58,0.0,0.0,0.0,94.948,151.295,42.204,42.9,41.25,55.7,55.7,133.425,172.9,109.493,0.0,0.0,0.0,0.0,60.181,115.785,50.11,42.6,57.5,57.5,172.5,164.7,73.167,0.0,0.0,0.0,0.0,0.0,11.897,85.347,56.103,55.3,55.3,173.4,167.8,45.72,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,84.0,56.0,174.4,166.8,20.956,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,84.0]},"p3_ip":{"eqr":[1.5116,1.1827,1.0132,0.9201,0.92,0.9312,0.9064,0.8955,0.8329,0.831,1.0895,0.8902,0.8653,1.1286,1.4555,1.04,1.1067,1.1183,0.9745,1.1921,1.0317,1.1199,1.0539,0.9717,0.9765,0.9178,0.8976,0.806,1.2915,1.1598,1.0514,1.0302,1.1896,null,null,null,null,null,null,0.8561,0.8966,0.7056,1.2974,1.2193,0.9508,1.4342,null,null,null,null,null,null,0.6324,null,null,null,1.2975,1.1616,1.1715,null,null,null,null,null,null,0.6589,null,null,null,null,1.2292,1.2418,1.1093,null,null,null,null,null,null,null,null,null,null,null,1.21,1.4203,1.2086,null,null,null,null,null,null,null,null,null,null,null,1.2071,1.2896,null,null,null,null,null,null,null,null,null,null,null,null,1.2042,1.4258,null,null,null,null,null,null,null,null,null,null,null,null,0.8852,1.4562,null,null,null,null,null,null,null,null,null,null,null,null,1.1968,null,null,null,null,null,null,null,null,null,null,null,null,null,1.1558,null,null,null,null,null,null,null,null,null,null,null,null,null,1.1124],"w":[89.4,57.4,77.393,119.2,109.473,88.05,84.0,86.4,86.25,103.775,99.925,101.15,86.7,172.2,83.6,93.542,86.1,57.5,82.95,81.6,73.795,63.018,49.272,13.968,8.382,1.778,285.8,69.0,89.7,53.73,87.9,86.91,47.502,0.0,0.0,0.0,0.0,0.0,0.0,205.498,172.2,127.739,89.4,87.75,86.25,60.523,0.0,0.0,0.0,0.0,0.0,0.0,70.2,0.0,0.0,0.0,95.506,84.6,97.073,0.0,0.0,0.0,0.0,0.0,0.0,19.56,0.0,0.0,0.0,0.0,160.597,97.02,48.848,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,128.319,78.481,6.095,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,125.1,62.583,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,124.65,45.76,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,132.75,45.44,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,81.9,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,84.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,84.0]},"p3_oop":{"eqr":[1.6529,1.0327,0.7994,0.7306,0.7229,0.7159,0.7209,0.7121,0.6317,0.5558,0.9036,0.5832,0.5927,0.9491,1.5532,0.7896,0.9234,0.9313,0.8424,1.0092,0.8647,0.9041,0.7865,0.8674,null,null,0.6131,0.73,1.3628,0.8147,0.703,0.8715,0.9126,0.8359,null,null,null,null,null,0.6701,0.776,0.7539,1.3447,0.989,0.7519,1.1892,null,null,null,null,null,null,0.7602,0.8994,null,null,1.2898,0.8439,1.0406,1.0496,null,null,null,null,null,null,null,null,null,null,1.1344,1.1215,1.0137,null,null,null,null,null,null,null,null,null,null,null,1.0413,1.2388,1.0528,null,null,null,null,null,null,null,null,null,null,null,1.0173,1.0676,0.904,null,null,null,null,null,null,null,null,null,null,null,1.0103,1.1599,1.1499,null,null,0.5626,null,null,null,null,null,null,null,null,0.6507,1.0215,null,null,null,null,null,null,null,null,null,null,null,null,0.9498,null,null,null,null,null,null,null,null,null,null,null,null,null,0.9507,null,null,null,null,null,null,null,null,null,null,null,null,null,0.9314],"w":[89.4,57.4,83.245,119.2,97.606,68.996,67.69,29.654,27.975,54.536,37.362,25.46,17.927,172.2,83.6,108.722,107.87,57.5,49.77,37.589,27.7,27.65,28.531,27.75,0.0,0.0,348.695,241.352,89.7,58.72,70.212,48.758,28.05,27.404,0.0,0.0,0.0,0.0,0.0,250.32,110.27,120.625,89.4,77.275,75.264,28.6,0.0,0.0,0.0,0.0,0.0,0.0,44.481,84.45,0.0,0.0,103.067,64.798,40.684,27.968,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,132.273,40.451,27.75,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,159.2,27.0,26.95,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,141.681,28.278,28.037,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,114.056,27.81,25.922,0.0,0.0,88.95,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,104.291,27.002,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,81.9,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,83.116,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,64.707]},"p4_ip":{"eqr":[1.4415,1.0414,0.9788,0.781,0.7549,0.6076,null,0.6752,0.8752,0.7535,0.6345,0.7627,0.9111,0.936,1.366,0.9779,0.8512,0.8422,1.094,1.0107,0.8122,0.9069,0.8979,null,null,null,0.7546,1.1003,1.3205,1.112,1.0571,1.101,0.9473,null,null,null,null,null,null,0.9123,null,null,1.1387,0.8939,0.7151,0.718,null,null,null,null,null,null,0.99,null,null,null,1.0308,0.8722,0.8079,null,null,null,null,null,null,null,null,null,null,null,0.9087,0.7962,0.6131,null,null,null,null,null,null,null,null,null,null,null,0.7685,0.8781,null,null,null,null,null,null,null,null,null,null,null,null,0.7888,0.904,null,null,null,null,null,null,null,null,null,null,null,null,0.7922,0.951,null,null,null,null,null,null,null,null,null,null,null,null,0.6279,1.0125,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"w":[850.0,1056.567,848.531,359.437,272.092,141.5,0.0,94.497,185.035,143.996,209.25,137.492,346.412,2526.327,844.0,409.676,388.792,298.482,482.771,312.356,141.093,141.127,142.881,0.0,0.0,0.0,1598.257,1014.0,850.0,444.574,496.662,330.174,256.081,0.0,0.0,0.0,0.0,0.0,0.0,1656.918,0.0,0.0,1708.0,200.053,140.215,226.888,0.0,0.0,0.0,0.0,0.0,0.0,907.691,0.0,0.0,0.0,1452.076,197.023,228.799,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,1040.274,288.768,112.186,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,374.57,291.567,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,313.223,293.354,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,332.736,299.026,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,220.0,299.118,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0],"spr":1.9},"p4_oop":{"eqr":[1.5131,0.9813,0.8626,0.742,0.7368,0.9428,0.9224,0.9173,0.9603,1.086,0.9679,null,null,0.9077,1.4011,0.9205,0.8827,0.8881,0.8939,0.8305,0.8357,0.8753,null,null,null,null,0.6475,0.7949,1.3366,1.1224,null,null,null,null,null,null,null,null,null,0.7484,0.8596,null,1.0698,0.8132,0.7374,0.7477,null,null,null,null,null,null,null,null,null,null,0.8913,null,0.7739,null,null,null,null,null,null,null,null,null,null,null,0.8321,0.7191,0.6541,null,null,null,null,null,null,null,null,null,null,null,0.6507,0.7773,0.8219,null,null,null,null,null,null,null,null,null,null,null,0.6798,0.8625,0.7601,null,null,null,null,null,null,null,null,null,null,null,0.6836,0.8505,0.7656,null,null,null,null,null,null,null,null,null,null,null,null,0.8737,null,null,null,null,null,null,null,null,null,null,null,null,0.8367,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"w":[850.0,564.0,772.51,354.056,294.108,200.069,77.892,248.43,317.958,48.187,153.209,0.0,0.0,1567.468,844.0,506.952,438.643,226.616,442.415,19.53,105.644,105.273,0.0,0.0,0.0,0.0,1042.093,1011.282,850.0,339.6,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,1333.073,166.883,0.0,1280.999,34.398,35.192,42.288,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,1372.153,0.0,50.144,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,623.497,143.89,44.949,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,433.0,65.165,43.474,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,396.011,64.686,41.304,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,378.962,66.208,42.215,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,67.844,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,205.391,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0],"spr":1.9},"p4_ip_lo":{"eqr":[null,null,0.8325,0.8006,0.773,0.6904,0.7204,0.7036,null,0.7471,0.7194,0.7939,0.7619,null,null,0.9096,0.8427,null,0.7919,0.7977,0.7562,0.8237,0.7922,null,null,null,0.7285,null,null,0.7722,0.8178,0.7369,0.824,null,null,null,null,null,null,0.6368,null,null,0.9891,0.7551,0.6508,null,null,null,null,null,null,null,0.6753,null,null,null,0.899,0.7493,0.7288,null,null,null,null,null,null,null,null,null,null,null,0.8509,0.6819,null,null,null,null,null,null,null,null,null,null,null,null,0.7738,0.7336,null,null,null,null,null,null,null,null,null,null,null,null,0.7998,0.7318,null,null,null,null,null,null,null,null,null,null,null,null,0.7601,0.6979,null,null,null,null,null,null,null,null,null,null,null,null,0.6539,0.7494,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"w":[0.0,0.0,554.0,443.782,235.169,141.5,142.5,138.998,0.0,99.68,209.249,90.38,143.5,0.0,0.0,448.026,157.938,0.0,130.186,132.381,100.747,101.164,166.887,0.0,0.0,0.0,1648.079,0.0,0.0,208.271,74.112,141.576,144.149,0.0,0.0,0.0,0.0,0.0,0.0,702.927,0.0,0.0,56.572,142.497,226.217,0.0,0.0,0.0,0.0,0.0,0.0,0.0,359.211,0.0,0.0,0.0,548.64,13.707,228.781,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,850.073,216.445,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,345.761,230.4,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,293.143,229.598,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,229.788,231.2,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,219.995,228.8,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0],"spr":0.85},"p4_oop_lo":{"eqr":[1.3446,1.1072,1.0799,null,null,null,null,1.0173,1.0193,null,null,null,null,1.0735,1.2716,null,null,null,1.1091,null,null,null,null,null,null,null,1.0489,1.0479,1.2633,1.1172,null,null,null,null,null,null,null,null,null,0.9096,null,null,1.1852,null,null,null,null,null,null,null,null,null,null,null,null,null,1.1565,null,null,null,null,null,null,null,null,null,null,null,null,null,1.1294,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"w":[850.0,564.0,344.384,0.0,0.0,0.0,0.0,172.2,284.0,0.0,0.0,0.0,0.0,1688.0,844.0,0.0,0.0,0.0,193.861,0.0,0.0,0.0,0.0,0.0,0.0,0.0,302.059,776.529,850.0,339.6,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,1360.0,0.0,0.0,854.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,684.693,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,178.285,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0],"spr":0.85},"p4c_ip":{"eqr":[null,1.0773,0.8617,0.781,0.7549,0.6076,null,0.6752,0.8752,0.7535,0.6345,0.7627,0.8054,0.9008,null,0.9779,0.8512,0.8422,0.8442,0.8343,0.8122,0.9069,0.8979,null,null,null,0.7202,null,null,0.8961,0.907,0.8421,0.9473,null,null,null,null,null,null,0.5646,null,null,1.0207,0.8939,0.7151,0.718,null,null,null,null,null,null,0.6116,null,null,null,0.8822,0.8722,0.8079,null,null,null,null,null,null,null,null,null,null,null,0.8096,0.7962,0.6131,null,null,null,null,null,null,null,null,null,null,null,0.7685,0.8781,null,null,null,null,null,null,null,null,null,null,null,null,0.7888,0.904,null,null,null,null,null,null,null,null,null,null,null,null,0.7922,0.951,null,null,null,null,null,null,null,null,null,null,null,null,0.6279,1.0125,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"w":[0.0,492.567,563.999,359.437,272.092,141.5,0.0,94.497,185.035,143.996,209.25,137.492,230.29,844.0,0.0,409.676,388.792,298.482,141.971,141.956,141.093,141.127,142.881,0.0,0.0,0.0,1504.171,0.0,0.0,274.774,326.862,159.774,256.081,0.0,0.0,0.0,0.0,0.0,0.0,636.918,0.0,0.0,854.0,200.053,140.215,226.888,0.0,0.0,0.0,0.0,0.0,0.0,87.1,0.0,0.0,0.0,848.0,197.023,228.799,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,852.0,288.768,112.186,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,374.57,291.567,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,313.223,293.354,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,332.736,299.026,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,220.0,299.118,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0],"spr":2.19},"p4c_oop":{"eqr":[null,null,0.8032,0.742,0.7368,0.751,null,null,null,null,0.8183,null,null,null,null,0.9205,0.843,0.8555,0.8383,0.8305,null,null,null,null,null,null,0.6296,0.8118,null,null,null,null,null,null,null,null,null,null,null,0.5469,null,null,0.7871,0.8132,0.7374,0.7477,null,null,null,null,null,null,null,null,null,null,0.7477,null,0.7739,null,null,null,null,null,null,null,null,null,null,null,0.7326,0.7191,0.6541,null,null,null,null,null,null,null,null,null,null,null,0.6507,0.7773,0.8219,null,null,null,null,null,null,null,null,null,null,null,0.6798,0.8625,0.7601,null,null,null,null,null,null,null,null,null,null,null,0.6836,0.8505,0.7656,null,null,null,null,null,null,null,null,null,null,null,null,0.8737,null,null,null,null,null,null,null,null,null,null,null,null,0.8367,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"w":[0.0,0.0,546.575,354.056,294.108,6.158,0.0,0.0,0.0,0.0,32.491,0.0,0.0,0.0,0.0,506.952,268.843,58.016,12.211,19.53,0.0,0.0,0.0,0.0,0.0,0.0,980.756,166.282,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,460.423,0.0,0.0,426.999,34.398,35.192,42.288,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,847.002,0.0,50.144,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,442.591,143.89,44.949,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,433.0,65.165,43.474,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,396.011,64.686,41.304,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,378.962,66.208,42.215,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,67.844,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,205.391,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0],"spr":1.66},"p4c_ip_lo":{"eqr":[null,null,0.8325,0.8006,0.773,0.6904,0.7204,0.7036,null,0.7471,0.7194,0.7939,0.7619,null,null,0.9096,0.8427,null,0.7919,0.7977,0.7562,0.8237,0.7922,null,null,null,0.7285,null,null,0.7722,0.8178,0.7369,0.824,null,null,null,null,null,null,0.6368,null,null,0.9891,0.7551,0.6508,null,null,null,null,null,null,null,0.6753,null,null,null,0.899,0.7493,0.7288,null,null,null,null,null,null,null,null,null,null,null,0.8509,0.6819,null,null,null,null,null,null,null,null,null,null,null,null,0.7738,0.7336,null,null,null,null,null,null,null,null,null,null,null,null,0.7998,0.7318,null,null,null,null,null,null,null,null,null,null,null,null,0.7601,0.6979,null,null,null,null,null,null,null,null,null,null,null,null,0.6539,0.7494,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"w":[0.0,0.0,554.0,443.782,235.169,141.5,142.5,138.998,0.0,99.68,209.249,90.38,143.5,0.0,0.0,448.026,157.938,0.0,130.186,132.381,100.747,101.164,166.887,0.0,0.0,0.0,1648.079,0.0,0.0,208.271,74.112,141.576,144.149,0.0,0.0,0.0,0.0,0.0,0.0,702.927,0.0,0.0,56.572,142.497,226.217,0.0,0.0,0.0,0.0,0.0,0.0,0.0,359.211,0.0,0.0,0.0,548.64,13.707,228.781,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,850.073,216.445,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,345.761,230.4,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,293.143,229.598,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,229.788,231.2,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,219.995,228.8,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0],"spr":0.85},"p4a_ip":{"eqr":[1.4415,1.0175,1.1436,null,null,null,null,null,null,null,null,null,1.0554,0.9491,1.366,null,null,null,1.1615,1.1006,null,null,null,null,null,null,1.1372,1.1003,1.3205,1.3463,1.2327,1.2483,null,null,null,null,null,null,null,1.059,null,null,1.2059,null,null,null,null,null,null,null,null,null,1.0161,null,null,null,1.1509,null,null,null,null,null,null,null,null,null,null,null,null,null,1.1669,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"w":[850.0,564.0,284.531,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,116.121,1682.327,844.0,0.0,0.0,0.0,340.8,170.4,0.0,0.0,0.0,0.0,0.0,0.0,94.086,1014.0,850.0,169.8,169.8,170.4,0.0,0.0,0.0,0.0,0.0,0.0,0.0,1020.0,0.0,0.0,854.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,820.591,0.0,0.0,0.0,604.076,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,188.274,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0],"spr":1.66},"p4a_oop":{"eqr":[1.5131,0.9813,1.0167,null,null,0.949,0.9224,0.9173,0.9603,1.086,1.0139,null,null,0.9077,1.4011,null,0.9408,0.8988,0.8955,null,0.8357,0.8753,null,null,null,null,0.9405,0.7915,1.3366,1.1224,null,null,null,null,null,null,null,null,null,0.8515,0.8596,null,1.1981,null,null,null,null,null,null,null,null,null,null,null,null,null,1.0923,null,null,null,null,null,null,null,null,null,null,null,null,null,1.0313,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"w":[850.0,564.0,225.935,0.0,0.0,193.911,77.892,248.43,317.958,48.187,120.719,0.0,0.0,1567.468,844.0,0.0,169.8,168.6,430.204,0.0,105.644,105.273,0.0,0.0,0.0,0.0,61.337,845.0,850.0,339.6,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,872.649,166.883,0.0,854.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,525.151,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,180.906,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0],"spr":2.19},"p4a_oop_lo":{"eqr":[1.3446,1.1072,1.0799,null,null,null,null,1.0173,1.0193,null,null,null,null,1.0735,1.2716,null,null,null,1.1091,null,null,null,null,null,null,null,1.0489,1.0479,1.2633,1.1172,null,null,null,null,null,null,null,null,null,0.9096,null,null,1.1852,null,null,null,null,null,null,null,null,null,null,null,null,null,1.1565,null,null,null,null,null,null,null,null,null,null,null,null,null,1.1294,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"w":[850.0,564.0,344.384,0.0,0.0,0.0,0.0,172.2,284.0,0.0,0.0,0.0,0.0,1688.0,844.0,0.0,0.0,0.0,193.861,0.0,0.0,0.0,0.0,0.0,0.0,0.0,302.059,776.529,850.0,339.6,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,1360.0,0.0,0.0,854.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,684.693,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,178.285,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0],"spr":0.85},"srp40_ip":{"eqr":[null,null,null,0.8275,0.8093,0.8904,0.9601,0.8487,0.79,0.7236,0.9603,0.7926,0.7423,null,null,0.9391,1.2304,1.2275,1.1045,null,null,null,null,null,null,null,0.773,0.785,null,1.1798,1.1195,null,null,null,null,null,null,null,null,0.6808,1.1396,null,null,1.4145,null,null,null,null,null,null,null,null,0.6637,null,null,null,null,1.3961,null,null,null,null,null,null,null,null,null,null,null,null,1.4864,null,null,null,null,null,null,null,null,null,null,null,null,null,1.3595,null,null,null,null,null,null,null,null,null,null,null,null,null,1.1518,null,null,null,null,null,null,null,null,null,null,null,null,null,1.1232,null,null,null,null,null,null,null,null,null,null,null,null,null,0.7391,null,null,null,null,null,null,null,null,null,null,null,null,null,1.0722,null,null,null,null,null,null,null,null,null,null,null,null,null,1.0776,null,null,null,null,null,null,null,null,null,null,null,null,null,0.9227],"w":[0.0,0.0,0.0,24.307,36.762,58.7,56.0,57.6,57.5,29.65,28.55,30.365,31.798,0.0,0.0,28.75,28.7,57.5,11.06,0.0,0.0,0.0,0.0,0.0,0.0,0.0,66.649,172.5,0.0,29.85,29.3,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,114.021,40.466,0.0,0.0,29.25,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,60.408,0.0,0.0,0.0,0.0,18.941,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,7.018,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,51.171,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,83.4,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,83.1,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,88.5,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,81.9,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,84.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,84.0]}};
function eqrMeas(i,role,spr,p3){
  const pick=k=>{const t=EQR_T[k]; if(!t||t.eqr[i]==null||!(t.w[i]>0)) return null; return [t.eqr[i],t.w[i]];};
  const ip=role==='ip';
  if(p3){ /* 3-/4-Bet-Pots: Messpunkte nach SPR (50-bb-4-Bet ~0,85, 100-bb-4-Bet ~1,7–2,2, 3-Bet ~4,5), dazwischen linear.
             p3='c': Caller im 4-Bet-Pot, p3='a': 4-Bettor; sonst gemischte Tabellen */
    const r=p3==='c'||p3==='a'?'p4'+p3:'p4',sd=ip?'_ip':'_oop';
    const A=[r+sd+'_lo',r+sd,'p3'+sd].map(k=>{const v=pick(k); return v&&[EQR_T[k].spr||4.5,v];}).filter(Boolean);
    if(!A.length) return null;
    const s0=A[0][0],v0=A[0][1][0];
    if(spr<=s0) return [v0>1?1+(v0-1)*spr/s0:1-(1-v0)*Math.min(1,spr/0.85),A[0][1][1]];   /* Mehrwert schrumpft mit dem SPR, der Abschlag erst unter 0,85 */
    for(let j=0;j+1<A.length;j++) if(spr<=A[j+1][0]){const [sa,va]=A[j],[sb,vb]=A[j+1],t=(spr-sa)/(sb-sa); return [va[0]+(vb[0]-va[0])*t,Math.min(va[1],vb[1])];}
    return A[A.length-1][1];}
  const hi=pick(ip?'srp_ip':'srp_oop'),lo=pick(ip?'srp40_ip':'srp40_oop');
  let a=null; const t=Math.max(0,Math.min(1,(spr-6.8)/(16-6.8)));
  if(hi&&lo) a=[lo[0]+(hi[0]-lo[0])*t,Math.min(hi[1],lo[1])]; else a=hi||lo;
  if(a&&role==='sb') a=[a[0]-0.04,a[1]];
  return a;}
function R(i,role,spr,p3){const h=Rheur(i,role,spr,p3),m=eqrMeas(i,role,spr,p3),dp=deepR(i,spr,p3); if(!m||!EQR_MIX) return h+dp;
  if((p3==='c'||p3==='a')&&spr<4.5) return (m[1]*cl(m[0],0.3,1.35)+3*h)/(m[1]+3)+dp;   /* 4-Bet-Pots (Caller/4-Bettor): Solver-Messung zählt voll wie in der App */
  const K=60,w=m[1]/(m[1]+K); return h+EQR_MIX*w*cl(m[0]-h,-EQR_DEV,EQR_DEV)+dp;}
/* Tiefe Stacks (über 100 bb): mehr Implied Odds für kleine Paare und Suited Connectors, Offsuit-Hände ohne Verbindung
   werden öfter dominiert (Reverse Implied Odds). Greift erst über dem SPR, den es bei 100 bb gibt
   (Single-Raised-Pot bis ~18, 3-Bet-Pot bis ~6), die Charts bis 100 bb bleiben unverändert. */
function deepR(i,spr,p3){const f=F[i],d=p3?cl((Math.min(spr,12)-6)/6):cl((Math.min(spr,40)-18)/22); if(d<=0) return 0;
  let x=0;
  if(f.pair){ if(f.hi<=6) x=0.06; else if(f.hi<=8) x=0.03; }
  else if(f.su){ if(f.hi<=11&&f.gap<=1) x=0.05; else if(f.hi<=11&&f.gap===2) x=0.025; else if(f.hi===12) x=0.015; }
  else x=f.hi>=10?-0.05:-0.03;
  return x*d;}
function Rheur(i,role,spr,p3=0){const f=F[i]; let r=role==='ip'?0.98:role==='sb'?0.74:0.80;
  /* 3-Bet-Pots und größer: schwache Kicker werden dominiert, Gapper ohne Kicker spielen schlecht */
  if(p3&&!f.pair){ if(f.lo<=7&&f.gap>=2) r-=0.08; else if(f.lo<=7) r-=0.03; if(f.off) r-=0.03;}   /* schwacher Kicker = 9 und kleiner */
  if(f.pair) r+=(role==='ip'?0.02:0.04)+(f.hi<=6?0.012*Math.min(spr,13)-0.06:0);   /* kleine Paare: Set-Implied-Odds bei tiefem SPR */
  else{ if(f.su) r+=0.07; if(f.off) r-=0.03;
    if(!f.pair){ r+=f.gap===0?0.04:f.gap===1?0.02:f.gap===2?0:-0.04;
      if(f.off&&f.gap>=2) r-=0.05; if(f.off&&f.hi<=9) r-=0.05; if(f.hi>=11) r+=0.02; if(f.su&&f.hi===12) r+=0.02;}}
  const k=p3?cl(0.55+0.45*Math.min(Math.max(spr,4.5),13)/13,0.55,1)*Math.min(1,spr/0.85):cl(0.75+0.25*Math.min(spr,13)/13,0.75,1); return 1-(1-r)*k;}   /* 4-Bet-Pots: Abschlag bleibt (gemessen), erst unter SPR 0,85 Richtung 1 */

/* Bluff-Reihenfolgen */
const BL3=['A5s','A4s','A3s','A2s','K9s','K8s','K7s','Q9s','J9s','98s','87s','76s','65s','54s','K6s','K5s','T8s','Q8s','J8s','97s','86s','A9s','A8s','A7s','A6s','K4s','Q7s','T7s','75s','64s','KTo','QJo','A5o','A9o','A8o','K3s','Q6s','K2s','J7s','53s','A4o','A7o','KJo','QTo','JTo'].map(s=>parseRange(s).findIndex(v=>v>0));
const BL4=['A5s','A4s','A3s','A2s','KJs','KTs','A9s','A8s','A7s','A6s','K9s','QJs','AJo','KQo','ATo',
  'K8s','K7s','K6s','K5s','QTs','JTs','T9s','98s','87s','76s','65s','Q9s','J9s','KJo','QJo'].map(s=>parseRange(s).findIndex(v=>v>0));   /* ab K8s: weitere Kandidaten, falls das Gleichgewicht mehr Bluffs verlangt (Version 109) */

/* Top-Auswahl nach Score mit weichem Rand: füllt bis 'target' Kombos (gewichtet mit avail) */
function topBy(score,avail,target,soft=0.25){const idx=[...Array(H).keys()].filter(i=>avail[i]>0).sort((a,b)=>score[b]-score[a]);
  const out=new Float32Array(H); let cum=0; const lo=target*(1-soft),hi=target*(1+soft);
  for(const i of idx){const c=NC(i)*avail[i]; const mid=cum+c/2; const f=mid<=lo?1:mid>=hi?0:(hi-mid)/(hi-lo); out[i]=f; cum+=c; if(cum>hi) break;}
  return out;}

function build(N,S,opt={}){
  const T=Object.assign({a3:0.2,a3sb:0.19,a3bb:0.18,aN:0.15,b3:[0.4,0.8],sq:0.022,sbm:0.05,v4:0.53,b4:[0.3,0.5],m3oop:0.05,m3ip:0.015,m4oop:0.04,m4ip:0.02,mdf:0.05,v4f:0.42,tau:0.1,it:200,evtol:0.3,evIt:8,evW:0.25,evCap:0.3,evMerge:2.2,blFloor:0.5,bmMax:3},opt);
  const posted=q=>q===N-2?0.5:q===N-1?1:0;
  const osz=p=>p===N-2?3:2.5,tsz=k=>k>=N-2?10:7.5;
  const rf=[]; for(let p=0;p<N-1;p++) rf.push(rfiAt(N-1-p,S));
  /* Plausibilität: spätere Position öffnet jede Hand mindestens so oft wie eine frühere (ohne SB), dominierte Hände nie öfter */
  for(let p=0;p<N-1;p++){if(p>0&&p<N-2) for(let i=0;i<H;i++) rf[p][i]=Math.max(rf[p][i],rf[p-1][i]); repair([rf[p]]);}
  const res={rfi:rf,pair:{}};
  for(let o=0;o<N-1;o++) for(let k=o+1;k<N;k++){
    const W=rf[o],os=osz(o),D=1.5-posted(o)-posted(k),kIP=k<=N-3||(o===N-2&&k===N-1);
    const tb=Math.min(S,tsz(k)); let fb=Math.min(S,tb>=10?23:18); const j4=fb>=0.45*S; if(j4) fb=S;
    const role=kIP?'ip':k===N-2?'sb':'oop',behind=N-1-k,Wp=pct(W)/100;
    /* --- Antwort auf das Open --- */
    const eqW=eqv(W);
    /* weiterspielender Teil der Open-Range gegen 3-Bet ≈ obere 50 % nach Equity */
    const Wc=topBy(eqW,W,combos(W)*0.5,0.2); for(let i=0;i<H;i++) Wc[i]*=W[i];
    const eqWc=eqv(Wc);
    const a3=(k===N-1?T.a3bb:k===N-2?T.a3sb:T.a3)+T.aN*Math.max(0,0.44-Wp);   /* gegen enge Opens relativ mehr Value */
    const one=new Float32Array(H).fill(1);
    const vS=eqWc.map((e,i)=>e+(F[i].su?0.015:F[i].off?-0.012:0)-(F[i].pair&&F[i].hi<=7?0.04:0));
    const val=topBy(vS,one,a3*Wp*1326,0.2);
    const spr1=(S-os)/(2*os+D),cost=os-posted(k),need=cost/(2*os+D)+(k===N-1?0:T.sq*behind)+(k===N-2?T.sbm:0);
    const callScore=eqW.map((e,i)=>e*R(i,role,spr1)-need);
    let call=callScore.map(x=>sm(x,0.03));
    /* Bluffs: Anteil je nach Breite der Open-Range */
    const beta=cl(T.b3[0]+(T.b3[1]-T.b3[0])*(Wp-0.1)/0.35,T.b3[0],T.b3[1]);
    let need3=beta*combos(val); const r3=Float32Array.from(val); const isBl=new Float32Array(H);
    for(const i of BL3){if(need3<=0) break; if(r3[i]>=0.95) continue;
      const free=1-r3[i]; let f=free;
      f=free*(call[i]>0.5?0.5:0.8);                  /* Bluffs gemischt, gute Calls nur zur Hälfte */
      const c=NC(i)*f; if(c>need3) f*=need3/c; r3[i]+=f; isBl[i]=f; need3-=NC(i)*f;}
    const c3=new Float32Array(H); for(let i=0;i<H;i++) c3[i]=cl(Math.min(call[i],1-r3[i]));
    /* --- Eröffner gegen 3-Bet (und alles danach) für gegebene 3-Bet-Range; excl4: ausgeschlossene 4-Bet-Bluffs --- */
    const down=(r3,isBl,excl4,bm=1,ord=BL4)=>{
    const R3=r3, eqR3=eqv(R3);
    const vpart=new Float32Array(H); for(let i=0;i<H;i++) vpart[i]=Math.max(0,R3[i]-isBl[i]);
    const eqV=eqv(vpart);
    const spr3=(S-tb)/(2*tb+D),need3c=(tb-os)/(2*tb+D);
    const oRole=kIP?'oop':'ip';
    const base3=eqR3.map((e,i)=>e*R(i,oRole,spr3,1)-need3c-(oRole==='oop'?T.m3oop:T.m3ip));
    let callO=base3.map(x=>sm(x,0.03));
    /* Minimum Defense: Eröffner foldet nicht so viel, dass jeder 3-Bet-Bluff automatisch Gewinn macht */
    const pot0=os+1.5-posted(o),rz=tb-posted(k),mdf=pot0/(pot0+rz)+T.mdf;
    const contOf=d=>{let c=0; for(let i=0;i<H;i++) if(W[i]) c+=W[i]*NC(i)*Math.max(sm(base3[i]+d,0.03),eqV[i]>0.55?1:0); return c/combos(W);};
    if(contOf(0)<mdf){let lo=0,hi=0.3; for(let q=0;q<30;q++){const m=(lo+hi)/2; if(contOf(m)<mdf) lo=m; else hi=m;} callO=base3.map(x=>sm(x+hi,0.03));}
    let valO=null; let v3r=new Float32Array(H),v3c=new Float32Array(H),v4r=new Float32Array(H),v4c=new Float32Array(H),v5c=new Float32Array(H);
    const potJ=2*S+D;
    if(j4){
      /* 4-Bet = All-in. Iteration: Eröffner wählt Fold/Call/Jam nach EV, 3-Bettor callt nach Pot Odds */
      let J=Float32Array.from(W.map((w,i)=>eqV[i]>0.5?1:0)),C=new Float32Array(H).fill(0.5);
      const aJ=new Float64Array(H),aC=new Float64Array(H),aK=new Float64Array(H); let wsum=0;
      for(let it=1;it<=T.it;it++){
        const fold=share(R3,C).map(x=>1-x);              /* Anteil der 3-Bet-Kombos, die gegen den Jam folden */
        const eqC=eqv(mul(R3,C));
        const st=new Float32Array(H),sc=new Float32Array(H);
        for(let i=0;i<H;i++){if(!W[i]) continue;
          const evJ=fold[i]*(tb+os+D)+(1-fold[i])*(eqC[i]*potJ-(S-os));
          const evC=(eqR3[i]*R(i,oRole,spr3,1)-(oRole==='oop'?T.m3oop:T.m3ip))*(2*tb+D)-(tb-os);
          const m=Math.max(0,evJ,evC),eF=Math.exp((0-m)/T.tau),eJ=Math.exp((evJ-m)/T.tau),eC=Math.exp((evC-m)/T.tau),z=eF+eJ+eC;
          st[i]=eJ/z; sc[i]=eC/z;}
        const w=it*it; wsum+=w; for(let i=0;i<H;i++){aJ[i]+=w*st[i]; aC[i]+=w*sc[i];}
        J=Float32Array.from(aJ,v=>v/wsum);
        const eqJ=eqv(mul(W,J)),needK=(S-tb)/potJ,ck=eqJ.map((e,i)=>Math.max(sm(e-needK,0.02),e>needK-0.035&&val[i]>0.3?1:0));   /* Value-3-Bets callen knappe Jams */
        for(let i=0;i<H;i++) aK[i]+=w*ck[i]; C=Float32Array.from(aK,v=>v/(wsum));}
      v3r=J; v3c=Float32Array.from(aC,v=>v/wsum); v4c=C; repair([v3r,v3c],W); repair([v4c],R3);
    } else {
      /* 4-Bet (nicht All-in): Value nach Equity gegen den Value-Teil der 3-Bet, Bluffs mit Blockern */
      const v4s=eqV.map((e,i)=>W[i]?e:0);
      /* Value-4-Bets: obere Hände nach Equity gegen den Value-Teil der 3-Bet, ca. 42 % von dessen Kombos */
      const vt=topBy(v4s,W,T.v4f*combos(vpart),0.25); valO=vt.map((v,i)=>v*sm(v4s[i]-0.42,0.06));
      for(let i=0;i<H;i++){v3r[i]=W[i]?valO[i]:0;}
      const beta4=cl(T.b4[0]+(T.b4[1]-T.b4[0])*(pct(R3)/100-0.04)/0.12,T.b4[0],T.b4[1]);
      let needB=bm*beta4*combos(mul(v3r,W));   /* bm: Anpassung, bis 4-Bet-Bluffs etwa EV 0 haben (Version 109) */
      for(const i of ord){if(needB<=0) break; if(!W[i]||v3r[i]>=0.95||excl4.has(i)) continue; const free=1-v3r[i]; let f=free*(callO[i]>0.6?0.6:1);
        const c=NC(i)*f*W[i]; if(c>needB) f*=needB/c; v3r[i]+=f; needB-=NC(i)*f*W[i];}
      for(let i=0;i<H;i++) v3c[i]=W[i]?Math.min(callO[i],1-v3r[i]):0;
      repair([v3r,v3c],W);
      /* 3-Bettor gegen 4-Bet: Fold/Call/5-Bet-Jam nach EV; Eröffner gegen Jam nach Pot Odds; iteriert */
      const F4=mul(W,v3r),eqF4=eqv(F4),spr4=(S-fb)/(2*fb+D);
      const kRole4=kIP?'ip':'oop';
      let C5=new Float32Array(H).fill(0.5);
      const aJ=new Float64Array(H),aC=new Float64Array(H),a5=new Float64Array(H); let wsum=0;
      for(let it=1;it<=T.it;it++){
        const fold=share(F4,C5).map(x=>1-x),eqC5=eqv(mul(F4,C5));
        const sj=new Float32Array(H),sc=new Float32Array(H);
        for(let i=0;i<H;i++){if(!R3[i]) continue;
          const evJ=fold[i]*(fb+tb+D)+(1-fold[i])*(eqC5[i]*potJ-(S-tb));
          const evC=(eqF4[i]*R(i,kRole4,spr4,'c')-(kRole4==='oop'?T.m4oop:T.m4ip))*(2*fb+D)-(fb-tb);
          const m=Math.max(0,evJ,evC),eF=Math.exp(-m/T.tau),eJ=Math.exp((evJ-m)/T.tau),eC=Math.exp((evC-m)/T.tau),z=eF+eJ+eC;
          sj[i]=eJ/z; sc[i]=eC/z;}
        const w=it*it; wsum+=w; for(let i=0;i<H;i++){aJ[i]+=w*sj[i]; aC[i]+=w*sc[i];}
        const Jr=mul(R3,Float32Array.from(aJ,v=>v/wsum)),eqJ=eqv(Jr),needO=(S-fb)/potJ,c5=eqJ.map((e,i)=>Math.max(sm(e-needO,0.02),S<=100?valO[i]:valO[i]>0.5?sm(e-needO+0.05,0.02):0));   /* tief: nur starke Value-4-Bets callen knappe All-ins */
        for(let i=0;i<H;i++) a5[i]+=w*c5[i]; C5=Float32Array.from(a5,v=>v/wsum);}
      v4r=Float32Array.from(aJ,v=>v/wsum); v4c=Float32Array.from(aC,v=>v/wsum); v5c=C5;
      for(let i=0;i<H;i++){if(!R3[i]){v4r[i]=0;v4c[i]=0;} if(!F4[i]) v5c[i]=0;}
      if(S>100) repair([v5c],F4);   /* tief liegen viele Hände knapp an der Grenze: Dominanz (KK ≥ JJ) erzwingen */
      repair([v4r,v4c],R3);
    }
    for(let i=0;i<H;i++) if(!W[i]){v3r[i]=0;v3c[i]=0;}
    if(j4) for(let i=0;i<H;i++) if(!R3[i]) v4c[i]=0;
    return {v3r,v3c,v4r,v4c,v5c,valO,R3,eqR3};};

    /* --- EV-Prüfung: Bluffs, die nach EV schlechter sind als Call oder Fold, fliegen raus (Charts selbstkonsistent) --- */
    const spr3=(S-tb)/(2*tb+D),spr4=(S-fb)/(2*fb+D),r3role=kIP?'ip':'oop',ro=kIP?'oop':'ip',m4k=r3role==='oop'?T.m4oop:T.m4ip;
    const needM=(k===N-1?0:T.sq*behind)+(k===N-2?T.sbm:0);
    const ev4=d=>{/* Eröffner: EV 4-Bet minus bestes aus Call/Fold */
      const {R3,eqR3}=d,sJ=share(R3,d.v4r),sC=share(R3,d.v4c),eC=eqv(mul(R3,d.v4c)),eJ=eqv(mul(R3,d.v4r)),m3=ro==='oop'?T.m3oop:T.m3ip;
      return Float32Array.from({length:H},(_,i)=>{const r=(1-sJ[i]-sC[i])*(tb+D)+sC[i]*(eC[i]*R(i,ro,spr4,'a')*(2*fb+D)-fb)+sJ[i]*Math.max(-fb,eJ[i]*potJ0-S);
        const c=(eqR3[i]*R(i,ro,spr3,1)-m3)*(2*tb+D)-tb; return r-Math.max(-os,c);});};
    const ev3k=d=>{/* 3-Bettor: EV 3-Bet minus bestes aus Call/Fold */
      const s4=share(W,d.v3r),sC=share(W,d.v3c),eC=eqv(mul(W,d.v3c)),F4=mul(W,d.v3r),eF=eqv(F4);
      const s5=j4?null:share(F4,d.v5c),e5=j4?null:eqv(mul(F4,d.v5c));
      return Float32Array.from({length:H},(_,i)=>{
        const cont=j4?Math.max(-tb,eF[i]*potJ0-S):Math.max(-tb,(eF[i]*R(i,r3role,spr4,'c')-m4k)*(2*fb+D)-fb,(1-s5[i])*(fb+D)+s5[i]*(e5[i]*potJ0-S));
        const r=(1-s4[i]-sC[i])*(os+D)+sC[i]*(eC[i]*R(i,r3role,spr3,1)*(2*tb+D)-tb)+s4[i]*cont;
        const c=(eqW[i]*R(i,role,spr1)-needM)*(2*os+D)-os; return r-Math.max(-posted(k),c);});};
    const potJ0=2*S+D,TOL=T.evtol;
    /* 4-Bet-Bluffs ins Gleichgewicht: bringen sie im Schnitt mehr als TOL (der 3-Bettor foldet zu oft), kommen Bluffs dazu,
       verlieren sie mehr als TOL, fallen welche weg; der 3-Bettor antwortet jedes Mal neu (Version 109) */
    let BM=1;
    const solveDown=(r3,isBl)=>{let excl=new Set(),d=down(r3,isBl,excl,BM),ord=BL4;
      if(!j4){
        {const g0=ev4(d); ord=BL4.slice().sort((a,b)=>g0[b]-g0[a]); d=down(r3,isBl,excl,BM,ord);}   /* Bluffs mit dem besten EV zuerst */
        for(let q=0;q<6;q++){const g=ev4(d); let sw=0,sn=0;
          for(const i of BL4) if(W[i]&&d.v3r[i]>0.01&&!(d.valO&&d.valO[i]>0.5)){const c=W[i]*NC(i)*d.v3r[i]; sw+=c*g[i]; sn+=c;}
          const avg=sn>0?sw/sn:0;
          if(avg>TOL&&BM<T.bmMax) BM=Math.min(T.bmMax,BM*1.3); else if(avg<-TOL&&BM>0.5) BM=Math.max(0.5,BM/1.3); else break;
          d=down(r3,isBl,excl,BM,ord);}
        const g=ev4(d); let ch=false; for(const i of BL4) if(W[i]&&d.v3r[i]>0.01&&!(d.valO&&d.valO[i]>0.5)&&g[i]<-TOL){excl.add(i); ch=true;}
        if(ch) d=down(r3,isBl,excl,BM,ord);}
      return d;};
    /* Begrenzte EV-Anpassung (gedämpft): Value- und Call-Hände dürfen Richtung 3-Bet wandern, wenn der 3-Bet nach EV besser ist
       als Call/Fold; Bluffs werden nur weniger; die 3-Bet-Range wächst höchstens um T.evCap gegenüber den Regel-Ranges. */
    const bl0=Float32Array.from(isBl),cap=combos(r3)*(1+T.evCap);
    const strong=topBy(vS,one,T.evMerge*a3*Wp*1326,0.15),elig=Float32Array.from({length:H},(_,i)=>val[i]>0.05||(call[i]>0.5&&strong[i]>0.5)?1:0);   /* nur starke Calls dürfen zum 3-Bet werden */
    let dd=solveDown(r3,isBl);
    for(let it=0;it<T.evIt;it++){const g=ev3k(dd),al=0.5/(1+0.4*it),nr=Float32Array.from(r3);
      for(let i=0;i<H;i++){
        if(bl0[i]>0&&!elig[i]){nr[i]=Math.min(r3[i],(1-al)*r3[i]+al*(r3[i]-bl0[i]+bl0[i]*Math.max(T.blFloor,cl((g[i]+2*TOL)/TOL))));}
        else if(elig[i]){const tgt=sm(g[i],T.evW); nr[i]=(1-al)*r3[i]+al*tgt;}}
      /* Deckel: Zuwachs nach EV-Vorteil verteilen */
      let tot=combos(nr);
      if(tot>cap){const up=[...Array(H).keys()].filter(i=>nr[i]>r3[i]).sort((x,y)=>g[x]-g[y]);
        for(const i of up){if(tot<=cap) break; const ex=(nr[i]-r3[i])*NC(i),cut=Math.min(ex,tot-cap); nr[i]-=cut/NC(i); tot-=cut;}}
      let ch=0; for(let i=0;i<H;i++){ch+=Math.abs(nr[i]-r3[i])*NC(i); r3[i]=nr[i];}
      for(let i=0;i<H;i++){isBl[i]=Math.max(0,Math.min(bl0[i],r3[i]-Math.min(r3[i],val[i]))); c3[i]=cl(Math.min(call[i],1-r3[i]));}
      dd=solveDown(r3,isBl); if(ch<2) break;}
    for(let i=0;i<H;i++){if(r3[i]<0.08) r3[i]=0; if(r3[i]>0.92) r3[i]=1; isBl[i]=Math.max(0,Math.min(bl0[i],r3[i]-Math.min(r3[i],val[i]))); c3[i]=cl(Math.min(call[i],1-r3[i]));}
    repair([r3,c3]); for(let i=0;i<H;i++) isBl[i]=Math.max(0,Math.min(bl0[i],r3[i]-Math.min(r3[i],val[i])));
    dd=solveDown(r3,isBl);
    const {v3r,v3c,v4r,v4c,v5c}=dd;
    res.pair[o+'-'+k]={jam4:j4,open:{r:r3,c:c3},v3:{r:v3r,c:v3c},v4:j4?{r:new Float32Array(H),c:v4c}:{r:v4r,c:v4c},v5:{c:v5c},val,isBl};
  }
  return res;}
module.exports={build,pct,nm,NC,H,parseRange,eqv,F,R};
if(require.main===module){
  const N=+process.argv[2]||9,S=+process.argv[3]||100,r=build(N,S);
  const show=(a,lim=80)=>[...a].map((v,i)=>[v,i]).filter(x=>x[0]>0.05).sort((x,y)=>y[0]-x[0]).slice(0,lim).map(([v,i])=>nm(i)+(v<0.95?':'+v.toFixed(2):'')).join(' ');
  const P=['UTG','UTG1','UTG2','LJ','HJ','CO','BTN','SB','BB'].slice(9-N);
  console.log('RFI',r.rfi.map((x,p)=>P[p]+' '+pct(x).toFixed(1)).join(' | '));
  const sh=(o,k)=>{const p=r.pair[o+'-'+k],W=r.rfi[o];
    console.log(`\n${P[k]} vs ${P[o]}: 3b ${pct(p.open.r).toFixed(1)} call ${pct(p.open.c).toFixed(1)}\n  3B: ${show(p.open.r)}\n  C: ${show(p.open.c)}`);
    const cont=pct(mul(W,p.v3.r))+pct(mul(W,p.v3.c));
    console.log(`  ${P[o]} vs 3bet${p.jam4?' (4b=Jam)':''}: 4b ${(pct(mul(W,p.v3.r))/pct(W)*100).toFixed(0)}% call ${(pct(mul(W,p.v3.c))/pct(W)*100).toFixed(0)}% fold ${(100-cont/pct(W)*100).toFixed(0)}%\n    4B: ${show(p.v3.r)}\n    C: ${show(p.v3.c,40)}`);
    if(p.jam4) console.log(`  ${P[k]} callt Jam: ${show(p.v4.c,30)}`);
    else console.log(`  ${P[k]} vs 4bet: jam ${show(p.v4.r,20)}\n    call ${show(p.v4.c,30)}\n  ${P[o]} callt 5bet: ${show(p.v5.c,20)}`);};
  const args=process.argv.slice(4); if(args.length) for(const a of args){const [o,k]=a.split('-').map(Number); sh(o,k);}
  else{sh(0,N-3); sh(N-3,N-1); sh(N-4,N-3); sh(N-2,N-1); sh(0,N-1); sh(N-3,N-2);}
}
