// Preflop-Rechner: Spielbaum und Lösungsverfahren (Monte-Carlo-CFR mit linearer Gewichtung).
// Preflop zählt jede der 169 Handklassen einzeln, ab dem Flop die Handgruppen aus karten.hpp.
// Alle Werte in bb, Chip-EV. Alle Spieler haben den gleichen Stack.
#pragma once
#include <chrono>
#include <map>
#include <string>
#include <tuple>
#include "karten.hpp"

namespace pre {

constexpr int MAXSP = 9;

struct Regeln {
  int n = 6;                    // Spieler, letzter = BB, vorletzter = SB
  float stack = 100;
  float rake = 0, cap = 0;      // Anteil vom Pot und Obergrenze in bb, nur wenn ein Flop kam
  float ante = 0;               // je Spieler
  float open = 2.5f;            // Open-Raise in bb, Small Blind 0,5 bb mehr; die 3-Bets wachsen im selben Verhältnis mit
  int maxFlop = 5;              // höchstens so viele Spieler sehen einen Flop (nach einer 3-Bet höchstens drei)
  bool nurAllin = false;        // Push/Fold (für die Prüfung)
  bool sbLimp = false;
  bool blinds = false;          // Small Blind gegen Big Blind, alle anderen haben gefoldet: nur diese zwei, SB ab dem Flop zuerst dran
  std::vector<float> bet[3] = {{0.33f, 0.75f}, {0.66f}, {0.75f}};    // Einsätze zu zweit
  std::vector<float> bet3[3] = {{0.5f}, {0.66f}, {0.75f}};           // zu dritt
  std::vector<float> bet4[3] = {{0.5f}, {0.66f}, {0.75f}};           // ab vier Spielern
  int raises = 2, raises3 = 1, raises4 = 0;  // Erhöhungen je Street nach dem ersten Einsatz
  bool kurz() const { return stack < 40; }   // Größen wie in der App: Open 2 bb, kleine 3-Bet neben dem All-in
};

struct Knoten {
  int8_t spieler;      // -1 = Ende
  uint8_t street, na;  // street 0 preflop … 3 River
  uint8_t aktion[4];   // F fold, C call, X check, B Einsatz, R Raise, A All-in (für die Ausgabe)
  int kind[4];         // Folgeknoten; am Ende kind[0] = Nummer in enden
  size_t ab;           // Beginn in der Tabelle
  float zu;            // Einsatz, der gerade gilt (nur preflop, für die Ausgabe)
};
struct Ende { float put[MAXSP]; uint16_t live; bool flop; };

struct Baum {
  Regeln r;
  std::vector<Knoten> k;
  std::vector<Ende> e;
  std::vector<int> pre;        // Nummern der Preflop-Knoten, Eltern vor Kindern
  size_t groesse = 0, flops = 0;

  struct Lage { float put[MAXSP], bet; uint16_t live, dran, acted; int raises, agg, street; float street0; bool limp; };

  void bauen() {
    Lage l{};
    for (int i = 0; i < r.n; i++) l.put[i] = r.ante;
    l.put[r.n - 2] += 0.5f; l.put[r.n - 1] += 1;
    l.bet = 1 + r.ante; l.live = uint16_t((1 << r.n) - 1); l.acted = 0; l.agg = -1;
    preflop(l, 0);
  }
  // Nur ab dem Flop, zu zweit (für die Prüfung gegen den Postflop-Solver): Spieler 1 ist zuerst dran
  void abFlop(float pot) {
    Lage l{};
    l.put[0] = l.put[1] = pot / 2; l.bet = pot / 2; l.live = 3; l.agg = -1;
    street(l, 1);
  }
  int ende(const Lage& l) {
    Knoten x{}; x.spieler = -1; x.kind[0] = int(e.size());
    Ende t{}; std::copy(l.put, l.put + MAXSP, t.put); t.live = l.live; t.flop = l.street > 0;
    e.push_back(t); k.push_back(x);
    return int(k.size()) - 1;
  }
  int neu(int p, int street, int na, float zu) {
    Knoten x{}; x.spieler = int8_t(p); x.street = uint8_t(street); x.na = uint8_t(na); x.ab = groesse; x.zu = zu;
    groesse += size_t(na) * Gruppen::N[street];
    k.push_back(x);
    return int(k.size()) - 1;
  }
  static int zahl(uint16_t m) { return __builtin_popcount(m); }

