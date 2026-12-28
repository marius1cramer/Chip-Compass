#include "api.hpp"
#include <atomic>
#include <cstdlib>
#include <fstream>
#include <iterator>
#include <map>
#include <thread>
#include "common.hpp"
#include "db.hpp"
#include "gpu_guard.hpp"
#include "jobs.hpp"
#include "library.hpp"

extern const unsigned char UI_HTML[];   // eingebettete Oberfläche (tools/embed.py)
extern const size_t UI_HTML_LEN;

static std::atomic<long long> g_lastReq{nowSec()};   // Zeitpunkt der letzten Anfrage (Sekunden)

static void quitNow() {
  dbClose();
  gpuQuit();
  std::_Exit(0);
}
static Reply ok(const json& o) { return {200, o.dump()}; }

// ---------------- GET ----------------
static Reply page(const Req&) {
  std::string html;
  if (const char* file = getenv("POKER_UI_FILE")) {   // nur für Tests: Oberfläche von der Platte
    std::ifstream in(file, std::ios::binary);
    html.assign(std::istreambuf_iterator<char>(in), std::istreambuf_iterator<char>());
  } else html.assign(reinterpret_cast<const char*>(UI_HTML), UI_HTML_LEN);
  return {200, html, "text/html; charset=utf-8"};
}
static Reply info(const Req&) {
  json o;
  o["version"] = VERSION;
  o["threads"] = std::thread::hardware_concurrency();
  o["native"] = true;
  gpuInfo(o);
  return ok(o);
}
static Reply result(const Req& r) {
  const std::string mode = r.query("mode");
  return ok(jobResult(std::atoi(r.query("id").c_str()), mode.empty() ? "now" : mode, std::atoi(r.query("wait").c_str())));
}
// alle Bibliotheks-Spots als Datei (für die Handy-App)
static void sendLibrary(sock_t s) {
  const std::string p = g_dir + "spot-paket-export.db";
  const int n = packExport(p);
  if (n <= 0 || !sendFile(s, p, "spot-paket.db")) {
    json o;
    o["error"] = n == 0 ? "Die Bibliothek ist noch leer." : "Export fehlgeschlagen";
    sendReply(s, ok(o));
  }
  std::remove(p.c_str());
}
static const std::map<std::string, Reply (*)(const Req&)> GET = {
    {"/", page},
    {"/index.html", page},
    {"/api/info", info},
    {"/api/result", result},
    {"/api/state", [](const Req&) { return ok(stateAll()); }},
    {"/api/status", [](const Req&) { return ok(jobStatus()); }},
};

// ---------------- POST (JSON) ----------------
static Reply state(const json& b) {
  const std::string key = b.at("key").get<std::string>(), val = b.at("value").get<std::string>();
  if (key.rfind("pokertrainer", 0) != 0) return {400};
  statePut(key, val);
  return {};
}
static Reply logHand(const json& b) { return {logEntry(b.value("type", ""), b.value("data", json::object())) ? 200 : 400}; }
static Reply stop(const json& b) {
  if (b.value("prefetch", false)) stopPrefetch();
  else if (auto jp = findJob(b.value("id", 0))) stopJob(*jp);
  return {};
}
static Reply quit(const json&) {   // eine neuere Version übernimmt oder „Chip Compass beenden“: erst antworten, dann schließen
  std::thread([] { std::this_thread::sleep_for(std::chrono::milliseconds(300)); quitNow(); }).detach();
  return {};
}
static const std::map<std::string, Reply (*)(const json&)> POST = {
    {"/api/state", state},
    {"/api/log", logHand},
    {"/api/stop", stop},
    {"/api/quit", quit},
    {"/api/solve", [](const json& b) { return ok(startSolve(b)); }},
    {"/api/solve3", [](const json& b) { return ok(startSolve3(b)); }},
    {"/api/node3", [](const json& b) { return ok(node3(b)); }},
    {"/api/lib/add", [](const json& b) { return ok(libAdd(b)); }},
    {"/api/lib/pick", [](const json& b) { return ok(libPick(b)); }},
    {"/api/lib/list", [](const json& b) { return ok(libList(b)); }},
    {"/api/lib/flops", [](const json& b) { return ok(libFlops(b)); }},
    {"/api/lib/get", [](const json& b) { return ok(libGet(b)); }},
    {"/api/lib/count", [](const json& b) { return ok(libCount(b)); }},
    {"/api/lib/grade", [](const json& b) { return ok(libGrade(b)); }},
};

static Reply answer(const Req& r) {
  if (!r.fromLocalHost()) return {403};
  if (r.method == "GET") {
    auto it = GET.find(r.path);
    return it == GET.end() ? Reply{404} : it->second(r);
  }
  if (r.method != "POST" || !r.fromOurPage()) return {403};
  const json body = json::parse(r.body.empty() ? "{}" : r.body);
  auto it = POST.find(r.path);
  return it == POST.end() ? Reply{404} : it->second(body);
}
void handle(sock_t s) {
  Req r;
  if (readReq(s, r)) {
    g_lastReq = nowSec();
    try {
      if (r.method == "GET" && r.path == "/api/lib/export" && r.fromLocalHost()) sendLibrary(s);
      else sendReply(s, answer(r));
    } catch (const std::exception& e) {
      errLog(r.method + " " + r.path + ": " + e.what());
      json o;
      o["error"] = e.what();
      sendReply(s, {400, o.dump(-1, ' ', false, json::error_handler_t::replace)});
    } catch (...) {
      errLog(r.method + " " + r.path + ": unbekannter Fehler");
      sendReply(s, {400});
    }
  }
  closeSock(s);
}

void idleWatch() {
  long long limit = 60 * 60;
  if (const char* e = getenv("POKER_IDLE_MIN")) limit = (long long)(atof(e) * 60);   // für Tests
  for (;;) {
    std::this_thread::sleep_for(std::chrono::seconds(limit < 120 ? 1 : 30));
    if (nowSec() - g_lastReq >= limit && !jobsBusy()) quitNow();
  }
}
