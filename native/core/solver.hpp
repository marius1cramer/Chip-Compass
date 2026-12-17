// Postflop-Solver: Discounted CFR auf dem vollen Spielbaum ab einem beliebigen Spot
// (Flop, Turn oder River), mit allen Turn- und River-Karten und Betting auf jeder Street.
#pragma once
#include <cstdint>
#include <vector>
#include <string>
#include <atomic>
#include <memory>
#include <mutex>
#include <unordered_map>
#include "cards.hpp"

namespace pt {

struct Combo { int c1, c2; float w; };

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

// Ansicht eines beliebigen Knotens (Study-Modus): Pfad = Kind-Index je Knoten ab der Wurzel
struct NodeView {
  bool ok = false; std::string err;
  int type = 0, player = -1, street = 0;
  double spent[2] = {0, 0}, pot = 0;
  std::vector<int> board;                    // Boardkarten an diesem Knoten
  std::vector<Act> acts;                     // PLAYER: Aktionen
  std::vector<double> addAmt; std::vector<char> allin;   // PLAYER: eingezahlte Chips je Aktion, All-in?
  std::vector<int> cards; std::vector<float> cardW;   // CHANCE: Karten (Stellvertreter bei Bündelung) und Gewicht
  std::vector<float> reach[2];               // Gewicht je Hand bis hierher (Range)
  std::vector<std::vector<float>> strat;     // PLAYER: [Aktion][Hand]
  std::vector<std::vector<float>> evA;       // PLAYER: EV je Aktion je Hand (Anteil am Pot ab hier, in Chips)
  std::vector<float> ev[2], eq[2];           // EV und Equity je Hand beider Spieler
};

class Solver {
 public:
  explicit Solver(const Spot& s);
  void iterate(int n);                    // n DCFR-Iterationen
  double exploitability();                // in % vom Pot
  int iterations() const { return t_; }
  size_t memoryBytes() const { return (regret_.size() + ssum_.size()) * sizeof(int16_t) + scale_.size() * sizeof(float); }
  size_t nodeCount() const { return nodes_.size(); }
  // Durchschnittsstrategie an der Wurzel: [Aktion][Hand des Spielers am Zug]
  std::vector<std::vector<float>> rootStrategy() const;
  // EV je Aktion an der Wurzel je Hand des Spielers am Zug (Chips relativ zu jetzt), Equity je Hand
  void rootEV(std::vector<std::vector<float>>& ev, std::vector<float>& eq);
  // EV je Hand von Spieler p an der Wurzel (Durchschnittsstrategien, Chips relativ zu jetzt inkl. Potanteil)
  std::vector<float> handEV(int p);
  // rohe Equity je Hand von Spieler p gegen die Range des Gegners über alle Runouts (nur Flop/Turn mit All-in-Knoten)
  std::vector<float> rawEquity(int p);
  const std::vector<Combo>& hands(int p) const { return h_[p]; }
  NodeView view(const std::vector<int>& path, bool withEV, bool withEq);
  std::vector<std::vector<float>> strategyAt(int ni) const;
  // Equity je Hand beider Spieler gegeneinander (gewichtete Ranges) über alle Runouts des Boards
  void equity(const std::vector<int>& board, const std::vector<float>* reach, std::vector<float>* eq);
  const std::vector<Act>& rootActs() const { return nodes_[0].acts; }
  int rootPlayer() const { return nodes_[0].player; }
  double startStack(int p) const { return s_.stack[p]; }
  // Population-Modell (Drill „GTO + Population-Exploits“): Die Best-Response-Rechnung (rootEV, view) nimmt für Spieler vil
  // statt der GTO-Strategie das Spiel der typischen Population (popAdjust). -1 = aus.
  void setPop(int vil) { popVil_ = vil; }
  // Wurzelstrategie des Spielers am Zug, angepasst an die Population: [Aktion][Hand]
  std::vector<std::vector<float>> rootStrategyPop();
  std::atomic<bool> stop{false};
  int threads = 0;
  bool nestPar_ = false;   // gebündelter Flop: auch River-Knoten parallel
  int sampleK[3] = {0, 0, 0};   // Chance-Sampling beim Training: Karten je Turn-/River-Knoten (0 = alle)

 private:
  Spot s_;
  std::vector<Combo> h_[2];
  std::vector<Node> nodes_;
  std::vector<int> children_;
  // Regrets und Strategiesummen komprimiert in 16 Bit, Skalierung je Spielerknoten [2*k] Regret, [2*k+1] Summe
  std::vector<int16_t> regret_, ssum_;
  std::vector<float> scale_;
  int t_ = 0;
  int nDeck_ = 0;
  // Showdown-Daten je River-Board: Stärke je Hand beider Spieler und Sortierung
  struct SH { uint16_t idx, rk; uint8_t c1, c2; };   // rk = Rang der Handstärke auf diesem Board (6 Bytes, spart Speicherbandbreite)
  struct Board5 { std::vector<SH> sorted[2]; };   // je Spieler aufsteigend nach Stärke, ohne Hände mit Boardkarten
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
            int toAct, int raises, bool checked, bool allinRun, bool root);
  int addChance(int street, uint64_t bmask, double pot0, const double* stack, double* spent, bool allinRun);
  int board5Index(uint64_t mask);
  void prepareShowdowns();

  enum Mode { TRAIN, EVAL, BR };
  void walk(int ni, int trav, const float* reach, float* out, Mode mode, float wpos, float wneg, float wstrat);
  void terminalFold(const Node& n, int trav, const float* reach, float* out);
  void terminalShow(const Node& n, int trav, const float* reach, float* out);
  double pot0_ = 0;
  struct EqCache { std::vector<uint64_t> runs; std::vector<std::vector<uint32_t>> rk[2]; std::vector<std::vector<uint16_t>> ord[2]; };
  std::unordered_map<uint64_t, std::shared_ptr<EqCache>> eqCache_;
  std::mutex eqMx_;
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
