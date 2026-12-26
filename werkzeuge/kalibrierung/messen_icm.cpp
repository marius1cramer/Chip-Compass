// Kalibrierung für ICM: Potanteil je Preflop-Handklasse aus vollständigen Flop-Lösungen, einzeln je Flop (für die Auswertung in anteil_icm.py).
// Aufruf: messen_icm <szenario.json> <teil> <teile>   Szenario: {pot, stack, flops:[[c,c,c,w],…], range:[[169 OOP],[169 IP]], iters, target, util?:[[…],[…]]}
// Ausgabe: je Flop eine Zeile JSON {i, f, w, expl, h:[[Klasse, Gewicht, EV, Equity],…] je Spieler}; EV in Chips (mit util: in Werten der Tabelle)
#include "solver.hpp"
#include "json.hpp"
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
  const int part = argc > 2 ? atoi(argv[2]) : 0, parts = argc > 3 ? atoi(argv[3]) : 1;
  const int iters = in.value("iters", 80); const double target = in.value("target", 1.0);
  for (size_t fi = part; fi < in["flops"].size(); fi += parts) {
    auto& fl = in["flops"][fi];
    auto t0 = std::chrono::steady_clock::now();
    Spot sp; sp.board = {fl[0].get<int>(), fl[1].get<int>(), fl[2].get<int>()};
    sp.pot = in["pot"]; sp.stack[0] = sp.stack[1] = in["stack"].get<double>(); sp.toAct = 0; sp.bundleTurn = true;
    if (in.contains("util")) {
      for (int p = 0; p < 2; p++) sp.util[p] = in["util"][p].get<std::vector<float>>();
      sp.stack[0] = in["stacks"][0]; sp.stack[1] = in["stacks"][1];
    }
    sp.cfg.bet[0] = {0.33, 0.75}; sp.cfg.raise[0] = {}; sp.cfg.bet[1] = {0.75}; sp.cfg.raise[1] = {}; sp.cfg.bet[2] = {0.75}; sp.cfg.raise[2] = {}; sp.cfg.maxRaises = 1;
    sp.bundleRiver = in.value("bundleRiver", false); sp.thinRiver = in.value("thinRiver", false);
    if (!in.value("jam", false)) {   // ohne zusätzliche All-in-Overbets, Raise = All-in: gut ein Drittel weniger Baum
      sp.cfg.addAllin = false;
      for (auto& r : sp.cfg.raise) r = {1000};
    }
    for (int p = 0; p < 2; p++)
      for (int a = 0; a < 52; a++) for (int b = a + 1; b < 52; b++) {
        float w = in["range"][p][cls(a, b)].get<float>();
        if (w > 0) sp.range[p].push_back({b, a, w});
      }
    Solver sv(sp); sv.threads = 1;
    double ex = 100; int it = 0;
    const double tb = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
    while (it < iters) { sv.iterate(10); it += 10; if (it >= in.value("min", 30)) { ex = sv.exploitability(); if (ex <= target) break; } }
    json o; o["i"] = fi; o["f"] = {fl[0], fl[1], fl[2]}; o["w"] = fl[3]; o["expl"] = ex;
    for (int p = 0; p < 2; p++) {
      auto ev = sv.handEV(p); auto eq = sv.rawEquity(p); const auto& H = sv.hands(p);
      std::vector<double> W(169), V(169), Q(169);
      for (size_t i = 0; i < H.size(); i++) { int c = cls(H[i].c1, H[i].c2); W[c] += 1; V[c] += ev[i]; Q[c] += eq[i]; }
      json l = json::array();
      for (int c = 0; c < 169; c++) if (W[c] > 0) l.push_back({c, W[c], std::round(V[c] / W[c] * 1e4) / 1e4, std::round(Q[c] / W[c] * 1e4) / 1e4});
      o["h"].push_back(l);
    }
    double sec = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
    o["it"] = it; o["build"] = tb; o["sec"] = sec;
    std::cout << o.dump() << std::endl;
  }
}
