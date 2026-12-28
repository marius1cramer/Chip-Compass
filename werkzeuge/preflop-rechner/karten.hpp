// Preflop-Rechner: Karten, Boards bis auf Farbtausch, Handgruppen (Buckets) je Street.
// Hände werden ab dem Flop zu Gruppen zusammengefasst. Merkmal ist die Verteilung der Stärke am River (gegen eine zufällige Hand),
// dazu die Art des Boards. Die Tabellen rechnet das Programm beim ersten Start und legt sie als Datei ab.
#pragma once
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <functional>
#include <random>
#include <thread>
#include <vector>
#include <immintrin.h>
#include "../../native/core/cards.hpp"

namespace pre {

inline int paar(int a, int b) { if (a < b) std::swap(a, b); return a * (a - 1) / 2 + b; }   // 0..1325
constexpr int NP = 1326;

// Rangklasse 0..168 wie in der App: Zeile/Spalte 0 = Ass, suited oben rechts
inline int klasse(int a, int b) {
  int ra = 12 - pt::rankOf(a), rb = 12 - pt::rankOf(b);
  if (ra > rb) std::swap(ra, rb);
  if (ra == rb) return ra * 13 + ra;
  return pt::suitOf(a) == pt::suitOf(b) ? ra * 13 + rb : rb * 13 + ra;
}

// Wert von 7 Karten, gleiche Reihenfolge wie pt::evalMask, aber schneller (Ränge als Bitmasken je Farbe). Nur untereinander vergleichen.
inline uint32_t wert7(uint64_t m) {
  const uint64_t F = 0x1111111111111ull;
  uint32_t a = uint32_t(_pext_u64(m, F)), b = uint32_t(_pext_u64(m, F << 1)), c = uint32_t(_pext_u64(m, F << 2)), d = uint32_t(_pext_u64(m, F << 3));
  auto oben = [](uint32_t x, int n) { for (int k = __builtin_popcount(x); k > n; k--) x &= x - 1; return x; };   // die n höchsten Ränge
  auto hoch = [](uint32_t x) { return x ? 1u << (31 - __builtin_clz(x)) : 0u; };
  auto strasse = [](uint32_t r) { uint32_t w = r << 1 | r >> 12; uint32_t t = w & w >> 1; t &= t >> 2; t &= w >> 4; return t ? 32u - uint32_t(__builtin_clz(t)) : 0u; };
  auto v = [](uint32_t art, uint32_t x, uint32_t y) { return art << 26 | x << 13 | y; };
  for (uint32_t s : {a, b, c, d}) if (__builtin_popcount(s) >= 5) { uint32_t st = strasse(s); return st ? v(8, 0, st) : v(5, 0, oben(s, 5)); }
  uint32_t alle = a | b | c | d, zwei = (a & b) | (c & d) | ((a | b) & (c | d)), drei = (a & b & (c | d)) | (c & d & (a | b)), vier = a & b & c & d;
  if (vier) return v(7, vier, hoch(alle & ~vier));
  if (drei) { uint32_t t = hoch(drei), p = hoch(zwei & ~t); if (p) return v(6, t, p); }
  uint32_t st = strasse(alle);
  if (st) return v(4, 0, st);
  if (drei) return v(3, drei, oben(alle & ~drei, 2));
  if (zwei) { uint32_t p = oben(zwei, 2); return __builtin_popcount(p) == 2 ? v(2, p, hoch(alle & ~p)) : v(1, p, oben(alle & ~p, 3)); }
  return v(0, 0, oben(alle, 5));
}

struct Xor {   // schneller Zufall je Rechenkern
  uint64_t s[2];
  explicit Xor(uint64_t x) { std::mt19937_64 g(x); s[0] = g(); s[1] = g() | 1; }
  uint64_t next() { uint64_t a = s[0], b = s[1]; s[0] = b; a ^= a << 23; s[1] = a ^ b ^ (a >> 17) ^ (b >> 26); return s[1] + b; }
  int unter(int n) { return int((unsigned __int128)next() * n >> 64); }
  float eins() { return float(next() >> 40) * (1.f / 16777216.f); }
};

inline void parallel(int kerne, int n, const std::function<void(int)>& f) {
  std::atomic<int> i{0};
  std::vector<std::thread> t;
  for (int k = 0; k < kerne; k++) t.emplace_back([&] { for (int j; (j = i++) < n;) f(j); });
  for (auto& x : t) x.join();
}

// Board bis auf Farbtausch: Farben nach ihren Rängen sortiert. perm[alte Farbe] = neue Farbe
struct Kanon { uint64_t key; uint8_t perm[4]; };
inline Kanon kanon(const int* c, int n) {
  uint32_t m[4] = {0, 0, 0, 0};
  for (int i = 0; i < n; i++) m[c[i] & 3] |= 1u << (c[i] >> 2);
  int o[4] = {0, 1, 2, 3};
  auto tausch = [&](int a, int b) { if (m[o[a]] < m[o[b]]) std::swap(o[a], o[b]); };
  tausch(0, 1); tausch(2, 3); tausch(0, 2); tausch(1, 3); tausch(1, 2);
  Kanon k;
  k.key = 0;
  for (int i = 0; i < 4; i++) { k.key = k.key << 13 | m[o[i]]; k.perm[o[i]] = uint8_t(i); }
  return k;
}
inline int dreh(int c, const uint8_t* p) { return (c & ~3) | p[c & 3]; }

struct Boards {   // Schlüssel → laufende Nummer
  std::vector<uint64_t> key; std::vector<int> id, karten;
  int n = 0, k = 0; uint64_t mask = 0;
  void bauen(int anzahl) {
    k = anzahl;
    mask = (anzahl == 3 ? 1 << 13 : anzahl == 4 ? 1 << 16 : 1 << 19) - 1;
    key.assign(mask + 1, 0); id.assign(mask + 1, -1);
    int c[5]; rek(c, 0, 0);
  }
  static uint64_t h(uint64_t x) { x *= 0x9E3779B97F4A7C15ull; return x ^ (x >> 29); }
  void rek(int* c, int i, int ab) {
    if (i == k) {
      Kanon q = kanon(c, k);
      for (int j = 0; j < k; j++) if (dreh(c[j], q.perm) != c[j]) return;   // nur die sortierte Fassung aufnehmen
      uint64_t p = h(q.key) & mask;
      while (id[p] >= 0) p = (p + 1) & mask;
      key[p] = q.key; id[p] = n++;
      for (int j = 0; j < k; j++) karten.push_back(c[j]);
      return;
    }
    for (int x = ab; x < 52; x++) { c[i] = x; rek(c, i + 1, x + 1); }
  }
  int finde(uint64_t x) const { uint64_t p = h(x) & mask; while (key[p] != x) p = (p + 1) & mask; return id[p]; }
};

struct Gruppen {
  static constexpr int NF = 150, NT = 120, NR = 100, TF = 18, TT = 6, TR = 6;   // Gruppen je Boardart, Boardarten
  static constexpr int N[4] = {169, NF * TF, NT * TT, NR * TR};
  Boards b[3];
  std::vector<uint8_t> g[3], art[3];   // g[street][board*1326+paar], art[street][board]

