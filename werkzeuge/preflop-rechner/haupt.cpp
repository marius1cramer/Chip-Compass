// Preflop-Rechner, Programm für den PC. Rechnet, zeigt den Stand, speichert alle 10 Minuten und macht beim nächsten Start weiter.
// preflop-rechner [--spieler 9] [--stack 100] [--maxflop 5] [--rake 0.05 --cap 3] [--ziel 3000] [--kerne n] [--ordner .] | --pruefen
//   --ziel: Millionen ausgeteilte Hände    Ergebnis: preflop-<spieler>max-<stack>bb.csv (Format: web/js/app/statistik/loesungen.js)
//   und preflop-<spieler>max-<stack>bb-mehr.csv: All-in-Zweige und Spots mit drei Beteiligten (Open + Call, Open + 3-Bet, Squeeze)
#include <csignal>
#include <cstring>
#include "rechner.hpp"
#ifdef _WIN32
#include <windows.h>
#include <conio.h>
#endif
using namespace pre;

static const char* VERSION = "3";
static volatile std::sig_atomic_t halt = 0;
static bool taste() {
#ifdef _WIN32
  while (_kbhit()) { int c = _getch(); if (c == 's' || c == 'S') halt = 1; }
#endif
  return halt;
}
static std::string komma(double x, int n) { char z[40]; snprintf(z, 40, "%.*f", n, x); for (char* p = z; *p; p++) if (*p == '.') *p = ','; return z; }
static bool ersetzen(const std::string& von, const std::string& nach) { std::remove(nach.c_str()); return std::rename(von.c_str(), nach.c_str()) == 0; }

static std::vector<std::string> plaetze(int n) {   // wie TABLES in web/js/engine/ranges.js
  if (n == 7) return {"UTG", "LJ", "HJ", "CO", "BTN", "SB", "BB"};
  if (n == 8) return {"UTG", "UTG+1", "LJ", "HJ", "CO", "BTN", "SB", "BB"};
  if (n == 9) return {"UTG", "UTG+1", "UTG+2", "LJ", "HJ", "CO", "BTN", "SB", "BB"};
  std::vector<std::string> a = {"UTG", "HJ", "CO", "BTN", "SB", "BB"};
  return {a.end() - n, a.end()};
}

struct Spot { int knoten, ich, geg; const char* folge; };   // folge nullptr: gehört nur in die zweite Datei
static std::vector<Spot> spots(const Baum& b);

struct Kopf { char art[8]; int32_t n, runde, maxFlop; float stack, rake, cap, open; uint32_t nf, nt, nr; uint64_t groesse, mix, haende; };
static Kopf kopf(const Rechner& R) {
  Kopf k; memset(&k, 0, sizeof k); memcpy(k.art, "PREF0003", 8);
  const Regeln& r = R.b.r;
  k.n = r.n; k.maxFlop = r.maxFlop; k.open = r.open; k.runde = R.abschnitt; k.stack = r.stack; k.rake = r.rake; k.cap = r.cap; k.nf = Gruppen::NF; k.nt = Gruppen::NT; k.nr = Gruppen::NR;
  k.groesse = R.reg.size(); k.mix = R.mix.size(); k.haende = R.haende;
  return k;
}
template <class T> static bool stueck(FILE* f, std::vector<T>& v, bool schreiben) {
  const size_t S = 1 << 22;
  for (size_t i = 0; i < v.size(); i += S) { size_t n = std::min(S, v.size() - i); if ((schreiben ? fwrite(&v[i], sizeof(T), n, f) : fread(&v[i], sizeof(T), n, f)) != n) return false; }
  return true;
}
static bool stand(Rechner& R, const std::string& name, bool schreiben) {
  std::string z = schreiben ? name + ".neu" : name;
  FILE* f = fopen(z.c_str(), schreiben ? "wb" : "rb");
  if (!f) return false;
  Kopf k = kopf(R), x; bool ok;
  if (schreiben) ok = fwrite(&k, sizeof k, 1, f) == 1;
  else { ok = fread(&x, sizeof x, 1, f) == 1; if (ok) { k.runde = x.runde; k.haende = x.haende; ok = !memcmp(&k, &x, sizeof k); } }
  ok = ok && stueck(f, R.reg, schreiben) && stueck(f, R.mix, schreiben) && stueck(f, R.ev, schreiben);
  if (fclose(f)) ok = false;
  if (schreiben) return ok && ersetzen(z, name);
  if (ok) { R.abschnitt = x.runde; R.haende = x.haende; }
  return ok;
}

