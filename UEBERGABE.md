# Übergabe: Chip Compass, früher Poker-Trainer (Preflop-Charts, Drill, Postflop-Solver)

> **Ab Version 50: neue Architektur.** Abschnitt 0 beschreibt das native PC-Programm (C++) und den neuen Postflop-Solver. Die Abschnitte danach beschreiben die Oberfläche und die Preflop-Charts, die weiter gelten.

Stand: 23.11.2026, Version 72 (All-in-Spieler blau, Einsatz rot; Verlaufsleisten: neuester Spot links, je 16; All-in gegen Kurzstack-All-in korrekt bewertet; Leiste „Letzte Spots“ nach Preflop/Postflop getrennt; kein Windows-Fehlerfenster, Absturzstelle im Protokoll, Neu-Rechnen statt Faustregel; ein dauerhafter Solver-Thread statt Thread je Rechnung; Wächter startet nach Absturz neu; ohne Konsolenfenster; Bibliothek bis 50.000, gemeisterte Spots werden ersetzt; Spot-Bibliothek mit Tags; hängender Dringend-Zähler behoben; Wartezeiten im Drill beim Weiterspielen behoben; Fehlerprotokoll, Speicherstau bei pausierten Vorausrechnungen behoben; Freizeit-Tisch als Spielart im Spielen-Tab, Spielertypen verdeckt; Freizeit-Tab mit Multiway-Simulation, Lösungen dauerhaft gespeichert; bessere Kernauslastung am gebündelten Flop; Drill-Hände „zu Ende gespielt“ zählen als Hände; Drill sortiert Spots mit nur einem Ausreißer aus; neue Version löst laufende alte ab; Vorausrechnung ab Programmstart mit Prioritäten im Server; Preflop-Charts dominanz- und positionskonsistent; Vorausrechnung von Drill-Spots, Verlaufsleiste auch im Spielen-Modus, gespeicherte Drill-Auswahl; natives C++-Programm mit vollem Postflop-Solver, kalibrierte Preflop-Charts; EV-Zeilen bei allen Spots; Referenz-Charts mit begrenzter EV-Anpassung, EV-Bewertung auch für kleine 3-Bets, Markierung kurzer Stacks).
Dieses Dokument richtet sich an ein anderes LLM oder einen Entwickler, der das Projekt weiterführt.

---

## 0. Architektur ab Version 50 (natives PC-Programm)

Der Nutzer will nur noch ein PC-Programm (Windows). Rust ging nicht, weil die Rust-Windows-Bausteine in der Build-Umgebung gesperrt sind; daher **C++17**, gebaut mit MinGW (`x86_64-w64-mingw32-g++-posix`, statisch, nur Windows-System-DLLs).

```
/home/claude/pt/
  core/cards.hpp      Karten (Rang*4+Farbe, Rang 0=2 … 12=A) und 7-Karten-Bewertung
  core/solver.hpp/.cpp  Postflop-Solver: Discounted CFR (α=1,5, β=0,5 als Faktor, γ=2) auf vollem Baum ab beliebigem Spot
  app/main.cpp        Programm: HTTP-Server 127.0.0.1:8377, SQLite (state/hands/decisions), Solver-Jobs, Browserfenster
  app/json.hpp, app/sqlite3.[ch]  Fremdbibliotheken (nlohmann/json, SQLite-Amalgamation)
  tools/embed.py      bettet ui/index.html (PC-Variante aus build.py) in die Exe ein
  tools/bench.cpp     Solver-Test (Konvergenz, Zeit, Speicher)
  tools/calib.cpp, scenarios.js, eqr_table.py   Kalibrierung der Preflop-Realisierung
  build.sh            baut build/poker-trainer.exe (Windows) und build/poker-trainer (Linux, zum Testen)
```
`python3 build.py` (im Quellordner) erzeugt jetzt die PC-Variante der HTML, kopiert sie nach `pt/ui/index.html`, ruft `pt/build.sh` und packt `poker-trainer-pc.zip` (nur Exe + LIESMICH). Python wird beim Nutzer nicht mehr gebraucht.

**Solver-Kern**
- Baum ab dem aktuellen Spot: Wurzel-Optionen kommen aus der Oberfläche (`opts`), danach Bet-Größen je Street aus `configFor` (River: 33/75/125 % + Raise 75 %; Turn: 50/100 % + Raise 75 %; Flop: 33/75 %, Raise nur All-in). All-in immer zusätzlich, Bets ≥ 67 % des Reststacks werden All-in.
- Chance-Knoten: alle Turn- und River-Karten. Flop „Normal“: Turn-Karten gleichen Rangs werden gebündelt, wenn ihre Farbe auf dem Board höchstens einmal liegt (Gewicht = Anzahl, Farbe rotiert je Rang, Normierung je Hand). Ca. 4× schneller; Range-Strategie praktisch gleich, je Einzelhand im Mittel ~0,7 bb Abweichung bei 10 bb Pot. „Genau“: alle 49.
- Endknoten: Fold (Blocker per Inklusion-Exklusion), Showdown (vorsortiert je River-Board, Sweep mit Kartenblockern), All-in vor dem River über vorberechnete Equity-Matrizen.
- Speicher: Regrets und Strategiesummen als int16 mit Skalierung je Knoten. Thread-lokaler Arena-Speicher in der Rekursion, OpenMP über die oberste Chance-Ebene.
- Exploitability (Best Response) als „Abstand zu GTO in % vom Pot“; Ziel und Zeitbudget je Street (River 2,5 s/0,3 %, Turn 8 s/0,5 %, Flop 15 s/1 %; Faktor `SET.solverT`).
- Messwerte (2 Kerne hier): River ~0,05 s, Turn ~2–5 s, Flop gebündelt ~0,3 s/Iteration, voll ~1,3 s/Iteration (je nach Optionen und Ranges).

**API** (nur lokal, POST braucht Origin/Content-Type wie bisher)
- `POST /api/solve` {board, pot, stack:[du,er], bet:[du,er], raises, heroIP, checked, opts:[{a,amt,to}], H0:[[c1,c2,w]], H1, hero:[c1,c2], budgetMs?, target?, quality} → {id, nodes, mb, hands}
- `GET /api/result?id=&mode=now|final|stop` → {freq[], ev[] (Hand des Spielers am Zug, bb relativ zu jetzt), strat[Aktion][Eingabe-Hand], expl, it, ms, done}
- `POST /api/stop`, `GET /api/info` {native, threads, version}; `/api/state`, `/api/log` wie bisher (Tabelle decisions jetzt mit `ev_loss_bb`).
- Ein Solve gleichzeitig (alle Kerne); neuer Solve stoppt laufende; Speicher wird nach Abschluss sofort freigegeben; zu wenig RAM → Fehlermeldung, Oberfläche fällt auf den JS-Solver zurück.

**Oberfläche**: `startSolve` nutzt bei `window.ptNative` (gesetzt im BOOT-Skript über `/api/info`) `startSolveNative`: alle Kombos mit echtem Gewicht (statt Sampling), Gegner-Solves mit eigenem Budget `NVBUDGET`, Ranges werden nach der Lösung eingegrenzt wie bisher. `STREETM` nativ `[1.2,1.1,1]`, der C-Bet-Ausgleich entfällt. Einstellungen „Solver am Flop“ (Normal/Genau) und „Rechenzeit“ nur im PC-Programm sichtbar.

**Preflop-Kalibrierung (v50)**: `tools/scenarios.js` erzeugt aus den Charts 5 Szenarien (SRP BB–BTN 100/40 bb, SRP LJ–BTN, 3-Bet-Pot BB–BTN und CO–BTN), `build/calib` löst je 16 Flops (gebündelt, 60–80 Iterationen, 1–5 % Exploitability) und summiert je Handklasse EV und Equity × Pot; `tools/eqr_table.py` macht daraus `calib/eqr.json` (Realisierung je Rolle: srp_ip = Caller in Position, srp_ip_opener, srp_oop, srp40_*, p3_ip, p3_oop), `tools/apply_eqr.py` setzt die Tabelle als `EQR_T`/`eqrMeas` in `sv/refs.js` (`R` = Messwert, bei wenig Daten zur Schätzung `Rheur` gezogen, K=3) und in die App (`realz`/`realzHeur`). Laufzeit gesamt ~80 min auf 2 Kernen. Ergebnis: IP-Caller Ø 1,01, IP-Eröffner Ø 1,21, OOP Ø 0,86 (SRP 100 bb); 3-Bet-Pot IP 1,08 / OOP 0,92. Danach `node sv/runrefs.js` + `insert_pre.py`. Beispiele 9-max 100 bb: BTN gegen UTG 3-Bet 5 %, Call 4 % (KTs, QJs, JTs, T9s, 33–88); BB gegen BTN 16 % / 39 %.

**Tests**: Wine läuft in dieser Umgebung nicht (stürzt schon bei „Hallo Welt“ ab). Getestet wird die Linux-Version aus demselben Code (Playwright gegen `build/poker-trainer`); Windows-spezifisch sind nur Sockets, Programmpfad und Browserstart. Unter Linux ignoriert das Programm SIGPIPE.






















### Neu in Version 123 (Zeitraum-Filter in der Tabelle „Je Street“)
- Klick auf „Entscheidungen“ in der Tabelle „Je Street“ (Spielen, Drill, Freizeit, Statistik → HUD) schaltet um:
  alle (seit dem letzten Zurücksetzen, aus `ST.sb`) → letzte 100 je Street → letzte 500 je Street (`SET.decR`, `DECR`).
- Bei 100/500 rechnet `sbRecent(m,N)` alle Zeilen aus dem Entscheidungs-Log `LOG` (Feld `q` → best/ok/bad wie `PTS`, `l` und `lp`
  für die Verluste, Serie und Rekord innerhalb des Fensters). Zurücksetzen merkt sich die Zeit in `ST.rsT[m]`, ältere Einträge zählen
  dann nicht mehr. Test: `native/tests3/t_decr.py`.

### Neu in Version 122 (Farbe der Überschriften in der Hand-Auswertung)
- Fehler: In der Auswertung am Ende der Hand (v119) erbte die Überschrift jeder Einzelbewertung die Farbe der Gesamtwertung
  (`.fb.ok strong` traf auch die verschachtelten `.fb.best`), z. B. „Bester Zug“ in Gold mit grünem Rand. Jetzt nur direkte Kinder:
  `.fb.best>strong`, `.fb.ok>strong`, `.fb.bad>strong`. Test: `native/tests3/t_color.py` (hell und dunkel).

### Neu in Version 121 (Drill-Statistik bleibt während der Hand sichtbar)
- Bei „Bewertung erst am Ende der Hand“ ist die Statistikzeile des Drills (Spots, Trefferquote, Serie, Verlust, Je Street) nicht mehr
  versteckt. Sie bleibt auf dem Stand vom Handbeginn eingefroren (`window.__dFreeze`, gesetzt in `blindSet`, ausgewertet in `stats()`),
  damit sie nichts über die Bewertung verrät, und wird am Ende der Hand aktualisiert. `t_blind.py` prüft das.

### Neu in Version 120 (Statistik: Je-Street-Tabelle, WTSD im Drill)
- Tabelle „Je Street“ (`hudTable`) jetzt auch in der Handy-Ansicht des Drills (Statistikzeile, `streetBox('d')` im Lite-Zweig von
  `stats()`) und unter Statistik → HUD für die Quellen Spielen und Drill (Karte `hudst` über den HUD-Werten).
- WTSD und W$SD zählen im Drill: zu Ende gespielte Postflop-Spots (Heads-up und 3-Wege) schreiben beim Handende `sf:1` und `sd`
  (Showdown erreicht) in den Hand-Datensatz (`countHand(..., 'd', {sf,sd})`). Preflop-Spots mit „zu Ende spielen“ taten das schon.
  Einzelne Spots ohne „zu Ende spielen“ zählen nicht.
- Entfernt: Erklärtexte „N Entscheidungen am Flop/Turn, davon … C-Bet-Spots …“, „WTSD und W$SD zählen ab dieser Version mit“ und
  „WTSD und W$SD zählen nur in Spielen …“. Die WTSD-Balken stehen im Drill immer da.
- Test: `native/tests3/t_hud2.py`.

### Neu in Version 119 (Drill: Bewertung erst am Ende der Hand)
- Neue Drill-Einstellung „Bewertung und Lösung erst am Ende der Hand zeigen“ (`SET.L.d.blind`, Standard an). Sie erscheint im
  Zahnrad nur, wenn „Hand nach der Entscheidung zu Ende spielen“ an ist.
- Ablauf (`BLIND`, `blindSet`, `blindGrab`, `blindFinish` vor `drillEnv`): `drillEnv` schaltet den Modus bei zu Ende gespielten Händen
  ein, `newDrill` setzt ihn zurück. Solange er an ist, hat `#v-drill` die Klasse `blind`: Bewertung (`#d-fb`), Chart/Range (`#d-chart`),
  Kurzfassung (`.fbpeek`), Statistikzeile und die Farbe der gewählten Aktion im Rückblick sind verborgen; in der Seitenleiste steht
  „Bewertung und Lösung kommen am Ende der Hand.“
- `ask()` sammelt vor jeder neuen Drill-Entscheidung die vorige Bewertung samt Chart ein (`blindGrab`) und merkt sich Street und
  Lage (`BLIND.at`). `env.end` ruft `blindFinish`: eine Auswertung „X von Y Entscheidungen richtig“, je Entscheidung aufklappbar
  mit Bewertung, Lösung und „Chart und Range“. Fehler und Ungenauigkeiten sind aufgeklappt. Sie landet auch im Verlauf „Letzte Spots“.
- `SET.L` speichert jetzt auch `pop` und `real` (gingen vorher beim Neuladen verloren).
- Test: `native/tests3/t_blind.py` (nichts sichtbar während der Hand, Auswertung am Ende, Einstellung aus = sofortige Bewertung,
  Einstellung bleibt nach Neuladen).

### Neu in Version 118 (Aufräumen, zweiter Bedienungstest)
Aufräumen ohne Verhaltensänderung:
- Gelöscht: `web/t11.js … t34.js` (alte jsdom-Testreste), `web/review.js` (veraltete Kopie des Review-Teils, nirgends benutzt),
  `tests3/e2e_study.py`, `tests3/t_study.py` (Study gibt es seit v104 nicht mehr), in `native/tools/` die 8 Dateien, die identisch
  in `tests3/` liegen (Doku verweist auf `tests3/`).
- HTML: totes `evTile`, unbenutzte Hilfsfunktion `ra`, ungenutztes CSS (`.spark`, `.hudpos`, `.pill.effs`, `.an-grid`, `.s-top`) entfernt;
  Zahnrad-Icon einmal als `<symbol id="i-gear">`, dreimal per `<use>`. C++: unbenutzte Variable in `solver.cpp` (keine Warnung mehr mit -Wall).