  // Nächster Spieler, der noch reagieren muss
  int preflop(Lage l, int ab) {
    if (zahl(l.live) == 1) return ende(l);
    float voll = r.stack;
    int p = -1;
    for (int i = 0; i < r.n; i++) { int q = (ab + i) % r.n; if ((l.live >> q & 1) && !(l.acted >> q & 1)) { p = q; break; } }
    if (p < 0) {
      if (l.bet >= voll - 1e-3f) return ende(l);
      flops++;
      return amFlop(l);
    }
    struct A { char c; float zu; };
    std::vector<A> a;
    int drin = 0;   // Spieler, die den aktuellen Einsatz schon gezahlt haben
    for (int i = 0; i < r.n; i++) if ((l.live >> i & 1) && l.put[i] >= l.bet - 1e-3f && (l.raises > 0)) drin++;
    bool blind = p >= r.n - 2, allin = l.bet >= voll - 1e-3f;
    a.push_back({'F', 0});
    if (r.nurAllin) {
      if (allin) a.push_back({'C', l.bet}); else a.push_back({'A', voll});
    } else if (allin) a.push_back({'C', l.bet});
    else {
      float eigen = l.put[p] - r.ante - (p == r.n - 1 ? 1 : p == r.n - 2 ? 0.5f : 0);
      bool kalt = eigen < 0.01f;   // noch nichts freiwillig gezahlt
      if (l.raises == 0) {
        if (p == r.n - 1) { a.clear(); a.push_back({'X', l.bet}); }                       // nur nach SB-Limp
        else if (r.sbLimp && p == r.n - 2) a.push_back({'C', l.bet});
      } else if (drin < (l.raises == 1 ? r.maxFlop : std::min(l.raises == 2 ? 3 : 2, r.maxFlop)) && !(l.raises >= 3 && kalt)) a.push_back({'C', l.bet});
      float zu = 0;
      bool limp = l.limp || (l.raises == 0 && p == r.n - 1);
      if (l.raises == 0) zu = (p >= r.n - 2 ? r.open + 0.5f : r.open) + r.ante;
      else if (l.raises == 1) zu = (blind ? 10 : 7.5f) * (l.agg == r.n - 2 ? (r.open + 0.5f) / 3 : r.open / 2.5f) + r.open * (drin - 1);
      else if (l.raises == 2) zu = (l.agg >= r.n - 2 ? 2.3f : 2.4f) * l.bet;
      else zu = voll;
      if (r.blinds && limp) zu = l.raises == 0 ? 3.5f : l.raises == 1 ? 3 * l.bet : l.raises == 2 ? 2.3f * l.bet : voll;
      if (r.kurz() && !r.blinds) {
        // 15 bis 39 bb: 3-Bet 3-fach (Blinds 3,5-fach), je Mitgeher ein Open mehr, höchstens der halbe Stack; danach nur noch All-in
        if (l.raises == 1) {
          zu = std::min(std::round(l.bet * (blind ? 3.5f : 3.f) * 2) / 2 + r.open * (drin - 1), std::floor(voll) / 2);
          if (zu < 2 * l.bet) zu = voll;
        } else if (l.raises >= 2) zu = voll;
        a.push_back({zu >= voll ? 'A' : 'R', zu});
        if (zu < voll && (l.raises == 1 || voll < 25)) a.push_back({'A', voll});
      } else {
      if (zu >= 0.45f * voll) zu = voll;
      a.push_back({zu >= voll ? 'A' : 'R', zu});
      }
      if (r.blinds && zu < voll && voll <= 40) a.push_back({'A', voll});   // kurzer Stack: All-in steht neben dem Raise
    }
    int me = neu(p, 0, int(a.size()), l.bet);
    pre.push_back(me);
    for (size_t j = 0; j < a.size(); j++) {
      Lage m = l;
      m.acted |= uint16_t(1 << p);
      if (a[j].c == 'F') m.live &= uint16_t(~(1 << p));
      else {
        m.put[p] = a[j].zu;
        if (a[j].c == 'C' && l.raises == 0) m.limp = true;
        if (a[j].c == 'R' || a[j].c == 'A') { m.bet = a[j].zu; m.raises++; m.agg = p; m.acted = uint16_t(1 << p); }
      }
      int c = preflop(m, p + 1);
      k[me].aktion[j] = uint8_t(a[j].c); k[me].kind[j] = c;
    }
    return me;
  }

