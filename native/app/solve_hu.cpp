// Rechnungen zu zweit: Anfrage der Oberfläche → Spot, Rechenschleife (Prozessor oder Grafikkarte), Ergebnis
#include <algorithm>
#include <cmath>
#include <map>
#include <stdexcept>
#include "db.hpp"
#include "gpu_guard.hpp"
#include "jobs.hpp"

using namespace pt;

// ---------------- Vorbereitung ----------------
static int comboId(int a, int b) { return std::min(a, b) * 52 + std::max(a, b); }

// Baum aufbauen und die Hände der Anfrage den Händen im Solver zuordnen
static void buildJob(Job& j) {
  std::unique_ptr<Solver> sv;
  if (j.tree.valid()) {   // vom Neben-Thread vorbereitet
    try { sv = j.tree.get(); }
    catch (const std::bad_alloc&) {}   // da lag noch die vorige Rechnung im Speicher: noch einmal
  }
  if (!sv) sv = std::make_unique<Solver>(j.spot);
  sv->threads = j.threads;
  std::map<int, int> idx;
  const auto& H = sv->hands(j.spot.toAct);
  for (size_t i = 0; i < H.size(); i++) idx[comboId(H[i].c1, H[i].c2)] = int(i);
  auto find = [&](const json& h) {
    auto it = idx.find(comboId(h[0].get<int>(), h[1].get<int>()));
    return it == idx.end() ? -1 : it->second;
  };
  for (auto& h : j.heroIn) j.mapIn.push_back(find(h));
  if (j.heroCards.is_array()) j.heroIdx = find(j.heroCards);
  std::lock_guard<std::mutex> lk(j.mx);
  j.sv = std::move(sv);
}

// Solange die Karte rechnet, hat der Prozessor nichts zu tun: den Baum der nächsten Vorausrechnung schon aufbauen
static void buildNext() {
  const JobPtr jp = upcoming();
  if (!jp) return;
  auto task = std::make_shared<std::packaged_task<std::unique_ptr<Solver>()>>([jp] { return std::make_unique<Solver>(jp->spot); });
  jp->tree = task->get_future();
  aside([task] { (*task)(); });
}

// ---------------- Ergebnis ----------------
// Zahlen für „Warum?“ im Turnier: EV in Chips gegen denselben Gegner, dazu je Bet/Raise seine Folds und deine Equity, wenn er weiterspielt
static void addWhy(Solver& s, int h, json& r) {
  const auto ev = s.rootEVChips();
  json chips = json::array(), fold = json::array(), eq = json::array();
  for (size_t a = 0; a < ev.size(); a++) {
    const auto x = s.replyTo(int(a), h);
    chips.push_back(ev[a][h]);
    fold.push_back(x.fold < 0 ? json() : json(x.fold));
    eq.push_back(x.eq < 0 ? json() : json(x.eq));
  }
  r["evC"] = chips; r["fold"] = fold; r["eqC"] = eq;
}
// Flop für alle Hände (gespeicherte Flops): EV, Folds und Equity je Aktion und Eingabe-Hand; welche Hand du bekommst, entscheidet erst der Drill

