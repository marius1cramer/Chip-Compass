// Chip Compass (früher Poker-Trainer): natives Programm.
// Lokaler Server (nur 127.0.0.1) mit eingebetteter Oberfläche, SQLite-Datenbank und Postflop-Solver.
//
//   main.cpp      Start: ältere Version ablösen, Datenbank öffnen, Threads starten, Anfragen annehmen
//   api.cpp       was die Oberfläche anfragt (/api/…)
//   http.cpp      HTTP-Verbindungen
//   jobs.cpp      Rechnungen: Warteschlange, Solver-Thread, Ergebnisse
//   solve_hu.cpp, solve_3way.cpp   eine Rechnung zu zweit bzw. zu dritt
//   gpu_guard.cpp Grafikkarte: Auswahl und Absicherung
//   db.cpp, library.cpp   Datenbank, Spot-Bibliothek
//   platform.cpp  Windows/Linux/Android: Fenster, Abstürze, Wächter
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <exception>
#include <thread>
#include "api.hpp"
#include "common.hpp"
#include "db.hpp"
#include "http.hpp"
#include "jobs.hpp"
#include "library.hpp"
#include "platform.hpp"

static void pause(int ms) { std::this_thread::sleep_for(std::chrono::milliseconds(ms)); }

// Port belegen. Läuft schon ein Chip Compass: ein älteres ablösen, sonst nur das Fenster öffnen.
// INVALID_SOCKET = nicht starten, exitCode ist dann der Rückgabewert des Programms
static sock_t takePort(int& exitCode) {
  sock_t ls = tryListen();
  if (ls != INVALID_SOCKET) return ls;
  exitCode = 1;
  const json info = json::parse(httpLocal("GET", "/api/info"), nullptr, false);
  if (info.is_discarded() || !info.is_object() || !info.value("native", false)) {
    notifyUser("Port " + std::to_string(PORT) + " ist von einem anderen Programm belegt. Bitte das andere Programm beenden und Chip Compass neu starten.");
    return ls;
  }
  const int other = std::atoi(info.value("version", std::string("0")).c_str());
  if (other >= std::atoi(VERSION)) {
    printf("Chip Compass läuft schon. Ich öffne nur das Fenster.\n");
    openWindow();
    exitCode = 0;
    return ls;
  }
  printf("Eine ältere Version (%d) läuft noch. Ich beende sie und übernehme.\n", other);   // ohne Konsole unsichtbar
  fflush(stdout);
  httpLocal("POST", "/api/quit");
  for (int i = 0; i < 40 && ls == INVALID_SOCKET; i++) {
    pause(250);
    if (i == 6) killOldInstance();   // alte Versionen kennen /api/quit noch nicht
    ls = tryListen();
  }
  if (ls == INVALID_SOCKET)
    notifyUser("Eine ältere Version ließ sich nicht beenden. Bitte im Task-Manager poker-trainer.exe bzw. chip-compass.exe beenden (oder ihr schwarzes Fenster schließen) und neu starten.");
  return ls;
}

int main(int argc, char** argv) {
  platformInit();
  netInit();
  g_dir = programDir(argv[0]);
  // Android-App: das Programm liegt in einem schreibgeschützten Ordner, Datenbank und Protokoll kommen in den App-Datenordner
  if (const char* d = getenv("POKER_DATA_DIR")) {
    g_dir = d;
    if (!g_dir.empty() && g_dir.back() != '/') g_dir += '/';
  }
  bool worker = false, restarted = false;
  for (int i = 1; i < argc; i++) {
    if (!strcmp(argv[i], "--worker")) worker = true;
    if (!strcmp(argv[i], "--restart")) restarted = true;
  }
  if (!worker && !getenv("POKER_NO_SUPERVISOR")) {
    const int rc = supervise(argc, argv);
    if (rc != -1) return rc;
  }
  int exitCode = 0;
  const sock_t ls = takePort(exitCode);
  if (ls == INVALID_SOCKET) return exitCode;

  migrateOldFolder();
  dbOpen();
  packImportPending();
  installCrashHandlers();
  printf("Chip Compass %s läuft: http://127.0.0.1:%d/\n", VERSION, PORT);
  printf("Datenbank: %spoker_trainer.db\n", g_dir.c_str());
  printf("Solver: %u Threads.\n", std::thread::hardware_concurrency());
  fflush(stdout);
  std::thread(idleWatch).detach();
  std::thread(solverThread).detach();
  std::thread(taskbarIcon).detach();
  if (!restarted) std::thread([] { pause(300); openWindow(); }).detach();
  for (;;) {
    const sock_t c = acceptNext(ls);
    if (c != INVALID_SOCKET) std::thread(handle, c).detach();
  }
}
