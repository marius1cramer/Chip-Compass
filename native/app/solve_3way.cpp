// 3-Wege-Rechnungen: Anfrage der Oberfläche → Spot, Rechenschleife, Abfrage einzelner Knoten der fertigen Lösung
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <map>
#include <stdexcept>
#include "jobs.hpp"

using namespace pt;

static json snapshot(const Job& j) {
  const Solver3& s = *j.sv3;
  return {{"it", s.iterations()}, {"expl", j.expl}, {"three", true}, {"ms", msSince(j.t0)},
          {"nodes", s.nodeCount()}, {"mb", double(s.memoryBytes()) / 1e6}};
}
bool runThreeWay(Job& j) {
  if (j.cancelledBeforeStart()) return false;
  if (j.started) j.resume();
  else {
    auto sv = std::make_shared<Solver3>(j.spot3);
    sv->threads = j.threads;
    { std::lock_guard<std::mutex> lk(j.mx); j.sv3 = sv; }
    j.begin(30);
  }
  Solver3& s = *j.sv3;
  { std::lock_guard<std::mutex> lk(j.mx); if (j.preempted) s.stop = true; }
  while (!s.stop && s.iterations() < j.maxIt) {
    if (j.prefetch && urgentWaiting()) {
      if (double(s.memoryBytes()) / 1e6 > pauseMb()) {   // zu groß zum Anhalten: Speicher frei, später von vorn
        std::lock_guard<std::mutex> lk(j.mx);
        j.sv3.reset();
        j.snap = json();
        j.started = false;
      } else j.suspend();
      return true;
    }
    const double before = j.elapsedMs();
    if (s.iterations() > 0 && before + j.itMs * 2.2 > j.budgetMs) break;
    s.iterate(1);
    const double d = j.elapsedMs() - before;
    j.itMs = j.itMs == 0 ? d : 0.7 * j.itMs + 0.3 * d;
    if (s.iterations() >= j.nextCheck) {
      j.expl = s.exploitability();
      j.explAt = s.iterations();
      j.planCheck(s.iterations(), 15.0, 2.0);
      if (j.expl >= 0 && j.expl <= j.target) break;
    }
    if (j.snapWanted()) j.publish(snapshot(j), false);
  }
  if (j.explAt != s.iterations() && !s.stop) j.expl = s.exploitability();
  j.publish(snapshot(j), true);
  dropOldThreeWay();
  return false;
}

// ---------------- Anfrage der Oberfläche ----------------
// Startpunkt mitten in einer Street
static void parseRoot(const json& r, Spot3& sp) {
  static const std::map<std::string, int> KIND = {{"fold", 0}, {"check", 1}, {"call", 2}, {"bet", 3}, {"raise", 4}};
  sp.hasRoot = true;
  for (int p = 0; p < 3; p++) {
    sp.rootBet[p] = r.at("bet").at(p).get<double>();
    sp.rootStack[p] = r.at("stack").at(p).get<double>();
  }
  sp.rootToAct = r.value("toAct", 0);
  sp.rootActive = r.value("active", 7);
  sp.rootNeed = r.value("need", 7);
  sp.rootRaises = r.value("raises", 0);
  if (!r.contains("acts")) return;
  for (auto& a : r["acts"]) {
    auto it = KIND.find(a.at("a").get<std::string>());
    if (it == KIND.end()) throw std::runtime_error("unbekannte Aktion");
    sp.rootActs.push_back({it->second, a.value("amt", 0.0)});
  }
}
static JobPtr parseSolve3(const json& q) {
  auto jp = std::make_shared<Job>();
  Job& j = *jp;
  j.three = true;
  Spot3& sp = j.spot3;
  for (auto& c : q.at("board")) sp.board.push_back(c.get<int>());
  if (sp.board.size() < 3 || sp.board.size() > 5) throw std::runtime_error("Board braucht 3 bis 5 Karten");
  sp.pot = q.at("pot").get<double>();
  sp.stack = q.at("stack").get<double>();
  for (int p = 0; p < 3; p++)
    for (auto& h : q.at("H").at(p)) sp.range[p].push_back({h[0].get<int>(), h[1].get<int>(), h[2].get<float>()});
  // Baum: Flop 33 % mit einer Raise-Größe, Turn 66 %, River 75 % (Speicher: 1–3 GB je Spot)
  static const double BET[] = {0.33, 0.66, 0.75};
  for (int st = 0; st < 3; st++) {
    sp.bet[st] = {BET[st]};
    sp.raise[st].clear();
    sp.allin[st] = false;
    sp.maxRaises[st] = 1;
  }
  sp.raise[0] = {1.0};
  sp.bundleTurn = true;
  if (q.contains("root") && q["root"].is_object()) parseRoot(q["root"], sp);
  j.budgetMs = q.value("budgetMs", 90000.0);
  j.target = q.value("target", 2.0);
  j.maxIt = q.value("maxIt", 400);
  j.threads = q.value("threads", 0);
  return jp;
}
json startSolve3(const json& q) {
  const bool pre = q.value("prefetch", false);
  json qk = q;
  qk.erase("prefetch");
  const std::string key = "3|" + qk.dump();
  if (auto jp = reuseJob(key, pre)) return jobReply(*jp, "cached");
  if (!pre) stopUrgent();
  auto jp = parseSolve3(q);
  jp->key = key;
  jp->prefetch = pre;
  addJob(jp);
  return jobReply(*jp, "queued");
}

// ---------------- Knoten einer fertigen Lösung ----------------
static json actJson(const Act& a) {
  static const char* const NAMES[] = {"fold", "check", "call", "bet", "raise"};
  json o;
  o["a"] = NAMES[a.kind];
  if (a.kind == 3) o["amt"] = a.amt;
  if (a.kind == 4) o["to"] = a.amt;
  return o;
}
json node3(const json& q) {
  std::shared_ptr<Solver3> sv;
  {
    auto jp = findJob(q.at("id").get<int>());
    if (!jp) throw std::runtime_error("unbekannter Job");
    std::lock_guard<std::mutex> lk(jp->mx);
    if (!jp->three) throw std::runtime_error("kein 3-Wege-Job");
    if (!jp->done) throw std::runtime_error("Rechnung läuft noch");
    sv = jp->sv3;
  }
  if (!sv) throw std::runtime_error("Lösung nicht mehr im Speicher");
  const auto path = q.at("path").get<std::vector<int>>();
  int c1 = -1, c2 = -1;
  if (q.contains("hand") && q["hand"].is_array()) { c1 = q["hand"][0].get<int>(); c2 = q["hand"][1].get<int>(); }
  const bool ranges = q.value("ranges", false);
  const auto info = sv->query(path, c1, c2, q.value("ev", false), ranges);
  static const char* const TYPES[] = {"player", "chance", "foldend", "showdown"};
  json r;
  if (!info.ok) { r["error"] = info.err; return r; }
  r["type"] = TYPES[info.type]; r["player"] = info.player; r["street"] = info.street; r["active"] = info.active;
  r["pot"] = info.pot; r["spent"] = info.spent;
  r["acts"] = json::array();
  for (auto& a : info.acts) r["acts"].push_back(actJson(a));
  r["strat"] = info.strat;
  if (!info.ev.empty()) r["ev"] = info.ev;
  if (ranges) {   // je Spieler flach: Karte, Karte, Gewicht, …
    r["ranges"] = json::array();
    for (auto& rng : info.rng) {
      json a = json::array();
      for (size_t k = 0; k < rng.size(); k++) a.push_back(k % 3 == 2 ? r4(rng[k]) : double(int(rng[k])));
      r["ranges"].push_back(a);
    }
  }
  return r;
}
