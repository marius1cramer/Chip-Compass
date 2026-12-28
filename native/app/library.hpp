// Spot-Bibliothek: fertig gerechnete Drill-Spots mit Tags (Street, Pot-Art, Position, Board-Textur als Bitmaske).
// Ein Spot wird über Startwert und Erzeugungs-Filter in der Oberfläche exakt nachgebaut; die Lösung liegt in solve_cache.
#pragma once
#include <string>
#include "common.hpp"

// Alle Anfragen antworten auch mit der Anzahl passender Spots (match) und aller Spots zu diesen Einstellungen (total)
json libAdd(const json& b);     // b.job: Rechnung, deren Lösung in die Bibliothek kommt
json libPick(const json& b);    // zufälliger, möglichst selten gespielter Spot zur Auswahl; mit b.id genau dieser
json libList(const json& b);    // alle passenden Spots als [id, Pot-Art, Position, Startwert], selten gespielte zuerst
json libCount(const json& b);
json libFlops(const json& b);   // Turnier-Flops: alle mit ihren Angaben zur Auswahl
json libGet(const json& b);     // einen davon holen (zählt als benutzt)
json libGrade(const json& b);   // Bewertung melden: dreimal hintereinander sehr gut (good) oder nicht lehrreich (drop) = Spot entfernen

// Spot-Pakete: fertig gelöste Spots übertragen (PC → Handy, mitgelieferte Spots der App). Ergebnis: Anzahl, -1 bei Fehler
int packExport(const std::string& path);
void packImportPending();       // beim Start: abgelegtes spot-paket.db einlesen und löschen
