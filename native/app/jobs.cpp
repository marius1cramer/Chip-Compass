#include "jobs.hpp"
#include <algorithm>
#include <cstdlib>
#include <deque>
#include <stdexcept>
#include <thread>
#include "gpu_guard.hpp"
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#else
#include <unistd.h>
#endif

static std::mutex g_jobsMx;
static std::map<int, JobPtr> g_jobs;            // unter g_jobsMx
static std::map<std::string, int> g_byKey;      // Anfrage → Job; unter g_jobsMx
static std::atomic<int> g_nextId{1};

static std::mutex g_queueMx;
static std::condition_variable g_queueCv;
static std::deque<JobPtr> g_queue;              // wartende und angehaltene Rechnungen (unter g_queueMx)

// ---------------- Rechenschleife ----------------
void Job::begin(int firstCheck) {
  started = true;
  t0 = Clock::now();
  pausedMs = 0; itMs = 0; expl = -1; explAt = -1;
  nextCheck = firstCheck;
}
// Der Fehler fällt etwa wie 1/Iterationen; jede Prüfung kostet ungefähr eine Iteration
void Job::planCheck(int it, double minStep, double divisor) {
  const double pred = expl > 0 && target > 0 ? it * (expl / target - 1) * 0.85 : it / divisor;
  nextCheck = it + int(std::max(minStep, std::min(double(it), pred)));
}
void Job::publishLocked(const json& r, bool final) {
  snap = r;
  wantSnap = false;
  if (final) done = true;
  cv.notify_all();
}
bool Job::cancelledBeforeStart() {
  std::lock_guard<std::mutex> lk(mx);
  if (!preempted || sv || sv3) return false;
  done = true;
  cv.notify_all();
  return true;
}

// ---------------- Warteschlange ----------------
static void enqueue(const JobPtr& jp) {
  std::lock_guard<std::mutex> l(g_queueMx);
  g_queue.push_back(jp);
  g_queueCv.notify_all();
}
bool urgentWaiting() {
  std::lock_guard<std::mutex> l(g_queueMx);
  return std::any_of(g_queue.begin(), g_queue.end(), [](const JobPtr& q) { return !q->prefetch; });
}
// nächste Rechnung (g_queueMx ist gesperrt): erst dringende, dann angehaltene Vorausrechnungen (halten Speicher), dann neue,
// der Vorrat für den Drill vor den Turnier-Flops
static std::deque<JobPtr>::iterator pickNext() {
  auto first = [](auto want) { return std::find_if(g_queue.begin(), g_queue.end(), want); };
  auto it = first([](const JobPtr& j) { return !j->prefetch; });
  if (it == g_queue.end()) it = first([](const JobPtr& j) { return j->started; });
  if (it == g_queue.end()) it = first([](const JobPtr& j) { return !j->allHands; });
  return it == g_queue.end() ? g_queue.begin() : it;
}
JobPtr upcoming() {
  static std::weak_ptr<Job> last;   // höchstens ein Baum auf Vorrat (nur Solver-Thread)
  if (auto p = last.lock()) if (p->tree.valid()) return nullptr;
  std::lock_guard<std::mutex> l(g_queueMx);
  auto it = pickNext();
  if (it == g_queue.end()) return nullptr;
  const JobPtr jp = *it;
  if (jp->three || jp->started || !jp->prefetch) return nullptr;
  last = jp;
  return jp;
}
static JobPtr nextJob() {
  std::unique_lock<std::mutex> l(g_queueMx);
  g_queueCv.wait(l, [] { return !g_queue.empty(); });
  auto it = pickNext();
  JobPtr jp = *it;
  g_queue.erase(it);
  return jp;
}
// 15 % des Arbeitsspeichers, mindestens 700 MB
double pauseMb() {
  static const double v = [] {
    if (const char* e = getenv("POKER_PAUSE_MB")) return atof(e);   // nur für Tests
    double ram = 0;
#ifdef _WIN32
    MEMORYSTATUSEX m;
    m.dwLength = sizeof m;
    if (GlobalMemoryStatusEx(&m)) ram = double(m.ullTotalPhys) / 1e6;
#else
    const long pg = sysconf(_SC_PHYS_PAGES), ps = sysconf(_SC_PAGE_SIZE);
    if (pg > 0 && ps > 0) ram = double(pg) * double(ps) / 1e6;
#endif
    return std::max(700.0, ram * 0.15);
  }();
  return v;
}