// evG: EV gegen einen GTO-Gegner, nur wenn ev gegen die Population gilt
static void addAllHands(Job& j, const std::vector<std::vector<float>>& ev, const std::vector<std::vector<float>>& evG, bool final, json& r) {
  Solver& s = *j.sv;
  auto cols = [&](auto value) {
    json out = json::array();
    for (size_t a = 0; a < ev.size(); a++) {
      json col = json::array();
      for (int k : j.mapIn) col.push_back(k >= 0 ? value(int(a), k) : json());
      out.push_back(col);
    }
    return out;
  };
  r["evA"] = cols([&](int a, int k) { return json(r4(ev[a][k])); });
  if (!evG.empty()) {
    r["evGA"] = cols([&](int a, int k) { return json(r4(evG[a][k])); });
    r["pop"] = true;
  }
  if (!final || !s.hasUtil()) return;
  const auto chips = s.rootEVChips();
  json fold = json::array(), eq = json::array();
  for (size_t a = 0; a < ev.size(); a++) {
    json f = json::array(), e = json::array();
    for (int k : j.mapIn) {
      const auto x = s.replyTo(int(a), k);
      f.push_back(x.fold < 0 ? json() : json(r4(x.fold)));
      e.push_back(x.eq < 0 ? json() : json(r4(x.eq)));
    }
    fold.push_back(f); eq.push_back(e);
  }
  r["evCA"] = cols([&](int a, int k) { return json(r4(chips[a][k])); });
  r["foldA"] = fold; r["eqCA"] = eq;
}
static json makeResult(Job& j, bool final) {
  Solver& s = *j.sv;
  const auto st = j.pop == "v" ? s.rootStrategyPop() : s.rootStrategy();
  std::vector<std::vector<float>> ev = s.rootEV(), evG;
  if (j.pop == "h") {   // EV gegen die Population: Gegner im ganzen Baum nach dem Population-Modell, du spielst die beste Antwort
    evG = ev;
    s.setPop(1 - s.rootPlayer());
    ev = s.rootEV();
    s.setPop(-1);
  }
  const int A = int(st.size()), h = j.heroIdx;
  json r;
  r["it"] = s.iterations();
  r["expl"] = j.expl;
  r["ms"] = msSince(j.t0);
  if (j.onCard) r["gpu"] = true;
  json freq = json::array(), evh = json::array(), strat = json::array();
  for (int a = 0; a < A; a++) {
    freq.push_back(h >= 0 ? st[a][h] : 0.f);
    evh.push_back(h >= 0 ? ev[a][h] : 0.f);
    json col = json::array();
    for (int k : j.mapIn) {
      const float x = k >= 0 ? st[a][k] : 1.f / A;
      col.push_back(j.allHands ? json(r4(x)) : json(x));
    }
    strat.push_back(col);
  }
  if (j.pop == "h" && h >= 0) {
    // Lösung gegen die Population: beste Aktion nach EV (fast gleich gute teilen sich); GTO-Werte zum Vergleich
    float best = -1e30f;
    for (int a = 0; a < A; a++) best = std::max(best, ev[a][h]);
    auto good = [&](int a) { return ev[a][h] >= best - 0.01f; };
    double n = 0;
    for (int a = 0; a < A; a++) n += good(a);
    json evg = json::array(), fp = json::array();
    for (int a = 0; a < A; a++) { evg.push_back(evG[a][h]); fp.push_back(good(a) ? 1.0 / n : 0.0); }
    r["freqG"] = freq;
    r["evG"] = evg;
    freq = fp;
    r["pop"] = true;
  }
  if (j.pop == "v") r["pop"] = true;
  r["freq"] = freq; r["ev"] = evh; r["strat"] = strat;
  if (final && h >= 0 && s.hasUtil()) addWhy(s, h, r);
  if (j.allHands) addAllHands(j, ev, evG, final, r);
  return r;
}

