#include "solver3.hpp"
#include "json.hpp"
#include <cstdio>
#include <fstream>
#include <chrono>
using namespace pt; using json=nlohmann::json;
int main(int argc,char**argv){
  json q; std::ifstream(argv[1])>>q; int its=argc>2?atoi(argv[2]):3;
  Spot3 sp; for(auto&c:q["board"]) sp.board.push_back(c); sp.pot=q["pot"]; sp.stack=q["stack"];
  for(int p=0;p<3;p++) for(auto&h:q["H"][p]) sp.range[p].push_back({h[0].get<int>(),h[1].get<int>(),h[2].get<float>()});
  sp.bet[0]={0.33}; sp.raise[0]={1.0}; sp.allin[0]=false; sp.bet[1]={0.66}; sp.raise[1]={}; sp.allin[1]=false; sp.bet[2]={0.75}; sp.raise[2]={}; sp.allin[2]=true;
  int v=argc>3?atoi(argv[3]):0; if(v&1){sp.allin[2]=false;} if(v&2){sp.raise[0]={};} if(v&4){sp.bundleRiver=true;}
  auto t0=std::chrono::steady_clock::now(); auto ms=[&]{return std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now()-t0).count();};
  Solver3 sv(sp); printf("nodes %zu mem %.0f MB build %.0f ms\n",sv.nodeCount(),sv.memoryBytes()/1e6,ms()); fflush(stdout);
  for(int k=0;k<its;k++){double a=ms(); sv.iterate(1); printf("it %d %.0f ms\n",k+1,ms()-a); fflush(stdout);}
}
