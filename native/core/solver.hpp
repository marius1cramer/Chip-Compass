// Postflop-Solver: Discounted CFR auf dem vollen Spielbaum ab einem beliebigen Spot
// (Flop, Turn oder River), mit allen Turn- und River-Karten und Betting auf jeder Street.
#pragma once
#include <cstdint>
#include <vector>
#include <string>
#include <algorithm>
#include <atomic>
#include <memory>
#include <mutex>
#include <unordered_map>
#include "cards.hpp"

namespace pt {

struct Combo { int c1, c2; float w; };
// Hand auf einem River-Board: Index in der Handliste, Rang der Stärke, Karten (6 Bytes, spart Speicherbandbreite)
struct Ranked { uint16_t idx, rk; uint8_t c1, c2; };
struct Discount { float pos = 0, neg = 0, strat = 0; };   // Gewichte eines Trainingsdurchgangs: Regrets über/unter 0, Strategiesumme

// Aktion an der Wurzel (von der Oberfläche vorgegeben) oder im Baum.
// kind: 0 Fold, 1 Check, 2 Call, 3 Bet (amt = Einsatz), 4 Raise (amt = auf Gesamtbetrag dieser Street)
struct Act { int kind; double amt; };

struct SizeCfg {
  // Bet-Größen als Anteil vom Pot je Street (Flop, Turn, River)
  std::vector<double> bet[3] = {{0.33, 0.75}, {0.5, 1.0}, {0.5, 1.0}};
  // Raise: Zuschlag als Anteil vom Pot nach dem Call
  std::vector<double> raise[3] = {{0.75}, {0.75}, {0.75}};
  // Raise gegen sehr kleine Bets (bis 20 % Pot), wenn die Street sonst keine Raise-Größe hat. Seit Version 108 aus:
  // sonst konnte nur die 10-%-Bet normal geraist werden, größere Bets nur per All-in, und die kleine Bet stand schlechter da.
  // Ein normaler Raise gegen alle Flop-Bets halbiert die Iterationen (getestet), daher für alle Größen gleich: nur All-in.
  std::vector<double> raiseSmall = {};
  int maxRaises = 2;          // Raises je Street (nach der ersten Bet)
  double allinThresh = 0.67;  // Bet/Raise ab diesem Anteil des Reststacks wird zum All-in
  bool addAllin = true;       // All-in immer zusätzlich anbieten
};

struct Spot {
  std::vector<int> board;     // 3 bis 5 Karten
  double pot = 0;             // Pot inklusive aller Einsätze dieser Street
  double stack[2] = {0, 0};   // Reststacks [OOP, IP]
  double bet[2] = {0, 0};     // Einsätze dieser Street [OOP, IP]
  int raises = 0;             // bisherige Raises dieser Street
  int toAct = 0;              // 0 OOP, 1 IP
  bool checked = false;       // hat der andere Spieler auf dieser Street schon gecheckt?
  std::vector<Act> rootActs;  // Optionen an der Wurzel (leer = aus SizeCfg erzeugen)
  std::vector<Combo> range[2];
  SizeCfg cfg;
  bool bundleRiver = false;   // River-Karten gleichen Rangs bündeln, wenn ihre Farbe keinen Flush mehr ergeben kann. Im Programm aus: schneller, verschiebt aber Bewertungen (UEBERGABE.md, Version 124)
  bool thinRiver = false;     // nur Kalibrierung (werkzeuge/kalibrierung/messen_icm.cpp): zusätzlich je zwei Ränge zusammenfassen
  // ICM (Turnier, seit Version 133): Wert des Endstacks je Spieler [OOP, IP] in Preisgeld, an gleichmäßig verteilten Stützstellen von 0 bis
  // stack[0] + stack[1] + pot. Leer = es zählen Chips. Die beiden Tabellen sind unabhängig skaliert, das Spiel ist dann kein Nullsummenspiel.
  std::vector<float> util[2];
  bool bundleTurn = false;    // Flop: Turn-Karten gleichen Rangs ohne Flush-Relevanz bündeln
};

struct Node {
  enum Type : uint8_t { PLAYER, CHANCE, FOLD, SHOWDOWN, ALLIN } type;
  int8_t player = -1;       // PLAYER: am Zug; FOLD: wer gefoldet hat
  uint8_t street = 0;       // 0 Flop, 1 Turn, 2 River
  double spent[2] = {0, 0}; // seit Spotbeginn investiert
  int first = 0, num = 0;   // Kinder in children[]
  std::vector<Act> acts;    // PLAYER: Aktionen
  std::vector<int> cards;   // CHANCE: Karte je Kind
  std::vector<float> cw;    // CHANCE: Gewicht je Kind (gebündelte Turn-Karten), leer = 1
  int board5 = -1;          // SHOWDOWN: Index des River-Boards; ALLIN: Index der Equity-Matrix
  uint64_t boardMask = 0;   // alle Boardkarten bis hier
  size_t mem = 0;           // PLAYER: Offset in Speicher (regret/strategy)
  int pid = -1;             // PLAYER: laufende Nummer (Skalierung)
};

class Solver {
 public:
  explicit Solver(const Spot& s);
  void iterate(int n);                    // n DCFR-Iterationen
  void restart();                         // Training verwerfen, von vorn beginnen
  double exploitability();                // in % vom Pot
  int iterations() const { return t_; }
  size_t memoryBytes() const { return (regret_.size() + ssum_.size()) * sizeof(int16_t) + scale_.size() * sizeof(float); }
  size_t nodeCount() const { return nodes_.size(); }
  // Durchschnittsstrategie an der Wurzel: [Aktion][Hand des Spielers am Zug]
  std::vector<std::vector<float>> rootStrategy() const { return strategyAt(0); }
  std::vector<std::vector<float>> strategyAt(int ni) const;   // dasselbe für einen beliebigen Spielerknoten
  const Node& node(int ni) const { return nodes_[ni]; }
  int child(int ni, int k) const { return children_[nodes_[ni].first + k]; }
  // EV je Aktion an der Wurzel je Hand des Spielers am Zug (Chips relativ zu jetzt)
  std::vector<std::vector<float>> rootEV();
  // dasselbe in Chips statt Preisgeld: der Gegner spielt weiter seine ICM-Lösung, nur die Werte am Ende sind Chips (für „Warum?“)
  std::vector<std::vector<float>> rootEVChips();
  // Antwort des Gegners auf Wurzel-Aktion a, aus Sicht der Hand hero: wie oft er foldet (-1 = er kann nicht folden) und
  // die Equity der Hand gegen die Hände, mit denen er weiterspielt (-1 = nicht berechenbar)
  struct Reply { double fold = -1, eq = -1; };
  Reply replyTo(int a, int hero);
  // EV je Hand von Spieler p an der Wurzel (Durchschnittsstrategien, Chips relativ zu jetzt inkl. Potanteil)
  std::vector<float> handEV(int p);
  // rohe Equity je Hand von Spieler p gegen die Range des Gegners über alle Runouts (nur Flop/Turn mit All-in-Knoten)
  std::vector<float> rawEquity(int p);
  const std::vector<Combo>& hands(int p) const { return h_[p]; }
  const std::vector<Act>& rootActs() const { return nodes_[0].acts; }
  int rootPlayer() const { return nodes_[0].player; }
  bool hasUtil() const { return !s_.util[0].empty(); }
  // Wert für Spieler p, wenn sich sein Stack ab jetzt um net Chips ändert (0 = Fold sofort); ohne ICM gleich net
  double val(int p, double net) const {
    const auto& U = s_.util[p]; if (U.empty()) return net;
    const double tot = s_.stack[0] + s_.stack[1] + s_.pot; const int m = int(U.size()) - 1;
    auto at = [&](double y) { double x = std::min(std::max(y / tot, 0.0), 1.0) * m; int i = std::min(int(x), m - 1); return U[i] + (x - i) * (double(U[i + 1]) - U[i]); };
    return at(s_.stack[p] + net) - at(s_.stack[p]);
  }
  double profileValue(int p);   // Mittelwert von Spieler p, wenn beide ihre Durchschnittsstrategie spielen
  // Population-Modell (Drill „GTO + Population-Exploits“): Die Best-Response-Rechnung (rootEV) nimmt für Spieler vil
  // statt der GTO-Strategie das Spiel der typischen Population (popAdjust). -1 = aus.
  void setPop(int vil) { popVil_ = vil; }
  // Wurzelstrategie des Spielers am Zug, angepasst an die Population: [Aktion][Hand]
  std::vector<std::vector<float>> rootStrategyPop();
  std::atomic<bool> stop{false};
  int threads = 0;

