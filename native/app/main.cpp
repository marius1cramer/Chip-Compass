// Chip Compass (früher Poker-Trainer): natives Programm.
// Lokaler Server (nur 127.0.0.1) mit eingebetteter Oberfläche, SQLite-Datenbank und Postflop-Solver.
#include <algorithm>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdio>
#include <cstring>
#include <deque>
#include <map>
#include <memory>
#include <mutex>
#include <sstream>
#include <string>
#include <fstream>
#include <thread>
#include <vector>
#include "../core/solver.hpp"
#include "../core/solver3.hpp"
#include "json.hpp"
extern "C" {
#include "sqlite3.h"
}

#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <shellapi.h>
#include <iphlpapi.h>
typedef SOCKET sock_t;
#define CLOSESOCK closesocket
#else
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>
#include <sys/wait.h>
#include <csignal>
typedef int sock_t;
#define CLOSESOCK close
#define INVALID_SOCKET (-1)
#endif

using json = nlohmann::json;
using namespace pt;

extern const unsigned char UI_HTML[];
extern const size_t UI_HTML_LEN;

static const int PORT = 8377;
static const char* VERSION = "109";
static std::string g_dir;  // Ordner der Exe
static sqlite3* g_db = nullptr;
static std::mutex g_dbMx;

static std::string nowStr() {
  time_t t = time(nullptr);
  char b[32];
  strftime(b, sizeof b, "%Y-%m-%d %H:%M:%S", localtime(&t));
  return b;
}