  static int boardArt(const int* c, int n) {
    int s[4] = {0}, r[13] = {0}, mx = 0, pr = 0, hoch = 0;
    for (int i = 0; i < n; i++) { mx = std::max(mx, ++s[c[i] & 3]); if (++r[c[i] >> 2] > 1) pr = 1; hoch = std::max(hoch, c[i] >> 2); }
    if (n == 3) return ((mx - 1) * 2 + pr) * 3 + (hoch >= 11 ? 0 : hoch >= 8 ? 1 : 2);
    return std::min(2, std::max(0, mx - 2)) * 2 + pr;
  }
  int finde(int street, const int* board, int a, int c) const {   // street 0 Flop, 1 Turn, 2 River
    Kanon q = kanon(board, street + 3);
    int id = b[street].finde(q.key), k = g[street][size_t(id) * NP + paar(dreh(a, q.perm), dreh(c, q.perm))];
    return art[street][id] * (street == 0 ? NF : street == 1 ? NT : NR) + k;
  }

  void bauen(int kerne) {
    for (int s = 0; s < 3; s++) {
      b[s].bauen(s + 3);
      g[s].assign(size_t(b[s].n) * NP, 255);
      art[s].resize(b[s].n);
      for (int i = 0; i < b[s].n; i++) art[s][i] = uint8_t(boardArt(&b[s].karten[size_t(i) * (s + 3)], s + 3));
    }
    // River: Anteil der Gegnerhände, die man schlägt (geteilte Pots halb)
    parallel(kerne, b[2].n, [&](int i) {
      const int* c = &b[2].karten[size_t(i) * 5];
      uint64_t bm = 0;
      for (int j = 0; j < 5; j++) bm |= 1ull << c[j];
      struct H { uint32_t v; int x, y; };
      std::vector<H> h;
      h.reserve(1081);
      for (int x = 1; x < 52; x++) for (int y = 0; y < x; y++)
        if (!(bm >> x & 1) && !(bm >> y & 1)) h.push_back({wert7(bm | 1ull << x | 1ull << y), x, y});
      std::sort(h.begin(), h.end(), [](const H& p, const H& q) { return p.v < q.v; });
      int unter[52] = {0}, n = int(h.size());
      for (int p = 0; p < n;) {
        int q = p, gl[52] = {0};
        while (q < n && h[q].v == h[p].v) { gl[h[q].x]++; gl[h[q].y]++; q++; }
        for (int k = p; k < q; k++) {
          double w = p - unter[h[k].x] - unter[h[k].y], t = (q - p) - gl[h[k].x] - gl[h[k].y] + 1;
          double hs = (w + t / 2) / 990;
          g[2][size_t(i) * NP + paar(h[k].x, h[k].y)] = uint8_t(std::min(NR - 1, int((0.4 * hs + 0.6 * hs * hs * hs * hs) * NR)));   // oben feiner: dort entscheiden kleine Unterschiede
        }
        for (int k = 0; k < 52; k++) unter[k] += gl[k];
        p = q;
      }
    });
    verteilung(1, NT, kerne);
    verteilung(0, NF, kerne);
  }