Bedienung (Test mit Flop-Drill, Charts, Statistik-Reitern, Review mit Beispiel-Hand-Historie, 1366/1600/1920 px und Handy):
- Review: Der Hand-Verlauf (`.pdec`) klebte seit v115 unten und verdeckte den Tisch → im Review nie mehr festgeklebt.
- Drei Spalten erst ab 1700 px (vorher 1500: bei 1500–1700 wurde der Tisch zu schmal); 1300–1699 px zwei Spalten bis 1560 px breit.
- Ab dem Flop eine Verlustzeile statt zwei: „EV-Verlust: 0,34 bb (6,1 % des Pots) gegenüber der besten Aktion“.
- „1 Spots gespeichert“ → Einzahl.
- HUD (Statistik → HUD → Drill): WTSD/W$SD (gibt es im Drill nicht, Spot endet nach der Entscheidung; Drill-Hände werden ohne
  `sf/sd` geloggt) und Fold vs 3-Bet (nur mit „Gegen 3-Bet“-Spots) werden bei 0 Gelegenheiten nicht als leere Balken gezeigt,
  sondern erklärt. Frage des Nutzers dazu.
Bekannt, unverändert: `t_minbet.py` braucht Argumente, `t_drillinfo.py`/`t_flopstart.py` laufen mit dem JS-Solver länger als 4 min,
mehrere alte Tests verweisen auf `/home/claude/work/…` (gibt es nicht mehr). Verhalten wie in v114 geprüft.

### Neu in Version 117 (gemischte Aktionen = 0 bb Verlust)
Frage des Nutzers (Screenshot: Bet 1,5 mit 34 % als „Guter Zug“, aber „EV-Verlust 0,54 bb“, „kostet 11,3 % des Pots“): Im
Gleichgewicht haben gemischt gespielte Aktionen denselben EV. Jetzt gilt ab dem Flop: Spielt die Lösung deine Aktion mit
mindestens `MIXF` = 15 %, ist der Verlust 0 (in `solverQ` und `solverGrade`), die Stufe Bester Zug, `kind` „Gemischte Aktion“,
und die Texte „kostet etwa …“ entfallen; Hinweis „Gemischte Aktion: … deshalb 0,00 bb Verlust“. Statistik/Log zählen 0.
Zwischen 5 und 15 % bleibt alles wie bisher (Verlust wird gezeigt, `mixCap` höchstens Ungenauigkeit). Preflop unverändert
(war schon so). Test: `native/tests3/t_mix0.py`.

### Neu in Version 116 (PC: Platz besser genutzt, weniger Scrollen)
Wunsch: „ohne viel Scrollen alles Wichtige sehen, in der PC-Variante wird Platz schlecht genutzt“.
- **Ab 1500 px Breite drei Spalten** in Spielen, Drill, Freizeit-Tisch und Review (`.wrap` max. 1840 px statt 1280):
  Tisch | Bewertung | dritte Spalte `.pside2`. Ein kleines Skript (matchMedia 1500 px) verschiebt `#d-chart` (Lösungs-Chart
  und Range des Gegners), `#p-strip` + Verlauf (Spielen, Verlauf dort offen), Handlisten im Review in `.pside2` und beim
  Verkleinern über Kommentar-Platzhalter zurück. IDs bleiben gleich, kein JS-Code musste angepasst werden.
- **Statistikzeile**: „Je Street“ steht am PC rechts in derselben Zeile (aufgeklappt über die volle Breite).
- **Niedrige Fenster (≤ 820 px Höhe)**: kleinerer Kopf, Tisch mit weniger Rand, Aktionsleiste kompakter; 1366×768 ohne Scrollen.
- **Charts**: Raster bis 900 px, an die Fensterhöhe angepasst; ab 1500 px „So viele Hände öffnet …“ als dritte Spalte.
- **Statistik**: ab 1500 px drei Spalten, Bilanz-Verlauf und Trend über zwei Spalten (`grid-auto-flow:dense`).
- Handy-Layout unverändert (alle Regeln ab 1000 px).

### Neu in Version 115 (Bedienung aufgeräumt, 4.685 Spots im Handy-Paket)
Der Nutzer hat die App als neuer Nutzer durchspielen lassen und alle 10 gefundenen Punkte umsetzen lassen:
- **Handy: Kurzbewertung in der Aktionsleiste** (`.fbpeek`, MutationObserver auf `#p-fb`/`#d-fb`/`#f-fb`): zeigt Stufe und
  „X bb verloren“ direkt über „Nächster Spot“; Tippen scrollt zur Bewertung und setzt `DHOLD` (Countdown angehalten). Ab 1000 px ausgeblendet.
- **Laptop: Aktionsleiste klebt unten** (`.play .pdec` ab 1000 px `position:sticky;bottom:8px`). Bei 1366×800 ohne Scrollen bedienbar.
- **Statistik über dem Tisch kompakt**: Spielen = Hände, Bilanz, Trefferquote, Verlust; Drill = Spots, Trefferquote, Serie, Verlust
  (`sumSb`, `lossTile`). Die alte Tabelle je Street steckt eingeklappt in `<details class="stdet">` („Je Street“, Zustand in `SET.stOpen`).
- **Charts: Stack-Wahl im Reiter selbst** (`#set-stack` aus dem Einstellungsfenster nach `#v-charts .c1` verschoben, IDs unverändert).
- **Einstellungsfenster**: Solver am Flop, Rechenzeit, Drill-Spots, Überspringen-Regler und Spot-Paket unter `<details class="adv">`
  „Für Fortgeschrittene“. `.chk[hidden]` war sichtbar (CSS-Fehler), jetzt versteckt; „poker-trainer.exe“ → „chip-compass.exe“.
- **Statistik-Übersicht**: „pro 100 Hände“ ersetzt durch „EV-Verlust pro 100 Entscheidungen“ (Hinweis unter 300 Entscheidungen).
- **Erklärtexte**: „So wird bewertet“ hat jetzt einen Absatz für den nativen Solver (`.nat-only`, PC/Android, `html.nat`) und den
  alten für den Browser-Solver (`.web-only`). Bet-Größen-Absatz an `betSizes()` angepasst. Charts-Text: 3 bis 200 bb.
- **Review leer**: Hinweiskarte `.rempty` (GGPoker-Turnier-Hand-Historien, 3 Schritte), Pfeile/Leiste ausgeblendet (`.review.empty`);
  „Analyse ab dem Flop fertig.“ nur noch, wenn Turniere geladen sind. Review ist weiterhin nur für Turnier-Hände (`#TM`).
- **Rundung**: „EV-Unterschiede bis etwa 0 bb“ → unter 0,1 bb zwei Nachkommastellen.
- **Neu laden in Spielen**: geprüft. Die laufende Hand beginnt neu, bereits getroffene Entscheidungen bleiben in der Statistik.
  Eine echte Fortsetzung der Hand nach dem Neuladen wäre ein größerer Umbau (Zustand der Hand speichern), noch nicht gemacht.
- **Spot-Paket für Android**: die 476 Spots aus v114 + 4.209 Spots aus der Datenbank des Nutzers (PC, `poker_trainer.db`) =
  4.685 Spots (Flop 1.628, Turn 1.581, River 1.476; Einstellungen `2|9|100`, `2|9|r` (zufällige Stacks), `2|6|100`). Dedupliziert über
  `keyhash`, nur Spots mit Lösung, alle Lösungen als JSON geprüft. Datei 124 MB, die APK wird dadurch etwa 40 MB groß. Eigene Hände
  und Statistik des Nutzers sind NICHT im Paket. Zusammenführen: siehe `packExport` in main.cpp (gleiche SQL-Logik).
- Test: `native/tests3/t_bedienung.py`.

### Neu in Version 114 (Pot-Art im Situations-Chip, Turn-C-Bet richtig gezählt)
- `postflop()` setzt `T.pt` (srp/3b/4b) und `T.pagg` (Preflop-Aggressor, -1 bei Limp-Pot); `sitHTML` zeigt ab dem Flop einen Chip „Open-Raise-Pot / 3-Bet-Pot / 4-Bet-Pot / Limp-Pot · Aggressor: du/Position“ vor „eff.“. Test `tests3/t_potchip.py`.
- C-Bet-Werte im HUD: bisher galt am Turn der Preflop-Aggressor als C-Bettor (auch nach gechecktem Flop), entgegen der Beschreibung. Jetzt schreibt `logPost` `la` mit (Aggressor der Vor-Street: 1 du, 0 Gegner, -1 niemand; geführt über `prevAgg`/`curAgg` in `postflop`). `hudFromLog` nutzt `la`, bei alten Einträgen weiter `ag`. Jede Street-Karte nennt die Zahl der Entscheidungen und wie viele davon C-Bet-Spots bzw. Spots gegen eine C-Bet sind (`S.dec`, `.hudn`). Test `tests3/t_hudturn.py`.
- Postflop-Drill: Die Infozeile zeigt nur noch die aktuelle Lage (und frühere Streets), ohne „4-Bet-Pot. Du bist am …, … bb. Flop-Textur: …“ und ohne die Preflop-Aktionen; die stehen im Chip bzw. im Verlauf (`say` in `drillPost`, `hist.slice(1)`). Test `tests3/t_drillinfo.py`.

### Neu in Version 113 (All-in nach Re-Raise)
- Postflop gab es nach Bet, Raise und Re-Raise auf einer Street (`raises>=2`) keine Erhöhung mehr, auch kein All-in. Jetzt bleibt das All-in als Option: für dich in `postflop()` (Optionen gegen eine Bet), für den Gegner (`vo`, solange du noch Chips hast) und im Rückblick (`rvOpts`). Der Solver bekommt es als Wurzel-Option; danach kann der andere nur folden oder callen.
- Situations-Chip am Flop/Turn/River: „BB raist auf 6,5 bb“ bzw. „geht All-in“ statt „setzt 4 bb“, wenn du selbst schon gesetzt hast (vorher stand dort der Betrag zum Callen als Bet). Test `tests3/t_reraise.py`.

### Neu in Version 112 (Spielen ab dem Flop)
- Einstellung `SET.L.s.flop` im Zahnrad von „Spielen“: „Ab dem Flop spielen“. In `playHand` (nur Spielen, nicht Drill): `AUTO`. Beim Austeilen wird die erste eigene Preflop-Aktion nach Chart-Häufigkeit gezogen; Fold → neu austeilen (`firstAuto`). `pre()` entscheidet alle Preflop-Spots automatisch nach Chart (Raise → Option `raise`, sonst `allin`/`raise3`; Call → `call`/`limp`), ohne Bewertung, Statistik und Preflop-Log (`logPre`), mit Eintrag im Verlauf („automatisch nach Chart“). Endet die Hand vor dem Flop (Fold, alle folden, All-in), ruft `finish` ohne Zählen `playHand()` neu auf (`autoSkips`); ab 300 Versuchen in Folge wird die Hand normal gespielt. Bis zum Flop keine Pausen (`zz`). `post()` setzt `reached` und schreibt „Ab hier spielst du.“. „Nur knappe Preflop-Hände“ ist dann ausgeblendet. Test `tests3/t_flopstart.py`.

### Neu in Version 111 (Isolations-Raise gegen kurzen All-in)
- Vorher: Bindet der Isolations-Raise (2,5-faches des All-ins) 40 % deines Stacks oder mehr, gab es nur All-in. Beispiel: BTN 8 bb All-in, du 50 bb im SB → Raise 20 bb = genau 40 % → kein Raise-Knopf.
- Jetzt zählt die Equity, die du nach dem Raise zum Callen eines All-ins von hinten bräuchtest: `isoNeed(os,stk)=(stk−Raise)/(os+2·stk)` (der Spieler hinter dir deckt dich). Unter 25 %: festgelegt, nur All-in (`isoCommit`). 25–33 %: Raise und All-in angeboten und gleich bewertet (`isoSpot(base,true)` setzt `aiEq`). Ab 33 %: Raise, All-in ist zu groß (Ungenauigkeit, `isoBigOK`). Beispiel 8 bb All-in: bis ~44 bb nur All-in, 45–~66 bb beides gut, darüber All-in zu groß. Test `tests3/t_iso.py`.

### Neu in Version 110 (Antworten auf 4-Bets stabil)
- Problem in 109: Die Suche nach dem Bluff-Faktor `BM` pendelte (Schritte ×1,3 / ÷1,3, die Antwort des 3-Bettors ist steil) und blieb oft auf dem zu hohen Wert stehen. Dann bluffte der 4-Bettor zu viel und der 3-Bettor verteidigte fast alles (A2s–A4s, 44 callen, bis 97 % Verteidigung).
- `solveDown`: Bisektion auf `BM` im Bereich 0,5 bis `T.bmMax`=2 (höchstens doppelt so viele Bluffs wie die Regel), Ziel Mittel-EV der Bluffs ±TOL/2; genommen wird der Punkt mit dem kleinsten Betrag.
- Antwort auf die 4-Bet mit eigenem `T.tau4`=0,2 (statt 0,1): knappe Hände werden gemischt, statt zwischen Nachbarn zu kippen (99 Jam, TT Call, 88 Fold).
- Realisierung in 4-Bet-Pots: Tabellen nach Handgruppen geglättet (`grp`/`smooth` in `tools/eqr_table.py`: Paare hoch/mittel/klein, Ax suited hoch/mittel/Wheel, Ax offsuit, suited Broadways, Suited Connectors, sonstige); fehlende Klassen bekommen das Gruppenmittel. Neue tiefe Messpunkte bei 200 bb (`p4_co_btn_200`, SPR 4,85; `p4_btn_bb_200`, SPR 3,81; 40 Flops aus `tools/flops80.py 40`, Lauf `calib/run_p4c.sh`, ~17 min) als Tabellen `p4c_*_hi`/`p4a_*_hi`. In 4-Bet-Pots (`'c'`/`'a'`) zählen nur noch 4-Bet-Messungen; die 3-Bet-Pot-Tabelle (alte 16 Flops) nur als Ersatz.
- `tools/scenarios_p4.js`: `P4_STACKS=200 P4_F80=1` erzeugt die tiefen Szenarien. Test `tests3/t_p4b.py` (Verteidigung und Auffälligkeiten über 6–9 Spieler und 50–200 bb).