// Woher man an einen Knoten kommt: Elternknoten und Aktion
using Herkunft = std::vector<std::pair<int, int>>;
static Herkunft herkunft(const Baum& b) {
  Herkunft von(b.k.size(), {-1, 0});
  for (int i : b.pre) for (int a = 0; a < b.k[i].na; a++) von[b.k[i].kind[a]] = {i, a};
  return von;
}

// Knoten der Spot-Arten. Zu zweit (alle anderen haben gefoldet) stehen vorn, dahinter die mit drei Beteiligten.
static std::vector<Spot> spots(const Baum& b) {
  std::vector<Spot> o;
  auto kind = [&](int i, char a) { if (i < 0) return -1; const Knoten& k = b.k[i]; for (int j = 0; j < k.na; j++) if (k.aktion[j] == a) return k.kind[j]; return -1; };
  auto bis = [&](int i, int p) { while (i >= 0 && b.k[i].spieler >= 0 && b.k[i].street == 0 && b.k[i].spieler != p) i = kind(i, 'F'); return i >= 0 && b.k[i].spieler == p && b.k[i].street == 0 ? i : -1; };
  // Folgeknoten nach Raise und nach All-in; die Hauptlinie ist der Raise, wo es ihn gibt
  struct H { int i; bool haupt; };
  auto hoch = [&](int i) { std::vector<H> v; int x = kind(i, 'R'), y = kind(i, 'A'); if (x >= 0) v.push_back({x, true}); if (y >= 0) v.push_back({y, x < 0}); return v; };
  int i = b.pre[0], n = b.r.n;
  for (int p = 0; p < n - 1; p++, i = kind(i, 'F')) {
    o.push_back({i, p, -1, "open"});
    for (H x : hoch(i)) for (int q = p + 1; q < n; q++) {
      int a = bis(x.i, q); if (a < 0) continue;
      o.push_back({a, q, p, x.haupt ? "gegen-open" : nullptr});
      for (H y : hoch(a)) {
        int d = bis(y.i, p); if (d < 0) continue;
        o.push_back({d, p, q, x.haupt && y.haupt ? "gegen-3bet" : nullptr});
        for (H z : hoch(d)) { int e = bis(z.i, q); if (e >= 0) o.push_back({e, q, p, x.haupt && y.haupt && z.haupt ? "gegen-4bet" : nullptr}); }
      }
    }
  }
  i = b.pre[0];
  for (int p = 0; p < n - 2; p++, i = kind(i, 'F')) for (H x : hoch(i)) for (int q = p + 1; q < n - 1; q++) {
    int a = bis(x.i, q); if (a < 0) continue;
    int c = kind(a, 'C');
    for (int s = q + 1; s < n; s++) {
      int t = bis(c, s);
      if (t >= 0) {                                              // Open, Call, jetzt s
        o.push_back({t, s, p, nullptr});
        for (H y : hoch(t)) {                                    // Squeeze: erst der Eröffner, dann nach dessen Fold der Mitgeher
          int u = bis(y.i, p); if (u < 0) continue;
          o.push_back({u, p, s, nullptr});
          int v = bis(kind(u, 'F'), q); if (v >= 0) o.push_back({v, q, s, nullptr});
        }
      }
      for (H y : hoch(a)) { int u = bis(y.i, s); if (u >= 0) o.push_back({u, s, q, nullptr}); }   // Open, 3-Bet, jetzt s kalt
    }
  }
  return o;
}
static size_t zuZweit(const std::vector<Spot>& v) {   // Anzahl der Spots zu zweit: bis zum letzten Eintrag mit Namen
  size_t n = 0; for (size_t i = 0; i < v.size(); i++) if (v[i].folge) n = i + 1; return n;
}

