// Kleiner HTTP-Server auf 127.0.0.1: Anfragen lesen, Antworten senden, Herkunft prüfen
#pragma once
#include <map>
#include <string>
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <ws2tcpip.h>
typedef SOCKET sock_t;
#else
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>
typedef int sock_t;
#define INVALID_SOCKET (-1)
#endif

static const int PORT = 8377;

struct Req {
  std::string method, path, body;
  std::map<std::string, std::string> headers;   // Namen klein geschrieben
  std::string query(const std::string& name) const;
  bool fromLocalHost() const;                   // Host ist dieser Rechner (Schutz vor DNS-Tricks fremder Seiten)
  bool fromOurPage() const;                     // JSON-Anfrage unserer eigenen Oberfläche, nicht von einer fremden Seite
  std::string rawQuery;
};
struct Reply {
  int code = 200;
  std::string body = "{}";
  const char* type = "application/json; charset=utf-8";
};

void netInit();
bool readReq(sock_t s, Req& r);
void sendReply(sock_t s, const Reply& r);
bool sendFile(sock_t s, const std::string& path, const std::string& name);   // als Download; false = Datei lässt sich nicht öffnen
void closeSock(sock_t s);

sock_t tryListen();                             // INVALID_SOCKET, wenn der Port belegt ist
sock_t acceptNext(sock_t ls);
std::string httpLocal(const char* method, const char* path);   // Anfrage an ein schon laufendes Chip Compass; leer bei Fehler
