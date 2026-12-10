// Karten und Handbewertung.
// Karte = Rang*4 + Farbe, Rang 0 = 2 … 12 = Ass (wie in der Oberfläche).
#pragma once
#include <cstdint>
#include <string>
#include <array>

namespace pt {

inline int rankOf(int c) { return c >> 2; }
inline int suitOf(int c) { return c & 3; }

inline std::string cardStr(int c) {
  static const char* R = "23456789TJQKA";
  static const char* S = "cdhs";
  return std::string(1, R[rankOf(c)]) + S[suitOf(c)];
}

inline int parseCard(const std::string& s) {
  static const std::string R = "23456789TJQKA", S = "cdhs";
  if (s.size() != 2) return -1;
  auto r = R.find(s[0]), u = S.find(s[1]);
  if (r == std::string::npos || u == std::string::npos) return -1;
  return int(r) * 4 + int(u);
}

// Bewertung von 5 bis 7 Karten als Bitmaske (Bit = Karte). Höher = besser.
// Aufbau: Kategorie << 20 | bis zu 5 Ränge à 4 Bit.
inline uint32_t evalMask(uint64_t m) {
  uint32_t suitR[4] = {0, 0, 0, 0};
  int cnt[13] = {0};
  uint32_t all = 0;
  for (int c = 0; c < 52; c++)
    if (m >> c & 1) { int r = c >> 2; suitR[c & 3] |= 1u << r; cnt[r]++; all |= 1u << r; }
  auto straightTop = [](uint32_t r) -> int {
    uint32_t x = r | ((r >> 12) & 1 ? 0 : 0);
    // Wheel: Ass zählt als 1
    uint32_t w = (r << 1) | ((r >> 12) & 1);  // Bit0 = Ass-als-1, Bit k+1 = Rang k
    for (int top = 13; top >= 4; top--) {
      uint32_t need = 0x1Fu << (top - 4);
      if ((w & need) == need) return top - 1;  // Rang des höchsten Kartenwerts (top-1), Wheel → 3 (= 5)
    }
    (void)x;
    return -1;
  };
  auto topN = [](uint32_t r, int n, uint32_t acc, int& k) {
    for (int i = 12; i >= 0 && k < n; i--)
      if (r >> i & 1) { acc = (acc << 4) | uint32_t(i); k++; }
    return acc;
  };
  for (int s = 0; s < 4; s++) {
    if (__builtin_popcount(suitR[s]) >= 5) {
      int st = straightTop(suitR[s]);
      if (st >= 0) return (8u << 20) | uint32_t(st);
      int k = 0; uint32_t v = topN(suitR[s], 5, 0, k);
      return (5u << 20) | v;
    }
  }
  int quad = -1, trips[2] = {-1, -1}, pairs[3] = {-1, -1, -1}, nt = 0, np = 0;
  for (int r = 12; r >= 0; r--) {
    if (cnt[r] == 4) quad = r;
    else if (cnt[r] == 3) { if (nt < 2) trips[nt++] = r; }
    else if (cnt[r] == 2) { if (np < 3) pairs[np++] = r; }
  }
  if (quad >= 0) {
    int k = 0; uint32_t v = topN(all & ~(1u << quad), 1, uint32_t(quad), k);
    return (7u << 20) | v;
  }
  if (nt >= 1 && (nt >= 2 || np >= 1)) {
    int p = nt >= 2 ? trips[1] : pairs[0];
    if (nt >= 2 && np >= 1 && pairs[0] > p) p = pairs[0];
    return (6u << 20) | uint32_t(trips[0] << 4) | uint32_t(p);
  }
  int st = straightTop(all);
  if (st >= 0) return (4u << 20) | uint32_t(st);
  if (nt == 1) {
    int k = 0; uint32_t v = topN(all & ~(1u << trips[0]), 2, uint32_t(trips[0]), k);
    return (3u << 20) | v;
  }
  if (np >= 2) {
    int k = 0; uint32_t v = topN(all & ~(1u << pairs[0]) & ~(1u << pairs[1]), 1, uint32_t(pairs[0] << 4 | pairs[1]), k);
    return (2u << 20) | v;
  }
  if (np == 1) {
    int k = 0; uint32_t v = topN(all & ~(1u << pairs[0]), 3, uint32_t(pairs[0]), k);
    return (1u << 20) | v;
  }
  int k = 0; uint32_t v = topN(all, 5, 0, k);
  return v;
}

}  // namespace pt
