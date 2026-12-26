// Gemeinsame Bausteine der Solver für zwei (solver*.cpp) und drei Spieler (solver3.cpp)
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <memory>
#include <utility>
#include <vector>
#include "solver.hpp"

namespace pt {

inline uint64_t bit(int c) { return 1ull << c; }

// Thread-lokaler Stapelspeicher für die Rekursion (keine Allokationen im heißen Pfad)
// Blöcke statt eines wachsenden Puffers: einmal vergebene Zeiger bleiben gültig, auch wenn mehr Speicher nötig wird
struct Arena {
  static constexpr size_t BLK = size_t(1) << 21;   // 2 Mio. floats je Block
  std::vector<std::unique_ptr<float[]>> blocks; std::vector<size_t> cap;
  size_t bi = 0, top = 0, ccap = 0; float* cur = nullptr;
  float* get(size_t n) {
    if (top + n > ccap) slow(n);
    float* p = cur + top; top += n; return p;
  }
  void slow(size_t n) {
    size_t nb = blocks.empty() ? 0 : bi + 1;
    while (nb < blocks.size() && cap[nb] < n) nb++;
    if (nb >= blocks.size()) { size_t c = std::max(BLK, n); blocks.emplace_back(new float[c]); cap.push_back(c); nb = blocks.size() - 1; }
    set(nb, 0);
  }
  void set(size_t b, size_t t) { bi = b; top = t; if (b < blocks.size()) { cur = blocks[b].get(); ccap = cap[b]; } else { cur = nullptr; ccap = 0; } }
};
static thread_local Arena g_arena;
struct ArenaScope {
  size_t mb, mt, mc; float* mp;
  ArenaScope() : mb(g_arena.bi), mt(g_arena.top), mc(g_arena.ccap), mp(g_arena.cur) {}
  ~ArenaScope() { g_arena.bi = mb; g_arena.top = mt; g_arena.ccap = mc; g_arena.cur = mp; }
};

// 16-Bit-Speicher: Wert = q * scale / 32767
inline void decode(const int16_t* q, float scale, float* out, size_t n) {
  const float f = scale / 32767.f;
  #pragma omp simd
  for (size_t i = 0; i < n; i++) out[i] = q[i] * f;
}
// Hände, die einen Knoten selbst (fast) nie erreichen, haben keine Durchschnittsstrategie (16-Bit-Summe = 0).
// Statt gleichverteilt zu spielen (würde z. B. den EV von selten gewählten Aktionen stark verfälschen) nehmen sie die
// aktuelle Strategie aus den Regrets; ohne positiven Regret die Aktion mit dem höchsten Regret.
template <class Sum>
inline void fallbackFromRegret(float* sig, const Sum* sum, float thr, const float* R, int A, int np) {
  for (int i = 0; i < np; i++) {
    if (sum[i] > thr) continue;
    float ps = 0; int best = 0;
    for (int a = 0; a < A; a++) { float r = R[size_t(a) * np + i]; if (r > 0) ps += r; if (r > R[size_t(best) * np + i]) best = a; }
    for (int a = 0; a < A; a++) { float r = R[size_t(a) * np + i]; sig[size_t(a) * np + i] = ps > 0 ? std::max(r, 0.f) / ps : (a == best ? 1.f : 0.f); }
  }
}
inline float encode(const float* x, int16_t* q, size_t n) {
  float m = 0;
  #pragma omp simd reduction(max:m)
  for (size_t i = 0; i < n; i++) m = std::max(m, std::fabs(x[i]));
  if (m == 0) { std::fill(q, q + n, int16_t(0)); return 0.f; }
  const float f = 32767.f / m;
  #pragma omp simd
  for (size_t i = 0; i < n; i++) { float y = x[i] * f; q[i] = int16_t(y + (y >= 0 ? 0.5f : -0.5f)); }
  return m;
}

// Einsätze sortieren und doppelte entfernen
inline void uniqueSizes(std::vector<double>& v) {
  std::sort(v.begin(), v.end());
  v.erase(std::unique(v.begin(), v.end(), [](double a, double b) { return std::fabs(a - b) < 1e-6; }), v.end());
}
// Gewichte in Durchgang t. γ = 4 für die Strategiesummen: in Tests ~15 % weniger Iterationen als γ = 2
inline Discount discount(double t) {
  return {float(std::pow(t, 1.5) / (std::pow(t, 1.5) + 1)), 0.5f, float(std::pow((t - 1) / t, 4.0))};
}
// Karten der nächsten Street mit Gewicht. bundle: Farben mit mindestens zwei Karten auf dem Board bleiben einzeln, die übrigen
// Farben eines Rangs werden zu einer Karte mit Gewicht zusammengefasst (Farbe rotiert je Rang)
// thin (nur Kalibrierung): von je zwei solchen Rängen steht einer für beide, je Board zufällig, im Mittel richtig gewichtet
inline std::vector<std::pair<int, float>> dealCards(uint64_t board, bool bundle, bool thin = false) {
  std::vector<std::pair<int, float>> deal, all;
  uint64_t h = board * 0x9E3779B97F4A7C15ull;
  auto rnd = [&](uint32_t n) { h ^= h >> 29; h *= 0xBF58476D1CE4E5B9ull; h ^= h >> 32; return uint32_t(h >> 20) % n; };
  int suits[4] = {0, 0, 0, 0};
  for (int c = 0; c < 52; c++) if (board & bit(c)) suits[c & 3]++;
  for (int r = 0; r < 13; r++) {
    std::vector<int> grp;
    for (int u = 0; u < 4; u++) {
      const int c = r * 4 + u;
      if (board & bit(c)) continue;
      if (!bundle || suits[u] >= 2) deal.push_back({c, 1.f}); else grp.push_back(c);
    }
    if (!grp.empty()) (thin ? all : deal).push_back({grp[thin ? rnd(uint32_t(grp.size())) : r % grp.size()], float(grp.size())});
  }
  for (size_t k = all.size(); k > 1; k--) std::swap(all[k - 1], all[rnd(uint32_t(k))]);
  for (size_t k = 0; k < all.size(); k += 2) {
    if (k + 1 == all.size()) { deal.push_back(all[k]); break; }
    const float a = all[k].second, b = all[k + 1].second;
    deal.push_back({(rnd(1000) < 1000 * a / (a + b) ? all[k] : all[k + 1]).first, a + b});
  }
  return deal;
}
// Hände eines River-Boards je Spieler aufsteigend nach Stärke, ohne Hände mit Boardkarten
inline void rankBoard(uint64_t board, const std::vector<Combo>* hands, int players, std::vector<Ranked>* sorted) {
  std::vector<std::vector<std::pair<uint32_t, int>>> tmp(players);
  std::vector<uint32_t> all;
  for (int p = 0; p < players; p++)
    for (size_t i = 0; i < hands[p].size(); i++) {
      const uint64_t hm = bit(hands[p][i].c1) | bit(hands[p][i].c2);
      if (hm & board) continue;
      const uint32_t st = evalMask(board | hm);
      tmp[p].push_back({st, int(i)});
      all.push_back(st);
    }
  std::sort(all.begin(), all.end());
  all.erase(std::unique(all.begin(), all.end()), all.end());
  for (int p = 0; p < players; p++) {
    std::sort(tmp[p].begin(), tmp[p].end());
    auto& v = sorted[p];
    v.clear();
    v.reserve(tmp[p].size());
    for (auto& x : tmp[p]) {
      const Combo& h = hands[p][x.second];
      v.push_back({uint16_t(x.second), uint16_t(std::lower_bound(all.begin(), all.end(), x.first) - all.begin()), uint8_t(h.c1), uint8_t(h.c2)});
    }
  }
}

}  // namespace pt
