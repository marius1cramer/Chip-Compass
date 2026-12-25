// Anfragen der Oberfläche beantworten (/ und /api/…)
#pragma once
#include "http.hpp"

void handle(sock_t s);   // eine Verbindung: Anfrage lesen, beantworten, schließen
// Das Programm läuft unsichtbar: nach längerer Zeit ohne Oberfläche (keine Anfragen, keine laufende Rechnung) beendet es sich selbst
void idleWatch();
