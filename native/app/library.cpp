#include "library.hpp"
#include <cstdio>
#include <ctime>
#include <variant>
#include <vector>
#include "db.hpp"
#include "jobs.hpp"

// ---------------- Auswahl ----------------
namespace {
// WHERE-Bedingung zur Auswahl mit den Werten für die Platzhalter
struct Filter {
  std::string where = " WHERE l.sett = ?";
  std::vector<std::variant<std::string, long long, double>> vals;

  explicit Filter(const json& b) {
    vals.push_back(b.value("sett", std::string()));
    list<std::string>("pt", b.value("pts", json::array()));
    list<long long>("street", b.value("streets", json::array()));
    const long long pos = b.value("pos", -1LL), tex = b.value("tex", 0LL);
    const long long id = b.value("id", -1LL);
    if (id >= 0) { where += " AND l.id = ?"; vals.push_back(id); }
    if (pos >= 0) { where += " AND l.pos = ?"; vals.push_back(pos); }
    ranges(b.value("e0", json::array()));
    if (tex) { where += " AND (l.tex & ?) = ?"; vals.push_back(tex); vals.push_back(tex); }
  }
  template <class T> void list(const char* col, const json& arr) {
    if (!arr.is_array() || arr.empty()) return;
    where += std::string(" AND l.") + col + " IN (";
    for (size_t i = 0; i < arr.size(); i++) { where += i ? ",?" : "?"; vals.push_back(arr[i].get<T>()); }
    where += ")";
  }
  // effektiver Stack in einem der Bereiche [[von, bis], …]; libAdd schickt hier eine Zahl, die zählt nicht als Auswahl
  void ranges(const json& arr) {
    if (!arr.is_array() || arr.empty()) return;
    for (size_t i = 0; i < arr.size(); i++) {
      where += i ? " OR l.e0 BETWEEN ? AND ?" : " AND (l.e0 BETWEEN ? AND ?";
      for (int k = 0; k < 2; k++) vals.push_back(arr[i].at(k).get<double>());
    }
    where += ")";
  }
  void bind(Db::Stmt& st) const {
    for (auto& v : vals) std::visit([&](const auto& x) { st.bind(x); }, v);
  }
};
// nur Spots, deren Lösung wirklich gespeichert ist
const std::string FROM = " FROM spot_lib l JOIN solve_cache c ON c.key = l.keyhash";

void addCounts(json& o, const json& b, const Filter& f) {
  Db::Stmt m("SELECT COUNT(*)" + FROM + f.where);
  f.bind(m);
  o["match"] = m.row() ? m.num(0) : 0;
  Db::Stmt t("SELECT COUNT(*)" + FROM + " WHERE l.sett = ?");
  o["total"] = t.bind(b.value("sett", std::string())).row() ? t.num(0) : 0;
}
void removeSpot(const std::string& id) {
  Db::exec("DELETE FROM solve_cache WHERE key = (SELECT keyhash FROM spot_lib WHERE id = " + id + ") AND (SELECT COUNT(*) FROM spot_lib WHERE keyhash = solve_cache.key) <= 1");
  Db::exec("DELETE FROM spot_lib WHERE id = " + id);
}
}  // namespace