// ---------------- Datenbank ----------------
static void dbExec(const char* sql) {
  char* err = nullptr;
  if (sqlite3_exec(g_db, sql, nullptr, nullptr, &err) != SQLITE_OK) { fprintf(stderr, "SQL: %s\n", err ? err : "?"); sqlite3_free(err); }
}
// Fertige Solver-Lösungen dauerhaft speichern: vorausgerechnete Spots überstehen einen Neustart.
// Als Schlüssel dient ein Hash der Anfrage (FNV-1a 64 Bit plus Länge), der Volltext enthält die Ranges und ist groß.
static std::string keyHash(const std::string& k) {
  uint64_t h = 1469598103934665603ULL;
  for (unsigned char c : k) { h ^= c; h *= 1099511628211ULL; }
  char b[48]; snprintf(b, sizeof b, "%016llx-%zu", (unsigned long long)h, k.size());
  return b;
}
static const int CACHE_MAX = 800;
static void dbCachePut(const std::string& key, const std::string& val) {
  std::lock_guard<std::mutex> lk(g_dbMx);
  if (!g_db) return;
  sqlite3_stmt* st = nullptr;
  sqlite3_prepare_v2(g_db, "INSERT OR REPLACE INTO solve_cache(key, result, ts) VALUES(?, ?, ?)", -1, &st, nullptr);
  const std::string kh = keyHash(key);
  sqlite3_bind_text(st, 1, kh.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(st, 2, val.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_int64(st, 3, (sqlite3_int64)time(nullptr));
  sqlite3_step(st); sqlite3_finalize(st);
  static int n = 0;
  if (++n % 25 == 0) {
    // Spots der Bibliothek bleiben immer erhalten
    std::string q = "DELETE FROM solve_cache WHERE key NOT IN (SELECT keyhash FROM spot_lib WHERE keyhash IS NOT NULL) AND key NOT IN (SELECT key FROM solve_cache ORDER BY ts DESC LIMIT " + std::to_string(CACHE_MAX) + ")";
    dbExec(q.c_str());
  }
}
static bool dbCacheGet(const std::string& key, std::string& out) {
  std::lock_guard<std::mutex> lk(g_dbMx);
  if (!g_db) return false;
  sqlite3_stmt* st = nullptr; bool ok = false;
  sqlite3_prepare_v2(g_db, "SELECT result FROM solve_cache WHERE key = ?", -1, &st, nullptr);
  const std::string kh = keyHash(key);
  sqlite3_bind_text(st, 1, kh.c_str(), -1, SQLITE_TRANSIENT);
  if (sqlite3_step(st) == SQLITE_ROW) { out = reinterpret_cast<const char*>(sqlite3_column_text(st, 0)); ok = true; }
  sqlite3_finalize(st);
  return ok;
}
// Umbenennung zu Chip Compass (Version 103): Wer den neuen Ordner "Chip-Compass" neben den alten Ordner "Poker-Trainer" entpackt,
// bekommt beim ersten Start seine Daten mit. Die Datenbank wird kopiert (mit Write-Ahead-Log), das Original bleibt unverändert.
static bool fileExists(const std::string& p) { FILE* f = fopen(p.c_str(), "rb"); if (!f) return false; fclose(f); return true; }
static bool copyFile(const std::string& a, const std::string& b) {
  FILE* in = fopen(a.c_str(), "rb"); if (!in) return false;
  FILE* out = fopen(b.c_str(), "wb"); if (!out) { fclose(in); return false; }
  std::vector<char> buf(1 << 16); size_t n; bool ok = true;
  while ((n = fread(buf.data(), 1, buf.size(), in)) > 0) if (fwrite(buf.data(), 1, n, out) != n) { ok = false; break; }
  if (ferror(in)) ok = false;
  fclose(in); if (fclose(out) != 0) ok = false;
  return ok;
}
static void errLog(const std::string& msg);
static void migrateOldFolder() {
  if (getenv("POKER_DATA_DIR") || g_dir.empty()) return;
  const std::string db = "poker_trainer.db";
  if (fileExists(g_dir + db)) return;
  const std::string sep(1, g_dir.back()), old = g_dir + ".." + sep + "Poker-Trainer" + sep;
  if (!fileExists(old + db)) return;
  bool ok = copyFile(old + db, g_dir + db);
  if (ok && fileExists(old + db + "-wal")) ok = copyFile(old + db + "-wal", g_dir + db + "-wal");
  if (!ok) { remove((g_dir + db).c_str()); remove((g_dir + db + "-wal").c_str()); errLog("Daten aus dem Ordner Poker-Trainer ließen sich nicht übernehmen"); return; }
  printf("Daten aus dem alten Ordner Poker-Trainer übernommen.\n");
}
static void initDb() {
  std::string path = g_dir + "poker_trainer.db";
  if (sqlite3_open(path.c_str(), &g_db) != SQLITE_OK) { fprintf(stderr, "Datenbank lässt sich nicht öffnen: %s\n", path.c_str()); exit(1); }
  dbExec("PRAGMA journal_mode=WAL;");
  dbExec("CREATE TABLE IF NOT EXISTS state(key TEXT PRIMARY KEY, value TEXT NOT NULL, updated TEXT NOT NULL);"
         "CREATE TABLE IF NOT EXISTS hands(id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, position TEXT, hand TEXT, players INTEGER, stack REAL, net_bb REAL);"
         "CREATE TABLE IF NOT EXISTS decisions(id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, street TEXT, kind TEXT, position TEXT, hand TEXT, action TEXT, grade TEXT);"
         "CREATE TABLE IF NOT EXISTS solve_cache(key TEXT PRIMARY KEY, result TEXT NOT NULL, ts INTEGER NOT NULL);"
         "CREATE TABLE IF NOT EXISTS spot_lib(id INTEGER PRIMARY KEY AUTOINCREMENT, sett TEXT NOT NULL, street INTEGER, pt TEXT, pos INTEGER, tex INTEGER, seed INTEGER, e0 REAL, gen TEXT, keyhash TEXT, uses INTEGER NOT NULL DEFAULT 0, ts INTEGER);"
         "CREATE INDEX IF NOT EXISTS spot_lib_sel ON spot_lib(sett, street, pt);"
         "CREATE INDEX IF NOT EXISTS spot_lib_key ON spot_lib(keyhash);");
  // ab Version 64: wie oft ein Bibliotheks-Spot hintereinander sehr gut gespielt wurde (ältere Datenbanken nachrüsten)
  sqlite3_exec(g_db, "ALTER TABLE spot_lib ADD COLUMN good INTEGER NOT NULL DEFAULT 0", nullptr, nullptr, nullptr);
  // Spalte für den EV-Verlust (ältere Datenbanken nachrüsten)
  sqlite3_exec(g_db, "ALTER TABLE decisions ADD COLUMN ev_loss_bb REAL;", nullptr, nullptr, nullptr);
}

// ---------------- Spot-Pakete: fertig gelöste Bibliotheks-Spots übertragen (PC → Handy, mitgelieferte Spots der App) ----------------
static std::string sqlQuote(const std::string& x) { std::string o = "'"; for (char c : x) { if (c == '\'') o += '\''; o += c; } return o + "'"; }
static int packImport(const std::string& path) {
  std::lock_guard<std::mutex> lk(g_dbMx);
  if (!g_db) return -1;
  if (sqlite3_exec(g_db, ("ATTACH DATABASE " + sqlQuote(path) + " AS pk").c_str(), nullptr, nullptr, nullptr) != SQLITE_OK) return -1;
  int before = 0, after = 0;
  auto cnt = [&](int& v) { sqlite3_stmt* st = nullptr; sqlite3_prepare_v2(g_db, "SELECT COUNT(*) FROM main.spot_lib", -1, &st, nullptr); if (sqlite3_step(st) == SQLITE_ROW) v = sqlite3_column_int(st, 0); sqlite3_finalize(st); };
  cnt(before);
  int rc = sqlite3_exec(g_db,
    "BEGIN;"
    "INSERT OR IGNORE INTO main.solve_cache(key,result,ts) SELECT key,result,ts FROM pk.solve_cache WHERE key IN (SELECT keyhash FROM pk.spot_lib);"
    "INSERT INTO main.spot_lib(sett,street,pt,pos,tex,seed,e0,gen,keyhash,ts) SELECT sett,street,pt,pos,tex,seed,e0,gen,keyhash,ts FROM pk.spot_lib "
    "  WHERE keyhash IS NOT NULL AND keyhash NOT IN (SELECT keyhash FROM main.spot_lib WHERE keyhash IS NOT NULL);"
    "COMMIT;", nullptr, nullptr, nullptr);
  if (rc != SQLITE_OK) sqlite3_exec(g_db, "ROLLBACK;", nullptr, nullptr, nullptr);
  cnt(after);
  sqlite3_exec(g_db, "DETACH DATABASE pk", nullptr, nullptr, nullptr);
  return rc == SQLITE_OK ? after - before : -1;
}
static int packExport(const std::string& path) {
  std::remove(path.c_str());
  std::lock_guard<std::mutex> lk(g_dbMx);
  if (!g_db) return -1;
  if (sqlite3_exec(g_db, ("ATTACH DATABASE " + sqlQuote(path) + " AS pk").c_str(), nullptr, nullptr, nullptr) != SQLITE_OK) return -1;
  int rc = sqlite3_exec(g_db,
    "CREATE TABLE pk.solve_cache(key TEXT PRIMARY KEY, result TEXT NOT NULL, ts INTEGER NOT NULL);"
    "CREATE TABLE pk.spot_lib(sett TEXT, street INTEGER, pt TEXT, pos INTEGER, tex INTEGER, seed INTEGER, e0 REAL, gen TEXT, keyhash TEXT, ts INTEGER);"
    "INSERT INTO pk.spot_lib SELECT l.sett,l.street,l.pt,l.pos,l.tex,l.seed,l.e0,l.gen,l.keyhash,l.ts FROM main.spot_lib l JOIN main.solve_cache c ON c.key = l.keyhash;"
    "INSERT OR IGNORE INTO pk.solve_cache SELECT c.key,c.result,c.ts FROM main.solve_cache c WHERE c.key IN (SELECT keyhash FROM pk.spot_lib);",
    nullptr, nullptr, nullptr);
  int n = 0;
  if (rc == SQLITE_OK) { sqlite3_stmt* st = nullptr; sqlite3_prepare_v2(g_db, "SELECT COUNT(*) FROM pk.spot_lib", -1, &st, nullptr); if (sqlite3_step(st) == SQLITE_ROW) n = sqlite3_column_int(st, 0); sqlite3_finalize(st); }
  sqlite3_exec(g_db, "DETACH DATABASE pk", nullptr, nullptr, nullptr);
  return rc == SQLITE_OK ? n : -1;
}
// beim Start: ein abgelegtes Spot-Paket (Handy-App) einlesen und danach löschen
static void packImportPending() {
  std::string p = g_dir + "spot-paket.db";
  FILE* f = fopen(p.c_str(), "rb");
  if (!f) return;
  fclose(f);
  int n = packImport(p);
  printf("Spot-Paket: %d neue Spots\n", n); fflush(stdout);
  std::remove(p.c_str());
  std::remove((p + "-journal").c_str());
}

// ---------------- Solver-Jobs ----------------
struct Job {
  int id = 0;
  std::unique_ptr<Solver> sv;
  std::thread th;
  std::mutex mx;
  std::condition_variable cv;
  bool done = false, wantSnap = false;
  json snap;        // letztes Ergebnis
  int snapIt = -1;
  std::vector<int> mapIn;  // Index in der Solver-Handliste je Eingabe-Hand des Spielers am Zug (-1 = nicht drin)
  int heroIdx = -1;
  std::string pop;  // Drill-Exploits: "h" = Spieler am Zug ist der Nutzer (EV gegen die Population), "v" = Gegner am Zug (spielt wie die Population)
  double budgetMs = 8000, target = 0.5;
  int maxIt = 1000;
  std::string err;
  std::chrono::steady_clock::time_point t0;
  std::atomic<bool> prefetch{false};   // Vorausrechnung (niedrige Priorität, wird vorgezogen, sobald sie gebraucht wird)
  // Zustand der Rechenschleife (Vorausrechnungen werden angehalten und später fortgesetzt)
  bool started = false;
  double pausedMs = 0, expl = -1, itMs = 0;
  int nextCheck = 10, explAt = -1;
  std::chrono::steady_clock::time_point suspendAt;
  Spot spot;                           // wird erst beim Rechnen aufgebaut (spart Speicher in der Warteschlange)
  json heroIn;                         // Eingabe-Hände des Spielers am Zug
  json heroCards;
  int threads = 0;
  std::atomic<bool> exited{false};   // Thread ist zu Ende (erst dann join)
  bool preempted = false;  // vorzeitig abgebrochen → Ergebnis nicht wiederverwenden
  std::string key;
  // 3-Wege-Rechnung: Solver bleibt nach dem Ende erhalten (Abfragen einzelner Knoten)
  bool three = false;
  std::shared_ptr<Solver3> sv3;
  Spot3 spot3;
  // Study-Modus: Lösung bleibt im Speicher (Knoten durchblättern); Report: Zusammenfassung im Ergebnis
  bool study = false, summary = false;
  std::shared_ptr<Solver> keep;
  std::mutex qmx;
};
static std::map<std::string, int> g_cache;  // Anfrage → Job (fertige oder laufende Lösung)
static std::mutex g_jobsMx;
static std::map<int, std::shared_ptr<Job>> g_jobs;
static std::atomic<int> g_nextId{1};
// Fehlerprotokoll neben der Datenbank: hilft, Abstürze und abgelehnte Anfragen auf dem PC des Nutzers zu finden
static std::mutex g_errMx;
static void errLog(const std::string& msg) {
  std::lock_guard<std::mutex> lk(g_errMx);
  time_t t = time(nullptr); char ts[32]; strftime(ts, sizeof ts, "%Y-%m-%d %H:%M:%S", localtime(&t));
  fprintf(stderr, "Fehler: %s\n", msg.c_str());
  std::string path = g_dir + "chip-compass-fehler.log";
  if (FILE* f = fopen(path.c_str(), "a")) { fprintf(f, "%s  %s  %s\n", ts, VERSION, msg.c_str()); fclose(f); }
}
// Ohne Konsole: Hinweise als kleines Fenster (Windows), sonst Textausgabe
static void notifyUser(const std::string& msg) {
#ifdef _WIN32
  int n = MultiByteToWideChar(CP_UTF8, 0, msg.c_str(), -1, nullptr, 0);
  std::wstring w(n, L'\0'); MultiByteToWideChar(CP_UTF8, 0, msg.c_str(), -1, &w[0], n);
  MessageBoxW(nullptr, w.c_str(), L"Chip Compass", MB_OK | MB_ICONINFORMATION | MB_SETFOREGROUND);
#else
  printf("%s\n", msg.c_str()); fflush(stdout);
#endif
}
static std::atomic<long long> g_lastReq{0};   // Zeitpunkt der letzten Anfrage (Sekunden)
static long long nowSec() { return std::chrono::duration_cast<std::chrono::seconds>(std::chrono::steady_clock::now().time_since_epoch()).count(); }
static void quitNow();
// Alle Rechnungen laufen nacheinander auf EINEM dauerhaften Solver-Thread. So baut OpenMP seine Thread-Gruppe nur
// einmal auf (das Auf- und Abbauen pro kurzlebigem Thread hat unter Windows/MinGW Speicherfehler verursacht).
// Priorität: dringende Rechnungen (aktueller Spot, Gegner) vor Vorausrechnungen; eine laufende Vorausrechnung wird
// angehalten und später an derselben Stelle fortgesetzt.
static std::mutex g_prMx;
static std::condition_variable g_prCv;
static std::deque<std::shared_ptr<Job>> g_queue;   // wartende und angehaltene Rechnungen (unter g_prMx)
// Bis zu dieser Größe darf eine Vorausrechnung pausieren (Speicher bleibt belegt): 15 % des Arbeitsspeichers, mindestens 700 MB
static double pauseMb() {
  static double v = 0;
  if (v > 0) return v;
  double ram = 0;
#ifdef _WIN32
  MEMORYSTATUSEX m; m.dwLength = sizeof m; if (GlobalMemoryStatusEx(&m)) ram = double(m.ullTotalPhys) / 1e6;
#else
  long pg = sysconf(_SC_PHYS_PAGES), ps = sysconf(_SC_PAGE_SIZE); if (pg > 0 && ps > 0) ram = double(pg) * double(ps) / 1e6;
#endif
  v = std::max(700.0, ram * 0.15);
  if (const char* e = getenv("POKER_PAUSE_MB")) v = atof(e);   // nur für Tests
  return v;
}
static void enqueue(const std::shared_ptr<Job>& jp) { std::lock_guard<std::mutex> l(g_prMx); g_queue.push_back(jp); g_prCv.notify_all(); }
static void wakeSolver() { std::lock_guard<std::mutex> l(g_prMx); g_prCv.notify_all(); }
static bool urgentWaiting() {
  std::lock_guard<std::mutex> l(g_prMx);
  for (auto& q : g_queue) if (!q->prefetch) return true;
  return false;
}
// nächste Rechnung: erst dringende, dann angehaltene Vorausrechnungen (halten Speicher), dann neue
static std::shared_ptr<Job> nextJob() {
  std::unique_lock<std::mutex> l(g_prMx);
  g_prCv.wait(l, [] { return !g_queue.empty(); });
  auto pick = [&](auto pred) -> std::shared_ptr<Job> {
    for (auto it = g_queue.begin(); it != g_queue.end(); ++it) if (pred(**it)) { auto jp = *it; g_queue.erase(it); return jp; }
    return nullptr;
  };
  if (auto jp = pick([](Job& j) { return !j.prefetch; })) return jp;
  if (auto jp = pick([](Job& j) { return j.started; })) return jp;
  auto jp = g_queue.front(); g_queue.pop_front(); return jp;
}

static json makeResult(Job& j, double expl) {
  Solver& s = *j.sv;
  auto st = j.pop == "v" ? s.rootStrategyPop() : s.rootStrategy();
  std::vector<std::vector<float>> ev, evG;
  std::vector<float> eq;
  s.rootEV(ev, eq);
  if (j.pop == "h") {   // EV gegen die Population: Gegner im ganzen Baum nach dem Population-Modell, du spielst die beste Antwort
    evG = ev;
    s.setPop(1 - s.rootPlayer());
    s.rootEV(ev, eq);
    s.setPop(-1);
  }
  int A = int(st.size());
  json r;
  r["it"] = s.iterations();
  r["expl"] = expl;
  r["ms"] = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - j.t0).count();
  json freq = json::array(), evh = json::array(), strat = json::array();
  for (int a = 0; a < A; a++) {
    freq.push_back(j.heroIdx >= 0 ? st[a][j.heroIdx] : 0.f);
    evh.push_back(j.heroIdx >= 0 ? ev[a][j.heroIdx] : 0.f);
    json col = json::array();
    for (int k : j.mapIn) col.push_back(k >= 0 ? st[a][k] : 1.f / A);
    strat.push_back(col);
  }
  r["freq"] = freq; r["ev"] = evh; r["strat"] = strat;
  if (j.pop == "h" && j.heroIdx >= 0) {
    // Lösung gegen die Population: beste Aktion nach EV (fast gleich gute teilen sich); GTO-Werte zum Vergleich
    json evg = json::array(), fp = json::array();
    float best = -1e30f;
    for (int a = 0; a < A; a++) best = std::max(best, ev[a][j.heroIdx]);
    double nb = 0;
    for (int a = 0; a < A; a++) nb += ev[a][j.heroIdx] >= best - 0.01f ? 1 : 0;
    for (int a = 0; a < A; a++) { evg.push_back(evG[a][j.heroIdx]); fp.push_back(ev[a][j.heroIdx] >= best - 0.01f ? 1.0 / nb : 0.0); }
    r["freqG"] = r["freq"]; r["evG"] = evg; r["freq"] = fp; r["pop"] = true;
  }
  if (j.pop == "v") r["pop"] = true;
  return r;
}

static void finishErr(Job& j, const std::string& e) {
  std::lock_guard<std::mutex> lk(j.mx);
  j.err = e; j.done = true; j.preempted = true; j.wantSnap = false; j.sv.reset(); j.cv.notify_all();
}
static void buildJob(Job& j) {
  auto sv = std::make_unique<Solver>(j.spot);
  { std::lock_guard<std::mutex> lk(j.mx); j.sv = std::move(sv); }
  Solver& s = *j.sv;
  s.threads = j.threads;
  int hero = j.spot.toAct;
  const auto& Hs = s.hands(hero);
  std::map<int, int> idx;
  for (size_t i = 0; i < Hs.size(); i++) idx[std::min(Hs[i].c1, Hs[i].c2) * 52 + std::max(Hs[i].c1, Hs[i].c2)] = int(i);
  for (auto& h : j.heroIn) {
    int a = h[0].get<int>(), b = h[1].get<int>();
    auto it = idx.find(std::min(a, b) * 52 + std::max(a, b));
    j.mapIn.push_back(it == idx.end() ? -1 : it->second);
  }
  if (j.heroCards.is_array()) {
    int a = j.heroCards[0].get<int>(), b = j.heroCards[1].get<int>();
    auto it = idx.find(std::min(a, b) * 52 + std::max(a, b));
    j.heroIdx = it == idx.end() ? -1 : it->second;
  }
}
static bool runJobInner(std::shared_ptr<Job> jp);
static void runJob(std::shared_ptr<Job> jp) {
  bool suspended = false;
  try { suspended = runJobInner(jp); }
  catch (const std::bad_alloc&) { errLog("Solver: zu wenig Arbeitsspeicher"); finishErr(*jp, "Zu wenig Arbeitsspeicher für diesen Spot"); }
  catch (const std::exception& e) { errLog(std::string("Solver: ") + e.what()); finishErr(*jp, e.what()); }
  if (suspended) enqueue(jp); else jp->exited = true;
}
static void solverThread() { for (;;) runJob(nextJob()); }
// rechnet eine Rechnung bis zum Ende; true = angehalten (Vorausrechnung, etwas Dringendes wartet)
static bool runJob3Inner(std::shared_ptr<Job> jp);
static json summaryOf(Solver& s);
static void trimStudy();
static bool runJobInner(std::shared_ptr<Job> jp) {
  Job& j = *jp;
  if (j.three) return runJob3Inner(jp);
  { std::lock_guard<std::mutex> lk(j.mx); if (j.preempted && !j.sv) { j.done = true; j.cv.notify_all(); return false; } }
  if (!j.started) {
    buildJob(j);
    j.started = true; j.t0 = std::chrono::steady_clock::now();
    j.pausedMs = 0; j.expl = -1; j.itMs = 0; j.nextCheck = 10; j.explAt = -1;
  } else j.pausedMs += std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - j.suspendAt).count();
  { std::lock_guard<std::mutex> lk(j.mx); if (j.preempted) j.sv->stop = true; }
  Solver& s = *j.sv;
  auto elapsed = [&]() { return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - j.t0).count() - j.pausedMs; };
  while (!s.stop && s.iterations() < j.maxIt) {
    if (j.prefetch && urgentWaiting()) {
      if (double(s.memoryBytes()) / 1e6 > pauseMb()) {   // zu groß zum Anhalten: Speicher frei, später von vorn
        std::lock_guard<std::mutex> lk(j.mx); j.sv.reset(); j.snap = json(); j.snapIt = 0; j.mapIn.clear(); j.heroIdx = -1; j.started = false;
        return true;
      }
      j.suspendAt = std::chrono::steady_clock::now();
      return true;
    }
    double before = elapsed();
    // Zeitbudget; ist die Lösung dann noch weit weg (über 5 % vom Pot), bis zum doppelten Budget weiterrechnen
    if (s.iterations() > 0 && before + j.itMs * 3.2 > j.budgetMs) {
      if (before + j.itMs * 3.2 > 2 * j.budgetMs) break;
      if (j.explAt < 0) { j.expl = s.exploitability(); j.explAt = s.iterations(); }   // noch nie geprüft: jetzt einmal
      if (j.expl <= std::max(5.0, j.target)) break;
      j.nextCheck = std::min(j.nextCheck, s.iterations() + std::max(2, s.iterations() / 8));   // Abstand öfter prüfen, damit es rechtzeitig endet
    }
    s.iterate(1);
    double d = elapsed() - before;
    j.itMs = j.itMs == 0 ? d : 0.7 * j.itMs + 0.3 * d;
    if (s.iterations() >= j.nextCheck) {
      j.expl = s.exploitability(); j.explAt = s.iterations();
      // nächste Prüfung dort, wo das Ziel voraussichtlich erreicht ist (Fehler fällt etwa wie 1/Iterationen); jede Prüfung kostet ~1 Iteration
      { int it = s.iterations(); double pred = j.expl > 0 && j.target > 0 ? it * (j.expl / j.target - 1) * 0.85 : it / 3.0;
        j.nextCheck = it + int(std::max(5.0, std::min(double(it), pred))); }
      if (j.expl >= 0 && j.expl <= j.target) break;
    }
    bool snapNow;
    { std::lock_guard<std::mutex> lk(j.mx); snapNow = j.wantSnap; }
    if (snapNow) {
      json r = makeResult(j, j.expl);
      std::lock_guard<std::mutex> lk(j.mx);
      j.snap = r; j.snapIt = s.iterations(); j.wantSnap = false; j.cv.notify_all();
    }
  }
  if (j.explAt != s.iterations()) j.expl = s.exploitability();
  json r = makeResult(j, j.expl);
  if (j.summary && !j.preempted) r["summary"] = summaryOf(s);
  bool keep;
  {
    std::lock_guard<std::mutex> lk(j.mx);
    j.snap = r; j.snapIt = s.iterations(); j.done = true; j.wantSnap = false;
    if (j.study && !j.preempted) j.keep = std::shared_ptr<Solver>(std::move(j.sv));
    else j.sv.reset();  // Speicher sofort freigeben, das Ergebnis steht in snap
    j.cv.notify_all();
    keep = !j.preempted && j.err.empty() && !j.study;
  }
  if (j.study) trimStudy();
  if (keep) { json c = r; c.erase("done"); dbCachePut(j.key, c.dump()); }
  return false;
}

