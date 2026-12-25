// Gemeinsames für alle Teile des Programms: Programmordner, Zeit, Fehlerprotokoll, Rundung
#pragma once
#include <chrono>
#include <string>
#include "json.hpp"
#include "version.hpp"

using json = nlohmann::json;
using Clock = std::chrono::steady_clock;

extern std::string g_dir;   // Ordner für Datenbank und Protokoll (neben der Exe, auf Android der App-Datenordner), endet mit / oder \.

std::string nowStr();       // Ortszeit als "JJJJ-MM-TT hh:mm:ss"
long long nowSec();         // Sekunden seit dem Rechnerstart (für Zeitabstände)
double msSince(Clock::time_point t);
double r4(double x);        // auf vier Nachkommastellen

bool fileExists(const std::string& path);
// Fehlerprotokoll neben der Datenbank: hilft, Abstürze und abgelehnte Anfragen auf dem PC des Nutzers zu finden
void errLog(const std::string& msg);
