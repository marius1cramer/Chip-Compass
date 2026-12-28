#include "rechner.hpp"
using namespace pre;
int main(int c,char**v){ int n=atoi(v[1]); for(int i=2;i+1<c;i+=2){int st=atoi(v[i]),mf=atoi(v[i+1]); Baum b; b.r.n=n;b.r.stack=st;b.r.open=st<40?2:2.5f;b.r.maxFlop=mf; b.bauen(); printf("%d Sp %d bb maxFlop %d: Knoten %.1f Mio pre %zu Flops %zu geteilt %zu Tabelle %.2f GB Knoten %.2f GB\n",n,st,mf,b.k.size()/1e6,b.pre.size(),b.flops,b.geteilt.size(),b.groesse*4/1e9,(b.k.size()*sizeof(Knoten)+b.e.size()*sizeof(Ende))/1e9); fflush(stdout);} }