static Act toAct(const json& o) {
  std::string a = o.value("a", "");
  if (a == "fold") return {0, 0};
  if (a == "check") return {1, 0};
  if (a == "call") return {2, 0};
  if (a == "bet") return {3, o.value("amt", 0.0)};
  return {4, o.value("to", 0.0)};
}

// Bet-Größen je Ausgangs-Street (Kompromiss aus Genauigkeit, Rechenzeit und Speicher)
static void configFor(SizeCfg& c, int street, const std::string& quality) {
  if (street == 2) {
    c.bet[2] = {0.33, 0.75, 1.25}; c.raise[2] = {0.75}; c.maxRaises = 2;
  } else if (street == 1) {
    c.bet[1] = {0.5, 1.0}; c.raise[1] = {0.75}; c.bet[2] = {0.5, 1.0}; c.raise[2] = {}; c.maxRaises = 2;
  } else {
    if (quality == "hoch") { c.bet[0] = {0.33, 0.75}; c.raise[0] = {0.75}; c.bet[1] = {0.75}; c.raise[1] = {}; c.bet[2] = {0.75}; c.raise[2] = {}; c.maxRaises = 1; }
    else { c.bet[0] = {0.33, 0.75}; c.raise[0] = {}; c.bet[1] = {0.75}; c.raise[1] = {}; c.bet[2] = {0.75}; c.raise[2] = {}; c.maxRaises = 1; }
  }
  c.addAllin = true;
}