// Alle Spots außer dem Eröffnen werden gezielt nachgerechnet, 7 von 10 Mal einer zu zweit
static void ziele(Rechner& R) {
  Herkunft von = herkunft(R.b); auto alle = spots(R.b); size_t zwei = zuZweit(alle);
  for (size_t j = 0; j < alle.size(); j++) {
    const Spot& s = alle[j];
    if (j == zwei) R.ziele1 = int(R.ziele.size());
    if (s.geg < 0) continue;
    Rechner::Ziel z; z.knoten = s.knoten; z.wer = {s.ich};
    for (int i = s.knoten; von[i].first >= 0; i = von[i].first) z.weg.push_back(von[i]);
    R.ziele.push_back(z);
  }
  if (zwei == alle.size()) R.ziele1 = int(R.ziele.size());
  R.anteil1 = R.ziele1 == int(R.ziele.size()) ? 1.f : 0.7f;
}

static const char* wort(char c) { return c == 'F' ? "fold" : c == 'C' ? "call" : c == 'A' ? "allin" : c == 'X' ? "check" : "raise"; }

// Zweite Datei: alle Spots mit dem Weg dorthin, z. B. „LJ raise 2, CO call 2“
static bool mehrCsv(const Rechner& R, const std::string& name, double summe) {
  const Baum& b = R.b; auto P = plaetze(b.r.n); Herkunft von = herkunft(b);
  FILE* f = fopen((name + ".neu").c_str(), "wb");
  if (!f) return false;
  fputs("weg;position;hand;ankunft;aktion;auf;frequenz;ev;unsicherheit\n", f);
  for (const Spot& s : spots(b)) {
    if (s.folge) continue;
    const Knoten& k = b.k[s.knoten]; std::string weg;
    for (int i = s.knoten; von[i].first >= 0; i = von[i].first) {
      const Knoten& v = b.k[von[i].first]; char c = char(v.aktion[von[i].second]);
      if (c == 'F' && v.zu <= 1.01f) continue;
      weg = P[v.spieler] + " " + wort(c) + (c == 'F' ? "" : " " + komma(c == 'C' ? v.zu : b.k[i].zu, 1)) + (weg.empty() ? "" : ", ") + weg;
    }
    for (int h = 0; h < 169; h++) {
      double q[4], reich = 0; R.strategie(s.knoten, h, q);
      size_t ab = R.pab[s.knoten] + size_t(h) * k.na;
      for (int a = 0; a < k.na; a++) reich += R.mix[ab + a];
      reich /= summe;
      if (q[0] < 0 || reich < 0.01) continue;
      for (int a = 0; a < k.na; a++) {
        const Rechner::Ev& e = R.ev[ab + a]; char c = char(k.aktion[a]);
        float auf = c == 'F' ? 0 : c == 'C' ? k.zu : c == 'A' ? b.r.stack : 0;
        if (c == 'R') { int x = k.kind[a]; auf = b.k[x].spieler >= 0 ? b.k[x].zu : 0; }
        fprintf(f, "%s;%s;%s;%s;%s;%s;%s;%s;%s\n", weg.c_str(), P[s.ich].c_str(), handName(h).c_str(), komma(reich, 3).c_str(), wort(c), komma(auf, 1).c_str(), komma(q[a], 4).c_str(),
                e.w > 0 ? komma(e.s / e.w, 3).c_str() : "", komma(R.fehler(ab + a), 3).c_str());
      }
    }
  }
  bool ok = !ferror(f);
  if (fclose(f)) ok = false;
  return ok && ersetzen(name + ".neu", name);
}

