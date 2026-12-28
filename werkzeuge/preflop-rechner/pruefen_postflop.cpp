// Prüfung: Wie gut trifft die vereinfachte Rechnung ab dem Flop die Werte des genauen Postflop-Solvers?
// Dieselben Ranges, Flops und Einsätze wie die Messungen in werkzeuge/kalibrierung/daten (out_*.json).
// Aufruf: pruefen_postflop <gruppen.bin> <Szenario ohne .json> <Sekunden> [Kerne]
#include "rechner.hpp"
#include <fstream>
#include <mutex>
#include "../../native/app/json.hpp"
using namespace pre;
using json = nlohmann::json;
int main(int c, char** v) {
  if (c < 4) return 2;
  Gruppen g;
  if (!g.datei(v[1], false)) { puts("Gruppen fehlen"); return 1; }
  std::string p = v[2];
  size_t sl = p.rfind('/');
  json in, soll;
  std::ifstream(p + ".json") >> in;
  std::ifstream(p.substr(0, sl + 1) + "out_" + p.substr(sl + 1) + ".json") >> soll;
  float pot = in["pot"], rest = in["stack"];
  Regeln r; r.n = 2; r.stack = rest + pot / 2; r.raises = 1;
  r.bet[1] = {0.75f};
  Baum b; b.r = r; b.abFlop(pot);
  int kerne = c > 4 ? atoi(v[4]) : 4;
  Rechner R(b, &g, kerne);
  std::vector<std::array<int, 3>> fl; std::vector<double> fw;
  for (auto& f : in["flops"]) { fl.push_back({f[0], f[1], f[2]}); fw.push_back((fw.empty() ? 0 : fw.back()) + f[3].get<double>()); }
  std::vector<std::array<int, 2>> hd[2]; std::vector<double> hw[2];
  for (int s = 0; s < 2; s++) for (int a = 1; a < 52; a++) for (int d = 0; d < a; d++) {
    double w = in["range"][1 - s][klasse(a, d)];   // Spieler 1 = OOP = range[0]
    if (w > 0.005) { hd[s].push_back({a, d}); hw[s].push_back((hw[s].empty() ? 0 : hw[s].back()) + w); }
  }
  std::vector<double> sum[2], gew[2];
  for (int s = 0; s < 2; s++) { sum[s].assign(169, 0); gew[s].assign(169, 0); }
  auto t0 = std::chrono::steady_clock::now();
  auto zeit = [&] { return std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(); };
  auto zieh = [](Xor& z, const std::vector<double>& w) { return int(std::upper_bound(w.begin(), w.end(), (z.next() >> 11) * 0x1p-53 * w.back()) - w.begin()); };
  double sek = atof(v[3]); std::mutex mx; uint64_t n = 0;
  for (int t = 1; zeit() < sek; t++) {
    std::vector<std::thread> th;
    for (int k = 0; k < kerne; k++) th.emplace_back([&, k] {
      Rechner::Arbeiter a(R, t * 1000 + k);
      std::vector<double> s1[2], g1[2];
      for (int s = 0; s < 2; s++) { s1[s].assign(169, 0); g1[s].assign(169, 0); }
      for (int i = 0; i < 200000; i++) {
        auto& d = a.d; uint64_t m = 0; bool gut = true;
        auto f = fl[zieh(a.z, fw)];
        auto nimm = [&](int x) { if (m >> x & 1) gut = false; m |= 1ull << x; return x; };
        for (int j = 0; j < 3; j++) d.board[j] = nimm(f[j]);
        for (int s = 0; s < 2; s++) { auto h = hd[s][zieh(a.z, hw[s])]; d.c[s][0] = nimm(h[0]); d.c[s][1] = nimm(h[1]); d.kl[s] = klasse(h[0], h[1]); d.gr[s][0] = d.gr[s][1] = d.gr[s][2] = -1; d.wert[s] = 0; }
        if (!gut) continue;
        for (int j = 3; j < 5; j++) { int x; do x = a.z.unter(52); while (m >> x & 1); d.board[j] = nimm(x); }
        for (a.ich = 0; a.ich < 2; a.ich++) { float y = a.lauf(0) + pot / 2; s1[a.ich][d.kl[a.ich]] += y; g1[a.ich][d.kl[a.ich]] += 1; }
      }
      std::lock_guard<std::mutex> l(mx);
      for (int s = 0; s < 2; s++) for (int h = 0; h < 169; h++) { sum[s][h] += t * s1[s][h]; gew[s][h] += t * g1[s][h]; }
      n += 200000;
    });
    for (auto& x : th) x.join();
    float f = float(t) / (t + 1);
    for (auto& x : R.reg) x *= f;
  }
  printf("%s: Pot %.1f, Rest %.1f, %.0f s, %.1f Mio Hände, Tabelle %.1f MB\n", p.substr(sl + 1).c_str(), pot, rest, zeit(), n / 1e6, b.groesse * 4 / 1e6);
  for (int s = 1; s >= 0; s--) {
    double A = 0, B = 0, W = 0, ab = 0, ab2 = 0; std::vector<std::pair<double, std::string>> l;
    for (int h = 0; h < 169; h++) {
      double w = soll["w"][1 - s][h]; if (w <= 0 || gew[s][h] <= 0) continue;
      double x = sum[s][h] / gew[s][h], y = soll["ev"][1 - s][h].get<double>() / w;
      A += w * x; B += w * y; W += w; ab += w * std::fabs(x - y); ab2 += w * (x - y);
      char z[60]; snprintf(z, 60, "%s %.2f statt %.2f", handName(h).c_str(), x, y); l.push_back({x - y, z});
    }
    std::sort(l.begin(), l.end());
    printf("  %s: EV %.3f, genau %.3f bb; Abweichung je Hand im Mittel %.3f bb (%.1f %% Pot)\n   zu niedrig:", s ? "OOP" : "IP ", A / W, B / W, ab / W, 100 * ab / W / pot);
    for (int i = 0; i < 6; i++) printf(" %s;", l[i].second.c_str());
    printf("\n   zu hoch:");
    for (int i = 0; i < 6; i++) printf(" %s;", l[l.size() - 1 - i].second.c_str());
    puts("");
  }
}