// Job abbrechen; noch nicht gestartete Jobs sind sofort erledigt (ohne Ergebnis)
static void stopJobLocked(Job& j) {
  if (j.done) return;
  j.preempted = true;
  if (j.sv) j.sv->stop = true; else if (j.sv3) j.sv3->stop = true; else { j.done = true; j.cv.notify_all(); }
}
static std::shared_ptr<Job> findJob(int id);
// ---------------- 3-Wege-Rechnungen ----------------
static json snap3(Job& j, double expl) {
  json r; r["it"] = j.sv3 ? j.sv3->iterations() : 0; r["expl"] = expl; r["three"] = true;
  r["ms"] = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - j.t0).count();
  if (j.sv3) { r["nodes"] = j.sv3->nodeCount(); r["mb"] = double(j.sv3->memoryBytes()) / 1e6; }
  return r;
}
// höchstens 2 fertige 3-Wege-Lösungen im Speicher halten (die neuesten)
static void trim3() {
  std::lock_guard<std::mutex> lk(g_jobsMx);
  int kept = 0;
  for (auto it = g_jobs.rbegin(); it != g_jobs.rend(); ++it) {
    Job& j = *it->second;
    std::lock_guard<std::mutex> l2(j.mx);
    if (!j.three || !j.done || !j.sv3) continue;
    if (++kept > 2) { j.sv3.reset(); j.err = "Lösung nicht mehr im Speicher"; }
  }
}
static bool runJob3Inner(std::shared_ptr<Job> jp) {
  Job& j = *jp;
  { std::lock_guard<std::mutex> lk(j.mx); if (j.preempted && !j.sv3) { j.done = true; j.cv.notify_all(); return false; } }
  if (!j.started) {
    auto sv = std::make_shared<Solver3>(j.spot3);
    sv->threads = j.threads;
    { std::lock_guard<std::mutex> lk(j.mx); j.sv3 = sv; }
    j.started = true; j.t0 = std::chrono::steady_clock::now();
    j.pausedMs = 0; j.expl = -1; j.itMs = 0; j.nextCheck = 30; j.explAt = -1;
  } else j.pausedMs += std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - j.suspendAt).count();
  { std::lock_guard<std::mutex> lk(j.mx); if (j.preempted) j.sv3->stop = true; }
  Solver3& s = *j.sv3;
  auto elapsed = [&]() { return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - j.t0).count() - j.pausedMs; };
  while (!s.stop && s.iterations() < j.maxIt) {
    if (j.prefetch && urgentWaiting()) {
      if (double(s.memoryBytes()) / 1e6 > pauseMb()) {
        std::lock_guard<std::mutex> lk(j.mx); j.sv3.reset(); j.snap = json(); j.started = false;
        return true;
      }
      j.suspendAt = std::chrono::steady_clock::now();
      return true;
    }
    double before = elapsed();
    if (s.iterations() > 0 && before + j.itMs * 2.2 > j.budgetMs) break;
    s.iterate(1);
    double d = elapsed() - before;
    j.itMs = j.itMs == 0 ? d : 0.7 * j.itMs + 0.3 * d;
    if (s.iterations() >= j.nextCheck) {
      j.expl = s.exploitability(); j.explAt = s.iterations();
      { int it = s.iterations(); double pred = j.expl > 0 && j.target > 0 ? it * (j.expl / j.target - 1) * 0.85 : it / 2.0;
        j.nextCheck = it + int(std::max(15.0, std::min(double(it), pred))); }
      if (j.expl >= 0 && j.expl <= j.target) break;
    }
    bool snapNow;
    { std::lock_guard<std::mutex> lk(j.mx); snapNow = j.wantSnap; }
    if (snapNow) { json r = snap3(j, j.expl); std::lock_guard<std::mutex> lk(j.mx); j.snap = r; j.wantSnap = false; j.cv.notify_all(); }
  }
  if (j.explAt != s.iterations() && !s.stop) j.expl = s.exploitability();
  {
    std::lock_guard<std::mutex> lk(j.mx);
    j.snap = snap3(j, j.expl); j.done = true; j.wantSnap = false; j.cv.notify_all();
  }
  trim3();
  return false;
}
static json startSolve3(const json& q) {
  const bool pre = q.value("prefetch", false);
  json qk = q; qk.erase("prefetch");
  const std::string key = "3|" + qk.dump();
  {
    std::lock_guard<std::mutex> lk(g_jobsMx);
    auto c = g_cache.find(key);
    if (c != g_cache.end()) {
      auto it = g_jobs.find(c->second);
      bool ok = it != g_jobs.end();
      if (ok) { std::lock_guard<std::mutex> l2(it->second->mx); ok = !it->second->preempted && (!it->second->done || it->second->sv3); }
      if (ok) {
        if (!pre && it->second->prefetch) { it->second->prefetch = false; wakeSolver(); }
        json r; r["id"] = c->second; r["cached"] = true; return r;
      }
      g_cache.erase(c);
    }
    for (auto& kv : g_jobs) {
      std::lock_guard<std::mutex> l2(kv.second->mx);
      if (!kv.second->done && !pre && !kv.second->prefetch) stopJobLocked(*kv.second);
    }
  }
  auto jp = std::make_shared<Job>();
  jp->three = true;
  Spot3& sp = jp->spot3;
  for (auto& c : q.at("board")) sp.board.push_back(c.get<int>());
  if (sp.board.size() < 3 || sp.board.size() > 5) throw std::runtime_error("Board braucht 3 bis 5 Karten");
  sp.pot = q.at("pot").get<double>();
  sp.stack = q.at("stack").get<double>();
  for (int p = 0; p < 3; p++)
    for (auto& h : q.at("H").at(p)) sp.range[p].push_back({h[0].get<int>(), h[1].get<int>(), h[2].get<float>()});
  // Baum: Flop 33 % mit einer Raise-Größe, Turn 66 %, River 75 % (Speicher: 1–3 GB je Spot)
  sp.bet[0] = {0.33}; sp.raise[0] = {1.0}; sp.allin[0] = false;
  sp.bet[1] = {0.66}; sp.raise[1] = {}; sp.allin[1] = false;
  sp.bet[2] = {0.75}; sp.raise[2] = {}; sp.allin[2] = false;
  sp.maxRaises[0] = sp.maxRaises[1] = sp.maxRaises[2] = 1;
  sp.bundleTurn = true;
  if (q.contains("root") && q["root"].is_object()) {
    const json& r = q["root"];
    sp.hasRoot = true;
    for (int p = 0; p < 3; p++) { sp.rootBet[p] = r.at("bet")[p].get<double>(); sp.rootStack[p] = r.at("stack")[p].get<double>(); }
    sp.rootToAct = r.value("toAct", 0); sp.rootActive = r.value("active", 7); sp.rootNeed = r.value("need", 7); sp.rootRaises = r.value("raises", 0);
    static const std::map<std::string, int> K = {{"fold", 0}, {"check", 1}, {"call", 2}, {"bet", 3}, {"raise", 4}};
    if (r.contains("acts"))
      for (auto& a : r["acts"]) {
        auto it = K.find(a.at("a").get<std::string>()); if (it == K.end()) throw std::runtime_error("unbekannte Aktion");
        sp.rootActs.push_back({it->second, a.value("amt", 0.0)});
      }
  }
  if (getenv("POKER_LOG3")) { FILE* f = fopen("solve3.json", "w"); if (f) { fputs(q.dump().c_str(), f); fclose(f); } }
  jp->budgetMs = q.value("budgetMs", 90000.0);
  jp->target = q.value("target", 2.0);
  jp->maxIt = q.value("maxIt", 400);
  jp->threads = q.value("threads", 0);
  jp->id = g_nextId++;
  jp->prefetch = pre; jp->key = key;
  { std::lock_guard<std::mutex> lk(g_jobsMx); g_jobs[jp->id] = jp; g_cache[key] = jp->id; }
  enqueue(jp);
  json r; r["id"] = jp->id; r["queued"] = true;
  return r;
}
static json actJson(const Act& a) {
  static const char* K[] = {"fold", "check", "call", "bet", "raise"};
  json o; o["a"] = K[a.kind];
  if (a.kind == 3) o["amt"] = a.amt;
  if (a.kind == 4) o["to"] = a.amt;
  return o;
}
static double r4(double x);
static json node3(const json& q) {
  int id = q.at("id").get<int>();
  std::shared_ptr<Solver3> sv;
  {
    auto jp = findJob(id);
    if (!jp) throw std::runtime_error("unbekannter Job");
    std::lock_guard<std::mutex> lk(jp->mx);
    if (!jp->three) throw std::runtime_error("kein 3-Wege-Job");
    if (!jp->done) throw std::runtime_error("Rechnung läuft noch");
    sv = jp->sv3;
  }
  if (!sv) throw std::runtime_error("Lösung nicht mehr im Speicher");
  std::vector<int> path;
  for (auto& x : q.at("path")) path.push_back(x.get<int>());
  int c1 = -1, c2 = -1;
  if (q.contains("hand") && q["hand"].is_array()) { c1 = q["hand"][0].get<int>(); c2 = q["hand"][1].get<int>(); }
  auto info = sv->query(path, c1, c2, q.value("ev", false), q.value("ranges", false));
  json r;
  if (!info.ok) { r["error"] = info.err; return r; }
  static const char* T[] = {"player", "chance", "foldend", "showdown"};
  r["type"] = T[info.type]; r["player"] = info.player; r["street"] = info.street; r["active"] = info.active;
  r["pot"] = info.pot; r["spent"] = {info.spent[0], info.spent[1], info.spent[2]};
  json acts = json::array(); for (auto& a : info.acts) acts.push_back(actJson(a));
  r["acts"] = acts; r["strat"] = info.strat; if (!info.ev.empty()) r["ev"] = info.ev;
  if (q.value("ranges", false)) {
    json rg = json::array();
    for (int p = 0; p < 3; p++) { json a = json::array(); for (size_t k = 0; k < info.rng[p].size(); k++) a.push_back(k % 3 == 2 ? r4(info.rng[p][k]) : double(int(info.rng[p][k]))); rg.push_back(a); }
    r["ranges"] = rg;
  }
  return r;
}
// ---------------- Study-Modus: Knoten einer fertigen Lösung abfragen ----------------
static void trimStudy() {   // höchstens 2 Study-Lösungen im Speicher (die neuesten)
  std::lock_guard<std::mutex> lk(g_jobsMx);
  int kept = 0;
  for (auto it = g_jobs.rbegin(); it != g_jobs.rend(); ++it) {
    Job& j = *it->second;
    std::lock_guard<std::mutex> l2(j.mx);
    if (!j.study || !j.keep) continue;
    if (++kept > 2) { j.keep.reset(); j.preempted = true; }
  }
}
static double r4(double x) { return std::round(x * 1e4) / 1e4; }
static json fv(const std::vector<float>& v) { json a = json::array(); for (float x : v) a.push_back(r4(x)); return a; }
static json viewJson(Solver& s, const NodeView& v) {
  json r;
  if (!v.ok) { r["error"] = v.err; return r; }
  static const char* T[] = {"player", "chance", "fold", "showdown", "allin"};
  r["type"] = T[v.type]; r["player"] = v.player; r["street"] = v.street;
  r["spent"] = {v.spent[0], v.spent[1]}; r["pot"] = v.pot; r["board"] = v.board;
  json acts = json::array();
  for (size_t k = 0; k < v.acts.size(); k++) { json o = actJson(v.acts[k]); o["add"] = v.addAmt[k]; if (v.allin[k]) o["allin"] = true; acts.push_back(o); }
  r["acts"] = acts; r["stack"] = {s.startStack(0), s.startStack(1)};
  if (!v.cards.empty()) { r["cards"] = v.cards; if (!v.cardW.empty()) r["cardW"] = v.cardW; }
  for (int p = 0; p < 2; p++) {
    json h = json::array(); for (auto& c : s.hands(p)) { h.push_back(c.c1); h.push_back(c.c2); }
    std::string k = std::to_string(p);
    r["h" + k] = h; r["reach" + k] = fv(v.reach[p]);
    if (!v.ev[p].empty()) r["ev" + k] = fv(v.ev[p]);
    if (!v.eq[p].empty()) r["eq" + k] = fv(v.eq[p]);
  }
  if (!v.strat.empty()) { json a = json::array(); for (auto& x : v.strat) a.push_back(fv(x)); r["strat"] = a; }
  if (!v.evA.empty()) { json a = json::array(); for (auto& x : v.evA) a.push_back(fv(x)); r["evA"] = a; }
  return r;
}
// Zusammenfassung für Flop-Reports: Häufigkeiten an der Wurzel und nach einem Check, EV und Equity beider Ranges
static json summaryOf(Solver& s) {
  auto agg = [](const NodeView& v, json& o) {
    int p = v.player; double tot = 0;
    std::vector<double> f(v.strat.size(), 0);
    for (size_t i = 0; i < v.reach[p].size(); i++) { tot += v.reach[p][i]; for (size_t a = 0; a < f.size(); a++) f[a] += v.reach[p][i] * v.strat[a][i]; }
    json fa = json::array(), acts = json::array();
    for (size_t a = 0; a < f.size(); a++) {
      fa.push_back(r4(tot > 0 ? f[a] / tot : 0));
      json o = actJson(v.acts[a]); o["add"] = v.addAmt[a]; if (v.allin[a]) o["allin"] = true; acts.push_back(o);
    }
    o["player"] = p; o["acts"] = acts; o["freq"] = fa;
  };
  json r;
  NodeView root = s.view({}, true, true);
  if (!root.ok || root.type != Node::PLAYER) return r;
  json a; agg(root, a); r["root"] = a;
  for (int p = 0; p < 2; p++) {
    double t = 0, e = 0, q = 0;
    for (size_t i = 0; i < root.reach[p].size(); i++) { double w = root.reach[p][i]; t += w; e += w * root.ev[p][i]; q += w * root.eq[p][i]; }
    r["ev"][p] = r4(t > 0 ? e / t : 0); r["eq"][p] = r4(t > 0 ? q / t : 0);
  }
  r["pot"] = root.pot;
  for (size_t k = 0; k < root.acts.size(); k++) if (root.acts[k].kind == 1) {
    NodeView c = s.view({int(k)}, false, false);
    if (c.ok && c.type == Node::PLAYER) { json b; agg(c, b); r["afterCheck"] = b; }
  }
  return r;
}
static json nodeQuery(const json& q) {
  int id = q.at("id").get<int>();
  std::shared_ptr<Job> jp = findJob(id);
  if (!jp) throw std::runtime_error("unbekannter Job");
  std::shared_ptr<Solver> sv;
  { std::lock_guard<std::mutex> lk(jp->mx);
    if (!jp->done) throw std::runtime_error("Rechnung läuft noch");
    sv = jp->keep; }
  if (!sv) throw std::runtime_error("Lösung nicht mehr im Speicher");
  std::vector<int> path;
  for (auto& x : q.at("path")) path.push_back(x.get<int>());
  std::lock_guard<std::mutex> lk(jp->qmx);
  NodeView v = sv->view(path, q.value("ev", true), q.value("eq", true));
  return viewJson(*sv, v);
}

