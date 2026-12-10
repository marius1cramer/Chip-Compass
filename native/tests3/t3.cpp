#include "solver3.hpp"
#include <cstdio>
#include <chrono>
#include <random>
#include <cstdlib>
using namespace pt;
int main(int argc,char**argv){
  int nb=argc>1?atoi(argv[1]):3; double frac=argc>2?atof(argv[2]):0.3; int its=argc>3?atoi(argv[3]):20; int bundle=argc>4?atoi(argv[4]):1;
  Spot3 s; int bd[5]={parseCard("Ks"),parseCard("7d"),parseCard("2c"),parseCard("9h"),parseCard("4s")};
  for(int i=0;i<nb;i++) s.board.push_back(bd[i]);
  s.pot=8.5; int v=argc>5?atoi(argv[5]):0; if(v>=1){s.raise[1]={};} if(v>=2){s.maxRaises[2]=1; s.raise[2]={}; s.allin[2]=true;} if(v>=3){s.raise[0]={}; s.allin[0]=true;} if(v>=4){s.allin[2]=false; s.raise[2]={1.0};} s.stack=97.5; s.bundleTurn=bundle;
  std::mt19937 rng(1);
  for(int p=0;p<3;p++) for(int a=0;a<52;a++) for(int b=a+1;b<52;b++){ if(std::uniform_real_distribution<>(0,1)(rng)<frac) s.range[p].push_back({a,b,float(std::uniform_real_distribution<>(0.2,1)(rng))}); }
  auto t0=std::chrono::steady_clock::now();
  Solver3 sv(s); sv.sampleRiver=argc>6?atoi(argv[6]):0;
  auto ms=[&]{return std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now()-t0).count();};
  printf("nodes %zu mem %.1f MB build %.0f ms\n",sv.nodeCount(),sv.memoryBytes()/1e6,ms());
  for(int k=0;k<its;k++){ double a=ms(); sv.iterate(1); double b=ms(); if(k==its-1||k==its/2||k==its/4) printf("it %d %.0f ms  expl %.3f%%  total %.0f ms\n",k+1,b-a,sv.exploitability(),b); }
}