// ---------------- Rechenwerk: Prozessor oder Grafikkarte ----------------
// Fällt die Karte aus, beginnt die Rechnung auf dem Prozessor von vorn (mit vollem Zeitbudget). fetch, step und check melden
// dann false: Die Schleife muss neu ansetzen.
namespace {
class Engine {
 public:
  Engine(Job& j, Solver& s) : j_(j), s_(s) {
#ifdef CC_GPU
    if (!s.stop && gpuWants(j, s)) gpu_ = tryGpu([&] { gpuBegin(j_, s_); });
#endif
  }
#ifdef CC_GPU
  bool gpu() const { return gpu_; }
  void release() { gpuDrop(j_); gpu_ = false; }
  bool fetch() { return !gpu_ || tryGpu([&] { j_.gpu->download(); }); }   // auf der Karte: der Solver ist erst danach aktuell
  bool step(int n) {
    if (gpu_) return tryGpu([&] { j_.gpu->iterate(n); });
    s_.iterate(n);
    return true;
  }
  bool check() {
    if (gpu_) { if (!tryGpu([&] { j_.expl = j_.gpu->exploitability(); })) return false; }
    else j_.expl = s_.exploitability();
    j_.explAt = s_.iterations();
    return true;
  }
#else
  bool gpu() const { return false; }
  void release() {}
  bool fetch() { return true; }
  bool step(int n) { s_.iterate(n); return true; }
  bool check() { j_.expl = s_.exploitability(); j_.explAt = s_.iterations(); return true; }
#endif

 private:
  Job& j_;
  Solver& s_;
#ifdef CC_GPU
  bool gpu_ = false;
  template <class F> bool tryGpu(F f) {
    try { f(); return true; }
    catch (const std::exception& e) {
      gpuFailed(j_, e);
      gpu_ = false;
      s_.restart();
      j_.begin(10);
      return false;
    }
  }
#endif
};
}  // namespace

// ---------------- Rechenschleife ----------------
// zu groß zum Anhalten: Speicher frei, später von vorn
static void discard(Job& j) {
  std::lock_guard<std::mutex> lk(j.mx);
  j.sv.reset();
  j.snap = json();
  j.mapIn.clear();
  j.heroIdx = -1;
  j.started = false;
}
// Ergebnis berechnen, melden und speichern; die Karte wird dafür nicht mehr gebraucht
static void finish(Job& j) {
  const json r = makeResult(j, true);
  bool keep;
  {
    std::lock_guard<std::mutex> lk(j.mx);
    j.sv.reset();   // Speicher sofort freigeben, das Ergebnis steht in snap
    j.publishLocked(r, true);
    keep = !j.preempted && j.err.empty();
  }
  if (keep) cachePut(j.key, r.dump());
}
Run runHeadsUp(const JobPtr& jp) {
  Job& j = *jp;
  if (j.cancelledBeforeStart()) { j.tree = {}; return Run::done; }
  if (j.started) j.resume();
  else { buildJob(j); j.begin(10); }
  Solver& s = *j.sv;
  { std::lock_guard<std::mutex> lk(j.mx); if (j.preempted) s.stop = true; }
  Engine eng(j, s);
  if (eng.gpu() && double(s.memoryBytes()) / 1e6 <= pauseMb()) buildNext();

  for (;;) {
    while (!s.stop && s.iterations() < j.maxIt) {
      if (j.prefetch && urgentWaiting()) {
        if (double(s.memoryBytes()) / 1e6 > pauseMb()) { eng.release(); discard(j); return Run::paused; }
        eng.fetch();
        eng.release();   // Karte für die dringende Rechnung frei machen
        j.suspend();
        return Run::paused;
      }
      const double before = j.elapsedMs(), next = before + j.itMs * 3.2;
      // Zeitbudget; ist die Lösung dann noch weit weg (über 5 % vom Pot), bis zum doppelten Budget weiterrechnen
      if (s.iterations() > 0 && next > j.budgetMs) {
        if (next > 2 * j.budgetMs) break;
        if (j.explAt < 0 && !eng.check()) continue;   // noch nie geprüft: jetzt einmal
        if (j.expl <= std::max(5.0, j.target)) break;
        j.nextCheck = std::min(j.nextCheck, s.iterations() + std::max(2, s.iterations() / 8));   // Abstand öfter prüfen, damit es rechtzeitig endet
      }
      // Karte: mehrere Durchgänge am Stück (~150 ms), sonst wartet sie nach jedem auf den Prozessor
      int n = 1;
      if (eng.gpu() && j.itMs > 0)
        n = std::max(1, std::min(int(std::min(150 / j.itMs, 1000.0)), std::min(j.nextCheck, j.maxIt) - s.iterations()));
      if (!eng.step(n)) continue;
      const double d = (j.elapsedMs() - before) / n;
      j.itMs = j.itMs == 0 || eng.gpu() ? d : 0.7 * j.itMs + 0.3 * d;
      if (s.iterations() >= j.nextCheck) {
        if (!eng.check()) continue;
        j.planCheck(s.iterations(), 5.0, 3.0);
        if (j.expl >= 0 && j.expl <= j.target) break;
      }
      if (j.snapWanted()) {
        if (!eng.fetch()) continue;
        j.onCard = eng.gpu();
        j.publish(makeResult(j, false), false);
      }
    }
    if ((j.explAt == s.iterations() || eng.check()) && eng.fetch()) break;
    if (s.stop) { eng.check(); break; }
  }
  j.onCard = eng.gpu();
  eng.release();
  if (j.onCard && j.prefetch) {   // die Karte kann gleich mit der nächsten Vorausrechnung weitermachen
    finishAside(jp, finish);
    return Run::aside;
  }
  finish(j);
  return Run::done;
}

