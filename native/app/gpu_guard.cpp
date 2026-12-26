#include "gpu_guard.hpp"
#ifdef CC_GPU
#include <cstdio>
#include <cstdlib>
#include <cstring>

static std::mutex g_mx;
static std::string g_name, g_why = "wird gesucht";   // unter g_mx, für /api/info
// ab hier nur Solver-Thread
static bool g_on = false;
static int g_strikes = 0, g_errors = 0;

static void setInfo(const std::string& name, const std::string& why) {
  std::lock_guard<std::mutex> l(g_mx);
  g_name = name;
  g_why = why;
}
bool gpuReady() {
  std::lock_guard<std::mutex> l(g_mx);
  return !g_name.empty();
}
void gpuInfo(json& o) {
  std::lock_guard<std::mutex> l(g_mx);
  o["gpu"] = g_name;
  o["gpuWhy"] = g_why;
}

// Wächter-Datei: steht nur da, solange die Karte rechnet. Stürzt das Programm dabei zweimal hintereinander ab (Treiberfehler),
// bleibt die Karte in dieser Version aus. Jede sauber beendete Rechnung setzt den Zähler zurück.
static std::string guardPath() { return g_dir + "chip-compass-grafikkarte.tmp"; }
static void guardWrite(int n) {
  if (FILE* f = fopen(guardPath().c_str(), "w")) { fprintf(f, "%s %d", VERSION, n); fclose(f); }
}
static int guardRead() {
  char v[32] = "";
  int k = 0;
  FILE* f = fopen(guardPath().c_str(), "r");
  if (!f) return 0;
  const bool ok = fscanf(f, "%31s %d", v, &k) == 2 && !strcmp(v, VERSION);
  fclose(f);
  return ok ? k : 0;
}
static void guardOn() { guardWrite(g_strikes + 1); }
static void guardOff() { g_strikes = 0; remove(guardPath().c_str()); }
void gpuQuit() { remove(guardPath().c_str()); }

void gpuFind() {
  if (getenv("CC_NO_GPU")) { setInfo("", "abgeschaltet"); return; }
  g_strikes = guardRead();
  if (g_strikes >= 2) {
    errLog("Grafikkarte: nach zwei Abstürzen abgeschaltet, es rechnet der Prozessor");
    setInfo("", "nach zwei Abstürzen abgeschaltet");
    return;
  }
  const int before = g_strikes;
  guardOn();
  try {
    const std::string n = pt::gpuOpen();
    g_on = !n.empty();
    setInfo(n, n.empty() ? "keine passende Karte gefunden" : "");
  } catch (const std::exception& e) {
    errLog(std::string("Grafikkarte: ") + e.what());
    setInfo("", e.what());
  }
  if (before) guardWrite(before);   // alter Absturz zählt weiter, bis eine Rechnung sauber durchläuft
  else guardOff();
}
// Karte lohnt sich am Flop und Turn; kleine Bäume (River, fast alles all-in) sind auf dem Prozessor schneller fertig als die Vorbereitung
bool gpuWants(const Job& j, const pt::Solver& s) {
  return g_on && !j.noGpu && j.spot.board.size() < 5 && s.memoryBytes() > size_t(4) << 20;
}
void gpuBegin(Job& j, pt::Solver& s) {
  guardOn();
  j.gpu = pt::gpuStart(s);
}
void gpuDrop(Job& j) {
  if (!j.gpu) return;
  j.gpu.reset();
  guardOff();
}
void gpuFailed(Job& j, const std::exception& e) {
  errLog(std::string("Grafikkarte: ") + e.what() + ", weiter mit dem Prozessor");
  if (j.gpu) j.gpu.reset();
  guardOff();
  j.noGpu = true;
  if (dynamic_cast<const pt::GpuNoMemory*>(&e)) return;   // voller Speicher betrifft nur diese Rechnung
  g_on = false;
  if (++g_errors >= 3) {   // nach drei anderen Fehlern bleibt die Karte bis zum Neustart aus
    pt::gpuClose();
    setInfo("", "nach mehreren Fehlern abgeschaltet");
    return;
  }
  try { g_on = !pt::gpuOpen().empty(); }
  catch (const std::exception& e2) { errLog(std::string("Grafikkarte: ") + e2.what()); }
  if (!g_on) setInfo("", e.what());
}
#endif
