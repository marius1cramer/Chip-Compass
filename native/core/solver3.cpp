#include "solver3.hpp"
#include <algorithm>
#include <cmath>
#include <memory>
#include <cstring>
#include <stdexcept>
#ifdef _OPENMP
#include <omp.h>
#endif

namespace pt {

static inline uint64_t bit3(int c) { return 1ull << c; }
static inline int cid(int a, int b) { return a < b ? a * 52 + b : b * 52 + a; }
static inline int pc3(int m) { return __builtin_popcount(unsigned(m)); }

// eigener thread-lokaler Blockspeicher (wie im 2-Spieler-Solver)
namespace {
struct Arena3 {
  static constexpr size_t BLK = size_t(1) << 21;
  std::vector<std::unique_ptr<float[]>> blocks; std::vector<size_t> cap;
  size_t bi = 0, top = 0, ccap = 0; float* cur = nullptr;
  float* get(size_t n) { if (top + n > ccap) slow(n); float* p = cur + top; top += n; return p; }
  void slow(size_t n) {
    size_t nb = blocks.empty() ? 0 : bi + 1;
    while (nb < blocks.size() && cap[nb] < n) nb++;
    if (nb >= blocks.size()) { size_t c = std::max(BLK, n); blocks.emplace_back(new float[c]); cap.push_back(c); nb = blocks.size() - 1; }
    bi = nb; top = 0; cur = blocks[nb].get(); ccap = cap[nb];
  }
};
thread_local Arena3 g_ar3;
struct Scope3 {
  size_t mb, mt, mc; float* mp;
  Scope3() : mb(g_ar3.bi), mt(g_ar3.top), mc(g_ar3.ccap), mp(g_ar3.cur) {}
  ~Scope3() { g_ar3.bi = mb; g_ar3.top = mt; g_ar3.ccap = mc; g_ar3.cur = mp; }
};
inline void decode3(const int16_t* q, float scale, float* out, size_t n) {
  const float f = scale / 32767.f;
  for (size_t i = 0; i < n; i++) out[i] = q[i] * f;
}
inline float encode3(const float* x, int16_t* q, size_t n) {
  float m = 0;
  for (size_t i = 0; i < n; i++) m = std::max(m, std::fabs(x[i]));
  if (m == 0) { std::fill(q, q + n, int16_t(0)); return 0.f; }
  const float f = 32767.f / m;
  for (size_t i = 0; i < n; i++) { float y = x[i] * f; q[i] = int16_t(y + (y >= 0 ? 0.5f : -0.5f)); }
  return m;
}
}  // namespace

Solver3::Solver3(const Spot3& s) : s_(s) {
  uint64_t bm = 0;
  for (int c : s_.board) bm |= bit3(c);
  for (int p = 0; p < 3; p++) {
    hid_[p].assign(52 * 52, -1);
    for (auto& h : s_.range[p])
      if (h.w > 0 && h.c1 != h.c2 && !(bm & (bit3(h.c1) | bit3(h.c2))) && hid_[p][cid(h.c1, h.c2)] < 0) {
        hid_[p][cid(h.c1, h.c2)] = int(h_[p].size());
        h_[p].push_back(h);
      }
    if (h_[p].empty()) throw std::runtime_error("leere Range");
  }
  pot0_ = s_.pot;
  double stack[3] = {s_.stack, s_.stack, s_.stack}, bet[3] = {0, 0, 0}, spent[3] = {0, 0, 0};
  int street = int(s_.board.size()) - 3;
  nodes_.reserve(1 << 16);
  if (s_.hasRoot) {
    for (int p = 0; p < 3; p++) { stack[p] = s_.rootStack[p]; bet[p] = s_.rootBet[p]; spent[p] = s_.rootBet[p]; }
    build(street, bm, stack, bet, spent, s_.rootToAct, s_.rootActive, s_.rootNeed, s_.rootRaises);
  } else
    build(street, bm, stack, bet, spent, 0, 7, 7, 0);
  size_t off = 0; int np = 0;
  for (auto& n : nodes_)
    if (n.type == Node3::PLAYER) { n.mem = off; n.pid = np++; off += size_t(n.num) * h_[n.player].size(); }
  regret_.assign(off, 0);
  ssum_.assign(off, 0);
  scale_.assign(size_t(np) * 2, 0.f);
  nodes_.shrink_to_fit(); children_.shrink_to_fit();
  prepareShowdowns();
}

int Solver3::board5Index(uint64_t mask) {
  for (size_t i = b5mask_.size(); i-- > 0;) if (b5mask_[i] == mask) return int(i);
  b5mask_.push_back(mask);
  return int(b5mask_.size()) - 1;
}

void Solver3::prepareShowdowns() {
  b5_.resize(b5mask_.size());
  for (int p = 0; p < 3; p++)
    for (size_t i = 0; i < h_[p].size(); i++) { cardHands_[p][h_[p][i].c1].push_back(int(i)); cardHands_[p][h_[p][i].c2].push_back(int(i)); }
  for (int p = 0; p < 3; p++)
    for (int q = 0; q < 3; q++) {
      same_[p][q].resize(h_[p].size());
      for (size_t i = 0; i < h_[p].size(); i++) same_[p][q][i] = hid_[q][cid(h_[p][i].c1, h_[p][i].c2)];
    }
  #pragma omp parallel for schedule(dynamic, 16)
  for (int b = 0; b < int(b5mask_.size()); b++) {
    uint64_t m = b5mask_[b];
    std::vector<std::pair<uint32_t, int>> tmp[3];
    std::vector<uint32_t> all;
    for (int p = 0; p < 3; p++)
      for (size_t i = 0; i < h_[p].size(); i++) {
        uint64_t hm = bit3(h_[p][i].c1) | bit3(h_[p][i].c2);
        if (hm & m) continue;
        uint32_t st = evalMask(m | hm);
        tmp[p].push_back({st, int(i)}); all.push_back(st);
      }
    std::sort(all.begin(), all.end()); all.erase(std::unique(all.begin(), all.end()), all.end());
    for (int p = 0; p < 3; p++) {
      auto& v = b5_[b].sorted[p];
      std::sort(tmp[p].begin(), tmp[p].end());
      v.reserve(tmp[p].size());
      for (auto& x : tmp[p])
        v.push_back({uint16_t(x.second), uint16_t(std::lower_bound(all.begin(), all.end(), x.first) - all.begin()),
                     uint8_t(h_[p][x.second].c1), uint8_t(h_[p][x.second].c2)});
    }
  }
}

int Solver3::addChance(int street, uint64_t bmask, const double* stack, const double* spent, int active, bool runout) {
  int ni = int(nodes_.size());
  nodes_.push_back(Node3{});
  {
    Node3& n = nodes_[ni];
    n.type = Node3::CHANCE; n.street = uint8_t(street); n.active = uint8_t(active); n.boardMask = bmask;
    for (int p = 0; p < 3; p++) n.spent[p] = float(spent[p]);
  }
  std::vector<std::pair<int, float>> deal;
  if (((street == 1 && s_.bundleTurn) || (street == 2 && s_.bundleRiver)) && !runout) {
    int sc[4] = {0, 0, 0, 0};
    for (int c = 0; c < 52; c++) if (bmask & bit3(c)) sc[c & 3]++;
    for (int r = 0; r < 13; r++) {
      std::vector<int> grp;
      for (int u = 0; u < 4; u++) {
        int c = r * 4 + u;
        if (bmask & bit3(c)) continue;
        if (sc[u] >= 2) deal.push_back({c, 1.f}); else grp.push_back(c);
      }
      if (!grp.empty()) deal.push_back({grp[r % grp.size()], float(grp.size())});
    }
  } else {
    for (int c = 0; c < 52; c++) if (!(bmask & bit3(c))) deal.push_back({c, 1.f});
  }
  bool weighted = false;
  for (auto& d : deal) if (d.second != 1.f) weighted = true;
  std::vector<int> kids, cards; std::vector<float> cw;
  for (auto& d : deal) {
    int c = d.first;
    uint64_t nb = bmask | bit3(c);
    int k;
    if (runout) {
      if (street == 2) {
        k = int(nodes_.size()); nodes_.push_back(Node3{});
        Node3& t = nodes_[k]; t.type = Node3::SHOWDOWN; t.street = 2; t.active = uint8_t(active); t.boardMask = nb;
        for (int p = 0; p < 3; p++) t.spent[p] = float(spent[p]);
        t.board5 = board5Index(nb);
      } else k = addChance(street + 1, nb, stack, spent, active, true);
    } else {
      double bet0[3] = {0, 0, 0};
      int need = 0;
      for (int p = 0; p < 3; p++) if ((active >> p & 1) && stack[p] > 1e-9) need |= 1 << p;
      int first = 0; while (!(need >> first & 1)) first++;
      k = build(street, nb, stack, bet0, spent, first, active, need, 0);
    }
    kids.push_back(k); cards.push_back(c); cw.push_back(d.second);
  }
  Node3& n = nodes_[ni];
  n.first = int(children_.size()); n.num = int(kids.size()); n.cards = cards;
  if (weighted) n.cw = cw;
  children_.insert(children_.end(), kids.begin(), kids.end());
  return ni;
}

int Solver3::streetEnd(int street, uint64_t bmask, const double* stack, const double* spent, int active) {
  int canAct = 0;
  for (int p = 0; p < 3; p++) if ((active >> p & 1) && stack[p] > 1e-9) canAct++;
  if (street == 2) {
    int t = int(nodes_.size()); nodes_.push_back(Node3{});
    Node3& n = nodes_[t]; n.type = Node3::SHOWDOWN; n.street = 2; n.active = uint8_t(active); n.boardMask = bmask;
    for (int p = 0; p < 3; p++) n.spent[p] = float(spent[p]);
    n.board5 = board5Index(bmask);
    return t;
  }
  return addChance(street + 1, bmask, stack, spent, active, canAct <= 1);
}

int Solver3::build(int street, uint64_t bmask, const double* stackIn, const double* betIn, const double* spentIn,
                   int me, int active, int need, int raises) {
  int ni = int(nodes_.size());
  nodes_.push_back(Node3{});
  {
    Node3& n = nodes_[ni];
    n.type = Node3::PLAYER; n.player = int8_t(me); n.street = uint8_t(street); n.active = uint8_t(active); n.boardMask = bmask;
    for (int p = 0; p < 3; p++) n.spent[p] = float(spentIn[p]);
  }
  double maxBet = 0, curPot = pot0_;
  bool others = false;
  for (int p = 0; p < 3; p++) {
    curPot += spentIn[p];
    if (active >> p & 1) { maxBet = std::max(maxBet, betIn[p]); if (p != me && stackIn[p] > 1e-9) others = true; }
  }
  const double toCall = std::max(0.0, maxBet - betIn[me]);
  const double capTo = betIn[me] + stackIn[me];
  std::vector<Act> acts;
  const bool rootOverride = ni == 0 && s_.hasRoot && !s_.rootActs.empty();
  auto addSizes = [&](std::vector<double> tos, int kind, double base) {
    if (s_.allin[street]) tos.push_back(capTo);
    std::sort(tos.begin(), tos.end());
    tos.erase(std::unique(tos.begin(), tos.end(), [](double a, double b) { return std::fabs(a - b) < 1e-6; }), tos.end());
    for (double to : tos) if (to > base + 1e-9) acts.push_back({kind, kind == 3 ? to - betIn[me] : to});
  };
  if (rootOverride) {
    acts = s_.rootActs;   // Aktionen am Startknoten vorgegeben (z. B. deine tatsächliche Bet-Größe)
  } else if (toCall > 1e-9) {
    acts.push_back({0, 0});
    acts.push_back({2, 0});
    if (raises < s_.maxRaises[street] && stackIn[me] > toCall + 1e-9 && others) {
      std::vector<double> tos;
      for (double x : s_.raise[street]) {
        double to = maxBet + x * (curPot + toCall);
        if (to - betIn[me] >= s_.allinThresh * stackIn[me] || to >= capTo) to = capTo;
        tos.push_back(to);
      }
      addSizes(tos, 4, maxBet);
    }
  } else {
    acts.push_back({1, 0});
    if (stackIn[me] > 1e-9 && others) {
      std::vector<double> tos;
      for (double x : s_.bet[street]) {
        double to = betIn[me] + x * curPot;
        if (to - betIn[me] >= s_.allinThresh * stackIn[me] || to >= capTo) to = capTo;
        tos.push_back(to);
      }
      addSizes(tos, 3, betIn[me]);
    }
  }
  auto nextP = [](int me, int need) { for (int d = 1; d <= 2; d++) { int q = (me + d) % 3; if (need >> q & 1) return q; } return -1; };
  std::vector<int> kids;
  for (const Act& a : acts) {
    double stack[3], bet[3], spent[3];
    for (int p = 0; p < 3; p++) { stack[p] = stackIn[p]; bet[p] = betIn[p]; spent[p] = spentIn[p]; }
    int act = active, nd = need & ~(1 << me), k;
    if (a.kind == 0) {
      act &= ~(1 << me);
      if (pc3(act) == 1) {
        k = int(nodes_.size()); nodes_.push_back(Node3{});
        Node3& n = nodes_[k]; n.type = Node3::FOLDEND; n.player = int8_t(me); n.street = uint8_t(street); n.active = uint8_t(act); n.boardMask = bmask;
        for (int p = 0; p < 3; p++) n.spent[p] = float(spent[p]);
      } else if (!nd) k = streetEnd(street, bmask, stack, spent, act);
      else k = build(street, bmask, stack, bet, spent, nextP(me, nd), act, nd, raises);
    } else if (a.kind == 1 || a.kind == 2) {
      if (a.kind == 2) { double c = std::min(toCall, stack[me]); stack[me] -= c; bet[me] += c; spent[me] += c; }
      if (!nd) k = streetEnd(street, bmask, stack, spent, act);
      else k = build(street, bmask, stack, bet, spent, nextP(me, nd), act, nd, raises);
    } else {
      double to = a.kind == 3 ? bet[me] + a.amt : a.amt;
      to = std::min(to, bet[me] + stack[me]);
      double add = to - bet[me];
      stack[me] -= add; bet[me] = to; spent[me] += add;
      nd = 0;
      for (int p = 0; p < 3; p++) if (p != me && (act >> p & 1) && stack[p] > 1e-9) nd |= 1 << p;
      if (!nd) k = streetEnd(street, bmask, stack, spent, act);
      else k = build(street, bmask, stack, bet, spent, nextP(me, nd), act, nd, a.kind == 4 ? raises + 1 : raises);
    }
    kids.push_back(k);
  }
  Node3& n = nodes_[ni];
  n.acts = acts; n.first = int(children_.size()); n.num = int(kids.size());
  children_.insert(children_.end(), kids.begin(), kids.end());
  return ni;
}

// Σ Reach von Spieler q ohne Kartenkonflikt mit jeder Hand des Traversers
void Solver3::oppMass(int trav, int q, const float* r, float* out) const {
  const auto& Q = h_[q];
  float cs[52] = {0}, tot = 0;
  for (size_t j = 0; j < Q.size(); j++) { float x = r[j]; tot += x; cs[Q[j].c1] += x; cs[Q[j].c2] += x; }
  const auto& H = h_[trav];
  const int* SM = same_[trav][q].data();
  for (size_t i = 0; i < H.size(); i++) {
    int s = SM[i];
    out[i] = tot - cs[H[i].c1] - cs[H[i].c2] + (s >= 0 ? r[s] : 0.f);
  }
}

// je Hand des Traversers: Reach von q mit schwächerer (L) bzw. gleich starker (E) Hand und gesamt (M), ohne Kartenkonflikt.
// Ein aufsteigender Durchlauf mit zwei Zeigern (< und ≤).
void Solver3::sweep(const Board5& B, int trav, int q, const float* r, float* L, float* E, float* M) const {
  const auto& T = B.sorted[trav];
  const auto& O = B.sorted[q];
  const int* SM = same_[trav][q].data();
  const size_t nT = T.size(), nO = O.size();
  Scope3 sc;
  float* ro = g_ar3.get(nO);
  for (size_t k = 0; k < nO; k++) ro[k] = r[O[k].idx];
  float* LE = g_ar3.get(nT);
  float accL = 0, accE = 0, csL[52] = {0}, csE[52] = {0};
  size_t k1 = 0, k2 = 0;
  for (size_t a = 0; a < nT; a++) {
    const auto& t = T[a];
    while (k1 < nO && O[k1].rk < t.rk) { float x = ro[k1]; accL += x; csL[O[k1].c1] += x; csL[O[k1].c2] += x; k1++; }
    while (k2 < nO && O[k2].rk <= t.rk) { float x = ro[k2]; accE += x; csE[O[k2].c1] += x; csE[O[k2].c2] += x; k2++; }
    int s = SM[t.idx];
    L[t.idx] = std::max(0.f, accL - csL[t.c1] - csL[t.c2]);
    LE[a] = accE - csE[t.c1] - csE[t.c2] + (s >= 0 ? r[s] : 0.f);
  }
  for (; k2 < nO; k2++) { float x = ro[k2]; accE += x; csE[O[k2].c1] += x; csE[O[k2].c2] += x; }
  for (size_t a = 0; a < nT; a++) {
    const auto& t = T[a];
    int s = SM[t.idx];
    E[t.idx] = std::max(0.f, LE[a] - L[t.idx]);
    M[t.idx] = accE - csE[t.c1] - csE[t.c2] + (s >= 0 ? r[s] : 0.f);
  }
}

void Solver3::terminal(const Node3& n, int trav, float* const* reach, float* out) {
  const int j = (trav + 1) % 3, k = (trav + 2) % 3;
  const size_t nT = h_[trav].size();
  const auto& H = h_[trav];
  Scope3 sc;
  const float potTot = float(pot0_ + n.spent[0] + n.spent[1] + n.spent[2]), sp = n.spent[trav];
  if (n.type == Node3::FOLDEND || !(n.active >> trav & 1)) {
    float* mj = g_ar3.get(nT); float* mk = g_ar3.get(nT);
    oppMass(trav, j, reach[j], mj);
    oppMass(trav, k, reach[k], mk);
    float u = (n.active == (1 << trav)) ? potTot - sp : -sp;
    const uint64_t bm = n.boardMask;
    for (size_t i = 0; i < nT; i++) out[i] = (bm & (bit3(H[i].c1) | bit3(H[i].c2))) ? 0.f : u * mj[i] * mk[i];
    return;
  }
  const Board5& B = b5_[n.board5];
  std::fill(out, out + nT, 0.f);
  if (pc3(n.active) == 2) {
    int o = (n.active >> j & 1) ? j : k, f = o == j ? k : j;
    float* L = g_ar3.get(nT); float* E = g_ar3.get(nT); float* mo = g_ar3.get(nT); float* mf = g_ar3.get(nT);
    sweep(B, trav, o, reach[o], L, E, mo);
    oppMass(trav, f, reach[f], mf);
    for (const auto& t : B.sorted[trav]) {
      size_t i = size_t(t.idx);
      out[i] = mf[i] * (potTot * (L[i] + 0.5f * E[i]) - sp * mo[i]);
    }
    return;
  }
  float* Lj = g_ar3.get(nT); float* Ej = g_ar3.get(nT); float* Mj = g_ar3.get(nT);
  float* Lk = g_ar3.get(nT); float* Ek = g_ar3.get(nT); float* Mk = g_ar3.get(nT);
  sweep(B, trav, j, reach[j], Lj, Ej, Mj);
  sweep(B, trav, k, reach[k], Lk, Ek, Mk);
  for (const auto& t : B.sorted[trav]) {
    size_t i = size_t(t.idx);
    float share = Lj[i] * Lk[i] + 0.5f * (Lj[i] * Ek[i] + Ej[i] * Lk[i]) + Ej[i] * Ek[i] / 3.f;
    out[i] = potTot * share - sp * Mj[i] * Mk[i];
  }
}

void Solver3::walk(int ni, int trav, float* const* reach, float* out, Mode mode, float wpos, float wneg, float wstrat) {
  const Node3& n = nodes_[ni];
  const int nT = int(h_[trav].size());
  if (n.type == Node3::FOLDEND || n.type == Node3::SHOWDOWN || !(n.active >> trav & 1)) { terminal(n, trav, reach, out); return; }
  if (n.type == Node3::CHANCE) {
    std::fill(out, out + nT, 0.f);
    const int nc = n.num;
    const bool wt = !n.cw.empty();
    double wsum = 0; for (int c = 0; c < 52; c++) if (!(n.boardMask & bit3(c))) wsum += 1;
    const auto& Hh = h_[trav];
    auto childReach = [&](int c, float** rr) {
      for (int p = 0; p < 3; p++) {
        const size_t np = h_[p].size();
        float* x = g_ar3.get(np);
        std::memcpy(x, reach[p], sizeof(float) * np);
        for (int j : cardHands_[p][c]) x[j] = 0;
        rr[p] = x;
      }
    };
    // Parallel: oberste Chance-Ebene (Turn) als Aufgaben; füllt sie die Threads nicht, auch die River-Ebene darunter
    int par = 0;
#ifdef _OPENMP
    if (threads != 1) {
      if (!omp_in_parallel()) par = nc > 1 ? 1 : 0;
      else if (nest_ && omp_get_level() == 1) par = 2;
    }
#endif
    // Hände mit der ausgeteilten Karte haben im Teilbaum überall den Wert 0, daher ohne Prüfung addieren
    if (par) {
      std::vector<std::vector<float>> res(nc);
      auto one = [&](int kk) {
        Scope3 sc;
        float* rr[3]; childReach(n.cards[kk], rr);
        res[kk].assign(nT, 0.f);
        walk(children_[n.first + kk], trav, rr, res[kk].data(), mode, wpos, wneg, wstrat);
      };
#ifdef _OPENMP
      if (par == 1) {
        int nthr = threads > 0 ? threads : omp_get_max_threads();
        nest_ = nc < 3 * nthr;
        if (!nest_) {
          #pragma omp parallel for schedule(dynamic, 1) num_threads(nthr)
          for (int kk = 0; kk < nc; kk++) one(kk);
        } else
        #pragma omp parallel num_threads(nthr)
        #pragma omp single
        {
          for (int kk = 0; kk < nc; kk++) {
            #pragma omp task firstprivate(kk) shared(one)
            one(kk);
          }
          #pragma omp taskwait
        }
      } else {
        for (int kk = 0; kk < nc; kk++) {
          #pragma omp task firstprivate(kk) shared(one)
          one(kk);
        }
        #pragma omp taskwait
      }
#endif
      for (int kk = 0; kk < nc; kk++) {
        float w = wt ? n.cw[kk] : 1.f; const float* rv = res[kk].data();
        for (int i = 0; i < nT; i++) out[i] += w * rv[i];
      }
    } else {
      Scope3 sc;
      float* v = g_ar3.get(nT);
      for (int kk = 0; kk < nc; kk++) {
        Scope3 sc2;
        int c = n.cards[kk];
        float* rr[3]; childReach(c, rr);
        walk(children_[n.first + kk], trav, rr, v, mode, wpos, wneg, wstrat);
        float w = wt ? n.cw[kk] : 1.f;
        for (int i = 0; i < nT; i++) out[i] += w * v[i];
      }
    }
    if (!wt) { float f = float(1.0 / std::max(1.0, wsum - 6)); for (int i = 0; i < nT; i++) out[i] *= f; return; }
    for (int i = 0; i < nT; i++) {
      double blocked = 0;
      for (int kk = 0; kk < nc; kk++) if (n.cards[kk] == Hh[i].c1 || n.cards[kk] == Hh[i].c2) blocked += n.cw[kk];
      out[i] = float(out[i] / std::max(1.0, wsum - blocked - 4));
    }
    return;
  }
  // Spielerknoten
  const int A = n.num, p = n.player, np = int(h_[p].size());
  Scope3 sc;
  const size_t sz = size_t(A) * np;
  int16_t* Rq = regret_.data() + n.mem;
  int16_t* Sq = ssum_.data() + n.mem;
  float* sig = g_ar3.get(sz);
  float* sum = g_ar3.get(np);
  const bool own = p == trav;
  float* R = nullptr; float* S = nullptr;
  auto normalize = [&](const float* src, bool clampPos) {
    std::fill(sum, sum + np, 0.f);
    for (int a = 0; a < A; a++) {
      const float* x = src + size_t(a) * np; float* sg = sig + size_t(a) * np;
      for (int i = 0; i < np; i++) { float v = clampPos ? std::max(x[i], 0.f) : x[i]; sg[i] = v; sum[i] += v; }
    }
    const float invA = 1.f / A;
    for (int a = 0; a < A; a++) {
      float* sg = sig + size_t(a) * np;
      for (int i = 0; i < np; i++) sg[i] = sum[i] > 0 ? sg[i] / sum[i] : invA;
    }
  };
  if (mode == TRAIN) { R = g_ar3.get(sz); decode3(Rq, scale_[2 * n.pid], R, sz); normalize(R, true); }
  else if (!(own && mode == BR)) {
    S = g_ar3.get(sz); decode3(Sq, scale_[2 * n.pid + 1], S, sz); normalize(S, false);
    // Hände ohne Durchschnittsstrategie (Knoten selbst nie erreicht): aktuelle Strategie aus den Regrets statt Gleichverteilung
    const float thr = 8.f * scale_[2 * n.pid + 1] / 32767.f;
    bool need = false;
    for (int i = 0; i < np && !need; i++) need = sum[i] <= thr;
    if (need) {
      float* Rc = g_ar3.get(sz); decode3(Rq, scale_[2 * n.pid], Rc, sz);
      for (int i = 0; i < np; i++) {
        if (sum[i] > thr) continue;
        float ps = 0; int best = 0;
        for (int a = 0; a < A; a++) { float r = Rc[size_t(a) * np + i]; if (r > 0) ps += r; if (r > Rc[size_t(best) * np + i]) best = a; }
        for (int a = 0; a < A; a++) { float r = Rc[size_t(a) * np + i]; sig[size_t(a) * np + i] = ps > 0 ? std::max(r, 0.f) / ps : (a == best ? 1.f : 0.f); }
      }
    }
  }
  if (own) {
    float* v = g_ar3.get(size_t(A) * nT);
    float* rr[3] = {reach[0], reach[1], reach[2]};
    float* myr = g_ar3.get(nT);
    for (int a = 0; a < A; a++) {
      if (mode != BR) { for (int i = 0; i < nT; i++) myr[i] = reach[p][i] * sig[size_t(a) * nT + i]; rr[p] = myr; }
      walk(children_[n.first + a], trav, rr, v + size_t(a) * nT, mode, wpos, wneg, wstrat);
    }
    if (mode == BR) {
      for (int i = 0; i < nT; i++) { float m = v[i]; for (int a = 1; a < A; a++) m = std::max(m, v[size_t(a) * nT + i]); out[i] = m; }
      return;
    }
    std::fill(out, out + nT, 0.f);
    for (int a = 0; a < A; a++) { const float* sg = sig + size_t(a) * nT; const float* va = v + size_t(a) * nT; for (int i = 0; i < nT; i++) out[i] += sg[i] * va[i]; }
    if (mode == TRAIN) {
      for (int a = 0; a < A; a++) {
        float* ra = R + size_t(a) * nT; const float* va = v + size_t(a) * nT;
        for (int i = 0; i < nT; i++) { float r = ra[i]; ra[i] = r * (r > 0 ? wpos : wneg) + (va[i] - out[i]); }
      }
      scale_[2 * n.pid] = encode3(R, Rq, sz);
      S = g_ar3.get(sz); decode3(Sq, scale_[2 * n.pid + 1], S, sz);
      for (int a = 0; a < A; a++) {
        float* sa = S + size_t(a) * nT; const float* sg = sig + size_t(a) * nT;
        for (int i = 0; i < nT; i++) sa[i] = sa[i] * wstrat + reach[p][i] * sg[i];
      }
      scale_[2 * n.pid + 1] = encode3(S, Sq, sz);
    }
    return;
  }
  // Gegner am Zug
  std::fill(out, out + nT, 0.f);
  float* rp = g_ar3.get(np); float* v = g_ar3.get(nT);
  float* rr[3] = {reach[0], reach[1], reach[2]};
  rr[p] = rp;
  for (int a = 0; a < A; a++) {
    bool any = false;
    for (int j = 0; j < np; j++) { rp[j] = reach[p][j] * sig[size_t(a) * np + j]; any |= rp[j] != 0; }
    if (!any) continue;
    walk(children_[n.first + a], trav, rr, v, mode, wpos, wneg, wstrat);
    for (int i = 0; i < nT; i++) out[i] += v[i];
  }
}

void Solver3::iterate(int n) {
  for (int k = 0; k < n && !stop; k++) {
    t_++;
    double t = t_;
    float wpos = float(std::pow(t, 1.5) / (std::pow(t, 1.5) + 1));
    float wneg = 0.5f;
    float wstrat = float(std::pow((t - 1) / t, 4.0));
    for (int trav = 0; trav < 3; trav++) {
      std::vector<float> r[3], out(h_[trav].size());
      for (int p = 0; p < 3; p++) { r[p].resize(h_[p].size()); for (size_t i = 0; i < h_[p].size(); i++) r[p][i] = h_[p][i].w; }
      float* rr[3] = {r[0].data(), r[1].data(), r[2].data()};
      walk(0, trav, rr, out.data(), TRAIN, wpos, wneg, wstrat);
    }
  }
}

double Solver3::exploitability() {
  double gain = 0;
  for (int trav = 0; trav < 3; trav++) {
    std::vector<float> r[3], ev(h_[trav].size()), br(h_[trav].size()), mj(h_[trav].size()), mk(h_[trav].size());
    for (int p = 0; p < 3; p++) { r[p].resize(h_[p].size()); for (size_t i = 0; i < h_[p].size(); i++) r[p][i] = h_[p][i].w; }
    float* rr[3] = {r[0].data(), r[1].data(), r[2].data()};
    walk(0, trav, rr, ev.data(), EVAL, 0, 0, 0);
    walk(0, trav, rr, br.data(), BR, 0, 0, 0);
    oppMass(trav, (trav + 1) % 3, rr[(trav + 1) % 3], mj.data());
    oppMass(trav, (trav + 2) % 3, rr[(trav + 2) % 3], mk.data());
    double z = 0, g = 0;
    for (size_t i = 0; i < h_[trav].size(); i++) { double w = h_[trav][i].w; z += w * mj[i] * mk[i]; g += w * (br[i] - ev[i]); }
    if (z > 0) gain += g / z;
  }
  return gain / 3 / pot0_ * 100;
}

// Durchschnittsstrategie eines Knotens für alle Hände eines Spielers, mit Regret-Ersatz für nie erreichte Hände
static void avgWithFallback(const int16_t* Sq, float ss, const int16_t* Rq, float rs, int A, int np, std::vector<float>& sig) {
  std::vector<float> S(size_t(A) * np), R(size_t(A) * np);
  decode3(Sq, ss, S.data(), S.size()); decode3(Rq, rs, R.data(), R.size());
  sig.assign(size_t(A) * np, 0.f);
  const float thr = 8.f * ss / 32767.f;
  for (int i = 0; i < np; i++) {
    double sum = 0; for (int a = 0; a < A; a++) sum += S[size_t(a) * np + i];
    if (sum > thr) { for (int a = 0; a < A; a++) sig[size_t(a) * np + i] = float(S[size_t(a) * np + i] / sum); continue; }
    float ps = 0; int best = 0;
    for (int a = 0; a < A; a++) { float r = R[size_t(a) * np + i]; if (r > 0) ps += r; if (r > R[size_t(best) * np + i]) best = a; }
    for (int a = 0; a < A; a++) { float r = R[size_t(a) * np + i]; sig[size_t(a) * np + i] = ps > 0 ? std::max(r, 0.f) / ps : (a == best ? 1.f : 0.f); }
  }
}

Solver3::NodeInfo Solver3::query(const std::vector<int>& path, int c1, int c2, bool wantEV, bool wantRange) {
  NodeInfo info;
  int perm[4] = {0, 1, 2, 3};   // echte Farbe → Farbe im Baum (gebündelte Turnkarten)
  auto pm = [&](int c) { return (c & ~3) | perm[c & 3]; };
  std::vector<float> r[3];
  for (int p = 0; p < 3; p++) { r[p].resize(h_[p].size()); for (size_t i = 0; i < h_[p].size(); i++) r[p][i] = h_[p][i].w; }
  int ni = 0;
  for (int step : path) {
    const Node3& n = nodes_[ni];
    if (n.type == Node3::CHANCE) {
      if (step >= 0) { info.err = "Karte erwartet"; return info; }
      int c = pm(-1 - step), k = -1;
      for (int kk = 0; kk < n.num; kk++) if (n.cards[kk] == c) k = kk;
      if (k < 0) {
        for (int kk = 0; kk < n.num; kk++)
          if (!n.cw.empty() && n.cw[kk] > 1 && (n.cards[kk] >> 2) == (c >> 2)) k = kk;
        if (k < 0) { info.err = "Karte nicht im Baum"; return info; }
        int s = c & 3, t = n.cards[k] & 3;
        for (int u = 0; u < 4; u++) { if (perm[u] == s) perm[u] = t; else if (perm[u] == t) perm[u] = s; }
      }
      int cc = n.cards[k];
      for (int p = 0; p < 3; p++) for (size_t i = 0; i < h_[p].size(); i++) if (h_[p][i].c1 == cc || h_[p][i].c2 == cc) r[p][i] = 0;
      ni = children_[n.first + k];
    } else if (n.type == Node3::PLAYER) {
      if (step < 0 || step >= n.num) { info.err = "Aktion unbekannt"; return info; }
      int p = n.player, np = int(h_[p].size()), A = n.num;
      std::vector<float> sig;
      avgWithFallback(ssum_.data() + n.mem, scale_[2 * n.pid + 1], regret_.data() + n.mem, scale_[2 * n.pid], A, np, sig);
      for (int i = 0; i < np; i++) r[p][i] *= sig[size_t(step) * np + i];
      ni = children_[n.first + step];
    } else { info.err = "Pfad endet vorher"; return info; }
  }
  const Node3& n = nodes_[ni];
  info.ok = true; info.type = n.type; info.player = n.player; info.street = n.street; info.active = n.active;
  for (int p = 0; p < 3; p++) info.spent[p] = n.spent[p];
  info.pot = pot0_ + n.spent[0] + n.spent[1] + n.spent[2];
  if (wantRange) {   // Ranges zurück in echte Karten übersetzen (Farbtausch der gebündelten Turnkarten rückgängig)
    int inv[4]; for (int u = 0; u < 4; u++) inv[perm[u]] = u;
    auto real = [&](int c) { return (c & ~3) | inv[c & 3]; };
    for (int p = 0; p < 3; p++) for (size_t i = 0; i < h_[p].size(); i++) if (r[p][i] > 1e-4f) {
      info.rng[p].push_back(float(real(h_[p][i].c1))); info.rng[p].push_back(float(real(h_[p][i].c2))); info.rng[p].push_back(r[p][i]);
    }
  }
  if (n.type != Node3::PLAYER) return info;
  info.acts = n.acts;
  int p = n.player, A = n.num;
  int hi = c1 >= 0 ? hid_[p][cid(pm(c1), pm(c2))] : -1;
  if (hi < 0) { info.strat.assign(A, 1.f / A); if (wantEV) info.ev.assign(A, 0.f); return info; }
  {
    int np = int(h_[p].size());
    std::vector<float> sig;
    avgWithFallback(ssum_.data() + n.mem, scale_[2 * n.pid + 1], regret_.data() + n.mem, scale_[2 * n.pid], A, np, sig);
    for (int a = 0; a < A; a++) info.strat.push_back(sig[size_t(a) * np + hi]);
  }
  if (wantEV) {
    float* rr[3] = {r[0].data(), r[1].data(), r[2].data()};
    std::vector<float> v(h_[p].size()), mj(h_[p].size()), mk(h_[p].size());
    oppMass(p, (p + 1) % 3, rr[(p + 1) % 3], mj.data());
    oppMass(p, (p + 2) % 3, rr[(p + 2) % 3], mk.data());
    double norm = double(mj[hi]) * mk[hi];
    for (int a = 0; a < A; a++) {   // danach bestmöglich gegen die Lösung der Gegner (siehe Solver::rootEV)
      walk(children_[n.first + a], p, rr, v.data(), BR, 0, 0, 0);
      info.ev.push_back(norm > 0 ? float(v[hi] / norm) : 0.f);
    }
  }
  return info;
}

}  // namespace pt
