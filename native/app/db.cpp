#include "db.hpp"
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <vector>

std::mutex Db::mx_;
sqlite3* Db::h_ = nullptr;

bool Db::exec(const std::string& sql, bool report) {
  char* err = nullptr;
  const bool ok = sqlite3_exec(h_, sql.c_str(), nullptr, nullptr, &err) == SQLITE_OK;
  if (!ok && report) fprintf(stderr, "SQL: %s\n", err ? err : "?");
  sqlite3_free(err);
  return ok;
}
Db::Stmt::Stmt(const std::string& sql) { sqlite3_prepare_v2(h_, sql.c_str(), -1, &st_, nullptr); }
Db::Stmt& Db::Stmt::bind(const std::string& v) { sqlite3_bind_text(st_, ++n_, v.c_str(), -1, SQLITE_TRANSIENT); return *this; }
Db::Stmt& Db::Stmt::bind(long long v) { sqlite3_bind_int64(st_, ++n_, v); return *this; }
Db::Stmt& Db::Stmt::bind(double v) { sqlite3_bind_double(st_, ++n_, v); return *this; }
Db::Stmt& Db::Stmt::bindNull() { sqlite3_bind_null(st_, ++n_); return *this; }
bool Db::Stmt::row() { return sqlite3_step(st_) == SQLITE_ROW; }
std::string Db::Stmt::text(int col) {
  const unsigned char* t = sqlite3_column_text(st_, col);
  return t ? reinterpret_cast<const char*>(t) : "";
}
long long Db::count(const std::string& sql) {
  Stmt st(sql);
  return st.row() ? st.num(0) : 0;
}

// ---------------- Öffnen, Tabellen ----------------
void dbOpen() {
  const std::string path = g_dir + "poker_trainer.db";
  if (sqlite3_open(path.c_str(), &Db::h_) != SQLITE_OK) {
    fprintf(stderr, "Datenbank lässt sich nicht öffnen: %s\n", path.c_str());
    exit(1);
  }
  Db::exec("PRAGMA journal_mode=WAL;");
  Db::exec(
      "CREATE TABLE IF NOT EXISTS state(key TEXT PRIMARY KEY, value TEXT NOT NULL, updated TEXT NOT NULL);"
      "CREATE TABLE IF NOT EXISTS hands(id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, position TEXT, hand TEXT, players INTEGER, stack REAL, net_bb REAL);"
      "CREATE TABLE IF NOT EXISTS decisions(id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, street TEXT, kind TEXT, position TEXT, hand TEXT, action TEXT, grade TEXT);"
      "CREATE TABLE IF NOT EXISTS solve_cache(key TEXT PRIMARY KEY, result TEXT NOT NULL, ts INTEGER NOT NULL);"
      "CREATE TABLE IF NOT EXISTS spot_lib(id INTEGER PRIMARY KEY AUTOINCREMENT, sett TEXT NOT NULL, street INTEGER, pt TEXT, pos INTEGER, tex INTEGER, seed INTEGER, e0 REAL, gen TEXT, keyhash TEXT, uses INTEGER NOT NULL DEFAULT 0, ts INTEGER);"
      "CREATE INDEX IF NOT EXISTS spot_lib_sel ON spot_lib(sett, street, pt);"
      "CREATE INDEX IF NOT EXISTS spot_lib_key ON spot_lib(keyhash);");
  // Ältere Datenbanken nachrüsten (schlägt fehl, wenn es die Spalte schon gibt):
  Db::exec("ALTER TABLE spot_lib ADD COLUMN good INTEGER NOT NULL DEFAULT 0", false);   // Version 64: wie oft hintereinander sehr gut gespielt
  Db::exec("ALTER TABLE decisions ADD COLUMN ev_loss_bb REAL;", false);                 // EV-Verlust
}
void dbClose() {
  Db db;
  if (Db::h_) sqlite3_close(Db::h_);
  Db::h_ = nullptr;
}