  int platz(int i) const { return r.n == 2 ? (r.blinds ? i : i == 0 ? 1 : 0) : (r.n - 2 + i) % r.n; }   // Reihenfolge ab dem Flop

  // Pots mit drei und mehr Spielern teilen sich ihre Tabelle, wenn sie sich nur in der genauen Position unterscheiden (Gruppen: früh, Mitte, spät,
  // Small Blind, Big Blind) und Pot und Einsätze gleich sind. Zu zweit hat jede Paarung ihre eigene, mit mehr als 6 Spielern nur bis auf diese Gruppen (CO und BTN einzeln). Ohne das reicht der Speicher nicht.
  std::map<std::string, std::pair<size_t, size_t>> geteilt;
  int amFlop(const Lage& l) {
    int m = zahl(l.live);
    if (m == 2 && r.n <= 6) return street(l, 1);
    std::string key; float pot = 0;
    for (int i = 0; i < r.n; i++) pot += l.put[i];
    for (int i = 0; i < r.n; i++) {
      int q = platz(i);
      if (!(l.live >> q & 1)) continue;
      int v = r.n - 1 - q;   // Abstand vom Big Blind
      char g = v == 0 ? 'b' : v == 1 ? 's' : m == 2 && v <= 3 ? char('0' + v) : v <= 3 ? 'L' : v <= 5 ? 'M' : 'E';
      if (m > 3 && g != 'b' && g != 's' && q != l.agg) g = 'x';
      key += g; if (q == l.agg) key += '*';
    }
    key += "|" + std::to_string(int(std::lround(pot * 100))) + "|" + std::to_string(int(std::lround(l.bet * 100)));
    auto it = geteilt.find(key);
    if (it == geteilt.end()) { size_t a = groesse; int k0 = street(l, 1); geteilt[key] = {a, groesse}; return k0; }
    size_t alt = groesse; groesse = it->second.first;
    int k0 = street(l, 1);
    if (groesse != it->second.second) { fprintf(stderr, "Spielbaum: Tabelle passt nicht (%s)\n", key.c_str()); std::abort(); }
    groesse = alt;
    return k0;
  }

  int street(Lage l, int s) {
    if (s == 4 || l.bet >= r.stack - 1e-3f) return ende(l);
    l.street = s; l.street0 = l.bet; l.acted = 0; l.raises = 0;
    return post(l, 0);
  }
  int post(Lage l, int ab) {
    if (zahl(l.live) == 1) return ende(l);
    int p = -1, o = 0;
    for (int i = 0; i < r.n; i++) { o = (ab + i) % r.n; int q = platz(o); if ((l.live >> q & 1) && !(l.acted >> q & 1)) { p = q; break; } }
    if (p < 0) return street(l, l.street + 1);
    float pot = 0;
    for (int i = 0; i < r.n; i++) pot += l.put[i];
    float call = l.bet - l.put[p], voll = r.stack;
    int m0 = zahl(l.live), mehr = m0 > 3 ? r.raises4 : m0 > 2 ? r.raises3 : r.raises;
    struct A { char c; float zu; };
    std::vector<A> a;
    auto dazu = [&](char c, float zu) {
      float rest = voll - l.bet;
      if (zu - l.bet >= 0.6f * rest) { zu = voll; c = 'A'; }
      for (auto& x : a) if (x.c == c && std::fabs(x.zu - zu) < 0.01f) return;
      a.push_back({c, zu});
    };
    if (call < 1e-3f) {
      a.push_back({'X', l.bet});
      // Vor dem Angreifer der letzten Street wird am Flop nur gecheckt (keine Donk-Bets)
      bool donk = l.street == 1 && l.agg >= 0 && l.agg != p && (l.live >> l.agg & 1) && !(l.acted >> l.agg & 1);
      if (!donk) for (float f : (m0 > 3 ? r.bet4 : m0 > 2 ? r.bet3 : r.bet)[l.street - 1]) dazu('B', l.bet + f * pot);
    } else {
      a.push_back({'F', 0}); a.push_back({'C', l.bet});
      if (l.raises <= mehr && l.bet < voll - 1e-3f) dazu('R', l.raises == mehr ? voll : l.bet + 0.75f * (pot + call));
    }
    int me = neu(p, l.street, int(a.size()), 0);
    for (size_t j = 0; j < a.size(); j++) {
      Lage m = l;
      m.acted |= uint16_t(1 << p);
      if (a[j].c == 'F') m.live &= uint16_t(~(1 << p));
      else {
        m.put[p] = a[j].zu;
        if (a[j].zu > l.bet + 1e-3f) { m.bet = a[j].zu; m.raises++; m.agg = p; m.acted = uint16_t(1 << p); }
      }
      int c = post(m, o + 1);
      k[me].aktion[j] = uint8_t(a[j].c); k[me].kind[j] = c;
    }
    return me;
  }
};

struct Rechner {
  const Baum& b; const Gruppen* g; int kerne;
  std::vector<float> reg;                    // Bedauern je Knoten, Gruppe, Aktion
  std::vector<double> mix;                   // Durchschnitt preflop, gleiche Plätze wie reg (Preflop-Knoten über platz)
  static constexpr size_t OHNE = ~size_t(0);
  std::vector<size_t> pab;                   // Knoten → Platz in mix/ev, nur für die ausgegebenen Spots und den Weg dorthin (sonst OHNE)
  struct Ev { double w = 0, s = 0, q = 0, ww = 0; }; // Gewicht, Summe, Quadratsumme
  std::vector<Ev> ev;
  double gewicht = 1; uint64_t haende = 0; int abschnitt = 0; uint64_t saat;

