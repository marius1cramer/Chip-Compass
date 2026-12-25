// Solver für zwei Spieler: Population-Modell (Drill „GTO + Population-Exploits“)
#include <cstdlib>
#include "cfr.hpp"

namespace pt {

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
  ArenaScope as;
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

}  // namespace pt
