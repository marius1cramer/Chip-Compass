// Grafikkarte gegen Prozessor (ohne Karte: CC_GPU_SOFT=1 mit Mesa llvmpipe). Starten: python3 tests/run.py solver
#include "gpu.hpp"
#include <cmath>
#include <cstdio>
#include <cstdlib>
using namespace pt;
static int bad = 0;
static void ok(bool c, const char* w) { printf("  %s %s\n", c ? "ok    " : "FEHLER", w); if (!c) bad++; }
static Spot spot(const char* b, double frac, bool bundle, bool raises) {
  Spot s; for (int i = 0; b[i]; i += 2) s.board.push_back(parseCard(std::string(b + i, 2)));
  s.pot = 10; s.stack[0] = s.stack[1] = 60; s.bundleTurn = s.bundleRiver = bundle; s.cfg.maxRaises = 1;
  if (!raises) for (auto& r : s.cfg.raise) r.clear();
  s.cfg.bet[1] = s.cfg.bet[2] = {0.75};
  for (int p = 0; p < 2; p++) { srand(7 + p); for (int a = 0; a < 52; a++) for (int c = a + 1; c < 52; c++) if (rand() / double(RAND_MAX) < frac) s.range[p].push_back({c, a, float(0.2 + 0.8 * rand() / RAND_MAX)}); }
  return s;
}
static double diff(const Solver& a, const Solver& b) { auto x = a.rootStrategy(), y = b.rootStrategy(); double m = 0; for (size_t k = 0; k < x.size(); k++) for (size_t i = 0; i < x[k].size(); i++) m = std::max(m, double(std::fabs(x[k][i] - y[k][i]))); return m; }
int main() {
  setvbuf(stdout, nullptr, _IOLBF, 0);
  std::string n = gpuOpen(); printf("Karte: %s\n", n.c_str()); if (n.empty()) return 1;
  struct { const char* b; double f; bool bu, ra; bool icm = false; } T[] = {{"Ks7d2cQh", 0.2, false, true, true}, {"8s8d3c", 0.05, true, false, true}, {"Ks7d2cQh5s", 0.4, false, true, true}, {"Ks7d2cQh", 0.3, false, true}, {"5s3sJh9c", 0.3, true, true}, {"8s8d3c", 0.08, true, false}, {"Ks7d2cQh5s", 0.5, false, true}, {"AhKhQh", 0.02, true, false}};
  for (auto& t : T) {
    Spot sp = spot(t.b, t.f, t.bu, t.ra);
    if (t.icm) for (int p = 0; p < 2; p++) for (int i = 0; i <= 128; i++) sp.util[p].push_back(float((p ? 90 : 60) * std::pow(i / 128.0, p ? 0.6 : 0.75)));   /* Turnier: gekrümmter Wert des Endstacks */ Solver c(sp), g(sp), r(sp);
    printf("%s, %zu Knoten, gebündelt %d%s\n", t.b, g.nodeCount(), t.bu, t.icm ? ", ICM" : "");
    { auto run = gpuStart(g); c.iterate(4); run->iterate(4); run->download(); double a = c.exploitability(), b = g.exploitability(); printf("  4 Durchgänge: %.4f / %.4f\n", a, b);
      ok(std::fabs(a - b) < 2e-3 * a, "gleicher Abstand wie der Prozessor"); ok(diff(c, g) < 0.02, "gleiche Strategie je Hand");
      const int m = sp.board.size() == 3 ? 8 : 26; run->iterate(m); double x = run->exploitability(); run->download(); double y = g.exploitability(); printf("  %d: Karte misst %.4f, Prozessor %.4f\n", m + 4, x, y); ok(std::fabs(x - y) < 1e-3 + 2e-3 * y, "Abstand auf der Karte richtig gemessen"); }
    { auto run = gpuStart(r); run->iterate(2); run->download(); }
    { auto run = gpuStart(r); run->iterate(2); run->download(); }   // Pause und Fortsetzen
    ok(diff(c, r) < 0.02 && r.iterations() == 4, "nach Pause fortgesetzt wie ohne Pause");
    r.stop = true; { auto run = gpuStart(r); run->iterate(50); } ok(r.iterations() == 4, "Stopp wird beachtet");
  }
  printf(bad ? "%d Fehler\n" : "alles ok\n", bad); return bad != 0;
}
