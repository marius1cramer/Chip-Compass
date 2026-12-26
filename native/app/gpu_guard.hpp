// Grafikkarte: suchen, bei Fehlern auf den Prozessor ausweichen, nach Abstürzen abschalten.
// Ohne CC_GPU (Android) sind alle Aufrufe leer.
#pragma once
#include <exception>
#include "jobs.hpp"

#ifdef CC_GPU
void gpuFind();                                       // einmal beim Start, vom Solver-Thread
bool gpuWants(const Job& j, const pt::Solver& s);     // lohnt sich die Karte für diese Rechnung?
void gpuBegin(Job& j, pt::Solver& s);                 // Rechnung auf die Karte legen; Fehler als Ausnahme
void gpuDrop(Job& j);                                 // Karte frei machen
void gpuFailed(Job& j, const std::exception& e);      // Fehler: diese Rechnung auf dem Prozessor weiter, bei mehreren Fehlern Karte aus
bool gpuReady();                                      // Karte gefunden und an (aus jedem Thread)
void gpuInfo(json& o);                                // Name und Grund für /api/info
void gpuQuit();                                       // gewolltes Ende, kein Absturz
#else
inline void gpuFind() {}
inline void gpuDrop(Job&) {}
inline bool gpuReady() { return false; }
inline void gpuInfo(json&) {}
inline void gpuQuit() {}
#endif