  // Flop und Turn: Verteilung der River-Stärke in 10 Stufen (aufsummiert), dann k-means je Boardart gemeinsam
  static constexpr int D = 10;
  void verteilung(int s, int K, int kerne) {
    int n = b[s].n;
    std::vector<float> f(size_t(n) * NP * D, 0.f);
    parallel(kerne, n, [&](int i) {
      const int* c = &b[s].karten[size_t(i) * (s + 3)];
      uint64_t bm = 0;
      for (int j = 0; j < s + 3; j++) bm |= 1ull << c[j];
      std::vector<int> z(size_t(NP) * D, 0), anz(NP, 0);
      int w[5];
      std::copy(c, c + s + 3, w);
      std::function<void(int, int)> rek = [&](int k, int ab) {
        if (k == 5) {
          Kanon q = kanon(w, 5);
          const uint8_t* t = &g[2][size_t(b[2].finde(q.key)) * NP];
          uint64_t m = 0;
          for (int j = 0; j < 5; j++) m |= 1ull << w[j];
          for (int x = 1; x < 52; x++) {
            if (m >> x & 1) continue;
            int dx = dreh(x, q.perm);
            for (int y = 0; y < x; y++) {
              if (m >> y & 1) continue;
              int p = x * (x - 1) / 2 + y;
              z[size_t(p) * D + t[paar(dx, dreh(y, q.perm))] * D / NR]++;
              anz[p]++;
            }
          }
          return;
        }
        for (int x = ab; x < 52; x++) if (!(bm >> x & 1)) { w[k] = x; rek(k + 1, x + 1); }
      };
      rek(s + 3, 0);
      for (int p = 0; p < NP; p++) if (anz[p]) {
        float su = 0;
        for (int d = 0; d < D; d++) { su += float(z[size_t(p) * D + d]) / anz[p]; f[(size_t(i) * NP + p) * D + d] = su; }
      }
    });
    // Stichprobe für die Mittelpunkte, Start gleichmäßig nach mittlerer Stärke
    std::vector<size_t> st;
    Xor r(11);
    while (st.size() < 120000) {
      size_t x = size_t(r.unter(n)) * NP + r.unter(NP);
      if (f[x * D + D - 1] > 0.5f) st.push_back(x);
    }
    auto mittel = [&](size_t x) { float a = 0; for (int d = 0; d < D; d++) a -= f[x * D + d]; return a; };
    std::sort(st.begin(), st.end(), [&](size_t p, size_t q) { return mittel(p) < mittel(q); });
    std::vector<float> m(size_t(K) * D);
    for (int k = 0; k < K; k++) for (int d = 0; d < D; d++) m[k * D + d] = f[st[(st.size() * (2 * k + 1)) / (2 * K)] * D + d];
    auto naechster = [&](const float* v) {
      int best = 0; float bd = 1e9f;
      for (int k = 0; k < K; k++) { float a = 0; for (int d = 0; d < D; d++) { float y = v[d] - m[k * D + d]; a += y * y; } if (a < bd) { bd = a; best = k; } }
      return best;
    };
    for (int it = 0; it < 25; it++) {
      std::vector<int> zu(st.size());
      parallel(kerne, 64, [&](int t) { for (size_t j = t; j < st.size(); j += 64) zu[j] = naechster(&f[st[j] * D]); });
      std::vector<double> su(size_t(K) * D, 0); std::vector<int> an(K, 0);
      for (size_t j = 0; j < st.size(); j++) { an[zu[j]]++; for (int d = 0; d < D; d++) su[zu[j] * D + d] += f[st[j] * D + d]; }
      for (int k = 0; k < K; k++) if (an[k]) for (int d = 0; d < D; d++) m[k * D + d] = float(su[k * D + d] / an[k]);
    }
    parallel(kerne, n, [&](int i) {
      for (int p = 0; p < NP; p++) { const float* v = &f[(size_t(i) * NP + p) * D]; if (v[D - 1] > 0.5f) g[s][size_t(i) * NP + p] = uint8_t(naechster(v)); }
    });
  }

  bool datei(const char* name, bool schreiben) {
    FILE* d = fopen(name, schreiben ? "wb" : "rb");
    if (!d) return false;
    uint32_t kopf[4] = {0x50524531, NF, NT, NR}, x[4] = {0};
    bool ok = schreiben ? fwrite(kopf, 4, 4, d) == 4 : fread(x, 4, 4, d) == 4 && std::equal(x, x + 4, kopf);
    for (int s = 0; ok && s < 3; s++) {
      if (!schreiben) { b[s].bauen(s + 3); g[s].resize(size_t(b[s].n) * NP); art[s].resize(b[s].n); for (int i = 0; i < b[s].n; i++) art[s][i] = uint8_t(boardArt(&b[s].karten[size_t(i) * (s + 3)], s + 3)); }
      ok = (schreiben ? fwrite(g[s].data(), 1, g[s].size(), d) : fread(g[s].data(), 1, g[s].size(), d)) == g[s].size();
    }
    if (fclose(d)) ok = false;
    return ok;
  }
};
constexpr int Gruppen::N[4];

}  // namespace pre
