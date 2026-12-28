// Prüfung: wert7 sortiert 7 Karten genau wie pt::evalMask (die Handbewertung der App).   Aufruf: pruefen_karten
#include "karten.hpp"
int main() {
  pre::Xor z(3); int falsch = 0; uint32_t la = 0, lb = 0;
  auto hand = [&](uint64_t m) { while (__builtin_popcountll(m) < 7) m |= 1ull << z.unter(52); return m; };
  for (int i = 0; i < 20000000; i++) {
    uint64_t gemeinsam = 0; while (__builtin_popcountll(gemeinsam) < 5) gemeinsam |= 1ull << z.unter(52);
    uint64_t x = hand(gemeinsam), y = hand(gemeinsam);
    uint32_t a = pt::evalMask(x), b = pt::evalMask(y), c = pre::wert7(x), d = pre::wert7(y);
    if ((a < b) != (c < d) || (a == b) != (c == d) || (i && ((a < la) != (c < lb) || (a == la) != (c == lb)))) falsch++;
    la = a; lb = c;
  }
  printf("%d Abweichungen\n", falsch);
  return falsch ? 1 : 0;
}