static void finishWithError(Job& j, const std::string& e) {
  gpuDrop(j);
  std::lock_guard<std::mutex> lk(j.mx);
  j.err = e;
  j.done = j.preempted = true;
  j.wantSnap = false;
  j.sv.reset();
  j.cv.notify_all();
}
// Fehler landen im Ergebnis der Rechnung, nicht im Programm
static void guarded(Job& j, const std::function<void()>& f) {
  try { f(); }
  catch (const std::bad_alloc&) {
    errLog("Solver: zu wenig Arbeitsspeicher");
    finishWithError(j, "Zu wenig Arbeitsspeicher für diesen Spot");
  } catch (const std::exception& e) {
    errLog(std::string("Solver: ") + e.what());
    finishWithError(j, e.what());
  }
}
static void runJob(const JobPtr& jp) {
  Job& j = *jp;
  Run r = Run::done;
#ifdef _WIN32
  if (j.allHands && j.prefetch) SetThreadExecutionState(ES_SYSTEM_REQUIRED);   // Turnier-Flops rechnen stundenlang: Ruhezustand hinausschieben
#endif
  guarded(j, [&] { r = !j.three ? runHeadsUp(jp) : runThreeWay(j) ? Run::paused : Run::done; });
  if (r == Run::paused) enqueue(jp);
  else if (r == Run::done) j.exited = true;
}

// ---------------- Neben-Thread ----------------
static std::mutex g_asideMx;
static std::condition_variable g_asideCv;
static std::deque<std::function<void()>> g_aside;   // unter g_asideMx
void aside(std::function<void()> f) {
  std::lock_guard<std::mutex> l(g_asideMx);
  g_aside.push_back(std::move(f));
  g_asideCv.notify_one();
}
void finishAside(const JobPtr& jp, std::function<void(Job&)> f) {
  aside([jp, f] {
    guarded(*jp, [&] { f(*jp); });
    jp->exited = true;
  });
}
static void asideThread() {
  for (;;) {
    std::unique_lock<std::mutex> l(g_asideMx);
    g_asideCv.wait(l, [] { return !g_aside.empty(); });
    auto f = std::move(g_aside.front());
    g_aside.pop_front();
    l.unlock();
    f();
  }
}
void solverThread() {
  std::thread(asideThread).detach();
  gpuFind();
  for (;;) runJob(nextJob());
}

// ---------------- Verzeichnis ----------------
JobPtr findJob(int id) {
  std::lock_guard<std::mutex> lk(g_jobsMx);
  auto it = g_jobs.find(id);
  return it == g_jobs.end() ? nullptr : it->second;
}
JobPtr reuseJob(const std::string& key, bool pre) {
  std::lock_guard<std::mutex> lk(g_jobsMx);
  auto c = g_byKey.find(key);
  if (c == g_byKey.end()) return nullptr;
  auto it = g_jobs.find(c->second);
  if (it != g_jobs.end()) {
    Job& j = *it->second;
    std::lock_guard<std::mutex> l2(j.mx);
    // 3-Wege: brauchbar nur, solange die Lösung noch im Speicher liegt
    if (!j.preempted && (!j.three || !j.done || j.sv3)) {
      if (!pre) j.prefetch = false;   // wird jetzt gebraucht: vorziehen
      return it->second;
    }
  }
  g_byKey.erase(c);
  return nullptr;
}
// noch nicht gestartete Rechnungen sind sofort erledigt (ohne Ergebnis); j.mx ist gesperrt
static void stopLocked(Job& j) {
  if (j.done) return;
  j.preempted = true;
  if (j.sv) j.sv->stop = true;
  else if (j.sv3) j.sv3->stop = true;
  else { j.done = true; j.cv.notify_all(); }
}
void stopJob(Job& j) {
  std::lock_guard<std::mutex> lk(j.mx);
  stopLocked(j);
}
static void stopAll(bool prefetch) {
  std::lock_guard<std::mutex> lk(g_jobsMx);
  for (auto& kv : g_jobs) if (kv.second->prefetch == prefetch) stopJob(*kv.second);
}
void stopUrgent() { stopAll(false); }
void stopPrefetch() { stopAll(true); }