// ---------------- Anfrage der Oberfläche ----------------
static Act toAct(const json& o) {
  const std::string a = o.value("a", "");
  if (a == "fold") return {0, 0};
  if (a == "check") return {1, 0};
  if (a == "call") return {2, 0};
  if (a == "bet") return {3, o.value("amt", 0.0)};
  return {4, o.value("to", 0.0)};
}
// Bet-Größen je Ausgangs-Street (Kompromiss aus Genauigkeit, Rechenzeit und Speicher)
static SizeCfg sizesFor(int street, bool high) {
  SizeCfg c;
  c.addAllin = true;
  c.maxRaises = 2;
  if (street == 2) {
    c.bet[2] = {0.33, 0.75, 1.25}; c.raise[2] = {0.75};
  } else if (street == 1) {
    c.bet[1] = {0.5, 1.0}; c.raise[1] = {0.75};
    c.bet[2] = {0.5, 1.0}; c.raise[2] = {};
  } else {
    c.maxRaises = 1;
    c.bet[0] = {0.33, 0.75};
    c.raise[0] = high ? std::vector<double>{0.75} : std::vector<double>{};
    c.bet[1] = c.bet[2] = {0.75};
    c.raise[1] = c.raise[2] = {};
  }
  return c;
}
// Turnier (ICM): mehr Bet-Größen ab dem Turn, am Flop alle Turn-Karten einzeln
static SizeCfg sizesIcm(int street, bool gpu, bool high) {
  if (street == 0 || (street == 1 && !gpu)) return sizesFor(street, high);
  SizeCfg c = sizesFor(street, true);
  if (street == 2) { c.bet[2] = {0.25, 0.5, 0.75, 1.25}; c.raise[2] = {0.5, 1.0}; }
  else { c.bet[1] = {0.33, 0.75, 1.25}; c.bet[2] = {0.33, 0.75, 1.25}; c.raise[2] = {0.75}; }
  return c;
}
static std::vector<Combo> readRange(const json& a) {
  std::vector<Combo> out;
  for (auto& h : a) out.push_back({h[0].get<int>(), h[1].get<int>(), h[2].get<float>()});
  return out;
}
static JobPtr parseSolve(const json& q) {
  auto jp = std::make_shared<Job>();
  Job& j = *jp;
  Spot& sp = j.spot;
  for (auto& c : q.at("board")) sp.board.push_back(c.get<int>());
  if (sp.board.size() < 3 || sp.board.size() > 5) throw std::runtime_error("Board braucht 3 bis 5 Karten");
  const int hero = q.value("heroIP", false) ? 1 : 0, vil = 1 - hero;   // hero = wer am Zug ist
  sp.pot = q.at("pot").get<double>();
  sp.stack[hero] = q.at("stack").at(0).get<double>(); sp.stack[vil] = q.at("stack").at(1).get<double>();
  sp.bet[hero] = q.at("bet").at(0).get<double>(); sp.bet[vil] = q.at("bet").at(1).get<double>();
  sp.raises = q.value("raises", 0);
  sp.toAct = hero;
  sp.checked = q.value("checked", false);
  for (auto& o : q.at("opts")) sp.rootActs.push_back(toAct(o));
  sp.range[hero] = readRange(q.at("H0"));
  sp.range[vil] = readRange(q.at("H1"));
  if (q.contains("icm")) {   // Turnier: Wert der Endstacks [am Zug, Gegner]
    for (int k = 0; k < 2; k++) for (auto& x : q["icm"].at(k)) sp.util[k ? vil : hero].push_back(x.get<float>());
    if (sp.util[0].size() < 2 || sp.util[1].size() < 2) throw std::runtime_error("ICM-Tabelle unvollständig");
  }
  const int street = int(sp.board.size()) - 3;
  const bool icm = q.contains("icm"), gpu = q.value("gpu", true) && gpuReady(), fine = icm && gpu;
  const bool high = fine || q.value("quality", std::string("normal")) == "hoch";
  sp.cfg = icm ? sizesIcm(street, gpu, high) : sizesFor(street, high);
  sp.bundleTurn = street == 0 && !high;
  j.heroIn = q.at("H0");
  if (q.contains("hero")) j.heroCards = q["hero"];
  static const double BUDGET[] = {15000, 8000, 2500}, TARGET[] = {1.0, 0.5, 0.3}, TARGET_ICM[] = {0.4, 0.2, 0.1};
  // ICM genauer (Wunsch des Nutzers, Version 143): Flop und Turn nur mit Grafikkarte, sonst dauert es zu lange
  const bool sharp = fine || (icm && street == 2);
  j.budgetMs = q.value("budgetMs", BUDGET[street]) * (sharp ? 2.5 : 1.0);
  j.target = q.value("target", sharp ? TARGET_ICM[street] : TARGET[street]);
  j.maxIt = q.value("maxIt", 1000);
  j.threads = q.value("threads", 0);
  j.pop = q.value("pop", std::string());
  if (j.pop != "h" && j.pop != "v") j.pop.clear();
  j.noGpu = !q.value("gpu", true);
  j.allHands = q.value("all", false);
  return jp;
}
json startSolve(const json& q) {
  const bool pre = q.value("prefetch", false);
  json qk = q;
  qk.erase("prefetch");
  qk.erase("gpu");
  if (q.contains("icm")) qk["icmV"] = q.value("gpu", true) && gpuReady() ? 2 : 1;   // Lösungen aus älteren Versionen und ohne Karte sind gröber
  const std::string key = qk.dump();
  if (auto jp = reuseJob(key, pre)) return jobReply(*jp, "cached");
  // in der Datenbank gespeicherte Lösung (z. B. vor einem Neustart vorausgerechnet)
  std::string stored;
  bool found = cacheGet(key, stored);
  if (!found && q.value("all", false) && q.contains("icm")) {   // Turnier-Flops von der Grafikkarte gelten auch, wenn sie gerade nicht rechnet
    qk["icmV"] = 2;
    found = cacheGet(qk.dump(), stored);
  }
  if (found) {
    json snap = json::parse(stored, nullptr, false);
    if (!snap.is_discarded()) {
      auto jp = std::make_shared<Job>();
      jp->key = key;
      jp->snap = snap;
      addFinished(jp);
      json r = jobReply(*jp, "cached");
      r["stored"] = true;
      return r;
    }
  }
  if (!pre) stopUrgent();
  dropOldJobs();
  auto jp = parseSolve(q);
  jp->key = key;
  jp->prefetch = pre;
  addJob(jp);
  return jobReply(*jp, "queued");
}
