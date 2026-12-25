// Postflop-Solver mit ICM: Spielzeug-River (Nuts/Luft gegen Bluffcatcher) mit bekannter Lösung, dazu lineare Tabelle = Chips, Karte = Prozessor
// Starten: python3 tests/run.py solver
// Eingabe tests/daten/icm_river.txt (Tabellen: Name, Pot, Stack, Stützstellen, Werte OOP, Werte IP; mit eigener ICM-Rechnung erzeugt)
#include "gpu.hpp"
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <fstream>
#include <sstream>
using namespace pt;
static std::vector<Combo> rg(const char*s,float w=1){std::vector<Combo> o; std::string t(s); for(size_t i=0;i+3<t.size();i+=5) o.push_back({parseCard(t.substr(i,2)),parseCard(t.substr(i+2,2)),w}); return o;}
int main(int c,char**v){
  std::ifstream f(v[1]); std::string line;
  while(std::getline(f,line)){ std::istringstream is(line); std::string nm; double pot,st; int m; is>>nm>>pot>>st>>m; std::vector<float> U[2]; for(auto&u:U){u.resize(m+1); for(auto&x:u) is>>x;}
    Spot s; for(auto b:{"2c","7d","9h","Js","3s"}) s.board.push_back(parseCard(b)); s.pot=pot; s.stack[0]=s.stack[1]=st;
    // IP (1) hat Nuts (TT: Straight 7-J mit T8) oder Luft, OOP (0) hat Bluffcatcher; OOP hat gecheckt
    s.toAct=1; s.checked=true; s.rootActs={{1,0},{3,st}}; s.range[1]=rg("Th8h Tc8c Td8d Ts8s 5h4h 5c4c 5d4d 5s4s 6h4h 6c4c 6d4d 6s4s"); s.range[0]=rg("AhAd AcAs AhAc AdAs"); s.cfg.maxRaises=0;
    if(nm!="chips") for(int p=0;p<2;p++) s.util[p]=U[p];
    Solver x(s); x.iterate(3000); auto r=x.rootStrategy(); double nut=0,bl=0; for(int i=0;i<4;i++) nut+=r[1][i]; for(int i=4;i<12;i++) bl+=r[1][i];
    // Call-Häufigkeit des Bluffcatchers im Knoten nach All-in
    const int ni=x.child(0,1); auto w=x.strategyAt(ni); auto& acts=x.node(ni).acts; double call=0; for(size_t a=0;a<acts.size();a++) if(acts[a].kind==2) for(float y:w[a]) call+=y/4;
    auto g=[&](int p,double n){return x.val(p,n);}; double need=(0-g(0,-st))/(g(0,pot+st)-g(0,-st)), cf=g(1,pot)/(g(1,pot)-g(1,-st));
    printf("%-22s Bluffanteil %.4f (soll %.4f)  Call %.4f (soll %.4f)  Nuts-Bet %.3f  Abstand %.4f %%\n",nm.c_str(),bl/(bl+nut),need,call,cf,nut/4,x.exploitability()); }
  return 0; }
