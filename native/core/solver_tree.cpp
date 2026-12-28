// Solver für zwei Spieler: Spielbaum aufbauen, Showdowns und All-in-Equity vorbereiten
#include "cfr.hpp"

namespace pt {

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
  build(street, bm, s_.pot, stack, bet, spent, s_.toAct, s_.raises, s_.checked, true);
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
  const bool bundle = !allinRun && ((street == 1 && s_.bundleTurn) || (street == 2 && s_.bundleRiver));
  const auto deal = dealCards(bmask, bundle, bundle && s_.thinRiver && street == 2);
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
      k = build(street, nb, pot0, stack, bet0, spent, 0, 0, false, false);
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
                  int me, int raises, bool checked, bool root) {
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
        if (to - betIn[me] >= cfg.allinThresh * stackIn[me] || to >= capTo) to = capTo;
        tos.push_back(to);
      }
      if (cfg.addAllin) tos.push_back(capTo);
      uniqueSizes(tos);
      for (double to : tos) if (to > betIn[op] + 1e-9) acts.push_back({4, to});
    } else if (s_.raises >= 1 && street == int(s_.board.size()) - 3 && stackIn[me] > toCall + 1e-9 && stackIn[op] > 1e-9) {
      acts.push_back({4, capTo});  // Wurzel steht schon gegen einen Raise: auf den Re-Raise bleibt dem anderen das All-in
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
      uniqueSizes(tos);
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
      else k = build(street, bmask, pot0, stack, bet, spent, op, raises, true, false);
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
      k = build(street, bmask, pot0, stack, bet, spent, op, a.kind == 4 ? raises + 1 : raises, false, false);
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

void Solver::prepareShowdowns() {
  b5_.resize(b5mask_.size());
  #pragma omp parallel for schedule(dynamic, 16)
  for (int b = 0; b < int(b5mask_.size()); b++) rankBoard(b5mask_[b], h_, 2, b5_[b].sorted);
}

}  // namespace pt