static void registerJob(const JobPtr& jp) {
  jp->id = g_nextId++;
  std::lock_guard<std::mutex> lk(g_jobsMx);
  g_jobs[jp->id] = jp;
  g_byKey[jp->key] = jp->id;
}
void addFinished(const JobPtr& jp) {
  jp->done = true;
  jp->exited = true;
  registerJob(jp);
}
void addJob(const JobPtr& jp) {
  registerJob(jp);
  enqueue(jp);
}
void dropOldJobs() {
  static const size_t KEEP = 120;   // nur Ergebnisse, der Solver-Speicher ist schon frei
  std::lock_guard<std::mutex> lk(g_jobsMx);
  while (g_jobs.size() > KEEP) {
    auto it = g_jobs.begin();
    if (!it->second->exited) break;
    g_byKey.erase(it->second->key);
    g_jobs.erase(it);
  }
}
// höchstens 2 fertige 3-Wege-Lösungen im Speicher halten (die neuesten)
void dropOldThreeWay() {
  std::lock_guard<std::mutex> lk(g_jobsMx);
  int kept = 0;
  for (auto it = g_jobs.rbegin(); it != g_jobs.rend(); ++it) {
    Job& j = *it->second;
    std::lock_guard<std::mutex> l2(j.mx);
    if (!j.three || !j.done || !j.sv3) continue;
    if (++kept > 2) { j.sv3.reset(); j.err = "Lösung nicht mehr im Speicher"; }
  }
}
bool jobsBusy() {
  std::lock_guard<std::mutex> lk(g_jobsMx);
  for (auto& kv : g_jobs) {
    std::lock_guard<std::mutex> l2(kv.second->mx);
    if (!kv.second->done) return true;
  }
  return false;
}

// ---------------- Antworten ----------------
json jobReply(const Job& j, const char* how) { json r; r["id"] = j.id; r[how] = true; return r; }

json jobResult(int id, const std::string& mode, int waitMs) {
  JobPtr jp = findJob(id);
  if (!jp) throw std::runtime_error("unbekannter Job");
  Job& j = *jp;
  std::unique_lock<std::mutex> lk(j.mx);
  if (mode == "final" || mode == "stop") {
    if (mode == "stop") stopLocked(j);
    j.cv.wait_for(lk, std::chrono::milliseconds(waitMs > 0 ? waitMs : 600000), [&] { return j.done; });
    if (!j.done) {
      if (j.sv) j.sv->stop = true;
      if (j.sv3) j.sv3->stop = true;
      j.cv.wait(lk, [&] { return j.done; });
    }
  } else if (!j.done) {
    j.wantSnap = true;
    j.cv.wait_for(lk, std::chrono::milliseconds(waitMs > 0 ? waitMs : 60000), [&] { return j.done || !j.wantSnap; });
  }
  json r = j.snap.is_null() ? json::object() : j.snap;
  r["done"] = j.done;
  if (j.done && j.preempted) r["pr"] = true;   // vorzeitig gestoppt: unfertig, nicht zum Bewerten
  if (!j.err.empty()) r["error"] = j.err;
  else if (j.done && j.snap.is_null()) r["error"] = "Rechnung abgebrochen";
  return r;
}
json jobStatus() {
  json o, list = json::array();
  {
    std::lock_guard<std::mutex> l(g_queueMx);
    int urgent = 0, paused = 0;
    for (auto& q : g_queue) { if (!q->prefetch) urgent++; else if (q->started) paused++; }
    o["urgent"] = urgent; o["paused"] = paused; o["queued"] = int(g_queue.size());
  }
  std::lock_guard<std::mutex> lk(g_jobsMx);
  for (auto& kv : g_jobs) {
    Job& j = *kv.second;
    std::lock_guard<std::mutex> l2(j.mx);
    list.push_back({{"id", j.id}, {"pre", bool(j.prefetch)}, {"done", j.done}, {"built", bool(j.sv)}, {"pr", j.preempted}, {"exited", bool(j.exited)}});
  }
  o["jobs"] = list;
  o["pauseMb"] = pauseMb();
  return o;
}