  // merken: Knoten, deren Durchschnitt und EV gebraucht werden (leer = alle vor dem Flop)
  Rechner(const Baum& baum, const Gruppen* gr, int kn, uint64_t sa = 1, const std::vector<int>& merken = {}) : b(baum), g(gr), kerne(kn), saat(sa) {
    reg.assign(b.groesse, 0.f);
    pab.assign(b.k.size(), OHNE);
    std::vector<char> will(b.k.size(), merken.empty() ? 1 : 0);
    for (int i : merken) will[i] = 1;
    size_t n = 0;
    for (size_t j = b.pre.size(); j-- > 0;) { int i = b.pre[j]; for (int a = 0; a < b.k[i].na; a++) if (will[b.k[i].kind[a]] && b.k[b.k[i].kind[a]].street == 0 && b.k[b.k[i].kind[a]].spieler >= 0) will[i] = 1; }
    for (int i : b.pre) if (will[i]) { pab[i] = n; n += size_t(b.k[i].na) * 169; }
    mix.assign(n, 0); ev.assign(n, Ev());
  }

  struct Deal { int c[MAXSP][2], board[5], kl[MAXSP]; int gr[MAXSP][3]; uint32_t wert[MAXSP]; };
  struct Arbeiter {
    Rechner& R; Xor z; Deal d{}; int ich = 0; double w = 1; uint64_t besucht = 0; int start = -1;
    Arbeiter(Rechner& r, uint64_t s) : R(r), z(s) {}
    void geben() {
      uint64_t m = 0;
      auto karte = [&] { int x; do x = z.unter(52); while (m >> x & 1); m |= 1ull << x; return x; };
      for (int p = 0; p < R.b.r.n; p++) { d.c[p][0] = karte(); d.c[p][1] = karte(); d.kl[p] = klasse(d.c[p][0], d.c[p][1]); d.gr[p][0] = d.gr[p][1] = d.gr[p][2] = -1; d.wert[p] = 0; }
      for (int i = 0; i < 5; i++) d.board[i] = karte();
    }
    int gruppe(int p, int s) {
      if (s == 0) return d.kl[p];
      int& x = d.gr[p][s - 1];
      if (x < 0) x = R.g->finde(s - 1, d.board, d.c[p][0], d.c[p][1]);
      return x;
    }
    uint32_t wert(int p) {
      if (!d.wert[p]) { uint64_t m = 1ull << d.c[p][0] | 1ull << d.c[p][1]; for (int x : d.board) m |= 1ull << x; d.wert[p] = wert7(m) + 1; }
      return d.wert[p];
    }
    // All-in vor dem Flop: Anteil am Pot als Mittel über mehrere zufällige Boards, sonst rauscht dieser Wert am stärksten
    float anteilAllin(uint16_t live) {
      uint64_t tot = 0, hand[MAXSP];
      for (int i = 0; i < R.b.r.n; i++) tot |= hand[i] = 1ull << d.c[i][0] | 1ull << d.c[i][1];
      const int B = 8; float su = 0;
      for (int j = 0; j < B; j++) {
        uint64_t m = 0;
        for (int i = 0; i < 5; i++) { int x; do x = z.unter(52); while ((tot | m) >> x & 1); m |= 1ull << x; }
        uint32_t v = wert7(m | hand[ich]); int gleich = 1;
        for (int i = 0; i < R.b.r.n && gleich; i++) if (i != ich && (live >> i & 1)) { uint32_t u = wert7(m | hand[i]); if (u > v) gleich = 0; else if (u == v) gleich++; }
        if (gleich) su += 1.f / gleich;
      }
      return su / B;
    }
    float zahlen(const Ende& t) {
      float mein = -t.put[ich];
      if (!(t.live >> ich & 1)) return mein;
      float pot = 0;
      for (int i = 0; i < R.b.r.n; i++) pot += t.put[i];
      if (t.flop || Baum::zahl(t.live) > 1) pot -= std::min(pot * R.b.r.rake, R.b.r.cap);
      if (!t.flop && Baum::zahl(t.live) > 1) return mein + pot * anteilAllin(t.live);
      int gleich = 1;
      if (Baum::zahl(t.live) > 1) {
        uint32_t v = wert(ich);
        for (int i = 0; i < R.b.r.n; i++) if (i != ich && (t.live >> i & 1)) { uint32_t u = wert(i); if (u > v) return mein; if (u == v) gleich++; }
      }
      return mein + pot / gleich;
    }
    static void strat(const float* q, int n, float* s) {
      float su = 0;
      for (int i = 0; i < n; i++) su += s[i] = q[i] > 0 ? q[i] : 0;
      if (su > 1e-9f) for (int i = 0; i < n; i++) s[i] /= su;
      else for (int i = 0; i < n; i++) s[i] = 1.f / n;
    }
    float lauf(int i) {
      const Knoten& k = R.b.k[i];
      if (k.spieler < 0) return zahlen(R.b.e[k.kind[0]]);
      if (k.na == 1) return lauf(k.kind[0]);
      besucht++;
      int gr = gruppe(k.spieler, k.street);
      float* q = &R.reg[k.ab + size_t(gr) * k.na];
      float s[4];
      strat(q, k.na, s);
      if (k.spieler != ich) {
        float x = z.eins(); int a = 0;
        while (a < k.na - 1 && x >= s[a]) x -= s[a++];
        return lauf(k.kind[a]);
      }
      // Klar schlechte Züge (weit im Minus, werden nicht gespielt) nur jedes zehnte Mal durchrechnen, dann zehnfach zählen: spart Zeit, im Mittel dasselbe.
      // Am Startknoten eines gezielten Durchgangs nie auslassen, dort zählt der EV jeder Aktion.
      float v[4], m = 0, mal[4];
      for (int a = 0; a < k.na; a++) {
        mal[a] = 1;
        if (R.sparen && s[a] <= 0 && q[a] < -3000 && i != start && R.b.k[k.kind[a]].spieler >= 0) mal[a] = z.eins() < 0.1f ? 10.f : 0.f;
        if (mal[a] > 0) { v[a] = lauf(k.kind[a]); m += s[a] * v[a]; }
      }
      for (int a = 0; a < k.na; a++) if (mal[a] > 0) q[a] += mal[a] * (v[a] - m);
      if (k.street == 0 && R.pab[i] != OHNE) {
        Ev* e = &R.ev[R.pab[i] + size_t(gr) * k.na];
        for (int a = 0; a < k.na; a++) if (mal[a] > 0) { double y = v[a] - v[0]; e[a].w += w; e[a].s += w * y; e[a].q += w * y * y; e[a].ww += w * w; }   // gegenüber Fold
      }
      return m;
    }
  };