 private:
  friend struct GpuSolver;   // gpu.cpp: gleicher Baum, gleicher Speicher
  Spot s_;
  std::vector<Combo> h_[2];
  std::vector<Node> nodes_;
  std::vector<int> children_;
  // Regrets und Strategiesummen komprimiert in 16 Bit, Skalierung je Spielerknoten [2*k] Regret, [2*k+1] Summe
  std::vector<int16_t> regret_, ssum_;
  std::vector<float> scale_;
  int t_ = 0;
  bool nestPar_ = false;   // gebündelter Flop: auch River-Knoten parallel
  // Showdown-Daten je River-Board: Stärke je Hand beider Spieler und Sortierung
  struct Board5 { std::vector<Ranked> sorted[2]; };   // je Spieler aufsteigend nach Stärke
  std::vector<Board5> b5_;
  std::vector<uint64_t> b5mask_;
  std::vector<int> cardHands_[2][52];   // je Spieler und Karte: Hände, die diese Karte enthalten
  std::vector<int> same_[2];   // Index der identischen Kombo beim Gegner
  // All-in vor dem River: Equity-Matrix je Board (Spieler 0 gegen Spieler 1, Anteil am Pot, über alle Runouts)
  std::vector<uint64_t> eqMask_;
  std::vector<std::vector<float>> eqMat_[2];   // [Spieler] Zeilen = eigene Hände, Spalten = Gegner, 0 bei Konflikt
  int eqIndex(uint64_t mask);
  void prepareEquity();
  void terminalAllin(const Node& n, int trav, const float* reach, float* out);

  int build(int street, uint64_t bmask, double pot0, const double* stack, const double* bet, double* spent,
            int toAct, int raises, bool checked, bool root);
  int addChance(int street, uint64_t bmask, double pot0, const double* stack, double* spent, bool allinRun);
  int board5Index(uint64_t mask);
  void prepareShowdowns();

  enum Mode { TRAIN, EVAL, BR };
  void walk(int ni, int trav, const float* reach, float* out, Mode mode, Discount d);
  void terminalFold(const Node& n, int trav, const float* reach, float* out);
  void terminalShow(const Node& n, int trav, const float* reach, float* out);
  double pot0_ = 0;
  // Population-Modell: Handstärke je Hand gegen die Start-Range des Gegners (Mittel über alle River-Boards des Baums),
  // dazu die Hände aufsteigend nach Stärke
  int popVil_ = -1;
  struct HSt { std::vector<float> hs; std::vector<int> ord; };
  std::unordered_map<uint64_t, std::shared_ptr<HSt>> hsCache_[2];
  std::mutex hsMx_;
  std::shared_ptr<HSt> handStrength(int p, uint64_t mask);
  void popAdjust(const Node& n, int p, const float* reach, float* sig);
};

}  // namespace pt
