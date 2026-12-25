#include "common.hpp"
#include <cmath>
#include <cstdio>
#include <ctime>
#include <mutex>

std::string g_dir;

std::string nowStr() {
  time_t t = time(nullptr);
  char b[32];
  strftime(b, sizeof b, "%Y-%m-%d %H:%M:%S", localtime(&t));
  return b;
}
long long nowSec() { return std::chrono::duration_cast<std::chrono::seconds>(Clock::now().time_since_epoch()).count(); }
double msSince(Clock::time_point t) { return std::chrono::duration<double, std::milli>(Clock::now() - t).count(); }
double r4(double x) { return std::round(x * 1e4) / 1e4; }

bool fileExists(const std::string& path) {
  FILE* f = fopen(path.c_str(), "rb");
  if (!f) return false;
  fclose(f);
  return true;
}

void errLog(const std::string& msg) {
  static std::mutex mx;
  std::lock_guard<std::mutex> lk(mx);
  fprintf(stderr, "Fehler: %s\n", msg.c_str());
  if (FILE* f = fopen((g_dir + "chip-compass-fehler.log").c_str(), "a")) {
    fprintf(f, "%s  %s  %s\n", nowStr().c_str(), VERSION, msg.c_str());
    fclose(f);
  }
}
