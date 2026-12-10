// Kalibrierung: misst die Equity-Realisierung je Preflop-Handklasse aus vollständigen Flop-Lösungen.
// Eingabe (JSON): {pot, stack, flops:[[c,c,c,w],...], range:[[169 Gewichte OOP],[169 IP]], iters, target}
// Ausgabe (JSON): je Spieler und Handklasse Summe EV, Summe Equity×Pot, Summe Gewicht
#include "../core/solver.hpp"
#include "../app/json.hpp"
#include <chrono>
#include <cstdio>
#include <fstream>
#include <iostream>
using namespace pt;
using json = nlohmann::json;
static int cls(int a, int b) {  // 0..168 wie in der Oberfläche: i = x*13+y, x/y = 12-Rang
  int ra = a >> 2, rb = b >> 2; bool s = (a & 3) == (b & 3);
  int x = 12 - std::max(ra, rb), y = 12 - std::min(ra, rb);
  return x == y ? x * 13 + x : s ? x * 13 + y : y * 13 + x;
}
int main(int argc, char** argv) {
  std::ifstream f(argv[1]); json in; f >> in;
  double pot = in["pot"], stack = in["stack"];
  int iters = in.value("iters", 60); double target = in.value("target", 1.0);
  json out; for (int p = 0; p < 2; p++) { out["ev"][p] = std::vector<double>(169, 0); out["eqp"][p] = std::vector<double>(169, 0); out["w"][p] = std::vector<double>(169, 0); out["eq"][p] = std::vector<double>(169, 0); }
  int fi = 0;
  for (auto& fl : in["flops"]) {
    auto t0 = std::chrono::steady_clock::now();
    Spot sp; sp.board = {fl[0].get<int>(), fl[1].get<int>(), fl[2].get<int>()}; double fw = fl[3].get<double>();
    sp.pot = pot; sp.stack[0] = sp.stack[1] = stack; sp.toAct = 0; sp.bundleTurn = in.value("bundle", true);
    sp.cfg.bet[0] = {0.33, 0.75}; sp.cfg.raise[0] = {}; sp.cfg.bet[1] = {0.75}; sp.cfg.raise[1] = {}; sp.cfg.bet[2] = {0.75}; sp.cfg.raise[2] = {}; sp.cfg.maxRaises = 1;
    for (int p = 0; p < 2; p++)
      for (int a = 0; a < 52; a++) for (int b = a + 1; b < 52; b++) {
        float w = in["range"][p][cls(a, b)].get<float>();
        if (w > 0.005f) sp.range[p].push_back({b, a, w});
      }
    Solver sv(sp);
    double ex = 100; int it = 0;
    while (it < iters) { sv.iterate(10); it += 10; if (it >= 30) { ex = sv.exploitability(); if (ex <= target) break; } }
    for (int p = 0; p < 2; p++) {
      auto ev = sv.handEV(p); auto eq = sv.rawEquity(p); const auto& H = sv.hands(p);
      for (size_t i = 0; i < H.size(); i++) {
        int c = cls(H[i].c1, H[i].c2); double w = H[i].w * fw;
        out["ev"][p][c] = out["ev"][p][c].get<double>() + w * ev[i];
        out["eqp"][p][c] = out["eqp"][p][c].get<double>() + w * eq[i] * pot;
        out["eq"][p][c] = out["eq"][p][c].get<double>() + w * eq[i];
        out["w"][p][c] = out["w"][p][c].get<double>() + w;
      }
    }
    double sec = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
    fprintf(stderr, "Flop %d/%zu %s%s%s: %d It., Expl %.2f %%, %.0f s\n", ++fi, in["flops"].size(), cardStr(sp.board[0]).c_str(), cardStr(sp.board[1]).c_str(), cardStr(sp.board[2]).c_str(), it, ex, sec);
  }
  std::cout << out.dump() << std::endl;
}