static json startSolve(const json& q) {
  const bool pre = q.value("prefetch", false);
  json qk = q; qk.erase("prefetch");
  const std::string key = qk.dump();
  {
    std::lock_guard<std::mutex> lk(g_jobsMx);
    // gleiche Anfrage schon gerechnet oder in Arbeit: dieselbe Lösung verwenden
    auto c = g_cache.find(key);
    if (c != g_cache.end()) {
      auto it = g_jobs.find(c->second);
      bool ok = it != g_jobs.end();
      if (ok) { std::lock_guard<std::mutex> l2(it->second->mx); ok = !it->second->preempted && (!it->second->study || !it->second->done || it->second->keep); }
      if (ok) {
        if (!pre && it->second->prefetch) {   // wird jetzt gebraucht: vorziehen (urgentAdd zählt beendete Rechnungen nicht)
          it->second->prefetch = false;
          wakeSolver();
        }
        json r; r["id"] = c->second; r["cached"] = true; return r;
      }
      g_cache.erase(c);
    }
    // in der Datenbank gespeicherte Lösung (z. B. vor einem Neustart vorausgerechnet)
    std::string stored;
    if (!q.value("study", false) && dbCacheGet(key, stored)) {
      json snap = json::parse(stored, nullptr, false);
      if (!snap.is_discarded()) {
        auto jp = std::make_shared<Job>();
        jp->id = g_nextId++; jp->key = key; jp->snap = snap; jp->done = true; jp->exited = true;
        g_jobs[jp->id] = jp; g_cache[key] = jp->id;
        json r; r["id"] = jp->id; r["cached"] = true; r["stored"] = true; return r;
      }
    }
    // eine dringende Anfrage stoppt alles Laufende (Vorausrechnungen werden verworfen); Vorausrechnungen stoppen nichts
    for (auto it = g_jobs.begin(); it != g_jobs.end();) {
      bool d;
      { std::lock_guard<std::mutex> l2(it->second->mx); d = it->second->done;
        if (!d && !pre && !it->second->prefetch) stopJobLocked(*it->second); }
      ++it;
    }
    // fertige Jobs behalten (nur das Ergebnis, der Solver-Speicher ist schon frei): die letzten 40
    while (g_jobs.size() > 120) {
      auto it = g_jobs.begin();
      if (!it->second->exited) break;
      g_cache.erase(it->second->key);
      g_jobs.erase(it);
    }
  }
  auto jp = std::make_shared<Job>();
  Spot& sp = jp->spot;
  for (auto& c : q.at("board")) sp.board.push_back(c.get<int>());
  if (sp.board.size() < 3 || sp.board.size() > 5) throw std::runtime_error("Board braucht 3 bis 5 Karten");
  bool heroIP = q.value("heroIP", false);
  int hero = heroIP ? 1 : 0, vil = 1 - hero;
  sp.pot = q.at("pot").get<double>();
  sp.stack[hero] = q.at("stack")[0].get<double>(); sp.stack[vil] = q.at("stack")[1].get<double>();
  sp.bet[hero] = q.at("bet")[0].get<double>(); sp.bet[vil] = q.at("bet")[1].get<double>();
  sp.raises = q.value("raises", 0);
  sp.toAct = hero;
  sp.checked = q.value("checked", false);
  for (auto& o : q.at("opts")) sp.rootActs.push_back(toAct(o));
  auto readRange = [](const json& a, std::vector<Combo>& out) {
    for (auto& h : a) out.push_back({h[0].get<int>(), h[1].get<int>(), h[2].get<float>()});
  };
  readRange(q.at("H0"), sp.range[hero]);
  readRange(q.at("H1"), sp.range[vil]);
  int street = int(sp.board.size()) - 3;
  std::string quality = q.value("quality", std::string("normal"));
  configFor(sp.cfg, street, quality);
  sp.bundleTurn = street == 0 && quality != "hoch";
  jp->heroIn = q.at("H0");
  if (q.contains("hero")) jp->heroCards = q["hero"];
  jp->budgetMs = q.value("budgetMs", street == 2 ? 2500.0 : street == 1 ? 8000.0 : 15000.0);
  jp->target = q.value("target", street == 2 ? 0.3 : street == 1 ? 0.5 : 1.0);
  jp->maxIt = q.value("maxIt", 1000);
  jp->threads = q.value("threads", 0);
  jp->id = g_nextId++;
  jp->prefetch = pre; jp->key = key;
  jp->study = q.value("study", false); jp->summary = q.value("summary", false);
  jp->pop = q.value("pop", std::string());
  if (jp->pop != "h" && jp->pop != "v") jp->pop.clear();

  { std::lock_guard<std::mutex> lk(g_jobsMx); g_jobs[jp->id] = jp; g_cache[key] = jp->id; }
  enqueue(jp);
  json r;
  r["id"] = jp->id; r["queued"] = true;
  return r;
}

static std::shared_ptr<Job> findJob(int id) {
  std::lock_guard<std::mutex> lk(g_jobsMx);
  auto it = g_jobs.find(id);
  return it == g_jobs.end() ? nullptr : it->second;
}

// mode "now": vorläufiges Ergebnis (wartet auf die nächste Iteration); "final": stoppen und Endergebnis
static json jobResult(int id, const std::string& mode, int waitMs) {
  auto jp = findJob(id);
  if (!jp) throw std::runtime_error("unbekannter Job");
  Job& j = *jp;
  std::unique_lock<std::mutex> lk(j.mx);
  if (mode == "final" || mode == "stop") {
    // final: bis Ziel-Genauigkeit oder Zeitbudget rechnen lassen; stop: sofort beenden
    if (mode == "stop") stopJobLocked(j);
    j.cv.wait_for(lk, std::chrono::milliseconds(waitMs > 0 ? waitMs : 600000), [&] { return j.done; });
    if (!j.done) { if (j.sv) j.sv->stop = true; if (j.sv3) j.sv3->stop = true; j.cv.wait(lk, [&] { return j.done; }); }
  } else if (!j.done) {
    j.wantSnap = true;
    j.cv.wait_for(lk, std::chrono::milliseconds(waitMs > 0 ? waitMs : 60000), [&] { return j.done || !j.wantSnap; });
  }
  json r = j.snap.is_null() ? json::object() : j.snap;
  r["done"] = j.done;
  if (!j.err.empty()) r["error"] = j.err;
  return r;
}

// ---------------- HTTP ----------------
struct Req { std::string method, path, query, body; std::map<std::string, std::string> h; };

static std::string lower(std::string s) { for (auto& c : s) c = char(tolower(c)); return s; }

static bool readReq(sock_t s, Req& r) {
  std::string buf;
  char tmp[8192];
  size_t hdrEnd = std::string::npos;
  while (hdrEnd == std::string::npos) {
    int n = recv(s, tmp, sizeof tmp, 0);
    if (n <= 0) return false;
    buf.append(tmp, size_t(n));
    hdrEnd = buf.find("\r\n\r\n");
    if (buf.size() > 65536 && hdrEnd == std::string::npos) return false;
  }
  std::istringstream hs(buf.substr(0, hdrEnd));
  std::string line;
  std::getline(hs, line);
  {
    std::istringstream ls(line);
    std::string target;
    ls >> r.method >> target;
    auto q = target.find('?');
    r.path = target.substr(0, q);
    if (q != std::string::npos) r.query = target.substr(q + 1);
  }
  while (std::getline(hs, line)) {
    if (!line.empty() && line.back() == '\r') line.pop_back();
    auto c = line.find(':');
    if (c == std::string::npos) continue;
    std::string v = line.substr(c + 1);
    while (!v.empty() && v[0] == ' ') v.erase(0, 1);
    r.h[lower(line.substr(0, c))] = v;
  }
  size_t len = r.h.count("content-length") ? size_t(std::stoul(r.h["content-length"])) : 0;
  if (len > 20u * 1024 * 1024) return false;
  r.body = buf.substr(hdrEnd + 4);
  while (r.body.size() < len) {
    int n = recv(s, tmp, sizeof tmp, 0);
    if (n <= 0) return false;
    r.body.append(tmp, size_t(n));
  }
  return true;
}

static void send(sock_t s, int code, const std::string& body, const char* ctype = "application/json; charset=utf-8") {
  const char* txt = code == 200 ? "OK" : code == 400 ? "Bad Request" : code == 403 ? "Forbidden" : code == 404 ? "Not Found" : "Error";
  std::string hdr = "HTTP/1.1 " + std::to_string(code) + " " + txt + "\r\nContent-Type: " + ctype +
                    "\r\nContent-Length: " + std::to_string(body.size()) + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n";
  std::string all = hdr + body;
  size_t off = 0;
  while (off < all.size()) {
    int n = ::send(s, all.data() + off, int(all.size() - off), 0);
    if (n <= 0) break;
    off += size_t(n);
  }
}

static std::string qparam(const std::string& q, const std::string& k) {
  size_t p = 0;
  while (p < q.size()) {
    size_t e = q.find('&', p); if (e == std::string::npos) e = q.size();
    std::string kv = q.substr(p, e - p);
    auto eq = kv.find('=');
    if (kv.substr(0, eq) == k) return eq == std::string::npos ? "" : kv.substr(eq + 1);
    p = e + 1;
  }
  return "";
}

static bool isLocalHost(const Req& r) {
  auto it = r.h.find("host");
  if (it == r.h.end()) return false;
  std::string h = it->second.substr(0, it->second.find(':'));
  return h == "127.0.0.1" || h == "localhost";
}
static bool sameOrigin(const Req& r) {
  auto o = r.h.find("origin");
  if (o != r.h.end()) {
    std::string p = std::to_string(PORT);
    if (o->second != "http://127.0.0.1:" + p && o->second != "http://localhost:" + p) return false;
  }
  auto f = r.h.find("sec-fetch-site");
  if (f != r.h.end() && f->second != "same-origin" && f->second != "none") return false;
  auto c = r.h.find("content-type");
  if (c == r.h.end() || c->second.find("application/json") == std::string::npos) return false;
  return true;
}


