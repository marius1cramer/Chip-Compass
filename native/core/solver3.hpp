// 3-Wege-Solver: Discounted CFR für drei Spieler nach dem Flop (Flop, Turn, River mit allen Karten).
// Alle drei Spieler haben gleich tiefe Stacks (keine Side-Pots).
// Kartenblocker: eigene Hand gegen jeden Gegner exakt; zwischen den beiden Gegnern wird Unabhängigkeit
// angenommen (Fehler im Bereich weniger Promille, spart einen Faktor ~50 an Rechenzeit).
#pragma once
#include <cstdint>
#include <vector>
#include <atomic>
#include "cards.hpp"
#include "solver.hpp"

namespace pt {

struct Spot3 {
  std::vector<int> board;          // 3 bis 5 Karten
  double pot = 0;                  // Pot zu Beginn
  double stack = 0;                // Reststack je Spieler (gleich)
  std::vector<Combo> range[3];     // Spieler 0 handelt zuerst, 2 zuletzt
  std::vector<double> bet[3] = {{0.33}, {0.66}, {0.75}};
  std::vector<double> raise[3] = {{1.0}, {1.0}, {}};
  int maxRaises[3] = {1, 1, 1};
  bool allin[3] = {false, false, true};   // All-in zusätzlich anbieten (je Street)
  double allinThresh = 0.67;
  bool bundleTurn = true;
  bool bundleRiver = true;   // River-Karten ohne Flush-Möglichkeit je Rang bündeln
  // freier Startpunkt mitten in einer Street (Review): Einsätze dieser Street, Reststacks, wer am Zug ist,
  // wer noch handeln muss (Bitmaske inkl. des Spielers am Zug), Raises dieser Street, Aktionen am Startknoten
  bool hasRoot = false;
  double rootBet[3] = {0, 0, 0}, rootStack[3] = {0, 0, 0};
  int rootToAct = 0, rootActive = 7, rootNeed = 7, rootRaises = 0;
  std::vector<Act> rootActs;
};

struct Node3 {
  enum Type : uint8_t { PLAYER, CHANCE, FOLDEND, SHOWDOWN } type;
  int8_t player = -1;
  uint8_t street = 0;
  uint8_t active = 7;        // Bitmaske der Spieler, die noch dabei sind
  float spent[3] = {0, 0, 0};
  int first = 0, num = 0;
  std::vector<Act> acts;
  std::vector<int> cards;
  std::vector<float> cw;
  int board5 = -1;
  uint64_t boardMask = 0;
  size_t mem = 0;
  int pid = -1;
};

class Solver3 {
 public:
  explicit Solver3(const Spot3& s);
  void iterate(int n);
  double exploitability();   // Ø Gewinn einer Best Response je Spieler in % vom Pot
  int iterations() const { return t_; }
  size_t memoryBytes() const { return (regret_.size() + ssum_.size()) * sizeof(int16_t) + nodes_.size() * sizeof(Node3); }
  size_t nodeCount() const { return nodes_.size(); }
  std::atomic<bool> stop{false};
  int threads = 0;

  // Abfrage eines Knotens über den Pfad: Einträge >= 0 = Aktionsindex, Einträge -1-c = Karte c (Chance)
  struct NodeInfo {
    bool ok = false; std::string err;
    int type = 0, player = -1, street = 0; int active = 7;
    std::vector<Act> acts;
    std::vector<float> strat;   // Durchschnittsstrategie der gefragten Hand
    std::vector<float> ev;      // EV je Aktion der gefragten Hand (Chips relativ zum Spotbeginn)
    double pot = 0, toCall = 0, bet[3] = {0, 0, 0}, spent[3] = {0, 0, 0};
    std::vector<float> rng[3];  // auf Wunsch: Range je Spieler an diesem Knoten, flach [Karte1, Karte2, Gewicht, …] in echten Karten
  };
  NodeInfo query(const std::vector<int>& path, int c1, int c2, bool wantEV, bool wantRange = false);
  const std::vector<Combo>& hands(int p) const { return h_[p]; }

 private:
  Spot3 s_;
  std::vector<Combo> h_[3];
  std::vector<int> hid_[3];       // Kombo → Index in h_[p], -1 = nicht in der Range
  std::vector<int> cardHands_[3][52];
  std::vector<int> same_[3][3];   // [Traverser][Gegner]: Index derselben Kombo beim Gegner, -1 = keine
  bool nest_ = false;   // die Turn-Karten füllen die Threads nicht: auch River-Knoten parallel
  std::vector<Node3> nodes_;
  std::vector<int> children_;
  std::vector<int16_t> regret_, ssum_;
  std::vector<float> scale_;
  int t_ = 0;
  double pot0_ = 0;
  struct Board5 { std::vector<Ranked> sorted[3]; };
  std::vector<Board5> b5_;
  std::vector<uint64_t> b5mask_;

  std::vector<float> weights(int p) const { std::vector<float> w; for (auto& h : h_[p]) w.push_back(h.w); return w; }   // Start-Range
  int board5Index(uint64_t mask);
  void prepareShowdowns();
  int build(int street, uint64_t bmask, const double* stack, const double* bet, const double* spent,
            int me, int active, int need, int raises);
  int streetEnd(int street, uint64_t bmask, const double* stack, const double* spent, int active);
  int addChance(int street, uint64_t bmask, const double* stack, const double* spent, int active, bool runout);

  enum Mode { TRAIN, EVAL, BR };
  // reach[p] für alle drei Spieler (auch den Traverser selbst, für die Strategiesummen)
  void walk(int ni, int trav, float* const* reach, float* out, Mode mode, Discount d);
  void oppMass(int trav, int q, const float* r, float* out) const;   // Σ Reach von q ohne Kartenkonflikt je Hand des Traversers
  void terminal(const Node3& n, int trav, float* const* reach, float* out);
  void sweep(const Board5& B, int trav, int q, const float* r, float* L, float* E, float* M) const;
};

}  // namespace pt
