#include "platform.hpp"
#include <algorithm>
#include <cerrno>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <exception>
#include <thread>
#include <vector>
#include "common.hpp"
#include "http.hpp"
#ifdef _WIN32
#include <windows.h>
#include <shellapi.h>
#include <iphlpapi.h>
#else
#include <csignal>
#include <sys/wait.h>
#endif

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

// ---------------- Start ----------------
std::string programDir(const char* argv0) {
#ifdef _WIN32
  (void)argv0;
  char p[MAX_PATH];
  GetModuleFileNameA(nullptr, p, MAX_PATH);
  const std::string dir = p;
  return dir.substr(0, dir.find_last_of("\\/") + 1);
#else
  const std::string dir = argv0;
  const auto sl = dir.find_last_of('/');
  return sl == std::string::npos ? "./" : dir.substr(0, sl + 1);
#endif
}
void platformInit() {
#ifdef _WIN32
  SetConsoleOutputCP(65001);
#else
  signal(SIGPIPE, SIG_IGN);   // abgebrochene Browser-Anfragen dürfen den Server nicht beenden
#if defined(__aarch64__)
  struct sigaction sa{};
  sa.sa_sigaction = onSigsys;
  sa.sa_flags = SA_SIGINFO;
  sigemptyset(&sa.sa_mask);
  sigaction(SIGSYS, &sa, nullptr);
#endif
#endif
}

// ---------------- Fenster und Hinweise ----------------
void notifyUser(const std::string& msg) {
#ifdef _WIN32
  int n = MultiByteToWideChar(CP_UTF8, 0, msg.c_str(), -1, nullptr, 0);
  std::wstring w(n, L'\0'); MultiByteToWideChar(CP_UTF8, 0, msg.c_str(), -1, &w[0], n);
  MessageBoxW(nullptr, w.c_str(), L"Chip Compass", MB_OK | MB_ICONINFORMATION | MB_SETFOREGROUND);
#else
  printf("%s\n", msg.c_str()); fflush(stdout);
#endif
}
void openWindow() {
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

// ---------------- Symbol in der Taskleiste ----------------
// Das Fenster gehört Edge oder Chrome. Der Browser macht sein Symbol aus dem 16-px-Bild der Seite, vergrößert wirkt es unscharf.
// Deshalb setzt das Programm das Symbol aus der Exe in passender Größe. Der Browser setzt seins bei jedem Titelwechsel neu
// (auch beim Fensterwechsel, siehe web/js/app/titel.js), darum hier auf jede Titeländerung antworten und kurz danach noch zweimal prüfen.
#ifdef _WIN32
static HWND g_iconWnd = nullptr;
static int g_iconTry = 0;
static bool isOurWindow(HWND w) {
  wchar_t c[32] = L"", t[1024] = L"", p[MAX_PATH] = L"";
  if (!GetClassNameW(w, c, 32) || wcsncmp(c, L"Chrome_WidgetWin_", 17)) return false;
  GetWindowTextW(w, t, 1024);
  std::wstring name;   // Titel ohne die Leerzeichen, mit denen die Seite ihn in die Mitte rückt
  for (const wchar_t* q = t; *q; q++) if (*q != 0x200B && *q != 0x2003) name += *q;
  if (name != L"Chip Compass") return false;
  DWORD pid = 0, n = MAX_PATH;
  GetWindowThreadProcessId(w, &pid);
  HANDLE h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
  if (!h) return false;
  const bool ok = QueryFullProcessImageNameW(h, 0, p, &n) != 0;
  CloseHandle(h);
  const wchar_t* f = wcsrchr(p, L'\\');
  return ok && f && (!_wcsicmp(f, L"\\msedge.exe") || !_wcsicmp(f, L"\\chrome.exe"));
}
static void setIcons(HWND w) {
  static int lastDpi = 0;
  static HICON icon[2] = {nullptr, nullptr};   // ICON_SMALL, ICON_BIG
  int dpi = 96;
  if (auto f = reinterpret_cast<UINT(WINAPI*)(HWND)>(reinterpret_cast<void*>(GetProcAddress(GetModuleHandleA("user32.dll"), "GetDpiForWindow")))) dpi = int(f(w));
  if (dpi <= 0) dpi = 96;
  if (dpi != lastDpi) {   // alte Symbole nicht freigeben: Das Fenster zeigt sie vielleicht noch
    for (int k = 0; k < 2; k++) {
      const int px = MulDiv(k == ICON_BIG ? 32 : 16, dpi, 96);
      icon[k] = HICON(LoadImageW(GetModuleHandleW(nullptr), MAKEINTRESOURCEW(1), IMAGE_ICON, px, px, 0));
    }
    lastDpi = dpi;
  }
  for (int k : {ICON_BIG, ICON_SMALL}) {
    DWORD_PTR now = 0;
    if (!icon[k] || !SendMessageTimeoutW(w, WM_GETICON, WPARAM(k), 0, SMTO_ABORTIFHUNG, 200, &now)) continue;
    if (HICON(now) != icon[k]) SendMessageTimeoutW(w, WM_SETICON, WPARAM(k), LPARAM(icon[k]), SMTO_ABORTIFHUNG, 200, &now);
  }
}
static void CALLBACK iconTimer(HWND, UINT, UINT_PTR id, DWORD) {
  KillTimer(nullptr, id);
  if (!isOurWindow(g_iconWnd)) return;
  setIcons(g_iconWnd);
  if (++g_iconTry < 3) SetTimer(nullptr, 0, g_iconTry == 1 ? 60 : 300, iconTimer);
}
static void CALLBACK onNameChange(HWINEVENTHOOK, DWORD, HWND w, LONG obj, LONG child, DWORD, DWORD) {
  if (obj != OBJID_WINDOW || child != CHILDID_SELF || !w || !isOurWindow(w)) return;
  g_iconWnd = w; g_iconTry = 0;
  SetTimer(nullptr, 0, 10, iconTimer);
}
void taskbarIcon() {
  if (getenv("POKER_NO_BROWSER")) return;
  if (!SetWinEventHook(EVENT_OBJECT_NAMECHANGE, EVENT_OBJECT_NAMECHANGE, nullptr, onNameChange, 0, 0, WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS)) return;
  // schon offenes Fenster (Neustart durch den Wächter)
  EnumWindows([](HWND w, LPARAM) -> BOOL { if (isOurWindow(w)) setIcons(w); return TRUE; }, 0);
  MSG m;
  while (GetMessageW(&m, nullptr, 0, 0) > 0) DispatchMessageW(&m);
}
#else
void taskbarIcon() {}
#endif

// ---------------- Laufende ältere Version ----------------
#ifdef _WIN32
// alte Versionen kennen /api/quit noch nicht: Prozess am Port suchen und beenden, wenn es unser Programm ist (alter Name poker-trainer.exe oder chip-compass.exe)
bool killOldInstance() {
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
#else
bool killOldInstance() { return false; }
#endif

// ---------------- Abstürze ----------------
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
void installCrashHandlers() {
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
}

// ---------------- Wächter ----------------
int supervise(int argc, char** argv) {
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