json libAdd(const json& b) {
  // Schlüssel der Rechnung vor der Datenbank-Sperre holen (Reihenfolge der Sperren, siehe db.hpp)
  std::string kh;
  if (auto jp = findJob(b.value("job", 0))) kh = keyHash(jp->key);
  Db db;
  json o = json::object();
  if (!db.ok()) return o;
  o["ok"] = !kh.empty();
  if (kh.empty()) return o;
  Db::Stmt("INSERT INTO spot_lib(sett,street,pt,pos,tex,seed,e0,gen,keyhash,ts) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .bind(b.value("sett", std::string())).bind(b.value("street", 0LL)).bind(b.value("pt", std::string()))
      .bind(b.value("pos", 0LL)).bind(b.value("tex", 0LL)).bind(b.value("seed", 0LL)).bind(b.value("e0", 0.0))
      .bind(b.value("gen", json::object()).dump()).bind(kh).bind((long long)time(nullptr)).run();
  o["id"] = Db::count("SELECT last_insert_rowid()");
  addCounts(o, b, Filter(b));
  return o;
}
json libPick(const json& b) {
  Db db;
  json o = json::object();
  if (!db.ok()) return o;
  const Filter f(b);
  {
    Db::Stmt st("SELECT l.id, l.street, l.seed, l.e0, l.gen" + FROM + f.where + " ORDER BY l.uses, RANDOM() LIMIT 1");
    f.bind(st);
    if (st.row()) {
      o["id"] = st.num(0); o["street"] = st.num(1); o["seed"] = st.num(2); o["e0"] = st.real(3);
      json g = json::parse(st.text(4), nullptr, false);
      o["gen"] = g.is_discarded() ? json::object() : g;
    }
  }
  if (o.contains("id")) Db::exec("UPDATE spot_lib SET uses = uses + 1 WHERE id = " + std::to_string(o["id"].get<long long>()));
  addCounts(o, b, f);
  return o;
}
json libList(const json& b) {
  Db db;
  json o = json::object();
  if (!db.ok()) return o;
  const Filter f(b);
  json l = json::array();
  Db::Stmt st("SELECT l.id, l.pt, l.pos, l.seed" + FROM + f.where + " ORDER BY l.uses, RANDOM()");
  f.bind(st);
  while (st.row()) l.push_back(json::array({st.num(0), st.text(1), st.num(2), st.num(3)}));
  o["spots"] = l;
  addCounts(o, b, f);
  return o;
}
json libCount(const json& b) {
  Db db;
  json o = json::object();
  if (db.ok()) addCounts(o, b, Filter(b));
  return o;
}
json libGrade(const json& b) {
  const std::string id = std::to_string(b.value("id", 0LL));
  Db db;
  json o = json::object();
  if (!db.ok()) return o;
  if (b.value("drop", false)) {
    removeSpot(id);
    o["removed"] = true;
  } else if (b.value("good", false)) {
    Db::exec("UPDATE spot_lib SET good = good + 1 WHERE id = " + id);
    const long long good = Db::count("SELECT good FROM spot_lib WHERE id = " + id);
    if (good >= 3) { removeSpot(id); o["removed"] = true; }
    o["good"] = good;
  } else {
    Db::exec("UPDATE spot_lib SET good = 0 WHERE id = " + id);
  }
  addCounts(o, b, Filter(b));
  return o;
}

// ---------------- Turnier-Flops ----------------
// Liste mit den Angaben zur Auswahl (gen.m); die Oberfläche filtert selbst, denn nur sie kennt die Turniere
json libFlops(const json& b) {
  Db db;
  json o = json::object(), a = json::array();
  if (db.ok()) {
    Db::Stmt st("SELECT l.id, l.uses, l.gen" + FROM + " WHERE l.sett = ?");
    st.bind(b.value("sett", std::string()));
    while (st.row()) {
      json g = json::parse(st.text(2), nullptr, false);
      if (g.is_object() && g.contains("m")) a.push_back({{"id", st.num(0)}, {"uses", st.num(1)}, {"m", g["m"]}});
    }
    o["ok"] = true;
  }
  o["list"] = a;
  return o;
}
json libGet(const json& b) {
  Db db;
  json o = json::object();
  if (!db.ok()) return o;
  const std::string id = std::to_string(b.value("id", 0LL));
  Db::Stmt st("SELECT l.seed, l.gen" + FROM + " WHERE l.id = " + id);
  if (st.row()) {
    o["seed"] = st.num(0);
    json g = json::parse(st.text(1), nullptr, false);
    o["gen"] = g.is_discarded() ? json::object() : g;
    Db::exec("UPDATE spot_lib SET uses = uses + 1 WHERE id = " + id);
  }
  return o;
}

// ---------------- Spot-Pakete ----------------
static bool attachPack(const std::string& path) {
  std::string q = "'";
  for (char c : path) { if (c == '\'') q += '\''; q += c; }
  return Db::exec("ATTACH DATABASE " + q + "' AS pk", false);
}
static int packImport(const std::string& path) {
  Db db;
  if (!db.ok() || !attachPack(path)) return -1;
  const std::string all = "SELECT COUNT(*) FROM main.spot_lib";
  const long long before = Db::count(all);
  const bool ok = Db::exec(
      "BEGIN;"
      "INSERT OR IGNORE INTO main.solve_cache(key,result,ts) SELECT key,result,ts FROM pk.solve_cache WHERE key IN (SELECT keyhash FROM pk.spot_lib);"
      "INSERT INTO main.spot_lib(sett,street,pt,pos,tex,seed,e0,gen,keyhash,ts) SELECT sett,street,pt,pos,tex,seed,e0,gen,keyhash,ts FROM pk.spot_lib "
      "  WHERE keyhash IS NOT NULL AND keyhash NOT IN (SELECT keyhash FROM main.spot_lib WHERE keyhash IS NOT NULL);"
      "COMMIT;", false);
  if (!ok) Db::exec("ROLLBACK;", false);
  const long long after = Db::count(all);
  Db::exec("DETACH DATABASE pk", false);
  return ok ? int(after - before) : -1;
}
int packExport(const std::string& path) {
  std::remove(path.c_str());
  Db db;
  if (!db.ok() || !attachPack(path)) return -1;
  const bool ok = Db::exec(
      "CREATE TABLE pk.solve_cache(key TEXT PRIMARY KEY, result TEXT NOT NULL, ts INTEGER NOT NULL);"
      "CREATE TABLE pk.spot_lib(sett TEXT, street INTEGER, pt TEXT, pos INTEGER, tex INTEGER, seed INTEGER, e0 REAL, gen TEXT, keyhash TEXT, ts INTEGER);"
      "INSERT INTO pk.spot_lib SELECT l.sett,l.street,l.pt,l.pos,l.tex,l.seed,l.e0,l.gen,l.keyhash,l.ts FROM main.spot_lib l JOIN main.solve_cache c ON c.key = l.keyhash;"
      "INSERT OR IGNORE INTO pk.solve_cache SELECT c.key,c.result,c.ts FROM main.solve_cache c WHERE c.key IN (SELECT keyhash FROM pk.spot_lib);", false);
  const int n = ok ? int(Db::count("SELECT COUNT(*) FROM pk.spot_lib")) : -1;
  Db::exec("DETACH DATABASE pk", false);
  return n;
}
void packImportPending() {
  const std::string p = g_dir + "spot-paket.db";
  if (!fileExists(p)) return;
  printf("Spot-Paket: %d neue Spots\n", packImport(p));
  fflush(stdout);
  std::remove(p.c_str());
  std::remove((p + "-journal").c_str());
}