### Neu in Version 109 (4-Bet-Pots gemessen, Zahnrad-Einstellungen)
- Problem: Bei wenig Geld hinter dem Pot (SPR unter ~4,5, also 4-Bet-Pots) zog die Realisierung Richtung 1 (`k=spr/4.5`). Gegen 4-Bets sahen Calls mit dominierten Händen viel zu gut aus (65s bei 50 bb +1,5 bb, AJo bei 100 bb +2,3 bb), IP-3-Bettoren verteidigten in den Charts 94–100 % gegen 4-Bets.
- Neue Kalibrierung: `tools/scenarios_p4.js` erzeugt 4-Bet-Pot-Szenarien aus den Charts (CO 4-bettet gegen BTN bei 100 und 50 bb, BTN 4-bettet gegen BB bei 100 bb). `tools/flops80.py` zieht 80 repräsentative Flops (alle 1755 Flop-Klassen nach Gewicht, systematisch über Textur und Höhe); die alten 16 Flops waren zu stark auf tiefe, verbundene Boards ausgerichtet (65s IP bei 50 bb: 0,92 mit 16 Flops, 0,70 mit 80). Lauf: `calib/run_p4b.sh` (~10 min), Eingaben `calib/p4_*_f80.json`, Ergebnisse `calib/out_p4_*_f80.json`. Zwei Runden, gepoolt: erst mit den v108-Ranges (`out_p4_*_f80r1.json`), dann mit den daraus entstandenen Charts (`out_p4_*_f80.json`); so bleiben auch Hände gemessen, die nach der Korrektur nicht mehr callen.
- `tools/eqr_table.py`: neue Tabellen `p4c_*` (Caller), `p4a_*` (4-Bettor), `p4_*` (gemischt), je `_ip`/`_oop` und `_lo` (50 bb) mit SPR-Angabe (`spr`).
- `eqrMeas` (in `sv/refs.js` und in der App, eingesetzt von `tools/apply_eqr.py`): in 3-/4-Bet-Pots Messpunkte nach SPR (0,85 / 1,66–2,19 / 4,5), dazwischen linear; unterhalb des kleinsten Messpunkts schrumpft ein Mehrwert (>1) linear mit dem SPR, ein Abschlag bleibt bis SPR 0,85 und geht erst darunter gegen 1. `p3='c'` = Caller im 4-Bet-Pot, `p3='a'` = 4-Bettor (bei Aufrufen gegen 4-Bets bzw. für die eigene 4-Bet), sonst gemischt. `Rheur`/`realzHeur`: Abschlag für p3 bei SPR unter 4,5 wie bei 4,5, erst unter 0,85 Richtung 1.
- `R()` im Chart-Generator: für `'c'`/`'a'` zählt die Messung voll wie in der App (K=3); sonst bleibt die gedämpfte Mischung.
- 4-Bet-Bluffs ins Gleichgewicht (`solveDown`): Kandidaten `BL4` erweitert (K8s–K5s, QTs, JTs, T9s–65s, Q9s, J9s, KJo, QJo), Reihenfolge nach EV; ein Faktor `BM` (0,5 bis `T.bmMax`=3) auf das Bluff-Verhältnis wird angepasst, bis die Bluffs im Schnitt höchstens ±0,3 bb (TOL) bringen. Ohne das hätte der 3-Bettor bei realistischer Realisierung zu oft gefoldet und jede 4-Bet wäre profitabel gewesen.
- Ergebnis (9 Spieler): 65s gegen die 4-Bet bei 50 bb jetzt Fold; Verteidigung gegen 4-Bets bei 100 bb ~60–78 % statt 94–100 % (IP). Test `tests3/t_p4.py` (Spots und Stimmigkeit inkl. gegen 4-Bets), `tests3/t_stimm.py` (Stimmigkeit nach Spot-Art).
- UI: Die ausklappbaren Einstellungen (`details.loc`) in Spielen, Freizeit-Tisch und Drill sind durch eine Zahnrad-Leiste (`.gearbar`, zeigt die aktuelle Auswahl) ersetzt, die ein eigenes Fenster öffnet (`.ovl.area`: `#p-set`, `#f-set`, `#d-set`; im Drill Spot-Auswahl und Einstellungen zusammen). Schließen mit „Fertig“, Esc, Klick daneben oder Bereichswechsel. `ovlAny()` sperrt Tastenkürzel und den Auto-Weiter-Countdown, solange ein Fenster offen ist. Test `tests3/t_gear.py`.

### Neu in Version 108 (Min-Bet fair, ungenaue Rechnungen)
- `SizeCfg::raiseSmall` ist jetzt leer: In 106 konnte nur die 10-%-Bet normal geraist werden, größere Flop-Bets nur per All-in; dadurch stand die kleine Bet schlechter da (K♠5♠ auf K♦8♣3♥, Pot 5,5: −0,38 statt +0,14 bb gegenüber Check). Ein normaler Raise gegen alle Flop-Bets (getestet mit `raise[0]={0.35}`) halbiert die Iterationen und verdoppelt den Abstand zu GTO, daher gilt für alle Größen gleich: Raise nur als All-in (wie bisher bei ⅓ und ¾).
- Server: Ist nach dem Zeitbudget der Abstand zu GTO noch über 5 % vom Pot (bzw. über `target`), wird bis zum doppelten Budget weitergerechnet; war er noch nie gemessen, wird er beim Erreichen des Budgets einmal gemessen.
- Bewertung: `uncPot(res)` = (Abstand − 3) / 200 des Pots, wenn der Abstand über 3 % liegt. Um diesen Anteil wird der Verlust in `solverQ`/`solverGrade` verringert; das Feedback sagt, bis zu welchem bb-Unterschied die EVs nicht aussagekräftig sind. Test `tests3/t_minbet.py`, `tests3/t_minbet2.py`.

### Neu in Version 107 (Gegner mit denselben Optionen)
- Der Gegner entscheidet am Zug mit derselben Auswahl wie du: Bets nach `betSizes(st)` plus All-in (bis 4× Pot), gegen eine Bet Fold, Call und Raises auf 2,5×, 4× und All-in (nur bis 3× Pot nach dem Call; höchstens 2 Raises je Street). Die gewählte Option wird mit ihrer Größe übernommen (`vpick`); die Faustregel ohne Solver (`policy`) bleibt bei ⅓/¾ Pot und 2,5×.
- Im Rechenbaum (Züge nach der aktuellen Entscheidung) gelten weiter die vereinfachten Größen aus `configFor`, für beide Spieler gleich.
- Die Gegner-Rechnung ist mit 7 statt 3 Optionen pro Iteration etwa 1,6-mal so teuer; `NVBUDGET` deshalb von 4 / 2,5 / 1 s auf 6 / 3,5 / 1,5 s (Flop/Turn/River). Test `tests3/t_vmenu.py` (Kosten), `tests3/t_vopts.py` (mitgeschnittene Gegner-Optionen im Spielen).

### Neu in Version 106 (Flop-Bet 10 % statt ½ Pot)
- Deine Bet-Optionen kommen aus `betSizes(st)`: Flop 10 % (mindestens 1 bb, dann „Min-Bet“), ⅓, ¾, 1¼, 2½ Pot; Turn und River unverändert ⅓, ½, ¾, 1¼, 2½. Review (`rvOpts`) nutzt dieselben Größen. Gegner-Bets und die Größen im Baum (`configFor`) sind unverändert.
- Solver: `SizeCfg::raiseSmall` (Standard 0,35 Pot nach dem Call): gegen sehr kleine Bets (bis 20 % Pot) gibt es auch dann einen normalen Raise, wenn die Street sonst nur All-in als Raise hat (Flop in Qualität „normal“). Sonst wäre die 10-%-Bet zu billig. Beispiel 1,5 bb in 17 bb: Raise auf 8,5 bb oder All-in.
- Folge: Flop-Spots aus dem mitgelieferten Spot-Paket passen nicht mehr (andere Optionen), sie werden beim ersten Mal neu gerechnet und dann gespeichert. Turn und River passen weiter.
- Zum Nachprüfen des Exploit-Modus: Umgebungsvariable `POKER_POP_RULES` (Bitmaske, 1 River-Bets, 2 River-Raises, 4 Flop/Turn-Raises, 8 Turn-Folds, 16 Turn-Overbets; Standard 31). Test `tests3/t_pop_rules.py`; Ergebnis für A♦Q♥ auf 9♠6♦3♣: der Vorteil der Bet kommt aus weniger Check-Raise-Bluffs und weniger großen Bluffs am Turn/River, die Turn-Fold-Regel spielt dort kaum eine Rolle. Tests `tests3/t_small.py`, `tests3/t_flop10.py`.

### Neu in Version 105 (Exploit-Bewertung postflop relativ zu GTO)
- Postflop im Exploit-Modus wie preflop: `popRes()` (beim Abholen des Ergebnisses in `startSolveNative`) bewertet je Aktion `Wert = (GTO spielt sie ≥ 5 % ? bester EV dieser Aktionen : min(EV_GTO, bester EV)) + (EV_Population − EV_GTO)`. Damit zählen Rest-Unterschiede der GTO-Lösung zwischen gemischt gespielten Aktionen (Rechenungenauigkeit) nicht als Fehler, nur der Gewinn durch die Population. Beispiel vom Nutzer: T9s am Flop gegen eine Bet, GTO Call 92 % / Raise 6 7 %, EVs 3,2 / 2,9; gegen die Population 3,95 / 3,29. Vorher „Fehler“ (0,67 bb), jetzt Raise 6 0,36 bb hinter Call („Ungenauigkeit“). Das Feedback zeigt den Gewinn je Aktion gegenüber GTO-Gegnern (`res.gain`), die rohen Population-EVs stehen in `res.evP`.

### Neu in Version 104 (Study entfernt, Drill „GTO + Population-Exploits“, runderes Logo)
- **Study entfernt** (Tab, Abschnitt `#v-study`, Modul zwischen den alten `STUDY`-Markern, Study-CSS; `src/study.js` und `sync_study.py` sind nicht mehr Teil des Projekts). `.sygrid`/`.sytab` bleiben (Gegner-Range im Drill, HUD-Tabelle). Die Server-Endpunkte `/api/node`, `study:true`, `summary:true` sind noch da, werden aber nicht mehr benutzt.
- **Drill-Einstellung `SET.L.d.pop`** („GTO + Population-Exploits“): Gegner spielen wie die typische Spielerpopulation, bewertet wird die beste Antwort darauf.
  - Preflop (ab 40 bb; Typen rfi/open/v3/v4/v5, nicht Cold-4-Bet): `popPair(o,k)` verändert die Gegner-Teile von `prePair`: 3-Bet-Bluffs (unter 50 % Equity gegen die Open-Range, ohne QQ+/AK) ×0,5; Blinds gegen Steals aus CO/BTN/SB: SB 20 %, BB 12 % der schwächsten Weiterspiel-Kombos folden (`cutWeak`); gegen 3-Bets: nicht-Premium-4-Bets ×0,5, der Rest callt ab 33 % Equity gegen die 3-Bet-Range, sonst Fold. `pp()` wählt mit `POPX` zwischen GTO und Population, `evNodePop()` rechnet `evNode` damit. `popSpot()` baut die Lösung: Wert je Aktion = −(GTO-Verlust laut EV-Modell, 0 für Chart-Aktionen) + (EV Population − EV GTO), relativ zum Fold; Aktionen bis `POPTOL` = 0,15 bb unter der besten zählen mit, dort bleiben die GTO-Häufigkeiten. `gradeMine()` nutzt das, wenn `ext.D` (Drill) gesetzt ist; Feedback mit `popNote()` und Exploit-Chart.
  - Postflop (nur nativer Solver, Heads-up): Anfrage mit `pop:"h"` (du am Zug) bzw. `pop:"v"` (Gegner am Zug). Server (`Job::pop`): bei "h" EV per Best Response mit `Solver::setPop(Gegner)`, `freq` = beste Aktion nach EV (Gleichstand 0,01 teilt), dazu `freqG`/`evG` (GTO); bei "v" Wurzelstrategie über `rootStrategyPop()`. Solver: `popAdjust()` im BR-Walk an jedem Gegnerknoten, Handstärke `handStrength()` = Anteil der Start-Range des Gegners, der am Showdown geschlagen wird (Mittel über alle River-Boards des Baums, Cache je Board). Regeln: River-Bets ab 60 % Pot mit der schwächeren Hälfte der Range ×0,4 (Rest Check), River-Raises der schwächeren Hälfte ×0,3 (Rest Fold), Flop-/Turn-Raises der schwächeren Hälfte ×0,4 (Rest Call, unteres Viertel Fold), Turn gegen Bet: schwächste 40 % callen ×0,65 (Rest Fold), Turn-Overbets ab Pot der schwächeren Hälfte ×0,5 (Rest Check).
  - Quellen der Abweichungen: DeucesCracked (Population-Leaks 2026: River unterbluffed, Turn überfoldet, BB verteidigt zu wenig, Check-Raises value-lastig), CardPlayer/Affleck (Bluff-Catcher gegen große Turn-/River-Bets folden), Blackrain79 (4-Bet-Ratio 1–2 bis NL100), lukebhan.com (BB 3-bettet gegen SB 11 % statt ~20 %).
  - Tests: `tests3/t_pop.py` (Exploit-Charts gegen GTO, Drill-Klicks), `tests3/t_pop_srv.py` (Server: Bet-Anteil des Gegners sinkt, EV gegen Population), `tests3/t_pop_post.py` (Drill Turn/River mit Server).
- **Logo runder**: Rand-Einsätze liegen innen (die Außenkante ist ein glatter Kreis); `logo_small.svg` (4 Einsätze, kein Ring, größere Nadel) für 16–32 px im Windows-Symbol. `logo/make_logo.py` erzeugt alle Varianten.