// Umbenennung zu Chip Compass (Version 103): Wer den neuen Ordner "Chip-Compass" neben den alten Ordner "Poker-Trainer" entpackt,
// bekommt beim ersten Start seine Daten mit. Die Datenbank wird kopiert (mit Write-Ahead-Log), das Original bleibt unverändert.
static bool copyFile(const std::string& a, const std::string& b) {
  FILE* in = fopen(a.c_str(), "rb");
  if (!in) return false;
  FILE* out = fopen(b.c_str(), "wb");
  if (!out) { fclose(in); return false; }
  std::vector<char> buf(1 << 16);
  size_t n;
  bool ok = true;
  while (ok && (n = fread(buf.data(), 1, buf.size(), in)) > 0) ok = fwrite(buf.data(), 1, n, out) == n;
  if (ferror(in)) ok = false;
  fclose(in);
  if (fclose(out) != 0) ok = false;
  return ok;
}
void migrateOldFolder() {
  if (getenv("POKER_DATA_DIR") || g_dir.empty()) return;
  const std::string sep(1, g_dir.back()), neu = g_dir + "poker_trainer.db", alt = g_dir + ".." + sep + "Poker-Trainer" + sep + "poker_trainer.db";
  if (fileExists(neu) || !fileExists(alt)) return;
  bool ok = copyFile(alt, neu);
  if (ok && fileExists(alt + "-wal")) ok = copyFile(alt + "-wal", neu + "-wal");
  if (!ok) {
    remove(neu.c_str());
    remove((neu + "-wal").c_str());
    errLog("Daten aus dem Ordner Poker-Trainer ließen sich nicht übernehmen");
    return;
  }
  printf("Daten aus dem alten Ordner Poker-Trainer übernommen.\n");
}

// ---------------- Zustand der Oberfläche, gespielte Hände, Entscheidungen ----------------
json stateAll() {
  json o = json::object();
  Db db;
  if (!db.ok()) return o;
  Db::Stmt st("SELECT key, value FROM state");
  while (st.row()) o[st.text(0)] = st.text(1);
  return o;
}
void statePut(const std::string& key, const std::string& value) {
  Db db;
  if (!db.ok()) return;
  Db::Stmt("INSERT INTO state(key,value,updated) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated=excluded.updated")
      .bind(key).bind(value).bind(nowStr()).run();
}
bool logEntry(const std::string& type, const json& d) {
  auto num = [&](const char* k) { return d.contains(k) && d[k].is_number() ? d[k].get<double>() : 0.0; };
  auto str = [&](const char* k) -> std::string {
    if (!d.contains(k) || d[k].is_null()) return "";
    return d[k].is_string() ? d[k].get<std::string>() : d[k].dump();
  };
  if (type != "hand" && type != "decision") return false;
  Db db;
  if (!db.ok()) return true;
  if (type == "hand") {
    Db::Stmt("INSERT INTO hands(ts,position,hand,players,stack,net_bb) VALUES(?,?,?,?,?,?)")
        .bind(nowStr()).bind(str("position")).bind(str("hand"))
        .bind((long long)int(num("players"))).bind(num("stack")).bind(num("net_bb")).run();
    return true;
  }
  Db::Stmt st("INSERT INTO decisions(ts,street,kind,position,hand,action,grade,ev_loss_bb) VALUES(?,?,?,?,?,?,?,?)");
  st.bind(nowStr());
  for (const char* k : {"street", "kind", "position", "hand", "action", "grade"}) st.bind(str(k));
  if (d.contains("ev_loss_bb") && d["ev_loss_bb"].is_number()) st.bind(num("ev_loss_bb"));
  else st.bindNull();
  st.run();
  return true;
}

// ---------------- Gespeicherte Lösungen ----------------
// Schlüssel ist ein Hash der Anfrage (FNV-1a 64 Bit plus Länge): Der Volltext enthält die Ranges und ist groß.
std::string keyHash(const std::string& key) {
  uint64_t h = 1469598103934665603ULL;
  for (unsigned char c : key) { h ^= c; h *= 1099511628211ULL; }
  char b[48];
  snprintf(b, sizeof b, "%016llx-%zu", (unsigned long long)h, key.size());
  return b;
}
void cachePut(const std::string& key, const std::string& result) {
  static const int KEEP = 800;   // so viele Lösungen bleiben, dazu alle Spots der Bibliothek
  static int n = 0;
  Db db;
  if (!db.ok()) return;
  Db::Stmt("INSERT OR REPLACE INTO solve_cache(key, result, ts) VALUES(?, ?, ?)")
      .bind(keyHash(key)).bind(result).bind((long long)time(nullptr)).run();
  if (++n % 25 == 0)
    Db::exec("DELETE FROM solve_cache WHERE key NOT IN (SELECT keyhash FROM spot_lib WHERE keyhash IS NOT NULL)"
             " AND key NOT IN (SELECT key FROM solve_cache ORDER BY ts DESC LIMIT " + std::to_string(KEEP) + ")");
}
bool cacheGet(const std::string& key, std::string& result) {
  Db db;
  if (!db.ok()) return false;
  Db::Stmt st("SELECT result FROM solve_cache WHERE key = ?");
  if (!st.bind(keyHash(key)).row()) return false;
  result = st.text(0);
  return true;
}
