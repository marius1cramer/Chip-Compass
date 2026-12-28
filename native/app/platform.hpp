// Alles, was je Betriebssystem anders ist: Fenster, Hinweise, Programmordner, Absturzprotokoll, Wächter, laufende ältere Version
#pragma once
#include <string>

std::string programDir(const char* argv0);     // Ordner der Exe, mit / oder \\ am Ende
void platformInit();                           // ganz am Anfang von main
void installCrashHandlers();                   // Abstürze protokollieren, keine Windows-Fehlerfenster
void openWindow();                             // Oberfläche im Browser öffnen (Edge oder Chrome als eigenes Fenster)
void taskbarIcon();                            // Windows: Edge gibt der Taskleiste nur ein grobes Symbol, hier das scharfe aus der Exe setzen (eigener Thread)
void notifyUser(const std::string& msg);       // ohne Konsole: Hinweis als kleines Fenster (Windows), sonst Textausgabe
bool killOldInstance();                        // Programm am Port beenden, wenn es eine ältere Version von uns ist (nur Windows)
// Wächter: Der eigentliche Server läuft als Unterprozess (--worker). Stürzt er ab, schreibt der Wächter den Fehlercode
// ins Fehlerprotokoll und startet ihn neu (ohne neues Browserfenster). Normales Ende (Code 0 oder 1) beendet auch den Wächter.
// Ergebnis: Rückgabewert für main, -1 = ohne Wächter weiterlaufen
int supervise(int argc, char** argv);
