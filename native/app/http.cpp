#include "http.hpp"
#include <cstdio>
#include <sstream>

static std::string lower(std::string s) { for (auto& c : s) c = char(tolower(c)); return s; }

void netInit() {
#ifdef _WIN32
  WSADATA wsa;
  WSAStartup(MAKEWORD(2, 2), &wsa);
#endif
}
void closeSock(sock_t s) {
#ifdef _WIN32
  closesocket(s);
#else
  close(s);
#endif
}

// ---------------- Anfrage ----------------
bool readReq(sock_t s, Req& r) {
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
    if (q != std::string::npos) r.rawQuery = target.substr(q + 1);
  }
  while (std::getline(hs, line)) {
    if (!line.empty() && line.back() == '\r') line.pop_back();
    auto c = line.find(':');
    if (c == std::string::npos) continue;
    std::string v = line.substr(c + 1);
    while (!v.empty() && v[0] == ' ') v.erase(0, 1);
    r.headers[lower(line.substr(0, c))] = v;
  }
  const size_t len = r.headers.count("content-length") ? size_t(std::stoul(r.headers["content-length"])) : 0;
  if (len > 20u * 1024 * 1024) return false;
  r.body = buf.substr(hdrEnd + 4);
  while (r.body.size() < len) {
    int n = recv(s, tmp, sizeof tmp, 0);
    if (n <= 0) return false;
    r.body.append(tmp, size_t(n));
  }
  return true;
}

std::string Req::query(const std::string& k) const {
  const std::string& q = rawQuery;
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

bool Req::fromLocalHost() const {
  auto it = headers.find("host");
  if (it == headers.end()) return false;
  const std::string h = it->second.substr(0, it->second.find(':'));
  return h == "127.0.0.1" || h == "localhost";
}
bool Req::fromOurPage() const {
  auto o = headers.find("origin");
  if (o != headers.end()) {
    std::string p = std::to_string(PORT);
    if (o->second != "http://127.0.0.1:" + p && o->second != "http://localhost:" + p) return false;
  }
  auto f = headers.find("sec-fetch-site");
  if (f != headers.end() && f->second != "same-origin" && f->second != "none") return false;
  auto c = headers.find("content-type");
  if (c == headers.end() || c->second.find("application/json") == std::string::npos) return false;
  return true;
}

// ---------------- Antwort ----------------
static bool sendAll(sock_t s, const char* data, size_t len) {
  for (size_t off = 0; off < len;) {
    const int n = int(::send(s, data + off, int(len - off), 0));
    if (n <= 0) return false;
    off += size_t(n);
  }
  return true;
}
static std::string header(int code, const char* type, size_t len, const std::string& extra = "") {
  const char* txt = code == 200 ? "OK" : code == 400 ? "Bad Request" : code == 403 ? "Forbidden" : code == 404 ? "Not Found" : "Error";
  return "HTTP/1.1 " + std::to_string(code) + " " + txt + "\r\nContent-Type: " + type + "\r\n" + extra + "Content-Length: " + std::to_string(len) +
         "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n";
}
void sendReply(sock_t s, const Reply& r) {
  const std::string all = header(r.code, r.type, r.body.size()) + r.body;
  sendAll(s, all.data(), all.size());
}
bool sendFile(sock_t s, const std::string& path, const std::string& name) {
  FILE* f = fopen(path.c_str(), "rb");
  if (!f) return false;
  fseek(f, 0, SEEK_END);
  const long size = ftell(f);
  fseek(f, 0, SEEK_SET);
  const std::string h = header(200, "application/octet-stream", size_t(size), "Content-Disposition: attachment; filename=\"" + name + "\"\r\n");
  bool ok = sendAll(s, h.data(), h.size());
  char buf[65536];
  size_t k;
  while (ok && (k = fread(buf, 1, sizeof buf, f)) > 0) ok = sendAll(s, buf, k);
  fclose(f);
  return true;
}

// ---------------- Verbindungen ----------------
std::string httpLocal(const char* method, const char* path) {
  sock_t c = socket(AF_INET, SOCK_STREAM, 0);
  if (c == INVALID_SOCKET) return "";
#ifdef _WIN32
  DWORD to = 3000;
#else
  timeval to{3, 0};
#endif
  setsockopt(c, SOL_SOCKET, SO_RCVTIMEO, reinterpret_cast<const char*>(&to), sizeof to);
  sockaddr_in a{}; a.sin_family = AF_INET; a.sin_port = htons(PORT); a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  if (connect(c, reinterpret_cast<sockaddr*>(&a), sizeof a) != 0) { closeSock(c); return ""; }
  std::string req = std::string(method) + " " + path + " HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}";
  sendAll(c, req.data(), req.size());
  std::string out; char buf[4096];
  for (;;) { int n = int(recv(c, buf, sizeof buf, 0)); if (n <= 0) break; out.append(buf, n); }
  closeSock(c);
  auto p = out.find("\r\n\r\n");
  return p == std::string::npos ? "" : out.substr(p + 4);
}
sock_t tryListen() {
  sock_t ls = socket(AF_INET, SOCK_STREAM, 0);
#ifndef _WIN32
  int one = 1; setsockopt(ls, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&one), sizeof one);
#endif
  sockaddr_in a{}; a.sin_family = AF_INET; a.sin_port = htons(PORT); a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  if (bind(ls, reinterpret_cast<sockaddr*>(&a), sizeof a) != 0 || listen(ls, 64) != 0) { closeSock(ls); return INVALID_SOCKET; }
  return ls;
}
sock_t acceptNext(sock_t ls) {
#ifdef _WIN32
  return accept(ls, nullptr, nullptr);
#else
  // Android erlaubt nur accept4 (accept führt dort zum Abbruch durch seccomp); musl ruft bei Flags 0 doch accept auf
  return accept4(ls, nullptr, nullptr, SOCK_CLOEXEC);
#endif
}