### Neu in Version 103 (neuer Name Chip Compass, Logo)
- Sichtbarer Name überall „Chip Compass“: Titel und Kopfzeile der Oberfläche (mit Logo als Inline-SVG, Klasse `.logo`), Beenden-Knopf, PWA-Manifest, Windows-Meldungen, Android-App-Name und Startmeldung, LIESMICH, README.
- Dateien: Oberfläche als Quelle jetzt `/mnt/user-data/outputs/chip-compass.html` (alle Skripte angepasst), `chip-compass.exe` im Ordner `Chip-Compass/` (`chip-compass-pc.zip`), `chip-compass.apk`, `chip-compass-quellcode.zip`, Fehlerprotokoll `chip-compass-fehler.log`, Linux-Testprogramm `build/chip-compass`.
- Bewusst unverändert (Daten und Updates bleiben erhalten): Android-Paket `de.pokertrainer.app` und Signaturschlüssel, `localStorage`-Schlüssel `pokertrainer-*`, Datenbank `poker_trainer.db`, Umgebungsvariablen `POKER_*`, `libpokertrainer.so`.
- PC-Umstieg: `migrateOldFolder()` kopiert beim ersten Start `poker_trainer.db` (und `-wal`) aus `../Poker-Trainer/`, wenn im eigenen Ordner noch keine Datenbank liegt (nicht bei `POKER_DATA_DIR`). `killOldInstance()` erkennt beide Programmnamen.
- Logo: `logo/make_logo.py` erzeugt `logo.svg` (Motiv: Pokerchip mit 8 Rand-Einsätzen, innerem Ring und Kompassnadel in Messing/Creme nach Nordost; Farben `--felt` #1E5E4C, Creme #ECEFEA, Messing #C9952F), `icon.svg` (vollflächig creme, für PWA- und Android-Icons) und `android_fg.svg` (adaptives Icon, `res/mipmap-anydpi-v26/ic_launcher.xml` + `@color/ic_launcher_bg`; Android 7 nutzt die PNGs). `build.py` rendert die PWA-Icons mit `rsvg-convert`; Windows-Programmsymbol aus `pt/res_win/chip-compass.ico` per `windres`.

### Neu in Version 102 (Charts für tiefe Stacks 125/150/175/200 bb)
- `PRE` hat jetzt auch 125/150/175/200 bb (6–9 Spieler), `PRE_D=[40,…,100,125,150,175,200]`, `preDepth()` bis 200. Erzeugt mit `node sv/rundeep.js` (≈ 3–4 min, schreibt `sv/pre_deep.json`), eingesetzt mit `python3 sv/insert_pre.py --merge sv/pre_deep.json <html>` (ergänzt nur diese Schlüssel, schreibt `PRE_D` aus den Schlüsseln). Die Charts bis 100 bb sind bitgleich geblieben (geprüft).
- Modell (`sv/refs.js`), nur über 100 bb wirksam: `deepR()` addiert zur Realisierung (nach dem Mischen mit den Messwerten) Implied Odds für kleine Paare (+0,06, 99/TT +0,03) und Suited Connectors/1-Gapper (+0,05), Offsuit-Hände −0,03 bis −0,05; skaliert erst ab SPR 18 im Single-Raised-Pot (voll bei 40) bzw. ab SPR 6 im 3-Bet-Pot (voll bei 12), also bei 100 bb immer 0. Dieselbe Funktion `deepR` steckt in `realz` der App (EV-Bewertung stimmt mit den Charts überein). RFI über 100 bb: gemischte kleine Paare/Suited Connectors +0,3·u, gemischte Offsuit-Broadways/-Asse −0,3·u (u = (S−100)/100). Gegen den 5-Bet-All-in callen tief nur noch Value-4-Bets nach Pot Odds (weiche Untergrenze 5 Prozentpunkte unter dem Preis) plus Dominanz-Reparatur.
- Größen wie bei 100 bb (Open 2,5/3, 3-Bet 7,5/10, 4-Bet 18/23, 5-Bet = All-in). Stimmigkeit (Chart-Aktionen > 0,35 bb unter EV-Bester): 100 bb 6,4 %/4,6 % (6/9 Spieler), 125–200 bb 5,9–7,3 %/4,4–5,0 %. Dominanz: 0 Verstöße bei 125 und 200 bb.
- `STACKS` beginnt mit 200/175/150/125 (Einstellungen, Drill, Spielen). Zufällige Stacks bleiben bis 100 bb (`STACKS_R`). Study hatte 150/200 schon und nutzt jetzt die tiefen Charts. Tests: `tests3/t_deep.py` (Stimmigkeit, alle Chart-Typen), `tests3/t_deep2.py` (Spielen mit 200 bb gegen den Solver).

### Neu in Version 101 (bb pro 100 Entscheidungen)
- Die zweite Verlust-Anzeige (`SET.lossU='h'`) ist jetzt „bb verloren / 100 Entscheidungen“ in Spielen, Drill und Freiem Spiel: `ST.sb[m][street].l / ln × 100`, also genau Ø je Entscheidung mit verschobenem Komma (`f100` zeigt dieselben Ziffern wie die Ø-Anzeige: 0,838 → 83,8, 1,26 → 126). Wunsch des Nutzers, damit Drill und Spielen gleich skalieren.
- Fußzeile: Umrechnung, Hinweis unter 300 Entscheidungen, Anzahl Entscheidungen ohne EV-Berechnung (Limps), die nicht mitzählen. Langes Zeilen-Label bricht um (`.hudt .lossu`).
- Die Zähler `ST.hb` aus Version 100 (Hände/Spots und Verluste aus demselben Zeitraum) laufen weiter, werden aber gerade nicht angezeigt; sie wären die Grundlage für ein späteres „pro 100 Hände“. Test: `tests3/t_lossu2.py`.

### Neu in Version 100 (bb/100 aus demselben Zeitraum)
- bb pro 100 Hände rechnet jetzt mit eigenen Zählern `ST.hb[m] = {h, n[4], l[4]}` (m = 'p' Spielen, 'd' Drill, 'f' Freies Spiel): Hände/Spots und Verluste je Street immer aus demselben Zeitraum. Vorher passten Zähler und Summen nicht zusammen: `ST.dh` zählte erst ab Version 99, der Drill-Reset setzte ihn nicht zurück, und `ST.ph` enthält auch zu Ende gespielte Drill-Hände.
- Hände zählen: `countHand` (nur Modus ≠ 'd'), `drillArchive` (je Spot), Freies Spiel beim Handende. Verluste in `stAdd`. Resets setzen `hbNew(m)`.
- Erster Start ab Version 100: Spielen und Freies Spiel werden aus dem Verlauf (`LOG`, ab der ersten Hand-Zeile) übernommen, der Drill beginnt bei 0.
- Ø bb je Entscheidung unter 1 bb mit drei Nachkommastellen. Unter der Tabelle steht bei „pro 100“ die Grundlage (Anzahl Hände/Spots) und die Umrechnung; Tooltip je Zelle mit Verlust, Entscheidungen und Händen. Limps haben weiter kein EV-Modell und zählen nicht in den bb-Verlust. Test: `tests3/t_lossu.py`.

### Neu in Version 99 (Preflop realistisch, bb/100)
- Drill-Einstellung „Preflop realistisch“ (`SET.L.d.real`): Preflop-Spots laufen über `playHand` im Drill-Modus (`env.real`): zufällige Karten und Position (Positionsfilter des Drills gilt), die anderen spielen nach den Charts; 3-Bet- und 4-Bet-Spots entstehen nur, wenn sie in der Hand passieren. Keine Knapp-Hände-Auswahl, Spot-Arten ausgeblendet. Am Flop endet der Spot (außer „zu Ende spielen“). Nach „Bester Zug“ geht es nach 2 s weiter.
- Verlust-Anzeige umschaltbar (`SET.lossU`): Ø bb je Entscheidung oder bb pro 100 Hände (Spielen: `ST.ph`, Drill: `ST.dh` = abgeschlossene Spots, Freizeit: `ST.fh`). In den Einstellungen oder per Klick auf die Zeile. Test: `tests3/t_real.py`.

### Neu in Version 98 (Chart nach kleiner 3-Bet und All-in)
- Spielen: kleine 3-Bet, Eröffner geht All-in → der Chart enthielt nur deine Hand (`fc[hc]`), alle anderen Felder standen auf Fold. Jetzt Call/Fold für alle 169 Hände aus `eqVs(cr)` (Equity gegen die All-in-Range mit Blockern), deine Hand weiter genau per `heroEquity`.

### Neu in Version 97 (HUD aus Spielen und Drill)
- HUD-Tab mit Quelle: Hand-Historien (Review, `hudStats`), Spielen oder Drill (`hudFromLog(m)` aus `LOG`). Preflop: erste Entscheidung je Hand (`rfi`/`open`) → VPIP, PFR, ATS (CO/BTN/SB), 3-Bet; `3bet` → Fold vs 3-Bet. Ab dem Flop: `ag`/`fb` der Postflop-Einträge → C-Bet bzw. Fold/Call/Raise gegen die Bet des Aggressors (ohne 3-Wege), TAF aus allen Aktionen.
- Gespielte Hände schreiben jetzt `vp`, `pr`, `sf` (Flop gesehen) und `sd` (Showdown) in die Hand-Zeile (`logHandRow`) → WTSD, W$SD.

### Neu in Version 96 (Tisch-Darstellung)
- Fehler: Die Study-Klasse `.sy2` (zweispaltig) traf auch die Stack-Farbe `.pill.sy2` (50–75 bb) → solche Plätze wurden als Raster breit bzw. hoch dargestellt. Study-Klasse heißt jetzt `.sytwo`.
- Plätze: alle außer dir etwas innerhalb der Bande (x-Radius 41 %, y-Radius 45 %), nichts ragt mehr über den Tischrand. Einsatz-Chips: oberster Platz seitlich, bei 8–9 Spielern obere Plätze schräg darunter (`bDl`/`bDr`). Volle Tische auf dem Handy etwas kleiner (`.felt.crowd`). Test: `tests3/shot_table.py`.

### Neu in Version 95 (EV selten gewählter Aktionen, HUD-Werte)
- EV je Aktion (`Solver::rootEV`, Study `evA`, 3-Wege `query`) jetzt als Best Response im Teilbaum: nach der Aktion spielt die Hand bestmöglich gegen die Lösung des Gegners. Vorher Durchschnittsstrategie — in kaum erreichten Teilbäumen untrainiert (Beispiel: Call statt All-in mit 1,5 bb Rest −6,7 statt ≈ +7 bb).
- Zusätzlich: Hände ohne Durchschnittsstrategie (16-Bit-Summe ≈ 0) spielen die aktuelle Regret-Strategie statt gleichverteilt (`fallbackFromRegret`, `avgWithFallback`).
- Statistik-Tab „HUD“: VPIP, PFR, ATS, 3-Bet, Fold vs 3-Bet, C-Bet Flop/Turn mit Fold/Call/Raise vs C-Bet, WTSD, W$SD, TAF, Tabelle nach Position — aus den Hand-Historien im Review (`hudStats`). Test: `tests3/t_hud.py`.

### Neu in Version 94 (Gegner-Range im Drill, nur lehrreiche Spots)
- `oppRangeHTML(name, src, board, note)`: Grid der Gegner-Range (Füllhöhe = Anteil der Kombos je Hand) plus Hand-Kategorien (`syCat`). Preflop-Drill: Range des Gegners aus dem Chart (Open, 3-Bet, 4-Bet). HU ab dem Flop: `ctx.onRange(vC)` nach der Bewertung (vom Solver eingegrenzte Range). 3-Wege: `/api/node3` mit `ranges:true` liefert die Reach je Spieler in echten Karten (`Solver3::query(..., wantRange)`).
- Überspringen im Drill: ein Spot bleibt nur, wenn mindestens eine Option ein echter Fehler ist (`solverQ ≥ 3`), vorher zählten auch Ungenauigkeiten. Bibliotheks-Spots ohne echten Fehler werden mit `/api/lib/grade {drop:true}` entfernt.

### Neu in Version 93 (gemischte Aktionen fair bewerten)
- `mixCap(q,freq)` in `solverQ` und `solverGrade`: spielt der Solver die gewählte Aktion selbst zu ≥ 15 %, höchstens „Guter Zug“, ab 5 % höchstens „Ungenauigkeit“ — EV-Unterschiede zwischen gemischten Aktionen sind Rechenungenauigkeit. Hinweistext im Feedback.

### Neu in Version 92 (Chart „Open + 3-Bet vor dir“)
- Charts-Typ `cold`: o eröffnet, t 3-bettet, hero dahinter (Fold / Kalt-Call / Kalt-4-Bet). `coldSpot(h,o,t)`: kleines Gleichgewicht (fiktives Spiel, 40 Runden) zwischen hero und t; Ranges und Antworten des Eröffners aus den Charts, Equity mit Card Removal (`eqVs`, `shareIn`), Realisierung `realz`. 4-Bet-Größe 2,4 × 3-Bet; ab 45 % des Stacks All-in. Nur ab 40 bb. Als Näherung gekennzeichnet.

### Neu in Version 91 (9 Spieler Standard)
- `SET.n` ist standardmäßig 9; gespeicherte Einstellungen werden einmalig umgestellt (`SET.nDef`). Das mitgelieferte Spot-Paket ist für `2|9|100|normal|1` erzeugt.

### Neu in Version 90 (schlanke Handy-App, Spot-Pakete)
- Android-Start: `accept` ist in der App-Sandbox (seccomp) verboten → `accept4(..., SOCK_CLOEXEC)` (musl ruft bei Flags 0 intern `accept`). SIGSYS-Abfang auf aarch64: gesperrte Aufrufe kehren mit ENOSYS zurück und werden protokolliert. Prüfung: `tests3/allow.py` gleicht ein `qemu-aarch64 -strace`-Protokoll mit bionics SYSCALLS.TXT / SECCOMP-Listen ab.
- App zeigt bei Startproblemen einen Fehlerbericht (Android-Version, Prozess-Exitcode, Ausgabe, Protokoll).
- Schlanke Ansicht in der App (`html.lite`, `LITE()`): nur Drill und Charts, kompakte Drill-Zahlen (Spots, Treffer, Serie), ohne Verlauf/Leiste/Positionsbalken. Einstellungen: „Alle Bereiche anzeigen“ (`SET.full`).
- Spot-Pakete: `GET /api/lib/export` liefert alle Bibliotheks-Spots samt Lösungen als SQLite-Datei; liegt `spot-paket.db` im Datenordner, liest der Server sie beim Start ein (`packImportPending`) und löscht sie. Die App bringt `assets/spot-paket.db` mit (einmal je Version kopiert) und kann über Einstellungen ein Paket vom PC laden (`PTAndroid.importPack`). Gilt für die Einstellungen 9 Spieler, 100 bb, Solver normal (`libSett()`).
- Mitgeliefertes Paket erzeugt mit `tests3/genpack.py` (füllt die Bibliothek über `libFill`, Standard-Einstellungen).

### Neu in Version 87 (Study-Modus und Flop-Reports wie GTO Wizard)
- Neuer Bereich „Study“ (`#study`, Quelle `web/study.js`, eingesetzt zwischen `/*STUDY-START*/ … /*STUDY-END*/` mit `sync_study.py`).
- Solver: `Solver::view(path, ev, eq)` liefert für jeden Knoten Range-Gewichte beider Spieler, Strategie, EV je Aktion und Hand, EV und Equity je Hand. `Solver::equity()` rechnet exakte Equity gegen die gewichtete Gegner-Range über alle Runouts (Ränge je Runout werden je Board zwischengespeichert). Geprüft gegen Brute-Force (treys).
- Server: Anfrage mit `study:true` behält die Lösung im Speicher (höchstens 2, `trimStudy`). `POST /api/node {id,path}`, `GET /api/progress?id`, `/api/stop {id,finish:true}` beendet sanft und behält die Lösung. `summary:true` hängt eine Zusammenfassung an (Häufigkeiten an der Wurzel und nach Check, EV/Equity), die mit in den Lösungs-Cache geht.
- Oberfläche: Lösung (Strategie-Grid mit Füllhöhe = Range-Anteil, Färbung nach Strategie/Equity/EV, Kombo-Details mit EV je Aktion), Ranges, Equity-Verteilung, Hand-Kategorien (gemachte Hände und Draws), Baum-Navigation mit Verlauf, Turn/River-Kartenwahl (gebündelte Karten werden auf den Stellvertreter abgebildet).
- Flop-Reports: Teilmengen (25/49/95) der 1755 strategisch verschiedenen Flops, gleichmäßig nach Flop-Höhe, gewichtet nach Häufigkeit; gerechnet als Vorausrechnung (niedrige Priorität). Ergebnisse in `localStorage` `pokertrainer-study`.

### Neu in Version 86 (Android-App)
- `native/android/`: Android-App ohne Android-Studio. `build_apk.sh` baut alles: Solver-Server mit Zig (`aarch64-linux-musl`, statisch, mit LLVM-libomp) als `lib/arm64-v8a/libpokertrainer.so`, Java-Teil (`MainActivity.java`, WebView) mit javac + dalvik-exchange, Paket mit aapt, zipalign, apksigner.
- Die App startet den Server als eigenen Prozess aus `nativeLibraryDir` (extractNativeLibs=true), mit `POKER_DATA_DIR` = App-Datenordner, `POKER_NO_SUPERVISOR`, `POKER_NO_BROWSER`. Ein Wächter-Thread startet ihn neu, solange die App sichtbar ist. Oberfläche: http://127.0.0.1:8377.
- `window.PTAndroid` (JavascriptInterface): blendet "Programm beenden" aus und ändert den Verbindungshinweis.
- Signatur: `android/poker-trainer.keystore` (Passwort pokertrainer). Immer denselben Schlüssel verwenden, sonst lässt sich ein Update nicht über die alte App installieren.
- minSdk 24 (Android 7), targetSdk 34. Nur ARM64.

### Neu in Version 85 (All-in in den Charts)
- Eigene Farbe `--allin` (lila). `chartHTML(sp,hl,rl)` zeichnet vier Anteile: Raise (oder All-in, wenn rl==='All-in' bzw. sp.ai), All-in (sp.a), Call, Fold.
- Mischzone 15 ≤ Stack < 25 bb (`PUSHMIX=25`): `rfiMix(p)` mischt rfiSpot und solvePush. Hände mit Push ≥ 50 % gehen zu ws=(25−S)/10 All-in, TT+/AK/AQs (`RV_TRAP`) raisen klein.
- Charts-Ansicht: Legende, Detail und Positionsbalken zeigen All-in getrennt; Hilfetext ergänzt.
- Bewertung: `ext.pushA` (Spielen, Drill, Review). All-in mit pushA ≥ 0,5 ist Bester Zug (Verlust 0), > 0,1 höchstens Guter Zug.

### Neu in Version 84 (Review ab dem Flop)
- Analyse ab dem Flop startet automatisch (nach dem Laden, beim Öffnen des Reviews, 8 s nach Programmstart), über alle Turniere, ausgewähltes zuerst (`rvAnalyzeAll`, `rvAnalyzeT`, `rvPending`). Knöpfe „Anhalten“/„Analyse fortsetzen“.
- Mehr Spots: Limp-Pots, Cold-Calls und 3-Wege-Pots. `rvRange` bestimmt jede Range aus der Preflop-Linie (Charts wo möglich, sonst Näherungen: `rvLimp` = 15 % + 85 % Button-RFI, Premium ×0,3; BB ohne Raise alle Hände, Premium ×0,3; unklare Linien `RV_PREM`). `rvPostCtx0` verfolgt 2–3 Spieler, engt jede Range ein (gegen die gemeinsame Range der Gegner).
- Heads-up → `rvGradeHU` (normaler Solver). Zu dritt → `rvGrade3`: 3-Wege-Solver mit freiem Startpunkt an deiner Entscheidung (`Spot3.hasRoot`, `rootBet/rootStack/rootToAct/rootNeed/rootRaises/rootActs`, im Server `root` in `/api/solve3`), Optionen Check/⅓/¾ bzw. Fold/Call/3×-Raise plus deine echte Größe; Auswertung über `/api/node3` mit leerem Pfad. Ab 4 Spielern: nur gezeigt.
- `rvMigrate` (RV.v=2): Hände, die in Version 82/83 nach dem Flop nicht bewertet wurden, werden neu vorgemerkt.

### Neu in Version 83
- „Meine Charts“ komplett entfernt: Reiter, Einstellung „Meine Ranges“ (`SET.pct`), Option „Nach meinen Charts bewerten“ (`L.mine`), `widen`, `spOpen`/`sp3`, Hinweise und Hervorhebung im Chart (`.cell.add`, `chartHTML` ohne `base`). `gradeMine` ruft nur noch `gradePre` auf. Alte Einstellungen mit `mine`/`pct` werden beim Start gelöscht; `#meine` führt auf „Spielen“.

### Neu in Version 82 (Review)
- Neuer Bereich „Review“ (`#review`, `review.js`, im HTML zwischen `/*REVIEW-START*/` und `/*REVIEW-END*/`): GGPoker-Hand-Historien (.txt, „Poker Hand #TM…“) laden, Turniere auswählen, Hände nachspielen (Tisch, Verlauf, ◀ ▶), Bewertung je Entscheidung.
- `parseGG` (Antes, Blinds, Aktionen, Boards, Showdown, Gewinne), `rvPos` (SB/BB aus den Blinds, unter 6 Spielern wie 6-max), `rvSim` (Tischbilder in bb), `withN` (N kurz auf die Tischgröße).
- Preflop `rvGradePre`: RFI, gegen Open (auch Push/Fold und Reshove unter 40 bb), gegen 3-Bet, 4-Bet, 5-Bet-Jam, mit `gradeMine`. Limps und Multiway: nicht bewertet (Grund wird angezeigt). Charts ohne Antes.
- Postflop `rvPostCtx`/`rvGradePost`: nur heads-up ab dem Flop, SRP/3-Bet/4-Bet-Pot; Ranges aus der Preflop-Linie, über `strengths`+`policy` eingeengt wie im Drill; Solver mit `prefetch:true` (läuft im Hintergrund, Drill hat Vorrang); deine echte Bet-/Raise-Größe kommt als zusätzliche Option dazu.
- Speicher: `localStorage['pokertrainer-review']` = {t: Turniere mit Händen, res: Bewertungen}; Texte werden beim Anzeigen neu erzeugt (Postflop aus gespeicherten Solver-Häufigkeiten/EVs `s`).
- Statistik: Review-Entscheidungen mit Quelle `m:'r'` (Chip „Review“).
- Tests: `POKER_UI_FILE=/home/claude/pt/ui/index.html` lässt den Server die Oberfläche von der Platte laden; `QUICK=1 python3 build.py` baut nur die Oberfläche. E2E: `work/e2e_rev*.py`, Beispiel-Historien in `work/hh`.

### Neu in Version 81 (Tempo)
- Beide Solver: DCFR mit γ = 4 statt 2 (Durchschnittsstrategie gewichtet spätere Iterationen stärker). Messung: Turn 0,5 % nach ~95 statt ~110 Iterationen, River 0,3 % nach ~90 statt ~100, Flop 1,5 % nach ~70 statt ~79; 3-Wege-Flop 1,5 % statt 1,8 % nach 100 Iterationen.
- Genauigkeitsprüfungen vorausschauend: nächste Prüfung dort, wo das Ziel nach 1/Iterationen voraussichtlich erreicht ist (`main.cpp`, beide Läufer). Spart einige Prüfungen (je ~1 Iteration Rechenzeit, 3-Wege ~2).
- HU-Solver: Showdown in einem Durchlauf mit zwei Zeigern und kompakten Rängen (`SH` 6 Bytes, `rk` statt `str`), Chance-Knoten über `cardHands_` (Kartenlisten) statt Vergleich je Hand. ~5–8 % je Iteration am Turn, am Flop kaum messbar (dort dominiert der Showdown mit Kartenblocker-Summen).
- 3-Wege-Solver: `same_[p][q]` vorberechnet, Showdown liefert die Gegner-Masse gleich mit (spart 2 von 4 Durchläufen je Showdown), kompakte Ränge, Kartenlisten in Chance-Knoten, verschachtelte Parallelität (Turn-Karten und darunter River-Karten als OpenMP-Aufgaben, wenn weniger als 3 × Threads Turn-Karten). ~18 % je Iteration auf 2 Kernen, auf vielen Kernen zusätzlich bessere Auslastung.
- Verworfen: alle großen Teilbäume als OpenMP-Aufgaben (HU) war auf 2 Kernen 25 % langsamer; 4 Bänke für Kartensummen langsamer; AVX2 (`x86-64-v3`) nicht genutzt wegen bekannter Stack-Ausrichtungsprobleme von MinGW mit AVX.

### Neu in Version 80
- Dominanz-Reparatur (`sv/dom.js`, `MK=0.01`) vergleicht jetzt alle Hände, die in der vorherigen Range überhaupt vorkommen (vorher nur Hände mit > 50 % Häufigkeit). Anlass: UTG gegen HJ-3-Bet (9-max, 50 bb) callte 44 zu 65 %, foldete aber 55 komplett; K9s 4-bettete 100 %, KQs nur 25 %. Charts neu erzeugt (464 von 3500 Teil-Charts geändert), `LIBV`=2 (Spot-Bibliothek baut sich neu auf).

### Neu in Version 79
- Stack-Farben kräftiger (hellste Stufe deutlich farbig): blau #8DB9EE/#4A8BDB/#2459A0, grün #8FD6A4/#46B26A/#237A40, gelb #F7DE6E/#EBC12A/#C29A00, rot #F2A09B/#E05A52/#A8201A.

### Neu in Version 78
- Stack-Farben neu (`stackCls`, Klassen `sb1–3`, `sg1–3`, `sy1–3`, `sr1–3`): blau < 20 bb, grün 20–50, gelb 50–100, rot > 100 (bis 200 dunkel); je Farbe drei Stufen hell → dunkel. Gemessen wird Stack + Einsatz.

### Neu in Version 77
- 3-Wege-Drill (Pot-Art-Chip „3-Wege-Pot“, `data-s="mw"`, nur im PC-Programm): Open + Call + BB-Call, danach nach dem Flop ein echter 3-Spieler-Solver.
- Solver: `core/solver3.{hpp,cpp}` (Discounted CFR, 3 Spieler, gleich tiefe Stacks, keine Side-Pots). Baum aus `startSolve3`: Flop 33 % + eine Raise-Größe, Turn 66 %, River 75 %, keine Raises an Turn/River, je Street max. 1 Raise. Turn- und River-Karten ohne Flush-Möglichkeit werden je Rang gebündelt (`bundleTurn`, `bundleRiver`). Blocker eigene Hand ↔ Gegner exakt, zwischen den beiden Gegnern Unabhängigkeit (O(H) je Terminal). Speicher typisch 1–3 GB, Rechenzeit ~1 s je Iteration auf 16 Threads; Budget 90 s, Ziel 2 % (Ø Best-Response-Gewinn je Spieler).
- Server: `/api/solve3` (board, pot, stack, H[3] in Postflop-Reihenfolge SB, BB, UTG…), `/api/result` wie gehabt, `/api/node3` (id, path: Aktionsindex ≥ 0 oder −1−Karte, hand, ev) → Aktionen, Strategie der Hand, EV je Aktion. Fertige 3-Wege-Solver bleiben im Speicher (höchstens 2, `trim3`). `POKER_LOG3=1` schreibt die letzte Anfrage nach `solve3.json`.
- Client: `spot3`, `drill3` (Linie unsichtbar aus der Solver-Strategie ziehen, bis du auf der gewählten Street vor einer nicht trivialen Entscheidung stehst, dann sichtbar nachspielen). Vorausrechnung höchstens 1 3-Wege-Spot (`pt:'mw'` in `PREF.q`), keine Bibliothek. Statistik-Pot-Art `mw`.
- Testwerkzeuge: `work/s3/t3.cpp`, `t3j.cpp` (Anfrage aus JSON), `t3s.cpp`; E2E `work/e2e_mw.py`.

### Neu in Version 76
- Stack-Farben am Tisch (`stackCls`, Klassen `sb3…sr3`): Stack + Einsatz ≤15 bb kräftig blau, ≤40 blau, ≤75 hellblau, 75–125 neutral, <175 hellrot, <250 rot, darüber kräftig rot. All-in bleibt blau (`.ai`), gefoldete Spieler ohne Farbe. Tooltip zeigt den Stack.

### Neu in Version 75
- Verlaufsleisten wieder: neuester Spot ganz links, ältere nach rechts (Wunsch des Nutzers nach kurzem Test von v74). t31 klickt das 2. Kästchen.

### Neu in Version 73
- Statistik neu aufgebaut: Reiter Übersicht / Preflop / Postflop. Quelle (Alle, Spielen, Drill, Freizeit) und Zeitraum filtern die ganze Seite.
- Übersicht: Kennzahlen (Hände, Bilanz, bb/100, Entscheidungen, Genauigkeit, Ø EV-Verlust), Bilanz-Verlauf, Genauigkeits-Trend (25er-Blöcke), Leaks, Ergebnis nach Quelle und Position.
- Ursache der alten, veralteten Zahl (−533 bb/100 bei 45 Händen): Die Bilanz kam nur aus dem Spielen-Zähler. Hände werden jetzt einzeln im LOG gespeichert (`logHandRow`: `s:'h'`, `m` = s/d/f, Position, Stack, Ergebnis, Zeit).
- Drill-Hände, die zu Ende gespielt werden, und Freizeit-Hände zählen jetzt mit. Hände von vor Version 73 sind nur in der Kopfzeile von Spielen enthalten.
- Code: `SV`, `svData`, `kpi`, `scard` (nicht `card`, das ist der Karten-Renderer), `lineChart`/`lineHover`, `leaksPre`/`leaksPost`. `LOGMAX`=8000.
- t31: Wird ein alter Spot angeklickt, solange die zu Ende gespielte Hand noch läuft, springt `ask()` beim nächsten eigenen Zug absichtlich auf „Aktuell“ zurück. Das ist kein Fehler.

### Neu in Version 72
- Tisch: Spieler, die all-in sind, haben die blaue Farbe der kurzen Stacks (`.pill.ai`), ihr Einsatz bleibt rot (`.bet.ai`); beim eigenen Platz bleibt der goldene Rand.

### Neu in Version 71
- Verlaufsleisten: neuester Eintrag links oben. Drill: je 16 Preflop- und Postflop-Spots (`STRIP_N`, `ARCHMAX_D`=64); Spielen: 16 Hände, ebenfalls neueste zuerst.

### Neu in Version 70
- Gegen einen Kurzstack-All-in mit Isolations-Option: Können alle Spieler dahinter höchstens den Iso-Raise bezahlen, ist All-in gleichwertig → `commit` (nur „All-in“ angeboten), in Spielen und Drill. Die Abwertung „All-in viel zu groß“ (`isoBig`) entfällt außerdem, wenn das EV-Modell für All-in keinen Verlust zeigt. Dadurch greift auch das Aussortieren von Spots, in denen alles richtig ist (Test: 400 Preflop-Spots, keine Abwertung bei 0,00 bb).

### Neu in Version 69
- Drill-Leiste „Letzte Spots“ in zwei Reihen „Preflop“ und „Postflop“, je die letzten 8 (`drillMeta.post`, `ARCHMAX_D`=32, `stripUI('d')`). Exe zum Auflösen von Absturzstellen: `work/exe69/`.

### Neu in Version 68
- Fehlt nach der Entscheidung die Solver-Lösung (z. B. Rechnung nach Absturz verloren, „unbekannter Job“), wird einmal neu gerechnet (`startSolve({...sq})`) statt auf die Faustregel `gradePost` zurückzufallen.
- Windows: `SetErrorMode(SEM_NOGPFAULTERRORBOX …)` und `WerSetFlags(WER_FAULT_REPORTING_NO_UI)` – kein Fehlerfenster, das den abgestürzten Prozess anhält. `crashFilter` protokolliert Modul + Versatz, Zugriffsadresse und Aufrufkette (`exe+0x…`), dann `TerminateProcess`.
- Exe enthält Symbole (ImageBase 0x140000000): Versatz `exe+0xNNN` → `x86_64-w64-mingw32-addr2line`/`nm` auf genau diese Exe (Kopie der v68-Exe: `work/exe68/`, nicht im Paket).
- Hinweis: Die Abstürze im Protokoll des Nutzers stammen noch aus v66; v67 (ein Solver-Thread) war dort noch nicht installiert.

### Neu in Version 67
- Absturzprotokoll des Nutzers (Windows, 22 Threads): wiederholt 0xC0000005 (gleiche Adresse) und 0xC0000374 (Heap beschädigt), alle paar Sekunden bis Minuten. Hier mit AddressSanitizer und 22 Threads nicht nachstellbar (Solver-Benchmark und ganzes Programm).
- Vermutete Ursache: Jede Rechnung lief in einem eigenen kurzlebigen `std::thread`; libgomp baut je Master-Thread eine eigene Thread-Gruppe auf und beim Thread-Ende wieder ab – unter MinGW/winpthreads fehleranfällig, mit Vorausrechnung und Bibliothek hundertfach pro Stunde.
- Jetzt: ein dauerhafter `solverThread` arbeitet die Warteschlange `g_queue` ab (`nextJob`: dringend → angehaltene Vorausrechnung → neue). `runJobInner` ist fortsetzbar (Schleifenzustand im Job: `started`, `pausedMs`, `expl`, `itMs`, `nextCheck`, `explAt`, `suspendAt`) und gibt `true` zurück, wenn eine Vorausrechnung für etwas Dringendes angehalten wird (zu groß → Speicher frei, später von vorn). `g_solveMx`, `acquireSolve`, `g_urgent`, `g_paused` entfallen; `/api/status` zählt aus der Warteschlange.

### Neu in Version 66
- Beim Nutzer beendet sich das Programm „nach einiger Zeit“ (Windows, Ursache noch unbekannt, hier nicht nachstellbar).
- Wächter (`supervise`): Der Start-Prozess startet den Server als Unterprozess `--worker` (Windows `CreateProcessW`, sonst `fork`/`execv`). Exit-Code 0/1 = normales Ende; sonst Eintrag „Absturz: Programm endete mit Code 0x…“ in `poker-trainer-fehler.log` und Neustart mit `--restart` (ohne neues Browserfenster). Mehr als 5 Abstürze in 2 min → Hinweisfenster und Ende. Kann der Unterprozess nicht gestartet werden, läuft das Programm ohne Wächter. Test/Abschalten: `POKER_NO_SUPERVISOR`.
- Wichtige Windows-Codes: 0xC0000005 Speicherzugriffsfehler, 0xC00000FD Stack-Überlauf, 0xC0000409 Abbruch durch Laufzeitprüfung, 0x00000003 abort().

### Neu in Version 65
- Windows-Exe als GUI-Programm (`-mwindows`): kein schwarzes Fenster. Hinweise beim Start (Port belegt, alte Version nicht beendbar) als Meldungsfenster (`notifyUser`, MessageBoxW).
- Beenden: Einstellungen → „Poker-Trainer beenden“ (`POST /api/quit`, `quitNow()`); Leerlauf-Ende nach 60 min ohne Anfrage und ohne laufende Rechnung (`idleWatch`, Test: `POKER_IDLE_MIN`). Die Oberfläche sendet alle 5 min ein Lebenszeichen (`/api/info`), damit das Programm bei offener Oberfläche weiterläuft.
- Verbindungswarnung verweist auf Neustart von poker-trainer.exe; nach eigenem Beenden keine Warnung (`ptQuitting`).

### Neu in Version 64
- Standard-Obergrenze der Bibliothek 50.000 (`SET.libMax??50000`).
- `spot_lib.good`: Serie „sehr gut“ (Note `best`) der ersten Entscheidung eines Bibliotheks-Spots; Meldung über `POST /api/lib/grade {id, good}` aus `record` in `drillPost` (`opt.libId`). Fehler oder ungenau setzt auf 0, bei 3 wird der Spot samt Lösung gelöscht; der Aufbau füllt automatisch nach.

### Neu in Version 63
- **Fehler seit v54 behoben:** Holte eine dringende Anfrage eine *fertige* Vorausrechnung aus dem Speicher-Cache, wurde sie trotzdem als dringend gezählt (`urgentAdd`) und nie wieder abgezogen → `g_urgent` > 0 → alle Vorausrechnungen warteten für immer. Jetzt `Job.fin` (unter `g_prMx`): `urgentDone` setzt es, `urgentAdd` zählt beendete Jobs nicht.
- **Spot-Bibliothek:** Tabelle `spot_lib` (sett, street, pt, pos, tex-Bitmaske, seed, e0, gen = Erzeugungs-Filter, keyhash, uses). `solve_cache.key` ist jetzt ein Hash der Anfrage (`keyHash`, FNV-1a 64 + Länge); Bibliotheks-Lösungen werden beim Aufräumen nie gelöscht.
  - Endpunkte `POST /api/lib/add|pick|count` (`libRequest`). `pick`: nur Spots mit gespeicherter Lösung, wenigste Nutzungen zuerst, zufällig.
  - Oberfläche: `libFill` erzeugt breit gestreute Spots (alle Streets, Pot-Arten, Positionen, Texturen; `drillPost` mit `opt.filters` und `opt.meta`), wenn die Warteschlange voll ist oder keine Postflop-Street gewählt ist. `newDrill`: erst Warteschlange, dann Bibliothek (`libFilter`: Streets, Pot-Arten, Position, `texReq`), sonst neu rechnen.
  - `libSett()` = LIBV | Spieler | Stack | Qualität | Rechenzeit; bei Chart-Änderungen `LIBV` erhöhen (sonst passen gespeicherte Spots nicht mehr zur Lösung und werden neu gerechnet).
  - Einstellung „Spot-Bibliothek“: Aus / 2.000 / 10.000 (Standard) / 50.000; Anzeige unter der Spot-Auswahl (`#d-lib`). Etwa 40 KB je Spot.
  - Test hier (2 Kerne, Rechenzeit 0,2): ~25 Spots pro Minute, Treffer nach Auswahl in 0–0,2 s.

### Neu in Version 62
- „Solver prüft den Spot …“ (Warten auf die fertige Lösung vor den Knöpfen) nur noch beim Drill-Spot selbst (`drillSpot`); beim Weiterspielen einer Drill-Hand sofort Knöpfe. Spielen-Modus: höchstens 1,5 s warten (`Promise.race`), danach ohne Überspringen.
- Auswahl oder Rechenzeit geändert, während ein alter Spot vorausgerechnet wird: `POST /api/stop {"prefetch":true}` bricht alle laufenden Vorausrechnungen ab (vorher wurde der alte Spot komplett zu Ende gerechnet und blockierte die neue Warteschlange).
- Zu große Vorausrechnung bei dringender Anfrage: wird jetzt später neu gestartet statt verworfen (`restart`). Pausier-Grenze `pauseMb()` = 15 % des RAM (mind. 700 MB; Test: `POKER_PAUSE_MB`).
- `GET /api/status`: dringende/pausierte Rechnungen und Jobliste (Fehlersuche).

### Neu in Version 61
- Meldung „Keine Verbindung zum Programm“ beim Nutzer nach Drill-Händen; hier nicht nachstellbar (auch nicht mit 22 Threads, zufälligen Stacks, „zu Ende spielen“).
- Möglicher Absturzgrund behoben: Während eine Vorausrechnung pausiert war (Speicher gehalten), konnte eine neue starten → Speicher sammelte sich an. Jetzt `g_paused`: neue Vorausrechnungen warten, bis pausierte fortgesetzt und fertig sind (`acquireSolve(..., resume)`).
- `poker-trainer-fehler.log` neben der Exe (`errLog`): abgelehnte Anfragen, Solver-Fehler, unbehandelte Ausnahmen (`std::set_terminate`), Windows-Abstürze (`SetUnhandledExceptionFilter`, Ausnahmecode und Adresse).
- `/api/log` nimmt fehlende oder leere Zahlen hin (`num()`).
- Warnung im Browser: prüft bei einem Fehlschlag `/api/info`. Programm erreichbar → kurze Meldung mit Grund (verschwindet nach 8 s), sonst Verbindungsmeldung mit Hinweis auf das schwarze Fenster.

### Neu in Version 60
- Kein eigener Tab mehr: `SET.pmode` ('gto' | 'fz') wählt im Spielen-Tab zwischen normalem Tisch (`#v-spielen`) und Freizeit-Tisch (`#v-freizeit`); Auswahl „Gegner“ in beiden Einstellungsbereichen (`select.pmode`), `route()` blendet um. Alter Link `#freizeit` schaltet auf Freizeit und springt zu `#spielen`.
- Spielertypen werden nirgends angezeigt (kein `T.tags`, keine Typen in Verlauf, Lagezeile, Hinweisen).

### Neu in Version 59
- **Gespeicherte Spots:** `PREF_N`=12. Warteschlange in `SET.pref` (`prefSave/prefLoad`). Server speichert jede fertige, nicht abgebrochene Lösung in `solve_cache` (SQLite, Schlüssel = Anfrage-JSON, höchstens 800 Einträge); Cache-Fehlschlag im Speicher → Blick in die Datenbank (`stored:true`). Test: nach Neustart 6 Drill-Spots ohne Wartezeit.
- **Freizeit-Tab** (Code im HTML vor „Einstellungen“):
  - Gegner: Anteil Limper (`SET.fz.fish`, Standard 50 %) als `fish` (limpen ~50 % der Hände, callen viel, setzen selten), Rest `reg` (öffnet nach RFI-Chart, iso-raist Limper, solides Postflop-Spiel). Preflop-Stärke `fzRank()` aus Equity gegen zufällige Hand plus Spielbarkeit; Postflop `fzTier()` (Stufe 0–4, Draw 0–2).
  - Engine `fzNew/fzNext/fzApply/fzEndStreet/fzAward` (Side-Pots), gemeinsam für echte Hand und Simulation.
  - Bewertung `fzEvaluate`: Gegnerhände per Importance Sampling aus ihrem Aktionsverlauf (`seat.hist`), jede Option mit gleichen Zufallszahlen bis zum Ende gespielt (Held danach solide), Budget 1,4 s preflop / 1,0 s postflop, startet schon beim Anzeigen der Optionen. `fzGrade`: Abzug von 2 Standardfehlern, preflop `LOSSQ`, postflop Anteil am Pot.
  - Statistik: eigener Kopf (`ST.fh`, `ST.fbb`, `hudTable('f')`), Log mit `m:'f'` (Preflop `t:'fz'`, Postflop `pt:'fz'`), Quelle „Freizeit“ im Statistik-Tab.
- Gegner-Typ steht im Tisch unter der Position (`T.tags`, `.ptag`).

### Neu in Version 58 (viele Kerne)
- Gebündelter Flop hat oft nur ~13 Turn-Karten; mit `parallel for` blieben bei vielen Threads Kerne leer. Jetzt: ist die oberste Chance-Ebene kleiner als 1,5 × Threads (`nestPar_`), laufen ihre Karten als OpenMP-Tasks, und die River-Chance-Knoten darunter ebenfalls (Ebene 1, `taskwait`). Sonst wie bisher `parallel for`.
- Arena aus festen Blöcken (Zeiger bleiben gültig, `ArenaScope` sichert Block, Position, Zeiger).
- Ergebnisse bitgleich zu v57 (bench, 1/2/8 Threads). Geschwindigkeit auf 2 Kernen ±4 %; Gewinn erst ab vielen Threads (nicht hier messbar).
- GPU: nicht umgesetzt. Idee für später: OpenCL (über den NVIDIA-Treiber, ohne CUDA-SDK), Rechenkern für River-Teilbäume; hier nicht testbar.

### Neu in Version 57
- `countHand(pos,hn,stack,net)`: zu Ende gespielte Hände zählen überall (Hände, Bilanz, bb/100, Ergebnis je Position `ER.hp`, Datenbank `hand`) — im Spielen-Modus und im Drill mit „zu Ende spielen“ (Preflop über `playHand` D-Modus, Postflop über `finish` in `drillPost`). Entscheidungen zählen wie bisher als Drill (`m:'d'`).

### Neu in Version 56
- Drill-Filter: ab 4 Optionen gilt „höchstens eine Option schlechter als gut“ als „alles richtig“ (`nBad<=1`), und der Abstand für die Überspring-Schwelle wird ohne die schlechteste Option gemessen (`spreadD`). Spielen-Modus unverändert.

### Neu in Version 55 (Update-Falle)
- Problem: Lief noch eine alte Instanz, öffnete die neue nur ein Fenster zur alten und beendete sich — man sah weiter die alte Oberfläche.
- Jetzt beim Start: Port belegt → `/api/info` abfragen. Gleiche oder neuere Version: nur Fenster öffnen. Ältere: `POST /api/quit` (ab v55: DB schließen, `_Exit`), unter Windows nach 1,5 s zusätzlich `killOldInstance()` (Prozess am Port über `GetExtendedTcpTable`, nur wenn der Dateiname „poker-trainer“ enthält). Danach Port neu binden; `initDb()` erst danach. Link: `-liphlpapi`.
- Versionsnummer neben dem Titel (`#ver`, aus `window.ptVersion`).

### Neu in Version 54 (Vorausrechnung früher und robuster)
- Server: Solver wird erst beim Rechnen aufgebaut (`buildJob` in `runJob`), Warteschlange belegt keinen Speicher. Priorität über `g_urgent`/`acquireSolve`: dringende Jobs zuerst; eine laufende Vorausrechnung pausiert (bis `PAUSE_MB` 700 MB Solver-Speicher) statt abgebrochen zu werden, größere werden abgebrochen. Ein Cache-Treffer einer dringenden Anfrage auf eine Vorausrechnung zieht sie vor (`prefetch=false`, `urgentAdd`). Pausenzeit zählt nicht zum Zeitbudget. Noch nicht gestartete Jobs lassen sich sofort stoppen (`stopJobLocked`), Fehler beim Aufbau kommen als `error` im Ergebnis.
- Oberfläche: `PREF_N`=4 Spots; `prefetchFill` startet 1,5 s nach Programmstart, bei Auswahländerung, Tabwechsel und alle 4 s, in allen Tabs. Gegner-Rechnungen in Trockenläufen mit `prefetch`. `holdRnd()` setzt beim Warten den normalen Zufall, damit der feste Zufall einer Vorausrechnung nicht in laufende Hände gerät.
- Leiste „Letzte Hände“ im Spielen-Tab ist von Anfang an sichtbar.

### Neu in Version 53 (Plausibilität der Preflop-Charts)
- Ursachen der Widersprüche (AJo Fold / KJo Raise, A5s Fold / A4s Raise, ATs Fold / 87s Call):
  1. RFI-Trimmen nutzte die gemessene Realisierung der Caller-Tabelle (srp_ip) mit fast vollem Gewicht; die Werte je Handklasse sind verrauscht. Jetzt: `rfiScore` nur mit `Rheur`.
  2. `R()` mischt Messwerte nur noch begrenzt bei (`EQR_MIX` 0.7, Abweichung höchstens `EQR_DEV` 0.12, Gewicht w/(w+60)).
  3. Faustregel „schwacher Kicker“ in 3-Bet-Pots traf auch die Zehn (ATs, KTs, QTs, JTs); jetzt erst ab 9 abwärts.
  4. EV-Anpassung strich 3-Bet-Bluffs ganz; jetzt höchstens auf die Hälfte (`blFloor` 0.5).
- `sv/dom.js`: Dominanzregeln (höheres Paar, höherer Kicker mit eigener Wheel-Gruppe A5–A2/K5–K2, AJ ≥ KJ nur bei Broadways bzw. Ass gegen König, suited ≥ offsuit, T9s ≥ 98s bei gleicher Lücke) und `repair()`, die Verstöße unter Erhalt der Kombos angleicht. Wird in `build()` auf jeder Stufe angewandt (RFI inkl. Positionsmonotonie ohne SB, gegen Open, gegen 3-Bet, gegen 4-Bet).
- `sv/chk_dom.js [Stack] [-v]`: zählt Verstöße; Stand: 0 bei 40/50/60/75/100 bb, 6- und 9-max.

### Neu in Version 52
- Vorausrechnung: `PREF` hält bis zu 2 Drill-Spots. `prefetchFill()` spielt einen Spot mit festem Zufalls-Seed (`seedOn/seedOff`) still bis zur Entscheidung durch (`drillPost(...,{seed,dry:true})`) und startet dabei den Solver mit `prefetch:true`. `newDrill()` nimmt den Seed aus der Warteschlange, wenn die Auswahl (`prefKey()`) passt; derselbe Seed erzeugt dieselbe Anfrage.
- Server: Ergebnis-Cache (Anfrage-JSON → Job-ID, letzte 40 Jobs). Dringende Anfragen stoppen laufende Jobs (`preempted`, nicht mehr cachefähig); Prefetch-Anfragen stoppen nichts.
- Verlaufsleiste "Letzte Hände" im Spielen-Modus (`handArchive`, schlechteste Bewertung je Hand über `handG`), gemeinsame Logik über `ARCHS={d,p}`.
- Drill-Auswahl wird gespeichert (`SET.dsel`, `dselSave/dselLoad`), auch über Neustart.
- Kurzname ohne Kartensymbole (`shortHand`): "AK", "85s".
- Solver-Text auf "Abstand zu GTO etwa x % vom Pot." gekürzt (EV-Zeilen bleiben).

## 1. Worum es geht

Der Nutzer ist deutschsprachig und lernt No-Limit Hold'em (Cash Game). Er wollte eine Lern-App nach dem Vorbild von **GTO Wizard**. Schwerpunkte:

- interaktiv spielen
- Preflop-Charts
- Drills
- Fehlerstatistik

Spot-Analysis im Stil von GTO Wizard war ausdrücklich **nicht** gewünscht.

Die gesamte Oberfläche ist **auf Deutsch**. Antworten an den Nutzer bitte ebenfalls auf Deutsch, knapp, ohne Fachjargon aus dem Code.

Der Nutzer testet gründlich und schickt Screenshots, oft zusammen mit Analysen eines anderen LLMs. Typische Rückmeldungen:

- Chart oder Bewertung ist pokerfachlich falsch
- UI-Detail stört
- Aktion fehlt

---

## 2. Auslieferung (drei Varianten aus einer Quelle)

| Variante | Datei | Inhalt |
|---|---|---|
| Web-Artifact | `chip-compass.html` (Single File, ca. 380 KB) | Veröffentlicht als claude.ai-Artifact. Fonts über Google Fonts. |
| Offline-App (PWA) | `poker-trainer-app.zip` | `index.html` mit eingebetteten Barlow-Fonts, `manifest.webmanifest`, `sw.js` (Cache-first) und Icons. Selbst hostbar und installierbar. |
| PC-Programm | `poker-trainer-pc.zip` | `poker_trainer.py`: Python-stdlib-HTTP-Server auf `127.0.0.1:8377` mit **SQLite** (`poker_trainer.db`). Dazu `index.html`, `.bat`-Starter und `LIESMICH.txt`. |

**Einzige Quelle ist `chip-compass.html`.** `build.py` erzeugt daraus beide Zips:

- Ersetzt die Marker `<!--FONTS-->…<!--/FONTS-->`, `<!--PWA-HEAD-->` und `<!--PWA-SW-->`.
- Injiziert für die PC-Variante ein BOOT-Script.

Nach **jeder** Änderung an der HTML `python3 build.py` laufen lassen. Abhängigkeiten:

- `node_modules/@fontsource/barlow*`
- Pillow (für die Icons)

Zum PC-Server:

- **Endpunkte:**
  - `GET /api/state`: lädt den Zustand (Einstellungen, Statistik, Bilanz).
  - `POST /api/state`: speichert den Zustand.
  - `POST /api/log`: hängt Hände und Entscheidungen an die Tabellen `hands` und `decisions` an.
- **Sicherheit:** Prüft Host, Origin, Sec-Fetch-Site und Content-Type, nur lokal.
- **BOOT-Script:** Synchronisiert `localStorage` mit `/api/state` und setzt `window.ptLog` für die DB-Logs.

---

## 3. Architektur der HTML (ca. 2230 Zeilen, Vanilla JS, kein Framework)

### Ansichten (`<section>`)
- `#v-spielen`: Spielen am Tisch mit 6–9 Spielern.
- `#v-drill`: Drill (Preflop-Spots oder Flop/Turn/River mit Board-Texturen).
- `#v-charts`: Charts und „Meine Charts“.
- `#v-statistik`: Fehlerstatistik, Preflop und Postflop getrennt, viele einklappbare Auswertungen.

Das Routing läuft über `location.hash` (`route()`).

### Persistenz (`localStorage`, try/catch-geschützt)
- `pokertrainer-set`: Einstellungen (Spielerzahl `n`, `pct` für Meine Charts, `stack`, Zufallsstacks, Solver, Optionsanzahl usw.).
- `pokertrainer-v1`: Bilanz und gespielte Hände.
- `pokertrainer-err`, `pokertrainer-log`: Entscheidungs-Log für die Statistik.

### Wichtige Funktionen (Zeilennummern ca.)

| Bereich | Funktionen |
|---|---|
| Ranges und Charts | `parseRange` (474), `spot` (493), **`preDec/preDepth/preGet/prePair` (500–506)**, `rfi`, `vsOpenSpot`, `vs3betSpot`, `vs4Spot`, `vs5Spot`, `jamCall`, `jamCall4` (508–525) |
| Stacktiefe | `STACK`, `PF=15`, `at(x,f)` (setzt STACK temporär), `openSize`, `threeBetSize`, `fourBetSize` (527–531) |
| Kurze Stacks | `tables()` (Equity-Tabelle `EQ` 169×169 aus `EQ_B64`, Combo-Gewichte `WM`), `solvePush` (<15 bb, Nash Push/Fold), `solveReshove` (15–39 bb: All-in/Call/Fold per EV) |
| Chart-Auswahl | `baseRfi`, `baseOpen`, `base3`, `spRfi/spOpen/sp3` (mit `widen` für Meine Charts) |
| Meine Charts | `widen(sp, allowed)` erweitert die Range um `MYP` (0–100 %) mit den nächstbesten Händen; gilt **nur preflop** |
| Bewertung preflop | `gradePre(sp, idx, act, ext)` und `gradeMine` (siehe Abschnitt 5) |
| Postflop-Solver | `makeSolver` (762, CFR+), `sampleRange` (geschichtetes Sampling), `startSolve`, `solverQ/solverGrade` (EV-Verlust in % vom Pot) |
| Tisch und Spielablauf | `renderTable`, `sitOf/sitHTML` (Situations-Chips), `ask`, `playHand` (1223, async, Hauptablauf Spielen), `postflop`, `runout`, `showdown` |
| Drill | `newDrill(tries)` (1733), `drillPost`, `drillNext`, `drillSteps`, `stripUI` (16 farbige Kästchen der letzten Spots), Board-Texturen `texSel/texOK/genFlop` |
| Verlauf und Replay | `HIST`, `histPush/histGo/histShow/syncDec`; Pfeiltasten-Navigation; im Rückblick ist das Entscheidungsfeld gesperrt und die gewählte Aktion mit „Deine Wahl“ markiert |
| Statistik | `logPre/logPost/pushLog/renderStats` |
| Einstellungen | `applySet/syncSetUI/setOpen`; Settings sind ein eigenes Widget, dazu lokale Einstellungen je Bereich (Spielen und Drill) |

### Konventionen
- **Handindex:** `i = a*13+b`, Rang-Index 0 = A … 12 = 2. `a===b` ist ein Paar, `a<b` suited, `a>b` offsuit. Kombos: Paar 6, suited 4, offsuit 12.
- **Chart-Objekt:** `{r: Float32Array(169), c: Float32Array(169)}`. `r` ist die Raise-/All-in-Häufigkeit, `c` die Call-Häufigkeit, Fold = 1−r−c.
- **Flags am Chart-Objekt:**
  - `aiEq`: All-in zählt wie Raise.
  - `callEq`: Call zählt wie Raise.
  - `contEq`: gegen 4-Bet werden Call und All-in als „weiterspielen“ (r+c) bewertet.
- **Positionen:** `0..N-1`, `N-3` = BTN, `N-2` = SB, `N-1` = BB. Namen in `POS`.
- **Tests:** `window.__fast = true` überspringt Animationen und Wartezeiten.

---

## 4. Preflop-Charts (ab Version 41: `sv/refs.js`, Referenz-Charts mit GTO-Struktur)

Der alte CFR-Solver (`sv/pre.js`) lieferte rein lineare 3-/4-Bet-Ranges (keine Bluffs, kleine Paare und Offsuit-Asse 3-bet pur), BTN zu eng, Blinds verteidigten zu weit. Parameter-Tuning half nicht (Strukturproblem des Equity-×-Realisierung-Modells). `pre.js` liegt noch bei, wird aber nicht mehr verwendet.

### Aufbau von `refs.js`
- **RFI:** Range-Strings `RFI100` je Anzahl Spieler dahinter (8 = UTG 9-max … 1 = SB), automatisch auf Zielbreiten `RFI_T` getrimmt (schwächste Hände nach Equity × Realisierung zuerst): 11 / 12,5 / 14,5 / 17,8 / 21,5 / 27,5 / 44 / 45 %. Dadurch sind 6- bis 9-max konsistent. Unter 100 bb verlieren kleine Paare und Suited Connectors aus früher Position an Gewicht, Offsuit-Broadways gewinnen.
- **Gegen Open:** Value-3-Bets = obere Hände nach Equity gegen die obere Hälfte der Open-Range, Menge `a3·W` (gegen enge Opens relativ mehr). Bluffs aus Liste `BL3` (A5s–A2s, Suited-Könige, Suited Connectors …), Anteil 0,4–0,8 der Value-Kombos je nach Open-Breite; gute Calls nur gemischt. Calls: Equity gegen Open-Range × `R()` ≥ Preis + Squeeze-Marge (SB extra Marge).
- **Gegen 3-Bet:** Value-4-Bets = obere Hände nach Equity gegen den Value-Teil der 3-Bet (`v4f`=42 % von dessen Kombos), Bluffs aus `BL4`. Calls über `R(...,p3=1)` mit Dominanz-Malus für schwache Kicker und OOP-Marge. **Minimum Defense:** Eröffner spielt mindestens `pot/(pot+raise)+5 %` weiter.
- **EV-Prüfung der Bluffs:** 3-Bet-Bluffs werden in einer gedämpften Iteration (`blIt`=5) ausgedünnt, wenn der 3-Bet nach EV mehr als `evtol`=0,3 bb schlechter ist als Call/Fold; 4-Bet-Bluffs werden ausgeschlossen, wenn sie gegenüber Call/Fold > 0,3 bb verlieren. Folge: gegen enge Opens (UTG) fast nur Value-3-Bets.
- **Begrenzte EV-Anpassung der 3-Bets (v45):** gedämpfte Iteration (`evIt`=8): Value- und *starke* Call-Hände (`evMerge`=2,2 × Value-Region) wandern Richtung 3-Bet, wenn EV(3-Bet) > max(Call, Fold) (weich, `evW`=0,25 bb); Bluffs werden nur weniger; Gesamt-3-Bet höchstens +30 % (`evCap`). Freie Anpassung aller Knoten (`work/correct.js`) schaukelt sich auf (Modell will linear 3-/4-betten) und wurde verworfen. Stimmigkeit (Chart-Aktionen > 0,35 bb unter EV-Bester): 100 bb 16 % → 6 %, 60 bb 11 % → 6 %, 40 bb 9 % → 2 %; Rest v. a. Value-Untergrenzen bei 4-Bet/5-Bet-Jam.
- **All-in-Knoten exakt:** 4-Bet-Jam (bei `jam4`), 5-Bet-Jam, Call gegen Jam über Fold Equity + Equity mit Card Removal (`WM`, `EQ`), Fictitious Play (200 Iterationen, quadratisch gewichtet). Value-4-Bets callen den 5-Bet-Jam immer, Value-3-Bets callen knappe Jams (bis 3,5 % unter Pot Odds).
- `R(i, role, spr, p3)`: Realisierung je Handtyp (Position, suited, Verbundenheit, Kicker, Set-Implied-Odds), nähert sich bei kleinem SPR 1.
- Laufzeit `node sv/runrefs.js`: ca. 3–4 min für alle 20 Kombinationen, schreibt `sv/pre_out.json`; danach `python3 sv/insert_pre.py <html>`.
- Einzelspots ansehen: `node sv/refs.js N S o-k …` (z. B. `node sv/refs.js 9 40 0-3`).

### Plausibilität (9 Spieler, 100 bb)
- BTN gegen UTG: 3-Bet 3,9 %, Call 6,9 %. BB gegen BTN: 3-Bet 14 %, Call 47 % (Verteidigung ~61 %). SB gegen BTN: 3-Bet 15 %, Call 5 %.
- BTN gegen BB-3-Bet: 4-Bet 11 % (QQ+/AK + A5s–A2s/KJs/KTs gemischt), Call 38 %, Fold 51 %.
- 40 bb: 4-Bet = All-in, Jam-Ranges enthalten kleine Paare, AQo/AJo und Ass-Bluffs; AKo callt als Value-3-Bet den Jam (früherer Kritikpunkt LJ gegen UTG).

### Datenformat (unverändert)
- `PRE["N|S"] = { f: [RFI je Position 0..N-2], p: { "o-k": "openR,openC,v3R,v3C,v4R,v4C,v5C" } }`, RLE in 5-%-Schritten (`A`–`U`), Snap ≤ 5 % → 0, ≥ 95 % → 1.

### Abbildung in der App (`prePair`)
- Für `STACK ≥ 40` wird die nächstliegende Tiefe aus `PRE_D` genommen.
- Unter 40 bb laufen weiter `solveReshove` (15–39) und `solvePush` (<15). `rfi(p)` liefert dort die 40-bb-Lösung.
- **Wichtig:** Alle Chart-Aufrufe müssen in `at(eff, () => …)` stehen, damit die richtige Tiefe gilt.
- Wenn `j4` gilt:
  - `v3.aiEq = true`: All-in zählt wie die 4-Bet.
  - `v4 = {r: callVsJam, c: 0, callEq, contEq}`: All-in ist die Hauptaktion, Call ist gleichwertig.
  - `v5.c = ONE`: nach einer bindenden 4-Bet wird ein All-in immer gecallt.
- `jamCall(o,k)`: Call-Range gegen ein All-in. Bei `j4` ist das `v4.c`, sonst `v5.c` als Näherung.
- `jamCall4`: Call-Range des 4-Bettors gegen ein All-in. Bei `j4` immer Call (`ONE`).

### Plausibilität (9 Spieler, 100 bb)
- RFI: UTG 10 %, UTG+1 12, UTG+2 14, LJ 16,5, HJ 20, CO 26, BTN 36, SB 49 % (nur Raise oder Fold).
- BB gegen BTN: 3-Bet 14 %, Call 42 %.
- UTG gegen BTN-3-Bet bei 75 bb: 4-Bet mit AA und KK (AKs meist). Call mit AKo, QQ–66, AQs, AJs, ATs, KQs, KJs, QJs, JTs und AQo.

---

## 5. Bewertung (Lichess-artige Kategorien)

Die Kategorien von gut nach schlecht: 0 Bester Zug, 1 Guter Zug, 2 Ungenauigkeit, 3 Fehler, 4 Patzer.

### Preflop (`gradePre`, ab Version 42 nach EV-Verlust)
- EV je Aktion relativ zum Fold in bb: ab 40 bb `evNode(sp.node)` (Spielbaum Open → 3-Bet → 4-Bet → All-in mit denselben Formeln wie `sv/refs.js`: `eqVs`, `shareIn`, `realz`, Margen `MG`; Gegner spielen nach den Charts), darunter `sp.ev` aus `solvePush`/`solveReshove`. Jedes Chart-Objekt aus `prePair`/`rfiSpot` trägt `node={t,o,k,d}`.
- Aktion der Lösung (Häufigkeit ≥ 5 %): Verlust 0 → häufigste Aktion „Bester Zug“, sonst „Guter Zug“.
- Abweichung: Verlust = EV der besten Chart-Aktion − EV der gewählten Aktion (≥ 0). Grenzen `LOSSQ=[0.1,0.35,1]`: Guter Zug / Ungenauigkeit / Fehler / Patzer.
- Kleiner 3-Bet bei 15–39 bb (`raise3`): EV über `evSmall3` (Eröffner spielt mit `s3Cont` weiter = Call-Range gegen All-in, aufgefüllt bis Minimum Defense + 5 % nach Equity gegen deine All-in-Range; im Spiel nutzt der Gegner dieselbe Range). `ext.r3={h,v,os,t3,S}`.
- Open-Raise bei 15–39 bb: `evRfiShort` (Spieler dahinter nach `solveReshove`, du antwortest bestmöglich); Open-Jam über `solvePush(p).push.ev` (auch ab 40 bb). Iso-Spots: EV von Call für Raise/All-in (`isoSpot` übernimmt `ev`). Call nach eigenem kleinen 3-Bet: EV aus der Equity.
- Ohne EV-Modell bleibt nur Limp (Häufigkeit, Zeile „nicht berechnet“ plus EVs der übrigen Aktionen).
- Postflop zeigt dieselben zwei Zeilen („EV-Verlust“, „EV gegenüber Fold/Check“) zusätzlich zur Solver-Tabelle.
- Das Feedback zeigt bei jeder Entscheidung „EV-Verlust: X bb“ und „EV gegenüber Fold“ je Aktion (`evLine`, Ergebnisfeld `evv`). Ohne EV-Modell für die gewählte Aktion: „nicht berechnet“ plus EVs der übrigen Aktionen.
- Die alte Gleichsetzung von Call und All-in gegen 4-Bets (`contEq`) gilt im EV-Zweig nicht mehr, nur noch in der Häufigkeits-Bewertung.
- HUD „Ø bb verloren“ und Statistik enthalten auch Preflop (`ST.fn/fl`, `ST.dfn/dfl`, Log-Feld `l`).
- **Bekannt:** Das EV-Modell bevorzugt lineare 3-Bets; ein vollständiger Abgleich der Charts aufs Modell (`work/correct.js`-Ansatz) konvergiert nicht und würde die GTO-Struktur zerstören. Darum ist die Chart-Aktion der Maßstab, und Abweichungen, die das Modell für gleich gut hält, sind „Guter Zug“ (z. B. AKo-Fold gegen UTG-Jam bei 40 bb: Modell-EV ≈ 0).
- **Meine Charts:** wie bisher bessere von zwei Bewertungen (eigene Range nach Häufigkeit, Solver-Chart nach EV).

### Postflop
- Bewertet wird der EV-Verlust in % vom Pot (`solverQ`) mit Street-Gewichten `STREETM=[2.5,1.5,1]`.
- Ausnahme: kleine C-Bets bis 15 %.
- Das HUD zeigt den EV-Verlust in % vom Pot und Ø bb verloren.

### Weitere Regeln
- Entscheidungen, bei denen alle Optionen fast den gleichen EV haben, werden übersprungen.
- Drill-Spots, in denen jede Option richtig ist, werden verworfen: preflop in `newDrill(tries)`, postflop in `round()` über `allGood`/`spread`. Nativ wird dafür die fertige Lösung abgewartet (`job.settle()`), nicht das vorläufige Ergebnis nach 0,5 s (v51).

---

## 6. UI-Wünsche des Nutzers (bitte beibehalten)

- **Layout:** Auf dem PC zwei Spalten: rechts Einstellungen, Feedback und Chart, Aktionen unter dem Tisch. Auf dem Handy eine feste Aktionsleiste unten.
- **Preflop-Optionen:** bis zu 4 (Fold, Limp/Call, Raise/3-Bet/4-Bet, All-in). Postflop 2–7 Optionen inklusive 2,5×-Pot-Overbet.
- **Situations-Chips statt Fließtext** (`sitHTML`):
  - Position und „Gegen 3-Bet von X“ (rot).
  - „noch N hinter dir“ und „eff. X bb“ mit Balken. Hat ein Gegner weniger Chips: „X hat weniger“.
  - Benötigte Equity beim Call.
  - **Ein Blind ist kein Raise**, der Chip ist dann grau („Open-Raise · alle vor dir gefoldet“).
- **HUD je Street:** In Spielen und Drill zeigt eine Tabelle Preflop / Flop / Turn / River getrennt: Entscheidungen, Trefferquote, Serie (Rekord), Verlust vom Pot (nur postflop), Ø bb verloren. Daten in `ST.sb[m][street]` (`stAdd`, `hudTable`), m = 'p' Spielen / 'd' Drill.
- **Kurze Stacks:** Spieler, die noch nicht gefoldet haben und unter 10 bb sind, haben ein blaues Platzschild (`.pill.short`).
- **All-in-Spieler:** roter Rahmen am Platz, „All-in“ statt Stack und roter Einsatz-Chip. Die frühere „eff.“-Markierung am Platz wollte der Nutzer nicht.
- **Chart-Beschriftung bei Deckung:** Hast du mehr Chips als der Gegner, heißt die All-in-Aktion im Feedback „Raise auf X bb (POS All-in)“ (`AL` in `playHand`, `rlShow` im Drill).
- **Raise auf den Stack des Gegners:** Hat der Gegner weniger Chips als du, heißt der Knopf „Raise X bb“ mit dem Zusatz „POS ist dann All-in“, nicht „All-in“ (`AIo` in `playHand`, entsprechend in `newDrill`).
- **Drill:**
  - Knopf „Nächster Spot“, nach 5 Sekunden geht es automatisch weiter.
  - 16 Kästchen der letzten Spots in Grün/Gelb/Rot; ein Klick springt in den Rückblick.
  - Im Rückblick sind keine Aktionen möglich.
  - Kein gelbes Hinweisschild, stattdessen „Deine Wahl“ am gewählten Knopf.
  - Spots lassen sich optional zu Ende spielen.
- **Feedback:** Bei einem Fehler wird der Chart des Spots angezeigt, die eigene Hand ist im Chart markiert.
- **Stacks:** 3–100 bb, optional zufällige Stacks für alle Spieler. Eigener Stack wählbar: kurz 3–20, mittel 20–50, tief 50–100 bb.

---

## 7. Tests (Node + jsdom, Playwright)

| Datei | Prüft |
|---|---|
| `t11.js` | Dauerlauf Spielen und Drill über mehrere Einstellungen: Fehler, negative Stacks, Verzögerung |
| `t19.js` | Drill bis zum Ende spielen, Spot-Arten |
| `t23.js` | Pot- und Einsatz-Konsistenz in 3-Bet- und 4-Bet-Pots |
| `t26.js` | Angebotene Optionen und Bewertungen je Stack |
| `t31.js`, `t32.js` | Verlauf, Rückblick, Sperre, Tastatur |
| `t33.js` | Feedback-Texte und Charts |
| `t34.js` | Zufallsstacks, Raise-Labels „ist dann All-in“ |
| `sv/chk*.js` | Stichproben der Solver-Charts in der App, Equity von AKo gegen die Jam-Range |

Weitere Werkzeuge:

- `shot*.py`: Playwright-Screenshots. Chromium ist vorinstalliert.
- `sv/look.js N S o k [iter]`: zeigt alle Ranges eines Positionspaars direkt aus dem Solver.

Hinweis zu den Pfaden: Tests, `build.py` und die Solver-Scripts lesen und schreiben die HTML unter `/mnt/user-data/outputs/chip-compass.html`. In einer anderen Umgebung den Pfad anpassen.

Hinweis: Die Prüfung auf negative Stacks (`neg`) zählt `-` in den Platzschildern und muss „All-in“ ausnehmen. Das ist in den Tests schon so angepasst.

---

## 8. Bekannte Grenzen und offene Punkte

1. **Grenzen der Preflop-Charts:**
   - Postflop wird nur über Realisierung geschätzt; Value-/Bluff-Mengen und Bluff-Auswahl sind Regeln nach GTO-Vorbild, kein echtes Gleichgewicht.
   - Kein Multiway, keine Limps (SB nur Raise oder Fold), Squeeze nur als Marge.
   - Bei sehr engen Ranges (z. B. UTG gegen 3-Bet/4-Bet) kann der Jam-Call einzelner Hände knapp an den Pot Odds liegen und deshalb gemischt sein.
2. **Nicht EV-basiert:** Die Preflop-Bewertung geht nur nach Häufigkeit. Eine EV-basierte Bewertung wie postflop wäre konsistenter. Beispiel: BB 3-bettet 44 gegen BTN → „Patzer“, obwohl der EV-Verlust klein ist.
3. **Gegner vereinfacht:**
   - Spieler hinter einem Raise folden immer, es gibt keine Squeezes.
   - Im Drill nutzt der Gegner auf den frühen Streets eine Heuristik (`policy`).
4. **15–39 bb:** `solveReshove` schätzt Call-EVs mit pauschalen Realisierungsfaktoren (IP ca. 82 %, BB 68 %, SB 60 %, plus Spielbarkeit). Noch nicht auf den neuen CFR-Solver umgestellt.
5. **Postflop-Solver:**
   - Flop-Baum mit 8 Turnkarten, kein River-Betting (`riverBet` existiert, ist aber aus).
   - Läuft im Browser, also begrenzte Genauigkeit.
6. **Format der Nutzer-Rückmeldungen:** Der Nutzer schickt Screenshots aus der Spiel- oder Drill-Ansicht. Erst den Spot reproduzieren (Position, Stacks, Aktionen), dann mit `look.js` oder `chk*.js` die tatsächlich geladene Range prüfen, bevor man etwas ändert.

---

## 9. Arbeitsablauf für Änderungen

1. Die HTML bearbeiten (gezielte Ersetzungen, die Datei ist groß).
2. `python3 build.py` ausführen, das erzeugt beide Zips.
3. Die relevanten Tests ausführen: `node t11.js`, `t19`, `t23`, `t26`, `t31`, `t33`, `t34`. Sie müssen ohne Fehler (`errs []`) laufen.
4. Bei UI-Änderungen einen Playwright-Screenshot machen und ansehen.
5. Die HTML als Artifact veröffentlichen und beide Zips mitschicken.
6. Charts neu erzeugen: Parameter/Ranges in `sv/refs.js` ändern, `node sv/runrefs.js`, dann `python3 sv/insert_pre.py /pfad/chip-compass.html`. Vor `build.py` muss der Ordner `pwa/` existieren (`mkdir -p pwa`).
