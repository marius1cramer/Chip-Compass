<p align="center"><img src="web/logo/logo.svg" width="120" alt="Chip Compass Logo"></p>

# Chip Compass

Trainer für No-Limit Hold'em Cash Game, möglichst nah an GTO und an GTO Wizard angelehnt (früher „Poker-Trainer“).
Läuft als Windows-Programm (Oberfläche im Browser) und als Android-App. Alles läuft lokal, ohne Server im Internet.

## Download

Fertige Programme im Ordner [`downloads/`](downloads/): [Windows (chip-compass-pc.zip)](downloads/chip-compass-pc.zip) und [Android (chip-compass.apk)](downloads/chip-compass.apk).

## Funktionen

- **Spielen:** Hände am 6- bis 9-Spieler-Tisch, jede Entscheidung wird gegen die Lösung bewertet (EV-Verlust in bb).
- **Drill:** gezielte Preflop- und Postflop-Spots, auch „Preflop realistisch“ (Hände so oft wie am echten Tisch) und
  „GTO + Population-Exploits“ (Gegner spielen wie die typische Spielerpopulation, bewertet wird die beste Antwort darauf).
- **Charts:** Preflop-Ranges für Open-Raise, gegen Open, gegen 3-Bet und Open + 3-Bet vor dir;
  3 bis 200 bb (Push-or-Fold unter 15 bb, Mischzone 15–25 bb, tiefe Stacks 125–200 bb).
- **Review und Statistik:** Fehler nach Spot-Art, HUD-Werte (VPIP, PFR, 3-Bet, C-Bet …) aus den eigenen Händen, bb verloren pro 100 Entscheidungen.

## Population-Exploits im Drill

Recherchierte Abweichungen der Spielerpopulation (Online-Cash, Micro/Small Stakes), so im Modell umgesetzt:

| Street | Was die Population macht | Folge für dich |
|---|---|---|
| Preflop | 3-Bets value-lastig, Bluff-3-Bets halb so oft | gegen 3-Bets öfter folden |
| Preflop | Blinds verteidigen zu wenig gegen Steals (SB 20 %, BB 12 % mehr Folds) | aus CO, BTN und SB etwas mehr stehlen |
| Preflop | selten 4-Bets außer QQ+/AK, stattdessen Call | 3-Bets lohnen öfter, du wirst seltener aus dem Pot ge-4-bettet |
| Flop/Turn | Check-Raises meist Value (Bluff-Raises 40 %) | gegen Check-Raises öfter aufgeben |
| Turn | gegen Bets zu viele Folds, Overbets selten Bluffs | öfter zweite Barrel, gegen Overbets folden |
| River | große Bets (ab 60 % Pot) und Raises kaum Bluffs (40 % bzw. 30 %) | Bluff-Catcher gegen große Bets und Raises folden |

Preflop rechnet das Chart-Modell die beste Antwort, postflop der Solver (Best Response gegen die angepasste Gegnerstrategie).

## Wie es funktioniert

- **Postflop-Solver (C++):** Discounted CFR auf dem vollen Spielbaum (alle Turn- und River-Karten, Bets und Raises auf jeder Street), für zwei und drei Spieler, mit OpenMP auf allen Kernen.
- **Preflop-Charts:** Referenz-Charts mit GTO-Struktur (Value und Bluffs), Calls über Equity × Realisierung, alle All-in-Knoten exakt über Fold Equity und Pot Odds mit Card Removal; die Realisierung ist mit dem Postflop-Solver kalibriert (Single-Raised-, 3-Bet- und 4-Bet-Pots; 4-Bet-Pots über 80 repräsentative Flops), 4-Bet-Bluffs stehen im Gleichgewicht mit der Verteidigung.
- **Programm:** kleiner HTTP-Server auf 127.0.0.1:8377 mit SQLite für Hände, Statistik und Einstellungen; die Oberfläche ist eine einzelne HTML-Datei.

## Ordner

| Ordner | Inhalt |
|---|---|
| `web/` | Oberfläche (`chip-compass.html`), Study- und Review-Modul, `build.py` (baut PC-Zip und APK), Preflop-Chart-Erzeugung in `web/sv/` |
| `web/logo/` | Logo und App-Icons als SVG, erzeugt mit `make_logo.py` |
| `native/core/` | Postflop-Solver (`solver.cpp` für zwei, `solver3.cpp` für drei Spieler) |
| `native/app/` | Programm: HTTP-Server, Datenbank, Solver-Jobs (`main.cpp`); Fremdbibliotheken SQLite und nlohmann/json |
| `native/android/` | Android-App (WebView, startet den Solver-Server als eigenen Prozess), `build_apk.sh` |
| `native/tools/`, `native/calib/` | Hilfsprogramme, Benchmark, Kalibrierung der Preflop-Realisierung |
| `native/tests3/` | Tests (Playwright und Server-Tests) |
| `UEBERGABE.md` | ausführliche technische Beschreibung und Änderungsverlauf aller Versionen |

## Bauen

Gebaut wurde unter Linux:

- **Windows-Programm:** MinGW (`x86_64-w64-mingw32-g++-posix`, Programmsymbol per `windres`), siehe `native/build.sh`.
- **Android-App:** Zig als Cross-Compiler (`aarch64-linux-musl`, statisch) mit LLVM-libomp, dazu aapt, dalvik-exchange, zipalign und apksigner, siehe `native/android/build_apk.sh`. Der Signaturschlüssel liegt nicht im Repository; fehlt er, legt das Skript einen neuen an.
- **Alles zusammen:** `python3 web/build.py`.

Hinweis: Die Build- und Testskripte enthalten noch die festen Pfade der ursprünglichen Entwicklungsumgebung (`/home/claude/...`, `/mnt/user-data/...`) und müssen für eine andere Umgebung angepasst werden. Details stehen in `UEBERGABE.md`.