static bool csv(const Rechner& R, const std::string& name) {
  const Baum& b = R.b; const Regeln& r = b.r;
  FILE* f = fopen((name + ".neu").c_str(), "wb");
  if (!f) return false;
  std::string rk = r.rake > 0 ? komma(100 * r.rake, 1) + " % bis " + komma(r.cap, 1) + " bb" : "ohne", st = komma(r.stack, 0);
  auto P = plaetze(r.n);
  fprintf(f, "# Chip Compass Preflop-Rechner %s, %s Mio. Hände. Vereinfachte Rechnung: feste Einsatzgrößen, kein Limp, höchstens %d Spieler am Flop, Hände ab dem Flop in Gruppen.\n", VERSION, komma(R.haende / 1e6, 0).c_str(), r.maxFlop);
  fprintf(f, "# EV in bb gegenüber Fold.\n");
  fprintf(f, "format;spieler;position;gegner;stack;aktionsfolge;ante;rake;groessen;bewertung;hand;aktion;frequenz;ev;quelle;version;unsicherheit\n");
  double summe = 0;   // Gewicht aller Durchgänge: am ersten Knoten kommt jede Hand immer an
  for (int a = 0; a < b.k[b.pre[0]].na; a++) summe += R.mix[a];
  std::string gr = r.kurz() ? "Open 2 (SB 2,5), 3-Bet 3-fach (Blinds 3,5-fach), All-in" : "Open 2,5 (SB 3), 3-Bet 7,5 (Blinds 10), 4-Bet 18 bzw. 23";
  for (const Spot& s : spots(b)) {
    if (!s.folge) continue;
    const Knoten& k = b.k[s.knoten];
    for (int h = 0; h < 169; h++) {
      double q[4], reich = 0; R.strategie(s.knoten, h, q);
      for (int a = 0; a < k.na; a++) reich += R.mix[R.pab[s.knoten] + size_t(h) * k.na + a];
      reich /= summe;
      if (q[0] < 0 || reich < 0.01) continue;   // mit dieser Hand kommt man hier praktisch nie hin
      double su = 0;
      for (int a = 0; a < k.na; a++) { if (q[a] < 0.005) q[a] = 0; su += q[a]; }
      for (int a = 0; a < k.na; a++) {
        const Rechner::Ev& e = R.ev[R.pab[s.knoten] + size_t(h) * k.na + a];
        char c = k.aktion[a];
        fprintf(f, "cash;%d;%s;%s;%s;%s;0;%s;%s;chip;%s;%s;%s;%s;Chip Compass Preflop-Rechner;%s;%s\n", r.n, P[s.ich].c_str(), s.geg < 0 ? "" : P[s.geg].c_str(), st.c_str(), s.folge, rk.c_str(), gr.c_str(),
                handName(h).c_str(), c == 'F' ? "fold" : c == 'C' ? "call" : c == 'A' ? "allin" : "raise", komma(q[a] / su, 4).c_str(), e.w > 0 ? komma(e.s / e.w, 3).c_str() : "", VERSION, komma(R.fehler(R.pab[s.knoten] + size_t(h) * k.na + a), 3).c_str());
      }
    }
  }
  bool ok = !ferror(f);
  if (fclose(f)) ok = false;
  return ok && ersetzen(name + ".neu", name) && mehrCsv(R, name.substr(0, name.size() - 4) + "-mehr.csv", summe);
}

static int pruefen(int kerne) {
  // Heads-Up, 10 bb, nur All-in oder Fold: genaue Lösung der App (web/js/app/statistik/pushfold.js) Push 58,2 %, Call 37,3 %
  Regeln r; r.n = 2; r.stack = 10; r.nurAllin = true;
  Baum b; b.r = r; b.bauen();
  Rechner R(b, nullptr, kerne);
  for (int i = 0; i < 40; i++) R.rechnen(1000000);
  double soll[2] = {58.2, 37.3}; bool gut = true;
  for (int j = 0; j < 2; j++) {
    double q[4], s = 0;
    for (int h = 0; h < 169; h++) { R.strategie(b.pre[j], h, q); s += kombos(h) * q[1] / 13.26; }
    bool ok = std::fabs(s - soll[j]) < 1; gut = gut && ok;
    printf("%s: %s %%, erwartet %s %%  %s\n", j ? "Call BB" : "Push SB", komma(s, 1).c_str(), komma(soll[j], 1).c_str(), ok ? "ok" : "FALSCH");
  }
  return gut ? 0 : 1;
}

