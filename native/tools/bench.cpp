// Testprogramm: löst Spots und zeigt Konvergenz, Laufzeit, Speicher
#include "../core/solver.hpp"
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <sstream>
using namespace pt;
static std::vector<int> board(const char* s){std::vector<int> b; for(int i=0;s[i]&&s[i+1];i+=2){b.push_back(parseCard(std::string(s+i,2)));} return b;}
static std::vector<Combo> fullRange(double frac,unsigned seed){std::vector<Combo> r; srand(seed); for(int a=0;a<52;a++) for(int b=a+1;b<52;b++) if(rand()/(double)RAND_MAX<frac) r.push_back({b,a,1.f}); return r;}
int main(int argc,char**argv){
  const char* bs=argc>1?argv[1]:"Ks7d2cQh5s"; double frac=argc>2?atof(argv[2]):0.5; int it=argc>3?atoi(argv[3]):200; int th=argc>4?atoi(argv[4]):0;
  Spot s; s.board=board(bs); s.pot=10; s.stack[0]=s.stack[1]=40; s.toAct=0;
  if(getenv("CFG")){int m=atoi(getenv("CFG"));
    if(m==1){s.cfg.bet[0]={0.33,0.75}; s.cfg.bet[1]={0.75}; s.cfg.bet[2]={0.75}; s.cfg.raise[0]={0.75}; s.cfg.raise[1]={0.75}; s.cfg.raise[2]={0.75};}
    if(m==2){s.cfg.bet[0]={0.33,0.75}; s.cfg.bet[1]={0.75}; s.cfg.bet[2]={0.75}; s.cfg.raise[0]={}; s.cfg.raise[1]={}; s.cfg.raise[2]={};}
    if(m==3){s.cfg.bet[0]={0.33}; s.cfg.bet[1]={0.75}; s.cfg.bet[2]={0.75}; s.cfg.raise[0]={}; s.cfg.raise[1]={}; s.cfg.raise[2]={}; s.cfg.maxRaises=1;}}
  if(getenv("BUNDLE")&&atoi(getenv("BUNDLE"))) s.bundleTurn=true;
  s.range[0]=fullRange(frac,1); s.range[1]=fullRange(frac,2);
  auto t0=std::chrono::steady_clock::now();
  Solver sv(s); sv.threads=th; if(getenv("SK")){int k=atoi(getenv("SK")); sv.sampleK[1]=k; sv.sampleK[2]=k;}
  auto t1=std::chrono::steady_clock::now();
  printf("Board %s Knoten %zu Speicher %.1f MB Hände %zu/%zu Aufbau %.2fs\n",bs,sv.nodeCount(),sv.memoryBytes()/1e6,sv.hands(0).size(),sv.hands(1).size(),std::chrono::duration<double>(t1-t0).count());
  for(int k=0;k<it;){int step=getenv("STEP")?atoi(getenv("STEP")):(k<20?5:k<100?20:50); sv.iterate(step); k+=step; auto t2=std::chrono::steady_clock::now();
    printf("it %4d  expl %.3f %% Pot  %.2fs\n",k,sv.exploitability(),std::chrono::duration<double>(t2-t1).count()); fflush(stdout);}
  auto st=sv.rootStrategy(); std::vector<std::vector<float>> ev; std::vector<float> eq; sv.rootEV(ev,eq);
  if(getenv("DUMP")){FILE*f=fopen(getenv("DUMP"),"w"); for(size_t i=0;i<sv.hands(0).size();i++){fprintf(f,"%d %d",sv.hands(0)[i].c1,sv.hands(0)[i].c2); for(size_t a=0;a<st.size();a++) fprintf(f," %.4f %.3f",st[a][i],ev[a][i]); fprintf(f,"\n");} fclose(f);}
  for(size_t a=0;a<st.size();a++){double f=0,w=0; for(size_t i=0;i<sv.hands(0).size();i++){f+=st[a][i]*sv.hands(0)[i].w; w+=sv.hands(0)[i].w;} auto A=sv.rootActs()[a]; printf("Aktion %d %.1f: %.1f %%  EV(Hand0) %.2f\n",A.kind,A.amt,100*f/w,ev[a][0]);}
}
