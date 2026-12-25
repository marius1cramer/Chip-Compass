// SQLite-Datenbank poker_trainer.db: Zustand der Oberfläche, gespielte Hände, Entscheidungen, gespeicherte Solver-Lösungen
#pragma once
#include <mutex>
#include <string>
#include "common.hpp"
extern "C" {
#include "sqlite3.h"
}

// Alle Zugriffe laufen unter dieser Sperre; ok() ist falsch, solange (oder sobald) die Datenbank zu ist.
// Reihenfolge mit der Sperre der Rechnungen (jobs.hpp): erst Rechnungen, dann Datenbank.
class Db {
 public:
  Db() : lk_(mx_) {}
  static bool ok() { return h_ != nullptr; }
  static bool exec(const std::string& sql, bool report = true);   // report: Fehler auf stderr ausgeben

  // Vorbereitete Anweisung; bind() füllt die Platzhalter der Reihe nach
  class Stmt {
   public:
    explicit Stmt(const std::string& sql);
    ~Stmt() { sqlite3_finalize(st_); }
    Stmt(const Stmt&) = delete;
    Stmt& operator=(const Stmt&) = delete;
    Stmt& bind(const std::string& v);
    Stmt& bind(long long v);
    Stmt& bind(double v);
    Stmt& bindNull();
    bool row();                    // nächste Zeile holen
    void run() { row(); }
    std::string text(int col);
    long long num(int col) { return sqlite3_column_int64(st_, col); }
    double real(int col) { return sqlite3_column_double(st_, col); }
   private:
    sqlite3_stmt* st_ = nullptr;
    int n_ = 0;
  };
  static long long count(const std::string& sql);   // SELECT COUNT(*) …

 private:
  friend void dbOpen();
  friend void dbClose();
  static std::mutex mx_;
  static sqlite3* h_;
  std::lock_guard<std::mutex> lk_;
};

void dbOpen();           // öffnen und Tabellen anlegen bzw. ältere Datenbanken nachrüsten; beendet das Programm, wenn es nicht geht
void dbClose();
void migrateOldFolder(); // vor dbOpen: Daten aus dem alten Ordner Poker-Trainer übernehmen

// Zustand der Oberfläche (Statistik, Einstellungen …) als Schlüssel und Text
json stateAll();
void statePut(const std::string& key, const std::string& value);
bool logEntry(const std::string& type, const json& d);   // gespielte Hand oder Entscheidung; false = unbekannte Art

// Fertige Solver-Lösungen: vorausgerechnete Spots überstehen einen Neustart
std::string keyHash(const std::string& key);
void cachePut(const std::string& key, const std::string& result);
bool cacheGet(const std::string& key, std::string& result);