// Alle Entscheidungen Small Blind gegen Big Blind mit Limp: je Knoten Weg, Aktionen, Häufigkeiten und EV
static void blindsAus(const Rechner& R, const std::string& name) {
  const Baum& b = R.b; FILE* f = fopen(name.c_str(), "wb");
  std::vector<std::string> weg(b.k.size());
  double summe = 0; for (int a = 0; a < b.k[b.pre[0]].na; a++) summe += R.mix[a];
  for (int i : b.pre) {
    const Knoten& k = b.k[i];
    for (int a = 0; a < k.na; a++) weg[k.kind[a]] = weg[i] + char(k.aktion[a]);
    for (int h = 0; h < 169; h++) {
      double q[4], reich = 0; R.strategie(i, h, q);
      for (int a = 0; a < k.na; a++) reich += R.mix[R.pab[i] + size_t(h) * k.na + a];
      fprintf(f, "%s;%d;%g;%s;%.4f", weg[i].empty() ? "-" : weg[i].c_str(), k.spieler, k.zu, handName(h).c_str(), reich / summe);
      for (int a = 0; a < k.na; a++) { const auto& e = R.ev[R.pab[i] + size_t(h) * k.na + a]; fprintf(f, ";%c;%.4f;%.3f", k.aktion[a], q[a], e.w > 0 ? e.s / e.w : 0); }
      fputs("\n", f);
    }
  }
  fclose(f);
}

int main(int argc, char** argv) {
#ifdef _WIN32
  SetConsoleOutputCP(65001);
  SetPriorityClass(GetCurrentProcess(), BELOW_NORMAL_PRIORITY_CLASS);
  SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED);   // PC schläft währenddessen nicht ein
#endif
  std::signal(SIGINT, [](int) { halt = 1; });
  std::signal(SIGTERM, [](int) { halt = 1; });
  setvbuf(stdout, nullptr, _IONBF, 0);
  Regeln r; r.n = 9; bool offen = false; int gezielt = 6; bool sparen = true; int kerne = std::max(1u, std::thread::hardware_concurrency()); double ziel = 3000; std::string ort = "."; uint64_t saat = 1;
  for (int i = 1; i < argc; i++) {
    std::string a = argv[i];
    if (a == "--pruefen") return pruefen(kerne);
    if (a == "--genau") { sparen = false; continue; }   // ohne Auslassen klar schlechter Züge, zum Vergleich
    if (a == "--blinds") { r.n = 2; r.blinds = r.sbLimp = true; continue; }
    if (i + 1 >= argc) { printf("Wert fehlt nach %s\n", a.c_str()); return 2; }
    std::string w = argv[++i];
    if (a == "--spieler") r.n = atoi(w.c_str()); else if (a == "--stack") r.stack = float(atof(w.c_str()));
    else if (a == "--rake") r.rake = float(atof(w.c_str())); else if (a == "--cap") r.cap = float(atof(w.c_str()));
    else if (a == "--ziel") ziel = atof(w.c_str()); else if (a == "--kerne") kerne = std::max(1, atoi(w.c_str()));
    else if (a == "--open") { r.open = float(atof(w.c_str())); offen = true; }
    else if (a == "--maxflop") r.maxFlop = atoi(w.c_str());
    else if (a == "--gezielt") gezielt = std::max(0, atoi(w.c_str()));
    else if (a == "--ordner") ort = w; else if (a == "--saat") saat = strtoull(w.c_str(), nullptr, 10);
    else { printf("Unbekannt: %s\n", a.c_str()); return 2; }
  }
  if (!offen) r.open = r.kurz() && !r.blinds ? 2.f : 2.5f;
  if (r.n < 2 || r.n > MAXSP || r.stack < 15 || r.stack > 250 || r.rake < 0 || r.rake > 0.2f || r.maxFlop < 2 || r.maxFlop > 5) { puts("Erlaubt sind 2 bis 9 Spieler, 15 bis 250 bb und 2 bis 5 Spieler am Flop."); return 2; }
  std::string name = ort + "/preflop-" + std::to_string(r.n) + "max-" + komma(r.stack, 0) + "bb" + (r.rake > 0 ? "-rake" : ""), gd = ort + "/handgruppen.bin";
  printf("Chip Compass Preflop-Rechner: Cash, %d Spieler, %s bb, %s\n", r.n, komma(r.stack, 0).c_str(), r.rake > 0 ? "mit Rake" : "ohne Rake");
  {   // schon fertig: gleich weiter, ohne alles zu laden (wichtig für die Rechnung über viele Stacks)
    Kopf k; memset(&k, 0, sizeof k); FILE* f = fopen((name + ".stand").c_str(), "rb");
    bool da = f && fread(&k, sizeof k, 1, f) == 1; if (f) fclose(f);
    if (da && !memcmp(k.art, "PREF0003", 8) && k.n == r.n && k.stack == r.stack && k.maxFlop == r.maxFlop && k.haende >= ziel * 1e6) { printf("Schon fertig: %s Mio. Hände\n", komma(k.haende / 1e6, 0).c_str()); return 0; }
  }
  Gruppen g;
  if (!g.datei(gd.c_str(), false)) {
    puts("Handgruppen werden einmalig berechnet (etwa eine Minute) …");
    g = Gruppen(); g.bauen(kerne);
    if (!g.datei((gd + ".neu").c_str(), true) || !ersetzen(gd + ".neu", gd)) { puts("Die Handgruppen lassen sich nicht speichern. Ist noch 1 GB Platz frei?"); return 1; }
  }
  Baum b; b.r = r; b.bauen();
  printf("Spielbaum: %zu Preflop-Entscheidungen, %zu verschiedene Wege zum Flop, %s GB Arbeitsspeicher\n", b.pre.size(), b.flops, komma((b.groesse * 4 + b.k.size() * sizeof(Knoten) + b.e.size() * sizeof(Ende)) / 1e9, 1).c_str());
  Rechner* R;
  std::vector<int> merken;
  if (!r.blinds) for (const Spot& s : spots(b)) merken.push_back(s.knoten);
  try { R = new Rechner(b, &g, kerne, saat, merken); } catch (const std::bad_alloc&) { puts("Zu wenig Arbeitsspeicher. Bitte andere Programme schließen."); return 1; }
  R->gezielt = gezielt; R->sparen = sparen;
  if (!r.blinds) ziele(*R);
  FILE* da = fopen((name + ".stand").c_str(), "rb");
  if (da) {
    fclose(da);
    if (stand(*R, name + ".stand", false)) printf("Weiter mit dem gespeicherten Stand: %s Mio. Hände\n", komma(R->haende / 1e6, 0).c_str());
    else { printf("Der gespeicherte Stand %s.stand passt nicht zu diesem Programm. Bitte umbenennen oder löschen, dann neu starten.\n", name.c_str()); return 1; }
  }
  auto speichern = [&] {
    if (!R->haende) return true;
    if (r.blinds) blindsAus(*R, name + ".blinds.csv");
    bool ok = csv(*R, name + ".csv") && stand(*R, name + ".stand", true);
    if (!ok) puts("\nSpeichern fehlgeschlagen. Ist noch Platz auf der Festplatte?");
    return ok;
  };
