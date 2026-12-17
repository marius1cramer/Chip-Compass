#include "solver.hpp"
#include <cstdlib>
#include <algorithm>
#include <cstring>
#include <cmath>
#include <unordered_map>
#include <numeric>
#include <memory>
#ifdef _OPENMP
#include <omp.h>
#endif

namespace pt {

static inline uint64_t bit(int c) { return 1ull << c; }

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

Solver::Solver(const Spot& s) : s_(s) {
  uint64_t bm = 0;
  for (int c : s_.board) bm |= bit(c);
  for (int p = 0; p < 2; p++)
    for (auto& h : s_.range[p])
      if (h.w > 0 && !(bm & (bit(h.c1) | bit(h.c2))) && h.c1 != h.c2) h_[p].push_back(h);
  pot0_ = s_.pot;
  double stack[2] = {s_.stack[0], s_.stack[1]}, bet[2] = {s_.bet[0], s_.bet[1]}, spent[2] = {0, 0};
  int street = int(s_.board.size()) - 3;
  nodes_.reserve(1 << 16);
  build(street, bm, s_.pot, stack, bet, spent, s_.toAct, s_.raises, s_.checked, false, true);
  // Speicher für Regrets und Strategiesummen
  size_t off = 0; int np = 0;
  for (auto& n : nodes_)
    if (n.type == Node::PLAYER) { n.mem = off; n.pid = np++; off += size_t(n.num) * h_[n.player].size(); }
  regret_.assign(off, 0);
  ssum_.assign(off, 0);
  scale_.assign(size_t(np) * 2, 0.f);
  nodes_.shrink_to_fit(); children_.shrink_to_fit();
  prepareShowdowns();
  prepareEquity();
  for (int p = 0; p < 2; p++) {
    std::vector<int> idx(52 * 52, -1);
    for (size_t j = 0; j < h_[1 - p].size(); j++) { auto& o = h_[1 - p][j]; idx[o.c1 * 52 + o.c2] = idx[o.c2 * 52 + o.c1] = int(j); }
    same_[p].resize(h_[p].size());
    for (size_t i = 0; i < h_[p].size(); i++) same_[p][i] = idx[h_[p][i].c1 * 52 + h_[p][i].c2];
    for (size_t i = 0; i < h_[p].size(); i++) { cardHands_[p][h_[p][i].c1].push_back(int(i)); cardHands_[p][h_[p][i].c2].push_back(int(i)); }
  }
  for (auto& b : g_arena.blocks) (void)b;
}

int Solver::board5Index(uint64_t mask) {
  for (size_t i = 0; i < b5mask_.size(); i++) if (b5mask_[i] == mask) return int(i);
  b5mask_.push_back(mask);
  return int(b5mask_.size()) - 1;
}

int Solver::addChance(int street, uint64_t bmask, double pot0, const double* stack, double* spent, bool allinRun) {
  int ni = int(nodes_.size());
  nodes_.push_back(Node{});
  {
    Node& n = nodes_[ni];
    n.type = Node::CHANCE; n.street = uint8_t(street); n.spent[0] = spent[0]; n.spent[1] = spent[1]; n.boardMask = bmask;
  }
  std::vector<int> kids, cards;
  std::vector<float> cw;
  // Karten (ggf. gebündelt): Farben mit ≥2 Karten auf dem Board bleiben einzeln, die übrigen
  // Farben eines Rangs werden zu einer Karte mit Gewicht zusammengefasst (Farbe rotiert je Rang)
  std::vector<std::pair<int, float>> deal;
  if (street == 1 && s_.bundleTurn && !allinRun) {
    int sc[4] = {0, 0, 0, 0};
    for (int c = 0; c < 52; c++) if (bmask & bit(c)) sc[c & 3]++;
    for (int r = 0; r < 13; r++) {
      std::vector<int> grp;
      for (int u = 0; u < 4; u++) {
        int c = r * 4 + u;
        if (bmask & bit(c)) continue;
        if (sc[u] >= 2) deal.push_back({c, 1.f}); else grp.push_back(c);
      }
      if (!grp.empty()) deal.push_back({grp[r % grp.size()], float(grp.size())});
    }
  } else {
    for (int c = 0; c < 52; c++) if (!(bmask & bit(c))) deal.push_back({c, 1.f});
  }
  bool weighted = false;
  for (auto& d : deal) if (d.second != 1.f) weighted = true;
  for (auto& d : deal) {
    int c = d.first;
    uint64_t nb = bmask | bit(c);
    int k;
    if (allinRun) {
      if (street == 2) {
        k = int(nodes_.size()); nodes_.push_back(Node{});
        Node& t = nodes_[k]; t.type = Node::SHOWDOWN; t.street = 2; t.spent[0] = spent[0]; t.spent[1] = spent[1];
        t.boardMask = nb; t.board5 = board5Index(nb);
      } else {
        k = addChance(street + 1, nb, pot0, stack, spent, true);
      }
    } else {
      double bet0[2] = {0, 0};
      k = build(street, nb, pot0, stack, bet0, spent, 0, 0, false, false, false);
    }
    kids.push_back(k); cards.push_back(c); cw.push_back(d.second);
  }
  Node& n = nodes_[ni];
  n.first = int(children_.size()); n.num = int(kids.size()); n.cards = cards;
  if (weighted) n.cw = cw;
  children_.insert(children_.end(), kids.begin(), kids.end());
  return ni;
}

int Solver::build(int street, uint64_t bmask, double pot0, const double* stackIn, const double* betIn, double* spentIn,
                  int me, int raises, bool checked, bool allinRun, bool root) {
  (void)allinRun;
  int ni = int(nodes_.size());
  nodes_.push_back(Node{});
  {
    Node& n = nodes_[ni];
    n.type = Node::PLAYER; n.player = int8_t(me); n.street = uint8_t(street);
    n.spent[0] = spentIn[0]; n.spent[1] = spentIn[1]; n.boardMask = bmask;
  }
  const int op = 1 - me;
  const double curPot = pot0 + spentIn[0] + spentIn[1];
  const double toCall = std::max(0.0, betIn[op] - betIn[me]);
  const double capTo = std::min(betIn[me] + stackIn[me], betIn[op] + stackIn[op]);  // effektives All-in (Gesamtbetrag Street)
  const auto& cfg = s_.cfg;
  std::vector<Act> acts;
  if (root && !s_.rootActs.empty()) {
    acts = s_.rootActs;
  } else if (toCall > 1e-9) {
    acts.push_back({0, 0});
    acts.push_back({2, 0});
    if (raises < cfg.maxRaises && stackIn[me] > toCall + 1e-9 && stackIn[op] > 1e-9) {
      std::vector<double> tos;
      const bool small = cfg.raise[street].empty() && toCall <= 0.2 * (curPot - toCall) + 1e-9;
      for (double x : small ? cfg.raiseSmall : cfg.raise[street]) {
        double to = betIn[op] + x * (curPot + toCall);
        if (to - betIn[me] >= cfg.allinThresh * stackIn[me] + toCall * 0 || to >= capTo) to = capTo;
        tos.push_back(to);
      }
      if (cfg.addAllin) tos.push_back(capTo);
      std::sort(tos.begin(), tos.end());
      tos.erase(std::unique(tos.begin(), tos.end(), [](double a, double b) { return std::fabs(a - b) < 1e-6; }), tos.end());
      for (double to : tos) if (to > betIn[op] + 1e-9) acts.push_back({4, to});
    }
  } else {
    acts.push_back({1, 0});
    if (stackIn[me] > 1e-9 && stackIn[op] > 1e-9) {
      std::vector<double> tos;
      for (double x : cfg.bet[street]) {
        double to = betIn[me] + x * curPot;
        if (to - betIn[me] >= cfg.allinThresh * stackIn[me] || to >= capTo) to = capTo;
        tos.push_back(to);
      }
      if (cfg.addAllin) tos.push_back(capTo);
      std::sort(tos.begin(), tos.end());
      tos.erase(std::unique(tos.begin(), tos.end(), [](double a, double b) { return std::fabs(a - b) < 1e-6; }), tos.end());
      for (double to : tos) if (to > betIn[me] + 1e-9) acts.push_back({3, to - betIn[me]});
    }
  }
  std::vector<int> kids;
  for (const Act& a : acts) {
    double stack[2] = {stackIn[0], stackIn[1]}, bet[2] = {betIn[0], betIn[1]}, spent[2] = {spentIn[0], spentIn[1]};
    int k = -1;
    auto streetEnd = [&]() -> int {
      if (street == 2) {
        int t = int(nodes_.size()); nodes_.push_back(Node{});
        Node& n = nodes_[t]; n.type = Node::SHOWDOWN; n.street = 2; n.spent[0] = spent[0]; n.spent[1] = spent[1];
        n.boardMask = bmask; n.board5 = board5Index(bmask);
        return t;
      }
      bool allin = stack[0] < 1e-9 || stack[1] < 1e-9;
      if (allin) {  // All-in vor dem River: direkt über die Equity-Matrix auswerten
        int t = int(nodes_.size()); nodes_.push_back(Node{});
        Node& n = nodes_[t]; n.type = Node::ALLIN; n.street = uint8_t(street); n.spent[0] = spent[0]; n.spent[1] = spent[1];
        n.boardMask = bmask; n.board5 = eqIndex(bmask);
        return t;
      }
      return addChance(street + 1, bmask, pot0, stack, spent, false);
    };
    if (a.kind == 0) {  // Fold
      k = int(nodes_.size()); nodes_.push_back(Node{});
      Node& n = nodes_[k]; n.type = Node::FOLD; n.player = int8_t(me); n.street = uint8_t(street);
      n.spent[0] = spent[0]; n.spent[1] = spent[1]; n.boardMask = bmask;
    } else if (a.kind == 1) {  // Check
      if (checked) k = streetEnd();
      else k = build(street, bmask, pot0, stack, bet, spent, op, raises, true, false, false);
    } else if (a.kind == 2) {  // Call
      double c = std::min(toCall, stack[me]);
      stack[me] -= c; bet[me] += c; spent[me] += c;
      if (bet[op] > bet[me] + 1e-9) {  // Call-All-in mit weniger Chips: Rest zurück
        double ref = bet[op] - bet[me];
        bet[op] -= ref; spent[op] -= ref; stack[op] += ref;
      }
      k = streetEnd();
    } else {  // Bet / Raise
      double to = a.kind == 3 ? bet[me] + a.amt : a.amt;
      to = std::min(to, bet[me] + stack[me]);
      double add = to - bet[me];
      stack[me] -= add; bet[me] = to; spent[me] += add;
      k = build(street, bmask, pot0, stack, bet, spent, op, a.kind == 4 ? raises + 1 : raises, false, false, false);
    }
    kids.push_back(k);
  }
  Node& n = nodes_[ni];
  n.acts = acts; n.first = int(children_.size()); n.num = int(kids.size());
  children_.insert(children_.end(), kids.begin(), kids.end());
  return ni;
}

int Solver::eqIndex(uint64_t mask) {
  for (size_t i = 0; i < eqMask_.size(); i++) if (eqMask_[i] == mask) return int(i);
  eqMask_.push_back(mask);
  return int(eqMask_.size()) - 1;
}

// Equity je Handpaar über alle Runouts (Sieg 1, Split 0,5), nur für All-in vor dem River
void Solver::prepareEquity() {
  eqMat_[0].resize(eqMask_.size()); eqMat_[1].resize(eqMask_.size());
  const auto &A = h_[0], &B = h_[1];
  const size_t nA = A.size(), nB = B.size();
  for (size_t e = 0; e < eqMask_.size(); e++) {
    uint64_t bm = eqMask_[e];
    int nb = __builtin_popcountll(bm);
    std::vector<int> deck;
    for (int c = 0; c < 52; c++) if (!(bm & bit(c))) deck.push_back(c);
    std::vector<uint64_t> runs;
    if (nb == 4) for (int c : deck) runs.push_back(bm | bit(c));
    else for (size_t x = 0; x < deck.size(); x++) for (size_t y = x + 1; y < deck.size(); y++) runs.push_back(bm | bit(deck[x]) | bit(deck[y]));
    std::vector<double> win(nA * nB, 0.0), cnt(nA * nB, 0.0);
    #pragma omp parallel
    {
      std::vector<double> w(nA * nB, 0.0), c(nA * nB, 0.0);
      std::vector<uint32_t> sa(nA), sb(nB);
      #pragma omp for schedule(dynamic, 8)
      for (long r = 0; r < long(runs.size()); r++) {
        uint64_t m = runs[r];
        for (size_t i = 0; i < nA; i++) { uint64_t hm = bit(A[i].c1) | bit(A[i].c2); sa[i] = (hm & m) ? 0 : evalMask(m | hm) + 1; }
        for (size_t j = 0; j < nB; j++) { uint64_t hm = bit(B[j].c1) | bit(B[j].c2); sb[j] = (hm & m) ? 0 : evalMask(m | hm) + 1; }
        for (size_t i = 0; i < nA; i++) {
          if (!sa[i]) continue;
          uint64_t hi = bit(A[i].c1) | bit(A[i].c2);
          for (size_t j = 0; j < nB; j++) {
            if (!sb[j] || (hi & (bit(B[j].c1) | bit(B[j].c2)))) continue;
            size_t k = i * nB + j; c[k] += 1; w[k] += sa[i] > sb[j] ? 1.0 : sa[i] == sb[j] ? 0.5 : 0.0;
          }
        }
      }
      #pragma omp critical
      for (size_t k = 0; k < nA * nB; k++) { win[k] += w[k]; cnt[k] += c[k]; }
    }
    auto& M0 = eqMat_[0][e];
    auto& M1 = eqMat_[1][e];
    M0.assign(nA * nB, 0.f); M1.assign(nA * nB, 0.f);
    for (size_t i = 0; i < nA; i++)
      for (size_t j = 0; j < nB; j++) {
        size_t k = i * nB + j;
        if (cnt[k] > 0) { M0[k] = float(win[k] / cnt[k]); M1[j * nA + i] = 1.f - M0[k]; }
      }
  }
}

void Solver::terminalAllin(const Node& n, int trav, const float* reach, float* out) {
  // Wert = Pot × Σ r·Equity − Einsatz × Σ r (nur Hände ohne Kartenkonflikt)
  const auto& M = eqMat_[trav][n.board5];
  const int op = 1 - trav;
  const auto& H = h_[trav];
  const auto& O = h_[op];
  const size_t nT = H.size(), nO = O.size();
  const float potTot = float(pot0_ + n.spent[0] + n.spent[1]), sp = float(n.spent[trav]);
  float cardSum[52] = {0}, total = 0;
  for (size_t j = 0; j < nO; j++) { float r = reach[j]; total += r; cardSum[O[j].c1] += r; cardSum[O[j].c2] += r; }
  const auto& SM = same_[trav];
  for (size_t i = 0; i < nT; i++) {
    if (n.boardMask & (bit(H[i].c1) | bit(H[i].c2))) { out[i] = 0; continue; }
    const float* row = M.data() + i * nO;
    float e = 0;
    #pragma omp simd reduction(+:e)
    for (size_t j = 0; j < nO; j++) e += reach[j] * row[j];
    float valid = total - cardSum[H[i].c1] - cardSum[H[i].c2] + (SM[i] >= 0 ? reach[SM[i]] : 0.f);
    out[i] = potTot * e - sp * valid;
  }
}

void Solver::prepareShowdowns() {
  b5_.resize(b5mask_.size());
  #pragma omp parallel for schedule(dynamic, 16)
  for (int b = 0; b < int(b5mask_.size()); b++) {
    uint64_t m = b5mask_[b];
    std::vector<std::pair<uint32_t, int>> tmp[2];
    std::vector<uint32_t> all;
    for (int p = 0; p < 2; p++)
      for (size_t i = 0; i < h_[p].size(); i++) {
        uint64_t hm = bit(h_[p][i].c1) | bit(h_[p][i].c2);
        if (hm & m) continue;
        uint32_t st = evalMask(m | hm);
        tmp[p].push_back({st, int(i)}); all.push_back(st);
      }
    std::sort(all.begin(), all.end()); all.erase(std::unique(all.begin(), all.end()), all.end());
    for (int p = 0; p < 2; p++) {
      auto& v = b5_[b].sorted[p];
      v.clear(); v.reserve(tmp[p].size());
      std::sort(tmp[p].begin(), tmp[p].end());
      for (auto& x : tmp[p]) {
        uint16_t rk = uint16_t(std::lower_bound(all.begin(), all.end(), x.first) - all.begin());
        v.push_back({uint16_t(x.second), rk, uint8_t(h_[p][x.second].c1), uint8_t(h_[p][x.second].c2)});
      }
      v.shrink_to_fit();
    }
  }
}

// Summe der Gegner-Reach ohne Hände, die Karten mit Hand i teilen
void Solver::terminalFold(const Node& n, int trav, const float* reach, float* out) {
  const int op = 1 - trav;
  const auto& H = h_[trav];
  const auto& O = h_[op];
  float cardSum[52] = {0}, total = 0;
  for (size_t j = 0; j < O.size(); j++) { float r = reach[j]; total += r; cardSum[O[j].c1] += r; cardSum[O[j].c2] += r; }
  const float u = float(n.player == trav ? -n.spent[trav] : pot0_ + n.spent[op]);
  // identische Kombo beim Gegner wird zweimal abgezogen → einmal zurückaddieren
  const auto& SM = same_[trav];
  const uint64_t bm = n.boardMask;
  for (size_t i = 0; i < H.size(); i++) {
    float s = total - cardSum[H[i].c1] - cardSum[H[i].c2] + (SM[i] >= 0 ? reach[SM[i]] : 0.f);
    out[i] = (bm & (bit(H[i].c1) | bit(H[i].c2))) ? 0.f : u * s;
  }
}

void Solver::terminalShow(const Node& n, int trav, const float* reach, float* out) {
  // Ein Durchlauf aufsteigend: zwei Zeiger (< und ≤) mit Kartenblockern; Gegner-Reach nur einmal eingesammelt.
  const int op = 1 - trav;
  const auto& B = b5_[n.board5];
  const auto& T = B.sorted[trav];
  const auto& O = B.sorted[op];
  const float win = float(pot0_ + n.spent[op]), lose = float(-n.spent[trav]);
  const float tie = float((pot0_ + n.spent[0] + n.spent[1]) / 2 - n.spent[trav]);
  std::fill(out, out + h_[trav].size(), 0.f);
  const size_t nT = T.size(), nO = O.size();
  ArenaScope as;
  float* ro = g_arena.get(nO);
  for (size_t k = 0; k < nO; k++) ro[k] = reach[O[k].idx];
  float* W = g_arena.get(nT); float* E = g_arena.get(nT);
  float accL = 0, accE = 0, csL[52] = {0}, csE[52] = {0};
  size_t k1 = 0, k2 = 0;
  const auto& SM = same_[trav];
  for (size_t a = 0; a < nT; a++) {
    const auto& t = T[a];
    while (k1 < nO && O[k1].rk < t.rk) { float r = ro[k1]; accL += r; csL[O[k1].c1] += r; csL[O[k1].c2] += r; k1++; }
    while (k2 < nO && O[k2].rk <= t.rk) { float r = ro[k2]; accE += r; csE[O[k2].c1] += r; csE[O[k2].c2] += r; k2++; }
    int j = SM[t.idx];
    W[a] = accL - csL[t.c1] - csL[t.c2];
    E[a] = accE - csE[t.c1] - csE[t.c2] + (j >= 0 ? reach[j] : 0.f);   // ≤, ohne Blocker
  }
  for (; k2 < nO; k2++) { float r = ro[k2]; accE += r; csE[O[k2].c1] += r; csE[O[k2].c2] += r; }
  for (size_t a = 0; a < nT; a++) {
    const auto& t = T[a];
    int j = SM[t.idx];
    float all = accE - csE[t.c1] - csE[t.c2] + (j >= 0 ? reach[j] : 0.f);
    float Tt = E[a] - W[a]; if (Tt < 0) Tt = 0;
    float L = all - E[a]; if (L < 0) L = 0;
    out[t.idx] = win * W[a] + lose * L + tie * Tt;
  }
}

// 16-Bit-Speicher: Wert = q * scale / 32767
static inline void decode(const int16_t* q, float scale, float* out, size_t n) {
  const float f = scale / 32767.f;
  #pragma omp simd
  for (size_t i = 0; i < n; i++) out[i] = q[i] * f;
}
// Hände, die einen Knoten selbst (fast) nie erreichen, haben keine Durchschnittsstrategie (16-Bit-Summe = 0).
// Statt gleichverteilt zu spielen (würde z. B. den EV von selten gewählten Aktionen stark verfälschen) nehmen sie die
// aktuelle Strategie aus den Regrets; ohne positiven Regret die Aktion mit dem höchsten Regret.
static void fallbackFromRegret(float* sig, const float* sum, float thr, const float* R, int A, int np) {
  for (int i = 0; i < np; i++) {
    if (sum[i] > thr) continue;
    float ps = 0; int best = 0;
    for (int a = 0; a < A; a++) { float r = R[size_t(a) * np + i]; if (r > 0) ps += r; if (r > R[size_t(best) * np + i]) best = a; }
    for (int a = 0; a < A; a++) { float r = R[size_t(a) * np + i]; sig[size_t(a) * np + i] = ps > 0 ? std::max(r, 0.f) / ps : (a == best ? 1.f : 0.f); }
  }
}
static inline float encode(const float* x, int16_t* q, size_t n) {
  float m = 0;
  #pragma omp simd reduction(max:m)
  for (size_t i = 0; i < n; i++) m = std::max(m, std::fabs(x[i]));
  if (m == 0) { std::fill(q, q + n, int16_t(0)); return 0.f; }
  const float f = 32767.f / m;
  #pragma omp simd
  for (size_t i = 0; i < n; i++) { float y = x[i] * f; q[i] = int16_t(y + (y >= 0 ? 0.5f : -0.5f)); }
  return m;
}

void Solver::walk(int ni, int trav, const float* reach, float* out, Mode mode, float wpos, float wneg, float wstrat) {
  const Node& n = nodes_[ni];
  const int nT = int(h_[trav].size()), nO = int(h_[1 - trav].size());
  if (n.type == Node::FOLD) { terminalFold(n, trav, reach, out); return; }
  if (n.type == Node::SHOWDOWN) { terminalShow(n, trav, reach, out); return; }
  if (n.type == Node::ALLIN) { terminalAllin(n, trav, reach, out); return; }
  if (n.type == Node::CHANCE) {
    std::fill(out, out + nT, 0.f);
    const auto& O = h_[1 - trav];
    const auto& Hh = h_[trav];
    int nc = n.num;
    const bool wt = !n.cw.empty();
    double wsum = nc;
    if (wt) { wsum = 0; for (float x : n.cw) wsum += x; }
    double scale = 1.0 / std::max(1.0, wsum - 4);
    // Chance-Sampling (nur Training): K zufällige Karten, hochskaliert auf alle
    int K = (mode == TRAIN && sampleK[n.street] > 0 && sampleK[n.street] < nc) ? sampleK[n.street] : nc;
    static thread_local uint64_t rng = 0x9E3779B97F4A7C15ull ^ uint64_t(reinterpret_cast<uintptr_t>(&rng));
    int pick[64];
    for (int k = 0; k < nc; k++) pick[k] = k;
    if (K < nc) {
      for (int k = 0; k < K; k++) {
        rng ^= rng << 13; rng ^= rng >> 7; rng ^= rng << 17;
        int x = k + int(rng % uint64_t(nc - k)); std::swap(pick[k], pick[x]);
      }
      scale *= double(nc) / K;
    }
    // Parallel: die oberste Chance-Ebene als Aufgaben; gibt es weniger Karten als Threads (gebündelter Flop),
    // werden die Chance-Knoten darunter (River) ebenfalls als Aufgaben verteilt.
    int par = 0;   // 1 = oberste Ebene, 2 = verschachtelt
#ifdef _OPENMP
    if (threads != 1) {
      if (!omp_in_parallel()) par = 1;
      else if (nestPar_ && omp_get_level() == 1) par = 2;
    }
#endif
    if (par) {
      std::vector<std::vector<float>> res(K);
      auto one = [&](int kk) {
        int k = pick[kk], c = n.cards[k];
        std::vector<float> r(reach, reach + nO);
        for (int j : cardHands_[1 - trav][c]) r[j] = 0;
        res[kk].assign(nT, 0.f);
        walk(children_[n.first + k], trav, r.data(), res[kk].data(), mode, wpos, wneg, wstrat);
      };
#ifdef _OPENMP
      if (par == 1) {
        int nthr = threads > 0 ? threads : omp_get_max_threads();
        nestPar_ = K < nthr + nthr / 2;   // nur wenn die oberste Ebene die Threads nicht füllt
        if (!nestPar_) {
          #pragma omp parallel for schedule(dynamic, 1) num_threads(nthr)
          for (int kk = 0; kk < K; kk++) one(kk);
        } else
        #pragma omp parallel num_threads(nthr)
        #pragma omp single
        {
          for (int kk = 0; kk < K; kk++) {
            #pragma omp task firstprivate(kk) shared(one)
            one(kk);
          }
          #pragma omp taskwait
        }
      } else {
        for (int kk = 0; kk < K; kk++) {
          #pragma omp task firstprivate(kk) shared(one)
          one(kk);
        }
        #pragma omp taskwait
      }
#endif
      // Hände mit der ausgeteilten Karte haben im Teilbaum überall den Wert 0 (Board-Konflikt), daher ohne Prüfung addieren
      for (int kk = 0; kk < K; kk++) {
        float w = wt ? n.cw[pick[kk]] : 1.f;
        const float* rv = res[kk].data();
        #pragma omp simd
        for (int i = 0; i < nT; i++) out[i] += w * rv[i];
      }
    } else {
      ArenaScope as;
      float* r = g_arena.get(nO); float* v = g_arena.get(nT);
      for (int kk = 0; kk < K; kk++) {
        int k = pick[kk], c = n.cards[k];
        std::memcpy(r, reach, sizeof(float) * nO);
        for (int j : cardHands_[1 - trav][c]) r[j] = 0;
        walk(children_[n.first + k], trav, r, v, mode, wpos, wneg, wstrat);
        float w = wt ? n.cw[k] : 1.f;
        #pragma omp simd
        for (int i = 0; i < nT; i++) out[i] += w * v[i];
      }
    }
    if (!wt) { for (int i = 0; i < nT; i++) out[i] = float(out[i] * scale); return; }
    // gebündelt: je Hand normieren (eine eigene Stellvertreter-Karte blockiert nur 1 echte Karte, nicht das ganze Gewicht)
    for (int i = 0; i < nT; i++) {
      double blocked = 0;
      for (int k = 0; k < nc; k++) if (n.cards[k] == Hh[i].c1 || n.cards[k] == Hh[i].c2) blocked += n.cw[k];
      out[i] = float(out[i] / std::max(1.0, wsum - blocked - 2));
    }
    return;
  }
  // Spielerknoten
  const int A = n.num, p = n.player, np = int(h_[p].size());
  ArenaScope as;
  const size_t sz = size_t(A) * np;
  int16_t* Rq = regret_.data() + n.mem;
  int16_t* Sq = ssum_.data() + n.mem;
  float* R = g_arena.get(sz);
  float* S = g_arena.get(sz);
  // nur entpacken, was gebraucht wird
  const bool own = p == trav;
  if (mode == TRAIN) decode(Rq, scale_[2 * n.pid], R, sz);
  if ((own && mode == EVAL) || (!own && mode != BR) || (!own && mode == BR)) decode(Sq, scale_[2 * n.pid + 1], S, sz);
  float* sig = g_arena.get(sz);
  // Regret-Matching bzw. Durchschnittsstrategie, spaltenweise (vektorisierbar)
  float* sum = g_arena.get(np);
  const float invA = 1.f / A;
  auto normalize = [&](const float* src, bool clampPos) {
    std::fill(sum, sum + np, 0.f);
    for (int a = 0; a < A; a++) {
      const float* x = src + size_t(a) * np;
      float* sg = sig + size_t(a) * np;
      #pragma omp simd
      for (int i = 0; i < np; i++) { float v = clampPos ? std::max(x[i], 0.f) : x[i]; sg[i] = v; sum[i] += v; }
    }
    for (int a = 0; a < A; a++) {
      float* sg = sig + size_t(a) * np;
      #pragma omp simd
      for (int i = 0; i < np; i++) sg[i] = sum[i] > 0 ? sg[i] / sum[i] : invA;
    }
  };
  auto current = [&]() { normalize(R, true); };
  auto average = [&]() {
    normalize(S, false);
    const float thr = 8.f * scale_[2 * n.pid + 1] / 32767.f;
    bool need = false;
    for (int i = 0; i < np && !need; i++) need = sum[i] <= thr;
    if (!need) return;
    float* Rc = g_arena.get(sz);
    decode(Rq, scale_[2 * n.pid], Rc, sz);
    fallbackFromRegret(sig, sum, thr, Rc, A, np);
  };
  if (p == trav) {
    if (mode == TRAIN) current(); else if (mode == EVAL) average();
    float* v = g_arena.get(size_t(A) * nT);
    for (int a = 0; a < A; a++) walk(children_[n.first + a], trav, reach, v + size_t(a) * nT, mode, wpos, wneg, wstrat);
    if (mode == BR) {
      for (int i = 0; i < nT; i++) {
        float m = v[i];
        for (int a = 1; a < A; a++) m = std::max(m, v[a * nT + i]);
        out[i] = m;
      }
      return;
    }
    std::fill(out, out + nT, 0.f);
    for (int a = 0; a < A; a++) {
      const float* sg = sig + size_t(a) * nT; const float* va = v + size_t(a) * nT;
      #pragma omp simd
      for (int i = 0; i < nT; i++) out[i] += sg[i] * va[i];
    }
    if (mode == TRAIN) {
      for (int a = 0; a < A; a++) {
        float* ra = R + size_t(a) * nT; const float* va = v + size_t(a) * nT;
        #pragma omp simd
        for (int i = 0; i < nT; i++) { float r = ra[i]; ra[i] = r * (r > 0 ? wpos : wneg) + (va[i] - out[i]); }
      }
      scale_[2 * n.pid] = encode(R, Rq, sz);
    }
    return;
  }
  // Gegner am Zug
  if (mode == TRAIN) current(); else average();
  if (mode == BR && p == popVil_) popAdjust(n, p, reach, sig);   // Drill-Exploits: Gegner spielt wie die Population
  std::fill(out, out + nT, 0.f);
  float* r = g_arena.get(nO); float* v = g_arena.get(nT);
  for (int a = 0; a < A; a++) {
    const float* sg = sig + size_t(a) * nO;
    float mx = 0;
    #pragma omp simd reduction(max:mx)
    for (int j = 0; j < nO; j++) { r[j] = reach[j] * sg[j]; mx = std::max(mx, r[j]); }
    const bool any = mx > 0;
    if (!any && mode != BR) continue;  // Pfad ohne Gegner-Reach trägt nichts bei
    walk(children_[n.first + a], trav, r, v, mode, wpos, wneg, wstrat);
    #pragma omp simd
    for (int i = 0; i < nT; i++) out[i] += v[i];
  }
  if (mode == TRAIN) {
    for (int a = 0; a < A; a++) {
      float* sa = S + size_t(a) * nO; const float* sg = sig + size_t(a) * nO;
      #pragma omp simd
      for (int j = 0; j < nO; j++) sa[j] = sa[j] * wstrat + reach[j] * sg[j];
    }
    scale_[2 * n.pid + 1] = encode(S, Sq, sz);
  }
}

void Solver::iterate(int n) {
  for (int k = 0; k < n && !stop; k++) {
    t_++;
    double t = t_;
    float wpos = float(std::pow(t, 1.5) / (std::pow(t, 1.5) + 1));
    float wneg = 0.5f;
    float wstrat = float(std::pow((t - 1) / t, 4.0));   // γ = 4: in Tests ~15 % weniger Iterationen als γ = 2
    for (int trav = 0; trav < 2; trav++) {
      int op = 1 - trav;
      std::vector<float> reach(h_[op].size()), out(h_[trav].size());
      for (size_t j = 0; j < h_[op].size(); j++) reach[j] = h_[op][j].w;
      walk(0, trav, reach.data(), out.data(), TRAIN, wpos, wneg, wstrat);
    }
  }
}

double Solver::exploitability() {
  double pairW = 0;
  for (auto& a : h_[0]) for (auto& b : h_[1])
    if (a.c1 != b.c1 && a.c1 != b.c2 && a.c2 != b.c1 && a.c2 != b.c2) pairW += double(a.w) * b.w;
  if (pairW <= 0) return 0;
  double br[2];
  for (int trav = 0; trav < 2; trav++) {
    int op = 1 - trav;
    std::vector<float> reach(h_[op].size()), out(h_[trav].size());
    for (size_t j = 0; j < h_[op].size(); j++) reach[j] = h_[op][j].w;
    walk(0, trav, reach.data(), out.data(), BR, 0, 0, 0);
    double v = 0;
    for (size_t i = 0; i < h_[trav].size(); i++) v += double(h_[trav][i].w) * out[i];
    br[trav] = v / pairW;
  }
  return (br[0] + br[1] - pot0_) / 2 / pot0_ * 100;
}

std::vector<std::vector<float>> Solver::strategyAt(int ni) const {
  const Node& n = nodes_[ni];
  int A = n.num, np = int(h_[n.player].size());
  std::vector<float> S(size_t(A) * np), R(size_t(A) * np), sig(size_t(A) * np), sm(np, 0.f);
  decode(ssum_.data() + n.mem, scale_[2 * n.pid + 1], S.data(), S.size());
  decode(regret_.data() + n.mem, scale_[2 * n.pid], R.data(), R.size());
  for (int i = 0; i < np; i++) {
    double sum = 0;
    for (int a = 0; a < A; a++) sum += S[a * np + i];
    sm[i] = float(sum);
    for (int a = 0; a < A; a++) sig[a * np + i] = sum > 0 ? float(S[a * np + i] / sum) : 1.f / A;
  }
  fallbackFromRegret(sig.data(), sm.data(), 8.f * scale_[2 * n.pid + 1] / 32767.f, R.data(), A, np);
  std::vector<std::vector<float>> out(A, std::vector<float>(np));
  for (int a = 0; a < A; a++) for (int i = 0; i < np; i++) out[a][i] = sig[size_t(a) * np + i];
  return out;
}

void Solver::equity(const std::vector<int>& board, const std::vector<float>* reach, std::vector<float>* eq) {
  uint64_t bm = 0;
  for (int c : board) bm |= bit(c);
  std::shared_ptr<EqCache> C;
  {
    std::lock_guard<std::mutex> lk(eqMx_);
    auto it = eqCache_.find(bm);
    if (it != eqCache_.end()) C = it->second;
  }
  if (!C) {
    C = std::make_shared<EqCache>();
    int need = 5 - int(board.size());
    std::vector<int> rest;
    for (int c = 0; c < 52; c++) if (!(bm >> c & 1)) rest.push_back(c);
    if (need == 0) C->runs.push_back(bm);
    else if (need == 1) for (int c : rest) C->runs.push_back(bm | bit(c));
    else for (size_t a = 0; a < rest.size(); a++) for (size_t b = a + 1; b < rest.size(); b++) C->runs.push_back(bm | bit(rest[a]) | bit(rest[b]));
    size_t R = C->runs.size();
    for (int p = 0; p < 2; p++) { C->rk[p].resize(R); C->ord[p].resize(R); }
    #pragma omp parallel for schedule(dynamic, 8)
    for (long r = 0; r < long(R); r++) {
      uint64_t m = C->runs[r];
      for (int p = 0; p < 2; p++) {
        const auto& H = h_[p];
        auto& rk = C->rk[p][r]; rk.resize(H.size());
        for (size_t i = 0; i < H.size(); i++) {
          uint64_t hm = bit(H[i].c1) | bit(H[i].c2);
          rk[i] = (m & hm) ? 0 : evalMask(m | hm) + 1;   // 0 = Konflikt mit dem Board
        }
        auto& od = C->ord[p][r]; od.resize(H.size());
        std::iota(od.begin(), od.end(), 0);
        std::sort(od.begin(), od.end(), [&](uint16_t x, uint16_t y) { return rk[x] < rk[y]; });
      }
    }
    std::lock_guard<std::mutex> lk(eqMx_);
    if (eqCache_.size() > 24) eqCache_.clear();
    eqCache_[bm] = C;
  }
  size_t R = C->runs.size();
  for (int p = 0; p < 2; p++) {
    const int op = 1 - p;
    const auto& H = h_[p]; const auto& O = h_[op];
    const float* rO = reach[op].data();
    std::vector<double> num(H.size(), 0), den(H.size(), 0);
    #pragma omp parallel
    {
      std::vector<double> ln(H.size(), 0), ld(H.size(), 0);
      #pragma omp for schedule(dynamic, 16)
      for (long r = 0; r < long(R); r++) {
        const auto& rkH = C->rk[p][r]; const auto& rkO = C->rk[op][r];
        const auto& oH = C->ord[p][r]; const auto& oO = C->ord[op][r];
        double tot = 0, card[52] = {0};
        for (size_t j = 0; j < O.size(); j++) if (rkO[j]) { double w = rO[j]; tot += w; card[O[j].c1] += w; card[O[j].c2] += w; }
        // zwei Zeiger: lt = Gewicht mit kleinerem Rang, le = kleiner oder gleich
        double lt = 0, le = 0, ltC[52] = {0}, leC[52] = {0};
        size_t a = 0, b = 0;
        while (a < oO.size() && rkO[oO[a]] == 0) a++;
        b = a;
        for (size_t k = 0; k < oH.size(); k++) {
          int i = oH[k]; uint32_t ri = rkH[i];
          if (!ri) continue;
          while (a < oO.size() && rkO[oO[a]] < ri) { int j = oO[a++]; double w = rO[j]; lt += w; ltC[O[j].c1] += w; ltC[O[j].c2] += w; }
          while (b < oO.size() && rkO[oO[b]] <= ri) { int j = oO[b++]; double w = rO[j]; le += w; leC[O[j].c1] += w; leC[O[j].c2] += w; }
          int c1 = H[i].c1, c2 = H[i].c2;
          int sm = same_[p][i];
          double self = sm >= 0 && rkO[sm] ? rO[sm] : 0;
          double win = lt - ltC[c1] - ltC[c2];
          double leq = le - leC[c1] - leC[c2] + self;
          double valid = tot - card[c1] - card[c2] + self;
          ln[i] += win + 0.5 * (leq - win); ld[i] += valid;
        }
      }
      #pragma omp critical
      for (size_t i = 0; i < H.size(); i++) { num[i] += ln[i]; den[i] += ld[i]; }
    }
    eq[p].assign(H.size(), 0.f);
    for (size_t i = 0; i < H.size(); i++) eq[p][i] = den[i] > 1e-12 ? float(num[i] / den[i]) : 0.f;
  }
}

NodeView Solver::view(const std::vector<int>& path, bool withEV, bool withEq) {
  NodeView v;
  int ni = 0;
  std::vector<int> board = s_.board;
  for (int p = 0; p < 2; p++) { v.reach[p].resize(h_[p].size()); for (size_t i = 0; i < h_[p].size(); i++) v.reach[p][i] = h_[p][i].w; }
  for (int x : path) {
    const Node& n = nodes_[ni];
    if (x < 0 || x >= n.num) { v.err = "ungültiger Pfad"; return v; }
    if (n.type == Node::PLAYER) {
      auto st = strategyAt(ni);
      for (size_t i = 0; i < v.reach[n.player].size(); i++) v.reach[n.player][i] *= st[x][i];
    } else if (n.type == Node::CHANCE) {
      int c = n.cards[x];
      board.push_back(c);
      for (int p = 0; p < 2; p++) for (int j : cardHands_[p][c]) v.reach[p][j] = 0;
    } else { v.err = "Endknoten"; return v; }
    ni = children_[n.first + x];
  }
  const Node& n = nodes_[ni];
  v.ok = true;
  v.type = n.type; v.player = n.player; v.street = n.street;
  v.spent[0] = n.spent[0]; v.spent[1] = n.spent[1]; v.pot = pot0_ + n.spent[0] + n.spent[1];
  v.board = board;
  for (int p = 0; p < 2; p++) for (size_t i = 0; i < h_[p].size(); i++) {
    uint64_t hm = bit(h_[p][i].c1) | bit(h_[p][i].c2), bm = 0;
    for (int c : board) bm |= bit(c);
    if (bm & hm) v.reach[p][i] = 0;
  }
  if (n.type == Node::PLAYER) {
    v.acts = n.acts; v.strat = strategyAt(ni);
    for (int a = 0; a < n.num; a++) {
      const Node& c = nodes_[children_[n.first + a]];
      double add = c.spent[n.player] - n.spent[n.player];
      v.addAmt.push_back(add);
      v.allin.push_back(add > 0 && c.spent[n.player] >= s_.stack[n.player] - 1e-6);
    }
  }
  if (n.type == Node::CHANCE) { v.cards = n.cards; v.cardW = n.cw; }
  if (withEV && (n.type == Node::PLAYER || n.type == Node::CHANCE)) {
    for (int p = 0; p < 2; p++) {
      const auto& H = h_[p]; const auto& O = h_[1 - p];
      const auto& rO = v.reach[1 - p];
      double tot = 0, card[52] = {0};
      for (size_t j = 0; j < O.size(); j++) { tot += rO[j]; card[O[j].c1] += rO[j]; card[O[j].c2] += rO[j]; }
      std::vector<double> norm(H.size());
      for (size_t i = 0; i < H.size(); i++) {
        int sm = same_[p][i];
        norm[i] = tot - card[H[i].c1] - card[H[i].c2] + (sm >= 0 ? rO[sm] : 0.f);
      }
      std::vector<float> out(H.size());
      auto conv = [&](std::vector<float>& dst) {
        dst.assign(H.size(), 0.f);
        for (size_t i = 0; i < H.size(); i++) dst[i] = norm[i] > 1e-9 ? float(out[i] / norm[i] + n.spent[p]) : 0.f;
      };
      walk(ni, p, rO.data(), out.data(), EVAL, 0, 0, 0);
      conv(v.ev[p]);
      if (n.type == Node::PLAYER && n.player == p) {
        v.evA.resize(n.num);
        for (int a = 0; a < n.num; a++) { walk(children_[n.first + a], p, rO.data(), out.data(), BR, 0, 0, 0); conv(v.evA[a]); }
      }
    }
  }
  if (withEq && n.type != Node::FOLD) equity(board, v.reach, v.eq);
  return v;
}

std::vector<std::vector<float>> Solver::rootStrategy() const {
  const Node& n = nodes_[0];
  int A = n.num, np = int(h_[n.player].size());
  std::vector<float> S(size_t(A) * np), R(size_t(A) * np), sig(size_t(A) * np), sm(np, 0.f);
  decode(ssum_.data() + n.mem, scale_[2 * n.pid + 1], S.data(), S.size());
  decode(regret_.data() + n.mem, scale_[2 * n.pid], R.data(), R.size());
  for (int i = 0; i < np; i++) {
    double sum = 0;
    for (int a = 0; a < A; a++) sum += S[a * np + i];
    sm[i] = float(sum);
    for (int a = 0; a < A; a++) sig[a * np + i] = sum > 0 ? float(S[a * np + i] / sum) : 1.f / A;
  }
  fallbackFromRegret(sig.data(), sm.data(), 8.f * scale_[2 * n.pid + 1] / 32767.f, R.data(), A, np);
  std::vector<std::vector<float>> out(A, std::vector<float>(np));
  for (int a = 0; a < A; a++) for (int i = 0; i < np; i++) out[a][i] = sig[size_t(a) * np + i];
  return out;
}

// ---------- Population-Modell (Drill „GTO + Population-Exploits“) ----------
// Handstärke: Anteil der Start-Range des Gegners, gegen den die Hand am Showdown gewinnt (Unentschieden halb),
// gemittelt über alle River-Boards des Baums, die dieses Board enthalten (Turn/Flop: über die folgenden Karten).
std::shared_ptr<Solver::HSt> Solver::handStrength(int p, uint64_t mask) {
  {
    std::lock_guard<std::mutex> l(hsMx_);
    auto it = hsCache_[p].find(mask);
    if (it != hsCache_[p].end()) return it->second;
  }
  const int np = int(h_[p].size()), o = 1 - p;
  std::vector<double> acc(np, 0.0), cnt(np, 0.0);
  for (size_t b = 0; b < b5mask_.size() && b < b5_.size(); b++) {
    if ((b5mask_[b] & mask) != mask) continue;
    const auto& Sp = b5_[b].sorted[p];
    const auto& So = b5_[b].sorted[o];
    double tot = 0;
    for (auto& x : So) tot += h_[o][x.idx].w;
    if (tot <= 0) continue;
    size_t k = 0; double less = 0;
    for (size_t i = 0; i < Sp.size();) {
      const uint16_t r = Sp[i].rk;
      while (k < So.size() && So[k].rk < r) { less += h_[o][So[k].idx].w; k++; }
      double eqw = 0;
      for (size_t k2 = k; k2 < So.size() && So[k2].rk == r; k2++) eqw += h_[o][So[k2].idx].w;
      const double v = (less + 0.5 * eqw) / tot;
      for (; i < Sp.size() && Sp[i].rk == r; i++) { acc[Sp[i].idx] += v; cnt[Sp[i].idx] += 1; }
    }
  }
  auto h = std::make_shared<HSt>();
  h->hs.resize(np); h->ord.resize(np);
  for (int i = 0; i < np; i++) { h->hs[i] = cnt[i] > 0 ? float(acc[i] / cnt[i]) : 0.5f; h->ord[i] = i; }
  std::stable_sort(h->ord.begin(), h->ord.end(), [&](int a, int b) { return h->hs[a] < h->hs[b]; });
  std::lock_guard<std::mutex> l(hsMx_);
  auto ins = hsCache_[p].emplace(mask, h);
  return ins.first->second;
}

// Typische Abweichungen der Spielerpopulation (Online-Cash, Micro/Small Stakes) als Änderung der Strategie von Spieler p
// an einem Knoten. „Schwach“ heißt: im unteren Teil seiner Range an diesem Knoten (nach Handstärke, gewichtet mit Reach).
//  1. River: große Bets (ab 60 % Pot) mit schwachen Händen (untere Hälfte) nur 40 % so oft, der Rest checkt.
//  2. River: Raises mit schwachen Händen nur 30 % so oft, der Rest foldet (Raises fast nur Value).
//  3. Flop/Turn: Raises (Check-Raises) mit schwachen Händen nur 40 % so oft, der Rest callt (mittlere) oder foldet (unteres Viertel).
//  4. Turn gegen eine Bet: die schwächsten 40 % callen nur 65 % so oft, der Rest foldet (Turn wird zu oft aufgegeben).
//  5. Turn: Overbets (ab Pot) mit schwachen Händen nur halb so oft, der Rest checkt.
void Solver::popAdjust(const Node& n, int p, const float* reach, float* sig) {
  const int A = n.num, np = int(h_[p].size());
  double tot = 0;
  for (int j = 0; j < np; j++) tot += reach[j];
  if (tot <= 0) return;
  auto H = handStrength(p, n.boardMask);
  float* pct = g_arena.get(np);
  double c = 0;
  for (int k = 0; k < np; k++) { const int j = H->ord[k]; pct[j] = float((c + 0.5 * reach[j]) / tot); c += reach[j]; }
  int iCheck = -1, iFold = -1, iCall = -1;
  for (int a = 0; a < A; a++) {
    const int k = n.acts[a].kind;
    if (k == 0) iFold = a; else if (k == 1) iCheck = a; else if (k == 2) iCall = a;
  }
  const double pot = pot0_ + n.spent[0] + n.spent[1];
  const int st = n.street;
  // Zum Nachprüfen einzelner Regeln: POKER_POP_RULES als Bitmaske (1 River-Bets, 2 River-Raises, 4 Flop/Turn-Raises,
  // 8 Turn-Folds, 16 Turn-Overbets), Standard alle
  static const int rules = [] { const char* e = getenv("POKER_POP_RULES"); return e ? atoi(e) : 31; }();
  for (int a = 0; a < A; a++) {
    const Act& x = n.acts[a];
    float thr = 0, keep = 1; int to = -1;
    if (x.kind == 3) {
      const double frac = pot > 0 ? x.amt / pot : 1;
      if (st == 2 && frac >= 0.6 && (rules & 1)) { thr = 0.5f; keep = 0.4f; to = iCheck; }
      else if (st == 1 && frac >= 0.99 && (rules & 16)) { thr = 0.5f; keep = 0.5f; to = iCheck; }
    } else if (x.kind == 4) {
      if (st == 2) { if (rules & 2) { thr = 0.5f; keep = 0.3f; to = iFold; } }
      else if (rules & 4) { thr = 0.5f; keep = 0.4f; to = -2; }
    } else if (x.kind == 2 && st == 1 && iFold >= 0 && (rules & 8)) { thr = 0.4f; keep = 0.65f; to = iFold; }
    if (keep >= 1) continue;
    float* sg = sig + size_t(a) * np;
    for (int j = 0; j < np; j++) {
      if (pct[j] >= thr || sg[j] <= 0) continue;
      const int t = to == -2 ? (pct[j] >= 0.25f && iCall >= 0 ? iCall : iFold) : to;
      if (t < 0 || t == a) continue;
      const float mv = sg[j] * (1 - keep);
      sg[j] -= mv; sig[size_t(t) * np + j] += mv;
    }
  }
}

std::vector<std::vector<float>> Solver::rootStrategyPop() {
  auto st = rootStrategy();
  const Node& n = nodes_[0];
  const int A = n.num, p = n.player, np = int(h_[p].size());
  ArenaScope as;
  float* sig = g_arena.get(size_t(A) * np);
  float* reach = g_arena.get(np);
  for (int j = 0; j < np; j++) reach[j] = h_[p][j].w;
  for (int a = 0; a < A; a++) for (int j = 0; j < np; j++) sig[size_t(a) * np + j] = st[a][j];
  popAdjust(n, p, reach, sig);
  for (int a = 0; a < A; a++) for (int j = 0; j < np; j++) st[a][j] = sig[size_t(a) * np + j];
  return st;
}

void Solver::rootEV(std::vector<std::vector<float>>& ev, std::vector<float>& eq) {
  const Node& n = nodes_[0];
  int p = n.player, op = 1 - p, A = n.num;
  const auto& H = h_[p];
  const auto& O = h_[op];
  std::vector<float> reach(O.size());
  for (size_t j = 0; j < O.size(); j++) reach[j] = O[j].w;
  // Normierung: Gegner-Gewicht ohne blockierte Hände
  std::vector<double> norm(H.size(), 0);
  for (size_t i = 0; i < H.size(); i++)
    for (size_t j = 0; j < O.size(); j++)
      if (H[i].c1 != O[j].c1 && H[i].c1 != O[j].c2 && H[i].c2 != O[j].c1 && H[i].c2 != O[j].c2) norm[i] += O[j].w;
  ev.assign(A, std::vector<float>(H.size(), 0.f));
  std::vector<float> v(H.size());
  // EV je Aktion: danach spielt die Hand bestmöglich gegen die Lösung des Gegners (Best Response).
  // Mit der Durchschnittsstrategie wären selten gewählte Aktionen zu schlecht bewertet: ihr Teilbaum ist kaum trainiert
  // (z. B. Call statt All-in mit 1,5 bb Rest: −6,7 statt +2 bb).
  for (int a = 0; a < A; a++) {
    walk(children_[n.first + a], p, reach.data(), v.data(), BR, 0, 0, 0);
    for (size_t i = 0; i < H.size(); i++) ev[a][i] = norm[i] > 0 ? float(v[i] / norm[i]) : 0.f;
  }
  eq.clear();
}

std::vector<float> Solver::handEV(int p) {
  int op = 1 - p;
  const auto& H = h_[p];
  const auto& O = h_[op];
  std::vector<float> reach(O.size()), out(H.size());
  for (size_t j = 0; j < O.size(); j++) reach[j] = O[j].w;
  walk(0, p, reach.data(), out.data(), EVAL, 0, 0, 0);
  std::vector<float> ev(H.size(), 0.f);
  for (size_t i = 0; i < H.size(); i++) {
    double norm = 0;
    for (size_t j = 0; j < O.size(); j++)
      if (H[i].c1 != O[j].c1 && H[i].c1 != O[j].c2 && H[i].c2 != O[j].c1 && H[i].c2 != O[j].c2) norm += O[j].w;
    ev[i] = norm > 0 ? float(out[i] / norm) : 0.f;
  }
  return ev;
}

std::vector<float> Solver::rawEquity(int p) {
  uint64_t bm = 0;
  for (int c : s_.board) bm |= bit(c);
  int e = -1;
  for (size_t k = 0; k < eqMask_.size(); k++) if (eqMask_[k] == bm) e = int(k);
  std::vector<float> eq(h_[p].size(), 0.5f);
  if (e < 0) return eq;
  const auto& M = eqMat_[p][e];
  const auto& O = h_[1 - p];
  const auto& H = h_[p];
  for (size_t i = 0; i < H.size(); i++) {
    double s = 0, w = 0;
    for (size_t j = 0; j < O.size(); j++) {
      if (H[i].c1 == O[j].c1 || H[i].c1 == O[j].c2 || H[i].c2 == O[j].c1 || H[i].c2 == O[j].c2) continue;
      s += O[j].w * M[i * O.size() + j]; w += O[j].w;
    }
    eq[i] = w > 0 ? float(s / w) : 0.5f;
  }
  return eq;
}

}  // namespace pt