// ---------------- Spot-Bibliothek ----------------
// Fertig gerechnete Drill-Spots mit Tags (Street, Pot-Art, Position, Board-Textur als Bitmaske).
// Ein Spot wird über Startwert und Erzeugungs-Filter im Browser exakt nachgebaut; die Lösung liegt in solve_cache.
static std::string libWhere(const json& b, std::vector<std::string>& txt, std::vector<long long>& num) {
  std::string w = " WHERE l.sett = ?"; txt.push_back(b.value("sett", std::string()));
  auto inList = [&](const char* col, const json& arr, bool isText) {
    if (!arr.is_array() || arr.empty()) return;
    w += std::string(" AND l.") + col + " IN ("; bool first = true;
    for (auto& x : arr) { w += first ? "?" : ",?"; first = false; if (isText) txt.push_back(x.get<std::string>()); else num.push_back(x.get<long long>()); }
    w += ")";
  };
  // Reihenfolge der Platzhalter: erst Text, dann Zahlen – deshalb getrennt binden
  inList("pt", b.value("pts", json::array()), true);
  inList("street", b.value("streets", json::array()), false);
  long long pos = b.value("pos", -1LL), req = b.value("tex", 0LL);
  if (pos >= 0) { w += " AND l.pos = ?"; num.push_back(pos); }
  if (req) { w += " AND (l.tex & ?) = ?"; num.push_back(req); num.push_back(req); }
  return w;
}
static json libRequest(const std::string& path, const json& b) {
  // Schlüssel des Jobs vor der Datenbank-Sperre holen (sonst andere Sperr-Reihenfolge als in startSolve)
  std::string kh;
  if (path == "/api/lib/add") if (auto jp = findJob(b.value("job", 0))) kh = keyHash(jp->key);
  std::lock_guard<std::mutex> lk(g_dbMx);
  json o = json::object();
  if (!g_db) return o;
  if (path == "/api/lib/add") {
    if (kh.empty()) { o["ok"] = false; return o; }
    sqlite3_stmt* st = nullptr;
    sqlite3_prepare_v2(g_db, "INSERT INTO spot_lib(sett,street,pt,pos,tex,seed,e0,gen,keyhash,ts) VALUES(?,?,?,?,?,?,?,?,?,?)", -1, &st, nullptr);
    sqlite3_bind_text(st, 1, b.value("sett", std::string()).c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(st, 2, b.value("street", 0));
    sqlite3_bind_text(st, 3, b.value("pt", std::string()).c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(st, 4, b.value("pos", 0));
    sqlite3_bind_int64(st, 5, b.value("tex", 0LL));
    sqlite3_bind_int64(st, 6, b.value("seed", 0LL));
    sqlite3_bind_double(st, 7, b.value("e0", 0.0));
    sqlite3_bind_text(st, 8, b.value("gen", json::object()).dump().c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(st, 9, kh.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_int64(st, 10, (sqlite3_int64)time(nullptr));
    sqlite3_step(st); sqlite3_finalize(st);
    o["ok"] = true;
  }
  if (path == "/api/lib/grade") {
    // dreimal hintereinander sehr gut gespielt: Spot aus der Bibliothek nehmen (wird durch einen neuen ersetzt)
    const long long id = b.value("id", 0LL);
    const std::string ids = std::to_string(id);
    if (b.value("drop", false)) {   // Spot ist nicht (mehr) lehrreich: sofort entfernen
      dbExec(("DELETE FROM solve_cache WHERE key = (SELECT keyhash FROM spot_lib WHERE id = " + ids + ") AND (SELECT COUNT(*) FROM spot_lib WHERE keyhash = solve_cache.key) <= 1").c_str());
      dbExec(("DELETE FROM spot_lib WHERE id = " + ids).c_str());
      o["removed"] = true;
    } else if (b.value("good", false)) {
      dbExec(("UPDATE spot_lib SET good = good + 1 WHERE id = " + ids).c_str());
      sqlite3_stmt* st = nullptr; int good = 0;
      sqlite3_prepare_v2(g_db, ("SELECT good FROM spot_lib WHERE id = " + ids).c_str(), -1, &st, nullptr);
      if (sqlite3_step(st) == SQLITE_ROW) good = sqlite3_column_int(st, 0);
      sqlite3_finalize(st);
      if (good >= 3) {
        dbExec(("DELETE FROM solve_cache WHERE key = (SELECT keyhash FROM spot_lib WHERE id = " + ids + ") AND (SELECT COUNT(*) FROM spot_lib WHERE keyhash = solve_cache.key) <= 1").c_str());
        dbExec(("DELETE FROM spot_lib WHERE id = " + ids).c_str());
        o["removed"] = true;
      }
      o["good"] = good;
    } else dbExec(("UPDATE spot_lib SET good = 0 WHERE id = " + ids).c_str());
  }
  std::vector<std::string> txt; std::vector<long long> num;
  std::string w = libWhere(b, txt, num);
  // nur Spots, deren Lösung wirklich gespeichert ist
  std::string from = " FROM spot_lib l JOIN solve_cache c ON c.key = l.keyhash";
  auto bindAll = [&](sqlite3_stmt* st) {
    int i = 1;
    for (auto& t : txt) sqlite3_bind_text(st, i++, t.c_str(), -1, SQLITE_TRANSIENT);
    for (auto v : num) sqlite3_bind_int64(st, i++, v);
  };
  // Platzhalter stehen im SQL in der Reihenfolge sett, pts…, streets…, pos, tex: Text vor Zahlen passt nur,
  // weil sett und pts (Text) vor streets, pos und tex (Zahlen) kommen.
  if (path == "/api/lib/pick") {
    sqlite3_stmt* st = nullptr;
    std::string q = "SELECT l.id, l.street, l.seed, l.e0, l.gen" + from + w + " ORDER BY l.uses, RANDOM() LIMIT 1";
    sqlite3_prepare_v2(g_db, q.c_str(), -1, &st, nullptr); bindAll(st);
    if (sqlite3_step(st) == SQLITE_ROW) {
      o["id"] = sqlite3_column_int64(st, 0); o["street"] = sqlite3_column_int(st, 1);
      o["seed"] = sqlite3_column_int64(st, 2); o["e0"] = sqlite3_column_double(st, 3);
      json g = json::parse(reinterpret_cast<const char*>(sqlite3_column_text(st, 4)), nullptr, false);
      o["gen"] = g.is_discarded() ? json::object() : g;
    }
    sqlite3_finalize(st);
    if (o.contains("id")) { std::string u = "UPDATE spot_lib SET uses = uses + 1 WHERE id = " + std::to_string(o["id"].get<long long>()); dbExec(u.c_str()); }
  }
  {  // Anzahl passend zur Auswahl und insgesamt (für diese Einstellungen)
    sqlite3_stmt* st = nullptr;
    std::string q = "SELECT COUNT(*)" + from + w;
    sqlite3_prepare_v2(g_db, q.c_str(), -1, &st, nullptr); bindAll(st);
    o["match"] = sqlite3_step(st) == SQLITE_ROW ? sqlite3_column_int64(st, 0) : 0;
    sqlite3_finalize(st);
    q = "SELECT COUNT(*) FROM spot_lib l JOIN solve_cache c ON c.key = l.keyhash WHERE l.sett = ?";
    sqlite3_prepare_v2(g_db, q.c_str(), -1, &st, nullptr);
    sqlite3_bind_text(st, 1, b.value("sett", std::string()).c_str(), -1, SQLITE_TRANSIENT);
    o["total"] = sqlite3_step(st) == SQLITE_ROW ? sqlite3_column_int64(st, 0) : 0;
    sqlite3_finalize(st);
  }
  return o;
}

static void handle(sock_t s) {
  Req r;
  if (!readReq(s, r)) { CLOSESOCK(s); return; }
  g_lastReq = nowSec();
  try {
    if (!isLocalHost(r)) { send(s, 403, "{}"); CLOSESOCK(s); return; }
    if (r.method == "GET") {
      if (r.path == "/" || r.path == "/index.html") {
        if (const char* uf = getenv("POKER_UI_FILE")) {   // nur für Tests: Oberfläche von der Platte
          std::ifstream in(uf, std::ios::binary); std::string body((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
          send(s, 200, body, "text/html; charset=utf-8");
        } else
        send(s, 200, std::string(reinterpret_cast<const char*>(UI_HTML), UI_HTML_LEN), "text/html; charset=utf-8");
      } else if (r.path == "/api/state") {
        json o = json::object();
        std::lock_guard<std::mutex> lk(g_dbMx);
        sqlite3_stmt* st;
        sqlite3_prepare_v2(g_db, "SELECT key, value FROM state", -1, &st, nullptr);
        while (sqlite3_step(st) == SQLITE_ROW)
          o[reinterpret_cast<const char*>(sqlite3_column_text(st, 0))] = reinterpret_cast<const char*>(sqlite3_column_text(st, 1));
        sqlite3_finalize(st);
        send(s, 200, o.dump());
      } else if (r.path == "/api/status") {
        // Überblick für Fehlersuche: wartende, laufende und fertige Rechnungen
        json o, js = json::array();
        { std::lock_guard<std::mutex> pl(g_prMx); int u = 0, pz = 0; for (auto& q : g_queue) { if (!q->prefetch) u++; else if (q->started) pz++; } o["urgent"] = u; o["paused"] = pz; o["queued"] = int(g_queue.size()); }
        { std::lock_guard<std::mutex> lk(g_jobsMx);
          for (auto& kv : g_jobs) { auto& j = *kv.second; std::lock_guard<std::mutex> l2(j.mx);
            js.push_back({{"id", j.id}, {"pre", bool(j.prefetch)}, {"done", j.done}, {"built", bool(j.sv)}, {"pr", j.preempted}, {"exited", bool(j.exited)}}); } }
        o["jobs"] = js; o["pauseMb"] = pauseMb();
        send(s, 200, o.dump());
      } else if (r.path == "/api/info") {
        json o; o["version"] = VERSION; o["threads"] = std::thread::hardware_concurrency(); o["native"] = true;
        send(s, 200, o.dump());
      } else if (r.path == "/api/lib/export") {   // alle Bibliotheks-Spots als Datei (für die Handy-App)
        std::string p = g_dir + "spot-paket-export.db";
        int n = packExport(p);
        FILE* f = n > 0 ? fopen(p.c_str(), "rb") : nullptr;
        if (!f) { send(s, 200, json{{"error", n == 0 ? "Die Bibliothek ist noch leer." : "Export fehlgeschlagen"}}.dump()); }
        else {
          fseek(f, 0, SEEK_END); long sz = ftell(f); fseek(f, 0, SEEK_SET);
          std::string hdr = "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Disposition: attachment; filename=\"spot-paket.db\"\r\nContent-Length: " +
                            std::to_string(sz) + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n";
          ::send(s, hdr.data(), int(hdr.size()), 0);
          char buf[65536]; size_t k;
          while ((k = fread(buf, 1, sizeof buf, f)) > 0) {
            size_t off = 0;
            while (off < k) { int w = ::send(s, buf + off, int(k - off), 0); if (w <= 0) { off = k; k = 0; break; } off += size_t(w); }
            if (!k) break;
          }
          fclose(f);
        }
        std::remove(p.c_str());
      } else if (r.path == "/api/progress") {   // Study: Fortschritt ohne Zwischenergebnis (kostet keine Rechenzeit)
        auto jp = findJob(std::atoi(qparam(r.query, "id").c_str()));
        json o;
        if (!jp) o["error"] = "unbekannter Job";
        else {
          std::lock_guard<std::mutex> lk(jp->mx);
          o["done"] = jp->done; o["expl"] = jp->expl; o["queued"] = !jp->started;
          o["it"] = jp->sv ? jp->sv->iterations() : jp->keep ? jp->keep->iterations() : 0;
          o["ms"] = jp->started ? std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - jp->t0).count() : 0.0;
          o["budgetMs"] = jp->budgetMs; o["target"] = jp->target;
          if (!jp->err.empty()) o["error"] = jp->err;
          if (jp->done && jp->study && !jp->keep) o["error"] = "Lösung nicht mehr im Speicher";
        }
        send(s, 200, o.dump());
      } else if (r.path == "/api/result") {
        int id = std::atoi(qparam(r.query, "id").c_str());
        std::string mode = qparam(r.query, "mode");
        int wait = std::atoi(qparam(r.query, "wait").c_str());
        send(s, 200, jobResult(id, mode.empty() ? "now" : mode, wait).dump());
      } else send(s, 404, "{}");
      CLOSESOCK(s); return;
    }
    if (r.method != "POST" || !sameOrigin(r)) { send(s, 403, "{}"); CLOSESOCK(s); return; }
    json b = json::parse(r.body.empty() ? "{}" : r.body);
    if (r.path == "/api/state") {
      std::string key = b.at("key").get<std::string>(), val = b.at("value").get<std::string>();
      if (key.rfind("pokertrainer", 0) != 0) { send(s, 400, "{}"); CLOSESOCK(s); return; }
      std::lock_guard<std::mutex> lk(g_dbMx);
      sqlite3_stmt* st;
      sqlite3_prepare_v2(g_db, "INSERT INTO state(key,value,updated) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated=excluded.updated", -1, &st, nullptr);
      std::string ts = nowStr();
      sqlite3_bind_text(st, 1, key.c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_text(st, 2, val.c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_bind_text(st, 3, ts.c_str(), -1, SQLITE_TRANSIENT);
      sqlite3_step(st); sqlite3_finalize(st);
      send(s, 200, "{}");
    } else if (r.path == "/api/log") {
      json d = b.value("data", json::object());
      std::string type = b.value("type", "");
      auto num = [&](const char* k) -> double { return d.contains(k) && d[k].is_number() ? d[k].get<double>() : 0.0; };
      auto str = [&](const char* k) -> std::string { return d.contains(k) && !d[k].is_null() ? (d[k].is_string() ? d[k].get<std::string>() : d[k].dump()) : ""; };
      std::lock_guard<std::mutex> lk(g_dbMx);
      sqlite3_stmt* st = nullptr;
      std::string ts = nowStr();
      if (type == "hand") {
        sqlite3_prepare_v2(g_db, "INSERT INTO hands(ts,position,hand,players,stack,net_bb) VALUES(?,?,?,?,?,?)", -1, &st, nullptr);
        sqlite3_bind_text(st, 1, ts.c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(st, 2, str("position").c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(st, 3, str("hand").c_str(), -1, SQLITE_TRANSIENT);
        sqlite3_bind_int(st, 4, int(num("players")));
        sqlite3_bind_double(st, 5, num("stack"));
        sqlite3_bind_double(st, 6, num("net_bb"));
      } else if (type == "decision") {
        sqlite3_prepare_v2(g_db, "INSERT INTO decisions(ts,street,kind,position,hand,action,grade,ev_loss_bb) VALUES(?,?,?,?,?,?,?,?)", -1, &st, nullptr);
        sqlite3_bind_text(st, 1, ts.c_str(), -1, SQLITE_TRANSIENT);
        const char* ks[] = {"street", "kind", "position", "hand", "action", "grade"};
        for (int i = 0; i < 6; i++) sqlite3_bind_text(st, i + 2, str(ks[i]).c_str(), -1, SQLITE_TRANSIENT);
        if (d.contains("ev_loss_bb") && d["ev_loss_bb"].is_number()) sqlite3_bind_double(st, 8, d["ev_loss_bb"].get<double>());
        else sqlite3_bind_null(st, 8);
      } else { send(s, 400, "{}"); CLOSESOCK(s); return; }
      sqlite3_step(st); sqlite3_finalize(st);
      send(s, 200, "{}");
    } else if (r.path == "/api/lib/add" || r.path == "/api/lib/pick" || r.path == "/api/lib/count" || r.path == "/api/lib/grade") {
      send(s, 200, libRequest(r.path, b).dump());
    } else if (r.path == "/api/quit") {
        // eine neuere Version übernimmt: Datenbank schließen und beenden
        send(s, 200, "{}");
        std::thread([] { std::this_thread::sleep_for(std::chrono::milliseconds(300)); quitNow(); }).detach();
    } else if (r.path == "/api/solve") {
      send(s, 200, startSolve(b).dump());
    } else if (r.path == "/api/solve3") {
      send(s, 200, startSolve3(b).dump());
    } else if (r.path == "/api/node") {
      json out; try { out = nodeQuery(b); } catch (const std::exception& e) { out = json{{"error", e.what()}}; }
      send(s, 200, out.dump());
    } else if (r.path == "/api/node3") {
      send(s, 200, node3(b).dump());
    } else if (r.path == "/api/stop") {
      if (b.value("prefetch", false)) {
        // Drill-Auswahl geändert: alle noch laufenden Vorausrechnungen abbrechen
        std::lock_guard<std::mutex> lk(g_jobsMx);
        for (auto& kv : g_jobs) { auto& j = *kv.second; std::lock_guard<std::mutex> l2(j.mx); if (j.prefetch && !j.done) stopJobLocked(j); }
        g_prCv.notify_all();
      } else {
        auto jp = findJob(b.value("id", 0));
        if (jp) { std::lock_guard<std::mutex> lk(jp->mx);
          if (b.value("finish", false)) jp->budgetMs = 0;   // Study: jetzt beenden und die Lösung behalten
          else stopJobLocked(*jp); }
      }
      send(s, 200, "{}");
    } else send(s, 404, "{}");
  } catch (const std::exception& e) {
    errLog(r.method + " " + r.path + ": " + e.what());
    json o; o["error"] = e.what();
    try { send(s, 400, o.dump()); } catch (...) {}
  } catch (...) {
    errLog(r.method + " " + r.path + ": unbekannter Fehler");
    try { send(s, 400, "{}"); } catch (...) {}
  }
  CLOSESOCK(s);
}

static void openWindow() {
  if (getenv("POKER_NO_BROWSER")) return;
  std::string url = "http://127.0.0.1:" + std::to_string(PORT) + "/";
#ifdef _WIN32
  const char* bases[] = {getenv("ProgramFiles(x86)"), getenv("ProgramFiles"), getenv("LocalAppData")};
  const char* rel[] = {"\\Microsoft\\Edge\\Application\\msedge.exe", "\\Google\\Chrome\\Application\\chrome.exe"};
  for (auto rp : rel)
    for (auto b : bases) {
      if (!b) continue;
      std::string exe = std::string(b) + rp;
      if (GetFileAttributesA(exe.c_str()) == INVALID_FILE_ATTRIBUTES) continue;
      std::string args = "--app=" + url + " --window-size=1400,950";
      if ((INT_PTR)ShellExecuteA(nullptr, "open", exe.c_str(), args.c_str(), nullptr, SW_SHOWNORMAL) > 32) return;
    }
  ShellExecuteA(nullptr, "open", url.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
#else
  std::string cmd = "xdg-open " + url + " >/dev/null 2>&1 &";
  if (system(cmd.c_str())) {}
#endif
}


// ---------------- Start: ältere laufende Version ablösen ----------------
static std::string httpLocal(const char* method, const char* path) {
  sock_t c = socket(AF_INET, SOCK_STREAM, 0);
  if (c == INVALID_SOCKET) return "";
#ifdef _WIN32
  DWORD to = 3000;
#else
  timeval to{3, 0};
#endif
  setsockopt(c, SOL_SOCKET, SO_RCVTIMEO, reinterpret_cast<const char*>(&to), sizeof to);
  sockaddr_in a{}; a.sin_family = AF_INET; a.sin_port = htons(PORT); a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  if (connect(c, reinterpret_cast<sockaddr*>(&a), sizeof a) != 0) { CLOSESOCK(c); return ""; }
  std::string req = std::string(method) + " " + path + " HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}";
  ::send(c, req.data(), int(req.size()), 0);
  std::string out; char buf[4096];
  for (;;) { int n = int(recv(c, buf, sizeof buf, 0)); if (n <= 0) break; out.append(buf, n); }
  CLOSESOCK(c);
  auto p = out.find("\r\n\r\n");
  return p == std::string::npos ? "" : out.substr(p + 4);
}
static sock_t tryListen() {
  sock_t ls = socket(AF_INET, SOCK_STREAM, 0);
#ifndef _WIN32
  int one = 1; setsockopt(ls, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&one), sizeof one);
#endif
  sockaddr_in a{}; a.sin_family = AF_INET; a.sin_port = htons(PORT); a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  if (bind(ls, reinterpret_cast<sockaddr*>(&a), sizeof a) != 0 || listen(ls, 64) != 0) { CLOSESOCK(ls); return INVALID_SOCKET; }
  return ls;
}
#ifdef _WIN32
// alte Versionen kennen /api/quit noch nicht: Prozess am Port suchen und beenden, wenn es unser Programm ist (alter Name poker-trainer.exe oder chip-compass.exe)
static bool killOldInstance() {
  ULONG sz = 0;
  GetExtendedTcpTable(nullptr, &sz, FALSE, AF_INET, TCP_TABLE_OWNER_PID_LISTENER, 0);
  std::vector<char> buf(sz + 1024); sz = ULONG(buf.size());
  auto* t = reinterpret_cast<MIB_TCPTABLE_OWNER_PID*>(buf.data());
  if (GetExtendedTcpTable(t, &sz, FALSE, AF_INET, TCP_TABLE_OWNER_PID_LISTENER, 0) != NO_ERROR) return false;
  DWORD pid = 0;
  for (DWORD i = 0; i < t->dwNumEntries; i++) if (ntohs(u_short(t->table[i].dwLocalPort)) == PORT) pid = t->table[i].dwOwningPid;
  if (!pid || pid == GetCurrentProcessId()) return false;
  HANDLE h = OpenProcess(PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
  if (!h) return false;
  char name[MAX_PATH] = {0}; DWORD n = MAX_PATH;
  bool ours = QueryFullProcessImageNameA(h, 0, name, &n) != 0;
  std::string nm(name); std::transform(nm.begin(), nm.end(), nm.begin(), ::tolower);
  ours = ours && (nm.find("poker-trainer") != std::string::npos || nm.find("chip-compass") != std::string::npos);
  bool ok = ours && TerminateProcess(h, 0);
  CloseHandle(h);
  return ok;
}
#endif

#ifdef _WIN32
// Absturz protokollieren (Modul und Versatz, damit sich die Stelle im Programm finden lässt) und ohne
// Windows-Fehlerfenster beenden – das Fenster würde den Prozess anhalten und den Neustart durch den Wächter blockieren.
static LONG WINAPI crashFilter(EXCEPTION_POINTERS* e) {
  void* addr = e->ExceptionRecord->ExceptionAddress;
  HMODULE mod = nullptr; char name[MAX_PATH] = "?";
  if (GetModuleHandleExA(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT, (LPCSTR)addr, &mod) && mod) {
    GetModuleFileNameA(mod, name, MAX_PATH);
  }
  const char* base = strrchr(name, '\\'); base = base ? base + 1 : name;
  char b[400];
  unsigned long long off = mod ? (unsigned long long)((char*)addr - (char*)mod) : 0;
  snprintf(b, sizeof b, "Absturz: Ausnahme 0x%08lX an Adresse %p (%s+0x%llX), Zugriff auf %p", (unsigned long)e->ExceptionRecord->ExceptionCode, addr, base, off,
           e->ExceptionRecord->NumberParameters >= 2 ? (void*)e->ExceptionRecord->ExceptionInformation[1] : nullptr);
  errLog(b);
  // Aufrufkette (Versätze im Programm), damit sich die Ursache zurückverfolgen lässt
  void* fr[24]; USHORT n = RtlCaptureStackBackTrace(0, 24, fr, nullptr); std::string st = "Aufrufkette:";
  HMODULE self = GetModuleHandleA(nullptr);
  for (USHORT i = 0; i < n; i++) { HMODULE m = nullptr; char t[48];
    if (GetModuleHandleExA(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT, (LPCSTR)fr[i], &m) && m == self)
      snprintf(t, sizeof t, " exe+0x%llX", (unsigned long long)((char*)fr[i] - (char*)self)); else snprintf(t, sizeof t, " %p", fr[i]);
    st += t; }
  errLog(st);
  TerminateProcess(GetCurrentProcess(), e->ExceptionRecord->ExceptionCode);
  return EXCEPTION_EXECUTE_HANDLER;
}
#endif
static void quitNow() {
  { std::lock_guard<std::mutex> lk(g_dbMx); if (g_db) { sqlite3_close(g_db); g_db = nullptr; } }
  std::_Exit(0);
}
// Das Programm läuft unsichtbar: nach längerer Zeit ohne Oberfläche (keine Anfragen, keine laufende Rechnung) beendet es sich selbst
static void idleWatch() {
  long long limit = 60 * 60;
  if (const char* e = getenv("POKER_IDLE_MIN")) limit = (long long)(atof(e) * 60);   // für Tests
  for (;;) {
    std::this_thread::sleep_for(std::chrono::seconds(limit < 120 ? 1 : 30));
    if (nowSec() - g_lastReq < limit) continue;
    bool busy = false;
    { std::lock_guard<std::mutex> lk(g_jobsMx); for (auto& kv : g_jobs) { std::lock_guard<std::mutex> l2(kv.second->mx); if (!kv.second->done) busy = true; } }
    if (!busy) quitNow();
  }
}
// ---------------- Wächter ----------------
// Der eigentliche Server läuft als Unterprozess (--worker). Stürzt er ab, schreibt der Wächter den Fehlercode
// ins Fehlerprotokoll und startet ihn neu (ohne neues Browserfenster). Normales Ende (Code 0 oder 1) beendet auch den Wächter.
static bool g_noWindow = false;
static int supervise(int argc, char** argv) {
  std::vector<long long> crashes;
  bool restart = false;
  for (;;) {
    long code = 0;
#ifdef _WIN32
    (void)argc; (void)argv;
    wchar_t exe[MAX_PATH]; GetModuleFileNameW(nullptr, exe, MAX_PATH);
    std::wstring cmd = L"\"" + std::wstring(exe) + L"\" --worker" + (restart ? L" --restart" : L"");
    STARTUPINFOW si{}; si.cb = sizeof si; PROCESS_INFORMATION pi{};
    if (!CreateProcessW(exe, &cmd[0], nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, nullptr, &si, &pi)) {
      errLog("Wächter: Unterprozess ließ sich nicht starten, laufe ohne Wächter"); return -1; }
    WaitForSingleObject(pi.hProcess, INFINITE);
    DWORD ec = 0; GetExitCodeProcess(pi.hProcess, &ec); code = long(ec);
    CloseHandle(pi.hProcess); CloseHandle(pi.hThread);
#else
    pid_t pid = fork();
    if (pid == 0) { std::vector<char*> a(argv, argv + argc); std::string w = "--worker", r = "--restart"; a.push_back(&w[0]); if (restart) a.push_back(&r[0]); a.push_back(nullptr); execv("/proc/self/exe", a.data()); _exit(127); }
    int st = 0; waitpid(pid, &st, 0);
    code = WIFEXITED(st) ? WEXITSTATUS(st) : 0x100 + WTERMSIG(st);
#endif
    if (code == 0 || code == 1) return int(code);
    char b[160]; snprintf(b, sizeof b, "Absturz: Programm endete mit Code 0x%08lX, Neustart durch den Wächter", (unsigned long)code);
    errLog(b);
    long long t = nowSec(); crashes.push_back(t);
    while (!crashes.empty() && t - crashes.front() > 120) crashes.erase(crashes.begin());
    if (crashes.size() > 5) { notifyUser("Chip Compass ist mehrmals kurz hintereinander abgestürzt. Bitte schick die Datei chip-compass-fehler.log aus dem Programmordner."); return 2; }
    restart = true;
    std::this_thread::sleep_for(std::chrono::milliseconds(500));
  }
}
#if defined(__aarch64__) && !defined(_WIN32)
#include <ucontext.h>
// Android: Systemaufrufe, die die Sandbox der Apps sperrt, beenden das Programm sonst mit SIGSYS.
// Stattdessen den Aufruf mit "nicht vorhanden" (ENOSYS) zurückkehren lassen und die Nummer protokollieren.
static void onSigsys(int, siginfo_t* si, void* uc) {
  int nr = si->si_syscall;
  char msg[64]; int n = snprintf(msg, sizeof msg, "SIGSYS: Systemaufruf %d gesperrt\n", nr);
  if (n > 0) { ssize_t w = write(2, msg, size_t(n)); (void)w; }
  reinterpret_cast<ucontext_t*>(uc)->uc_mcontext.regs[0] = uint64_t(-ENOSYS);
}
#endif

int main(int argc, char** argv) {
#ifdef _WIN32
  SetConsoleOutputCP(65001);
  WSADATA wsa; WSAStartup(MAKEWORD(2, 2), &wsa);
  char p[MAX_PATH]; GetModuleFileNameA(nullptr, p, MAX_PATH);
  g_dir = p; g_dir = g_dir.substr(0, g_dir.find_last_of("\\/") + 1);
#else
  signal(SIGPIPE, SIG_IGN);  // abgebrochene Browser-Anfragen dürfen den Server nicht beenden
#if defined(__aarch64__)
  { struct sigaction sa{}; sa.sa_sigaction = onSigsys; sa.sa_flags = SA_SIGINFO; sigemptyset(&sa.sa_mask); sigaction(SIGSYS, &sa, nullptr); }
#endif
  g_dir = argv[0]; auto sl = g_dir.find_last_of('/'); g_dir = sl == std::string::npos ? "./" : g_dir.substr(0, sl + 1);
#endif
  // Android-App: das Programm liegt in einem schreibgeschützten Ordner, Datenbank und Protokoll kommen in den App-Datenordner
  if (const char* d = getenv("POKER_DATA_DIR")) { g_dir = d; if (!g_dir.empty() && g_dir.back() != '/') g_dir += '/'; }
  bool worker = false;
  for (int i = 1; i < argc; i++) { if (!strcmp(argv[i], "--worker")) worker = true; if (!strcmp(argv[i], "--restart")) g_noWindow = true; }
  if (!worker && !getenv("POKER_NO_SUPERVISOR")) { int rc = supervise(argc, argv); if (rc != -1) return rc; }
  sock_t ls = tryListen();
  if (ls == INVALID_SOCKET) {
    std::string info = httpLocal("GET", "/api/info");
    json ji = json::parse(info, nullptr, false);
    if (ji.is_discarded() || !ji.is_object() || !ji.value("native", false)) {
      notifyUser("Port " + std::to_string(PORT) + " ist von einem anderen Programm belegt. Bitte das andere Programm beenden und Chip Compass neu starten.");
      return 1;
    }
    int other = std::atoi(ji.value("version", std::string("0")).c_str());
    if (other >= std::atoi(VERSION)) {
      printf("Chip Compass läuft schon. Ich öffne nur das Fenster.\n");
      openWindow();
      return 0;
    }
    printf("Eine ältere Version (%d) läuft noch. Ich beende sie und übernehme.\n", other); fflush(stdout);   // ohne Konsole unsichtbar
    httpLocal("POST", "/api/quit");
    for (int i = 0; i < 40 && ls == INVALID_SOCKET; i++) {
      std::this_thread::sleep_for(std::chrono::milliseconds(250));
#ifdef _WIN32
      if (i == 6) killOldInstance();
#endif
      ls = tryListen();
    }
    if (ls == INVALID_SOCKET) {
      notifyUser("Eine ältere Version ließ sich nicht beenden. Bitte im Task-Manager poker-trainer.exe bzw. chip-compass.exe beenden (oder ihr schwarzes Fenster schließen) und neu starten.");
      return 1;
    }
  }
  migrateOldFolder();
  initDb();
  packImportPending();
  std::set_terminate([] {
    std::string m = "Absturz: unbehandelte Ausnahme";
    try { if (auto p = std::current_exception()) std::rethrow_exception(p); } catch (const std::exception& e) { m += std::string(": ") + e.what(); } catch (...) {}
    errLog(m); std::abort();
  });
#ifdef _WIN32
  SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOGPFAULTERRORBOX | SEM_NOOPENFILEERRORBOX);   // keine Windows-Fehlerfenster
  if (auto k = GetModuleHandleA("kernel32.dll"))   // auch bei Heap-Fehlern kein Fehlerfenster (WER_FAULT_REPORTING_NO_UI)
    if (auto f = reinterpret_cast<HRESULT(WINAPI*)(DWORD)>(reinterpret_cast<void*>(GetProcAddress(k, "WerSetFlags")))) f(0x20);
  SetUnhandledExceptionFilter(crashFilter);
#endif
  printf("Chip Compass %s läuft: http://127.0.0.1:%d/\n", VERSION, PORT);
  printf("Datenbank: %spoker_trainer.db\n", g_dir.c_str());
  printf("Solver: %u Threads.\n", std::thread::hardware_concurrency());
  fflush(stdout);
  g_lastReq = nowSec();
  std::thread(idleWatch).detach();
  std::thread(solverThread).detach();
  if (!g_noWindow) std::thread([] { std::this_thread::sleep_for(std::chrono::milliseconds(300)); openWindow(); }).detach();
  for (;;) {
#ifdef _WIN32
    sock_t c = accept(ls, nullptr, nullptr);
#else
    sock_t c = accept4(ls, nullptr, nullptr, SOCK_CLOEXEC);   // Android erlaubt nur accept4 (accept führt dort zum Abbruch durch seccomp); musl ruft bei Flags 0 doch accept auf
#endif
    if (c == INVALID_SOCKET) continue;
    std::thread(handle, c).detach();
  }
}
