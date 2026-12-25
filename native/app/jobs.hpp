// Solver-Rechnungen: Warteschlange, laufende und fertige Rechnungen.
// Alle Rechnungen laufen nacheinander auf EINEM dauerhaften Solver-Thread. So baut OpenMP seine Thread-Gruppe nur
// einmal auf (das Auf- und Abbauen pro kurzlebigem Thread hat unter Windows/MinGW Speicherfehler verursacht).
// Priorität: dringende Rechnungen (aktueller Spot, Gegner) vor Vorausrechnungen; eine laufende Vorausrechnung wird
// angehalten und später an derselben Stelle fortgesetzt.
// Sperren immer in dieser Reihenfolge: Verzeichnis (g_jobsMx), einzelne Rechnung (Job::mx), Datenbank (Db).
#pragma once
#include <atomic>
#include <condition_variable>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <vector>
#include "../core/solver.hpp"
#include "../core/solver3.hpp"
#ifdef CC_GPU   // PC-Programm: Heads-up-Solver auch auf der Grafikkarte
#include "../core/gpu.hpp"
#endif
#include "common.hpp"

struct Job {
  // --- Auftrag (steht beim Einreihen fest) ---
  int id = 0;
  std::string key;                     // Anfrage als Text: gleiche Anfrage = gleiche Rechnung
  bool three = false;                  // 3-Wege-Rechnung; der Solver bleibt nach dem Ende erhalten (Abfragen einzelner Knoten)
  pt::Spot spot;                       // der Baum wird erst beim Rechnen aufgebaut (spart Speicher in der Warteschlange)
  pt::Spot3 spot3;
  json heroIn;                         // Eingabe-Hände des Spielers am Zug
  json heroCards;                      // deine Hand
  std::string pop;                     // Drill-Exploits: "h" = Spieler am Zug ist der Nutzer (EV gegen die Population), "v" = Gegner am Zug (spielt wie die Population)
  double budgetMs = 8000, target = 0.5;   // Zeitbudget; Ziel: höchstens so viel Prozent vom Pot ausnutzbar
  int maxIt = 1000, threads = 0;
  bool noGpu = false;                  // Einstellung „Prozessor“ oder Karte für diese Rechnung ausgefallen
  std::atomic<bool> prefetch{false};   // Vorausrechnung (niedrige Priorität, wird vorgezogen, sobald sie gebraucht wird)

  // --- Stand für wartende Anfragen (unter mx) ---
  std::mutex mx;
  std::condition_variable cv;
  json snap;                           // letztes Ergebnis
  bool wantSnap = false;               // jemand wartet auf ein Zwischenergebnis
  bool done = false;
  bool preempted = false;              // vorzeitig abgebrochen → Ergebnis nicht wiederverwenden
  std::string err;
  std::atomic<bool> exited{false};     // der Solver-Thread ist fertig damit (erst dann löschen)
  std::unique_ptr<pt::Solver> sv;
  std::shared_ptr<pt::Solver3> sv3;

  // --- Rechenschleife (nur Solver-Thread; Vorausrechnungen werden angehalten und später fortgesetzt) ---
  bool started = false;
  Clock::time_point t0, suspendAt;
  double pausedMs = 0, itMs = 0;       // Pausen insgesamt, Dauer einer Iteration (geglättet)
  double expl = -1;                    // letzte Prüfung: so viel Prozent vom Pot ist ausnutzbar
  int explAt = -1, nextCheck = 10;     // bei dieser Iteration geprüft, nächste Prüfung
  std::vector<int> mapIn;              // Index in der Solver-Handliste je Eingabe-Hand (-1 = nicht drin)
  int heroIdx = -1;
#ifdef CC_GPU
  std::unique_ptr<pt::GpuRun> gpu;     // rechnet gerade auf der Karte
#endif

  double elapsedMs() const { return msSince(t0) - pausedMs; }
  void begin(int firstCheck);          // Uhr und Prüfungen auf Anfang
  void suspend() { suspendAt = Clock::now(); }
  void resume() { pausedMs += msSince(suspendAt); }
  void planCheck(int it, double minStep, double divisor);   // nächste Prüfung dort, wo das Ziel voraussichtlich erreicht ist
  bool snapWanted() { std::lock_guard<std::mutex> lk(mx); return wantSnap; }
  void publish(const json& r, bool final) { std::lock_guard<std::mutex> lk(mx); publishLocked(r, final); }   // Ergebnis an die Wartenden
  void publishLocked(const json& r, bool final);   // mx ist schon gesperrt
  bool cancelledBeforeStart();         // schon vor dem ersten Durchgang abgebrochen: als erledigt melden
};
using JobPtr = std::shared_ptr<Job>;

// ---------------- Verzeichnis ----------------
JobPtr findJob(int id);
// Rechnung zur gleichen Anfrage, fertig oder in Arbeit (eine Vorausrechnung wird vorgezogen, wenn pre falsch ist); sonst null
JobPtr reuseJob(const std::string& key, bool pre);
// Eine dringende Anfrage stoppt alles andere Dringende, das noch läuft; Vorausrechnungen bleiben
void stopUrgent();
void stopPrefetch();                   // Drill-Auswahl geändert: alle laufenden Vorausrechnungen abbrechen
void stopJob(Job& j);
void addFinished(const JobPtr& jp);    // schon gelöst (aus der Datenbank): nur ins Verzeichnis
void addJob(const JobPtr& jp);         // ins Verzeichnis und in die Warteschlange
void dropOldJobs();                    // alte fertige Ergebnisse vergessen
void dropOldThreeWay();                // nur die neuesten zwei 3-Wege-Lösungen im Speicher behalten
bool jobsBusy();
// mode "now": vorläufiges Ergebnis (wartet auf die nächste Iteration); "final": bis zum Ende rechnen lassen; "stop": sofort beenden
json jobResult(int id, const std::string& mode, int waitMs);
json jobStatus();                      // Überblick für die Fehlersuche

// ---------------- Solver-Thread ----------------
void solverThread();
bool urgentWaiting();                  // wartet etwas Dringendes? Dann hält eine Vorausrechnung an
double pauseMb();                      // bis zu dieser Größe darf eine Vorausrechnung angehalten im Speicher bleiben
// Rechnen bis zum Ende; true = angehalten (Vorausrechnung, etwas Dringendes wartet)
bool runHeadsUp(Job& j);               // solve_hu.cpp
bool runThreeWay(Job& j);              // solve_3way.cpp

// ---------------- Anfragen der Oberfläche ----------------
json startSolve(const json& q);        // solve_hu.cpp
json startSolve3(const json& q);       // solve_3way.cpp
json node3(const json& q);             // Knoten einer fertigen 3-Wege-Lösung abfragen
json jobReply(const Job& j, const char* how);
