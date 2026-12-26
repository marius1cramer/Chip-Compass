// Solver für zwei Spieler: Discounted CFR (Training) und Auswertung. Baum: solver_tree.cpp, Population-Modell: solver_population.cpp
#include <cstring>
#ifdef _OPENMP
#include <omp.h>
#endif
#include "cfr.hpp"

namespace pt {

void Solver::terminalAllin(const Node& n, int trav, const float* reach, float* out) {
  // Wert = Pot × Σ r·Equity − Einsatz × Σ r (nur Hände ohne Kartenkonflikt)
  const auto& M = eqMat_[trav][n.board5];
  const int op = 1 - trav;
  const auto& H = h_[trav];
  const auto& O = h_[op];
  const size_t nT = H.size(), nO = O.size();
  const double lose = val(trav, -n.spent[trav]);
  const float potTot = float(val(trav, pot0_ + n.spent[op]) - lose), sp = float(-lose);   // ohne ICM: Pot und Einsatz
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

// Summe der Gegner-Reach ohne Hände, die Karten mit Hand i teilen
void Solver::terminalFold(const Node& n, int trav, const float* reach, float* out) {
  const int op = 1 - trav;
  const auto& H = h_[trav];
  const auto& O = h_[op];
  float cardSum[52] = {0}, total = 0;
  for (size_t j = 0; j < O.size(); j++) { float r = reach[j]; total += r; cardSum[O[j].c1] += r; cardSum[O[j].c2] += r; }
  const float u = float(val(trav, n.player == trav ? -n.spent[trav] : pot0_ + n.spent[op]));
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
  const float win = float(val(trav, pot0_ + n.spent[op])), lose = float(val(trav, -n.spent[trav]));
  const float tie = float(val(trav, (pot0_ + n.spent[0] + n.spent[1]) / 2 - n.spent[trav]));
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

void Solver::walk(int ni, int trav, const float* reach, float* out, Mode mode, Discount d) {
  const Node& n = nodes_[ni];
  const int nT = int(h_[trav].size()), nO = int(h_[1 - trav].size());
  if (n.type == Node::FOLD) { terminalFold(n, trav, reach, out); return; }
  if (n.type == Node::SHOWDOWN) { terminalShow(n, trav, reach, out); return; }
  if (n.type == Node::ALLIN) { terminalAllin(n, trav, reach, out); return; }
  if (n.type == Node::CHANCE) {
    std::fill(out, out + nT, 0.f);
    const auto& Hh = h_[trav];
    const int nc = n.num;
    const bool wt = !n.cw.empty();
    double wsum = nc;
    if (wt) { wsum = 0; for (float x : n.cw) wsum += x; }
    const double scale = 1.0 / std::max(1.0, wsum - 4);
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
      std::vector<std::vector<float>> res(nc);
      auto one = [&](int kk) {
        const int c = n.cards[kk];
        std::vector<float> r(reach, reach + nO);
        for (int j : cardHands_[1 - trav][c]) r[j] = 0;
        res[kk].assign(nT, 0.f);
        walk(children_[n.first + kk], trav, r.data(), res[kk].data(), mode, d);
      };
#ifdef _OPENMP
      if (par == 1) {
        int nthr = threads > 0 ? threads : omp_get_max_threads();
        nestPar_ = nc < nthr + nthr / 2;   // nur wenn die oberste Ebene die Threads nicht füllt
        if (!nestPar_) {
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
      // Hände mit der ausgeteilten Karte haben im Teilbaum überall den Wert 0 (Board-Konflikt), daher ohne Prüfung addieren
      for (int kk = 0; kk < nc; kk++) {
        float w = wt ? n.cw[kk] : 1.f;
        const float* rv = res[kk].data();
        #pragma omp simd
        for (int i = 0; i < nT; i++) out[i] += w * rv[i];
      }
    } else {
      ArenaScope as;
      float* r = g_arena.get(nO); float* v = g_arena.get(nT);
      for (int kk = 0; kk < nc; kk++) {
        const int c = n.cards[kk];
        std::memcpy(r, reach, sizeof(float) * nO);
        for (int j : cardHands_[1 - trav][c]) r[j] = 0;
        walk(children_[n.first + kk], trav, r, v, mode, d);
        float w = wt ? n.cw[kk] : 1.f;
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
  if (!own || mode == EVAL) decode(Sq, scale_[2 * n.pid + 1], S, sz);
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
    for (int a = 0; a < A; a++) walk(children_[n.first + a], trav, reach, v + size_t(a) * nT, mode, d);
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
        for (int i = 0; i < nT; i++) { float r = ra[i]; ra[i] = r * (r > 0 ? d.pos : d.neg) + (va[i] - out[i]); }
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
    walk(children_[n.first + a], trav, r, v, mode, d);
    #pragma omp simd
    for (int i = 0; i < nT; i++) out[i] += v[i];
  }
  if (mode == TRAIN) {
    for (int a = 0; a < A; a++) {
      float* sa = S + size_t(a) * nO; const float* sg = sig + size_t(a) * nO;
      #pragma omp simd
      for (int j = 0; j < nO; j++) sa[j] = sa[j] * d.strat + reach[j] * sg[j];
    }
    scale_[2 * n.pid + 1] = encode(S, Sq, sz);
  }
}

void Solver::iterate(int n) {
  for (int k = 0; k < n && !stop; k++) {
    t_++;
    const Discount d = discount(t_);
    for (int trav = 0; trav < 2; trav++) {
      int op = 1 - trav;
      std::vector<float> reach(h_[op].size()), out(h_[trav].size());
      for (size_t j = 0; j < h_[op].size(); j++) reach[j] = h_[op][j].w;
      walk(0, trav, reach.data(), out.data(), TRAIN, d);
    }
  }
}

void Solver::restart() {
  std::fill(regret_.begin(), regret_.end(), int16_t(0)); std::fill(ssum_.begin(), ssum_.end(), int16_t(0)); std::fill(scale_.begin(), scale_.end(), 0.f);
  t_ = 0;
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
    walk(0, trav, reach.data(), out.data(), BR, {});
    double v = 0;
    for (size_t i = 0; i < h_[trav].size(); i++) v += double(h_[trav][i].w) * out[i];
    br[trav] = v / pairW;
  }
  // Gewinn durch bestes Gegenspiel gegenüber der eigenen Lösung; in Chips ist die Summe der eigenen Werte genau der Pot
  return (br[0] + br[1] - (hasUtil() ? profileValue(0) + profileValue(1) : pot0_)) / 2 / pot0_ * 100;
}
double Solver::profileValue(int p) {
  auto ev = handEV(p); double v = 0, w = 0;
  for (size_t i = 0; i < h_[p].size(); i++) {
    double m = 0; const auto& a = h_[p][i];
    for (auto& b : h_[1 - p]) if (a.c1 != b.c1 && a.c1 != b.c2 && a.c2 != b.c1 && a.c2 != b.c2) m += b.w;
    v += double(a.w) * m * ev[i]; w += double(a.w) * m;
  }
  return w > 0 ? v / w : 0;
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

std::vector<std::vector<float>> Solver::rootEV() {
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
  std::vector<std::vector<float>> ev(A, std::vector<float>(H.size(), 0.f));
  std::vector<float> v(H.size());
  // EV je Aktion: danach spielt die Hand bestmöglich gegen die Lösung des Gegners (Best Response).
  // Mit der Durchschnittsstrategie wären selten gewählte Aktionen zu schlecht bewertet: ihr Teilbaum ist kaum trainiert
  // (z. B. Call statt All-in mit 1,5 bb Rest: −6,7 statt +2 bb).
  for (int a = 0; a < A; a++) {
    walk(children_[n.first + a], p, reach.data(), v.data(), BR, {});
    for (size_t i = 0; i < H.size(); i++) ev[a][i] = norm[i] > 0 ? float(v[i] / norm[i]) : 0.f;
  }
  return ev;
}

std::vector<std::vector<float>> Solver::rootEVChips() {
  std::vector<float> keep[2];
  for (int p = 0; p < 2; p++) keep[p].swap(s_.util[p]);
  auto ev = rootEV();
  for (int p = 0; p < 2; p++) keep[p].swap(s_.util[p]);
  return ev;
}

Solver::Reply Solver::replyTo(int a, int hero) {
  Reply r;
  const int p = nodes_[0].player, op = 1 - p, c = child(0, a);
  const Node& n = nodes_[c];
  if (hero < 0 || n.type != Node::PLAYER || n.player != op || n.acts.empty() || n.acts[0].kind != 0) return r;
  const auto S = strategyAt(c);
  const auto& O = h_[op];
  const Combo& H = h_[p][hero];
  // Stärke am River (ein Board) bzw. Equity-Matrix des aktuellen Boards
  uint64_t bm = 0;
  for (int x : s_.board) bm |= bit(x);
  const float* row = nullptr;
  std::vector<int> rk;
  int mine = -1;
  if (s_.board.size() == 5) {
    for (size_t k = 0; k < b5mask_.size(); k++) if (b5mask_[k] == bm) {
      rk.assign(O.size(), -1);
      for (auto& x : b5_[k].sorted[op]) rk[x.idx] = x.rk;
      for (auto& x : b5_[k].sorted[p]) if (x.idx == hero) mine = x.rk;
    }
  } else {
    for (size_t k = 0; k < eqMask_.size(); k++) if (eqMask_[k] == bm) row = eqMat_[p][k].data() + size_t(hero) * O.size();
  }
  double all = 0, fold = 0, win = 0;
  for (size_t j = 0; j < O.size(); j++) {
    if (H.c1 == O[j].c1 || H.c1 == O[j].c2 || H.c2 == O[j].c1 || H.c2 == O[j].c2) continue;
    const double w = O[j].w, f = w * S[0][j];
    all += w; fold += f;
    if (row) win += (w - f) * row[j];
    else if (mine >= 0) win += (w - f) * (mine > rk[j] ? 1 : mine == rk[j] ? 0.5 : 0);
  }
  if (all <= 0) return r;
  r.fold = fold / all;
  if ((row || mine >= 0) && all - fold > 1e-3 * all) r.eq = win / (all - fold);
  return r;
}

std::vector<float> Solver::handEV(int p) {
  int op = 1 - p;
  const auto& H = h_[p];
  const auto& O = h_[op];
  std::vector<float> reach(O.size()), out(H.size());
  for (size_t j = 0; j < O.size(); j++) reach[j] = O[j].w;
  walk(0, p, reach.data(), out.data(), EVAL, {});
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
