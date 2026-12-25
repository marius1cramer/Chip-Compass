#include "solver3.hpp"
#include <cstdio>
#include <random>
using namespace pt;
int main(){
  Spot3 s; for(auto c:{"Ks","7d","2c","9h","4s"}) s.board.push_back(parseCard(c));
  s.pot=10; s.stack=90; s.allin[2]=false; s.bundleTurn=false; s.bundleRiver=false;
  std::mt19937 rng(3); uint64_t bm=0; for(int c:s.board) bm|=1ull<<c;
  // Spieler 0: nur Sets Könige (Nuts-nah) und Luft 72? -> nur KK
  for(int a=0;a<52;a++)for(int b=a+1;b<52;b++){ if((bm>>a&1)||(bm>>b&1)) continue;
    if(a/4==11&&b/4==11) s.range[0].push_back({a,b,1});
    if(a/4==0&&b/4==1) s.range[0].push_back({a,b,1});   // 23: Luft
    if(std::uniform_real_distribution<>(0,1)(rng)<0.3){ s.range[1].push_back({a,b,1}); s.range[2].push_back({a,b,1}); } }
  Solver3 sv(s); sv.iterate(300); printf("expl %.3f%%\n",sv.exploitability());
  auto show=[&](int a,int b){auto i=sv.query({},a,b,true); printf("%s%s: ",cardStr(a).c_str(),cardStr(b).c_str()); for(size_t k=0;k<i.acts.size();k++) printf("a%d %.0f%% ev %.2f  ",i.acts[k].kind,i.strat[k]*100,i.ev[k]); printf("\n");};
  show(parseCard("Kh"),parseCard("Kd")); show(parseCard("2s"),parseCard("3h"));
}