  // Seltene Entscheidungen (gegen 3-Bet, gegen 4-Bet …) kommen beim normalen Austeilen kaum vor, ihre Werte rauschen dann stark.
  // Deshalb beginnt ein Teil der Durchgänge direkt an solchen Knoten. Die Karten sind genau so verteilt, wie man dort ankommt:
  // Wer schon geraist hat, bekommt seine Hand aus seiner aktuellen Range; wer gefoldet hat, wird zufällig ausgeteilt und nur so oft
  // angenommen, wie er mit dieser Hand foldet. Der Spieler, dessen Züge gerade verbessert werden, hat jede Hand gleich oft (wie sonst auch).
  struct Ziel { int knoten; std::vector<int> wer; std::vector<std::pair<int, int>> weg; };   // wer: für wen gerechnet wird; weg: Knoten, Aktion
  std::vector<Ziel> ziele;   // die ersten ziele1 sind die wichtigen (Spots zu zweit), sie bekommen den Anteil anteil1
  int ziele1 = 0; float anteil1 = 0; int gezielt = 2;
  bool sparen = true;
  struct Lose {   // Ranges am Ziel mit der aktuellen Strategie
    std::vector<float> p[MAXSP]; bool range[MAXSP]; std::vector<double> sum[MAXSP];
  };
  std::vector<Lose> lose;
  static const std::vector<std::array<int, 2>>& alle() {
    static const std::vector<std::array<int, 2>> v = [] { std::vector<std::array<int, 2>> x; for (int a = 1; a < 52; a++) for (int c = 0; c < a; c++) x.push_back({a, c}); return x; }();
    return v;
  }
  void loseBauen() {
    lose.assign(ziele.size(), Lose());
    for (size_t z = 0; z < ziele.size(); z++) {
      Lose& l = lose[z];
      for (int p = 0; p < MAXSP; p++) { l.p[p].assign(169, 1.f); l.range[p] = false; }
      for (auto& w : ziele[z].weg) {
        const Knoten& k = b.k[w.first];
        if (k.aktion[w.second] != 'F') l.range[k.spieler] = true;
        for (int h = 0; h < 169; h++) { float q[4]; Arbeiter::strat(&reg[k.ab + size_t(h) * k.na], k.na, q); l.p[k.spieler][h] *= q[w.second]; }
      }
      for (int p = 0; p < b.r.n; p++) if (l.range[p]) { double s = 0; for (auto& c : alle()) l.sum[p].push_back(s += l.p[p][klasse(c[0], c[1])]); }
    }
  }
  bool zielGeben(Arbeiter& a, const Lose& l) {
    auto& d = a.d;
    uint64_t m = 0;
    auto setze = [&](int p, int x, int y) {
      if ((m >> x & 1) || (m >> y & 1)) return false;
      m |= 1ull << x | 1ull << y; d.c[p][0] = x; d.c[p][1] = y; d.kl[p] = klasse(x, y); d.gr[p][0] = d.gr[p][1] = d.gr[p][2] = -1; d.wert[p] = 0;
      return true;
    };
    for (int p = 0; p < b.r.n; p++) if (p != a.ich && l.range[p]) {
      if (!(l.sum[p].back() > 0)) return false;
      double x = double(a.z.next() >> 11) * 0x1p-53 * l.sum[p].back();
      size_t i = std::min(size_t(std::upper_bound(l.sum[p].begin(), l.sum[p].end(), x) - l.sum[p].begin()), l.sum[p].size() - 1);
      if (!setze(p, alle()[i][0], alle()[i][1])) return false;                 // Karte doppelt: alles neu, sonst wäre die Verteilung schief
    }
    auto karte = [&] { int x; do x = a.z.unter(52); while (m >> x & 1); return x; };
    for (int p = 0; p < b.r.n; p++) if (p == a.ich || !l.range[p]) {           // alle anderen gleichverteilt aus dem Rest
      int x = karte(), y; do y = karte(); while (y == x);
      setze(p, x, y);
      if (p != a.ich && a.z.eins() >= l.p[p][d.kl[p]]) return false;
    }
    for (int i = 0; i < 5; i++) { int x; do x = a.z.unter(52); while (m >> x & 1); m |= 1ull << x; d.board[i] = x; }
    return true;
  }