#ifdef _WIN32
  puts("Taste S: speichern und beenden. Beim nächsten Start geht es dort weiter.");
#else
  puts("Strg+C: speichern und beenden.");
#endif
  using uhr = std::chrono::steady_clock;
  auto t0 = uhr::now(), gesp = t0; double h0 = double(R->haende); bool ok = true;
  while (R->haende < ziel * 1e6 && !taste()) {
    bool jung = R->haende < 100000000;
    R->rechnen(4000000);
    if (jung && R->haende >= 100000000) R->neuerDurchschnitt();   // die ersten 100 Mio. sind Anlauf, danach zählt der Durchschnitt neu
    double s = std::chrono::duration<double>(uhr::now() - t0).count(), je = (R->haende - h0) / s, rest = std::max(0.0, (ziel * 1e6 - R->haende) / je / 60);
    printf("\r%s von %s Mio. Händen, noch etwa %s Minuten   ", komma(R->haende / 1e6, 0).c_str(), komma(ziel, 0).c_str(), komma(rest, 0).c_str());
    if (getenv("ZEIT")) printf(" [%s s]\n", komma(s, 1).c_str());
    if (uhr::now() - gesp > std::chrono::minutes(10)) { if (!(ok = speichern())) break; gesp = uhr::now(); }
  }
  puts("\nSpeichern …");
  ok = speichern() && ok;
  if (ok) printf("%s Ergebnis: %s.csv\n", R->haende >= ziel * 1e6 ? "Fertig." : "Angehalten.", name.c_str());
  return !ok ? 1 : R->haende >= ziel * 1e6 ? 0 : 3;   // 3 = angehalten, damit eine Rechnung über mehrere Stacks nicht zum nächsten springt
}