  // Eigene Wahrscheinlichkeit, den Knoten zu erreichen, mal aktuelle Strategie: genau, ohne Zufall
  void mittel(double w) {
    if (b.pre.empty() || pab[b.pre[0]] == OHNE) return;
    std::vector<float> r(size_t(b.r.n) * 169, 1.f);   // Reichweite aller Spieler
    mittelAb(b.pre[0], w, r);
  }
  void mittelAb(int i, double w, std::vector<float>& r) {
    const Knoten& k = b.k[i];
    if (k.spieler < 0 || k.street || pab[i] == OHNE) return;
    float alt[169], q[169][4]; float* mein = &r[size_t(k.spieler) * 169];
    std::copy(mein, mein + 169, alt);
    for (int h = 0; h < 169; h++) {
      Arbeiter::strat(&reg[k.ab + size_t(h) * k.na], k.na, q[h]);
      for (int a = 0; a < k.na; a++) mix[pab[i] + size_t(h) * k.na + a] += w * alt[h] * q[h][a];
    }
    for (int a = 0; a < k.na; a++) {
      for (int h = 0; h < 169; h++) mein[h] = alt[h] * q[h][a];
      mittelAb(k.kind[a], w, r);
    }
    std::copy(alt, alt + 169, mein);
  }

  // Ein Abschnitt = eine Runde der linearen Gewichtung. Danach zählen alte Werte t/(t+1).
  void rechnen(uint64_t deals, int teile = 10) {
    abschnitt++;
    double t = abschnitt;
    for (int u = 0; u < teile; u++) {
      loseBauen();
      std::vector<std::thread> th;
      for (int c = 0; c < kerne; c++) th.emplace_back([&, c, u] {
        Arbeiter a(*this, saat * 1000003ull + uint64_t(abschnitt) * 10007ull + uint64_t(u) * 131ull + c * 7919ull);
        a.w = t;
        for (uint64_t i = 0; i < deals / teile / kerne; i++) {
          a.geben();
          for (a.ich = 0; a.ich < b.r.n; a.ich++) a.lauf(0);
          for (int j = 0; j < gezielt && !ziele.empty(); j++) {   // gezielte Durchgänge je normal ausgeteilter Runde
            int z = a.z.eins() < anteil1 ? a.z.unter(ziele1) : a.z.unter(int(ziele.size()));
            a.ich = ziele[z].wer[a.z.unter(int(ziele[z].wer.size()))];
            for (int v = 0; v < 200; v++) if (zielGeben(a, lose[z])) { a.start = ziele[z].knoten; a.lauf(a.start); a.start = -1; break; }
          }
        }
      });
      for (auto& x : th) x.join();
      mittel(t);
    }
    haende += deals / teile / kerne * teile * kerne;
    float f = float(t / (t + 1));
    parallel(kerne, 64, [&](int j) { size_t n = reg.size(); for (size_t i = n * j / 64; i < n * (j + 1) / 64; i++) reg[i] *= f; });
  }
  void neuerDurchschnitt() { std::fill(mix.begin(), mix.end(), 0); std::fill(ev.begin(), ev.end(), Ev()); }

  // Zufallsfehler des EV (Standardfehler in bb)
  double fehler(size_t i) const {
    const Ev& e = ev[i]; if (!(e.w > 0)) return 0;
    double m = e.s / e.w; return std::sqrt(std::max(0.0, e.q / e.w - m * m) * e.ww) / e.w;
  }
  void strategie(int i, int h, double* s) const {
    const Knoten& k = b.k[i]; double su = 0;
    const double* q = &mix[pab[i] + size_t(h) * k.na];
    for (int a = 0; a < k.na; a++) su += q[a];
    for (int a = 0; a < k.na; a++) s[a] = su > 0 ? q[a] / su : -1;
  }
};

inline int kombos(int h) { int a = h / 13, b = h % 13; return a == b ? 6 : a < b ? 4 : 12; }
inline std::string handName(int h) {
  static const char* R = "AKQJT98765432"; int a = h / 13, b = h % 13;
  if (a == b) return std::string(2, R[a]);
  return a < b ? std::string{R[a], R[b], 's'} : std::string{R[b], R[a], 'o'};
}

}  // namespace pre
