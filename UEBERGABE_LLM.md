# Übergabe an ein anderes LLM: Chip Compass (Stand 27.12.2026, Version 158)

Dieses Dokument ist der Einstieg. Es sagt, was das Projekt ist, wie der Nutzer arbeitet, wie man in einer frischen
Umgebung baut und ausliefert, und was offen ist. **Seit Version 137 ist der Code neu geordnet.** Aufbau, Bau, Tests und eine Tabelle
„alter Name → neuer Name“ stehen in `UEBERGABE.md` (im Quellcode-Zip), Teil A. Teil B dort sind die Änderungen je Version,
Teil C die fachlichen Einzelheiten. Wo unten in Abschnitt 6 bis 8 noch alte Dateinamen stehen (`web/sv/…`, `tests3/…`, `main.cpp`), gilt diese Tabelle.
Im Zweifel gilt der Code.

---

## 1. Was das Projekt ist

Chip Compass (bis Version 102 „Poker-Trainer“) ist ein Trainer für No-Limit Hold'em Cash Game, möglichst nah an GTO,
in Funktionen an GTO Wizard angelehnt. Standard 9 Spieler (6–9 wählbar), Stacks 3–200 bb.

Bereiche der Oberfläche (Reiter oben):
- **Spielen**: ganze Hände gegen Solver-Gegner, jede Entscheidung wird bewertet. Zahnrad-Einstellungen (ab dem Flop spielen,
  Stack-Größe, zufällige Stacks, Gegner Solver/Freizeit, Position). „Freizeit-Tisch“ = Gegner wie Freizeitspieler.
- **Drill**: einzelne Spots (Preflop-Spots nach Typ und Position, Flop/Turn/River nach Pot-Art und Textur), Option
  „GTO + Population-Exploits“, „Preflop realistisch“ (Hände so oft wie im echten Spiel).
- **Charts**: Preflop-Charts (RFI, gegen Open, gegen 3-Bet, Cold-4-Bet), Raise/Call/Fold/All-in, 3–200 bb.
- **Review**: importierte Handhistorien (GGPoker-Textdateien) und eigene Hände nachrechnen.
- **Statistik** (neu in 147): Übersicht, Leaks mit Training, Hand-Matrix, Fortschritt, Streets, Hände. Trainer/Import und Chip-EV/ICM sind streng getrennt. Aufbau: UEBERGABE.md, Teil B, Version 147.

Drei Auslieferungen aus einer Quelle:
1. **PC-Programm** (Windows): `chip-compass.exe`, statisch mit MinGW gebaut, HTTP-Server auf 127.0.0.1:8377, öffnet den
   Browser, SQLite-Datenbank `poker_trainer.db`, nativer Solver (C++).
2. **Android-App** (`chip-compass.apk`, Paket `de.pokertrainer.app`): WebView + derselbe native Server als `libpokertrainer.so`,
   mitgelieferte Spot-Bibliothek `assets/spot-paket.db` (vorgerechnete Spots, damit das Handy nicht rechnen muss).
3. **Browser-Variante** (nur die HTML): JS-Solver als Ersatz, deutlich gröber (8 Turn-Karten, am Turn eine Bet-Größe,
   River ohne Bets, Grenzen am Flop ×2,5, C-Bet-Sonderregel). PC und Android nutzen den nativen Solver.

## 2. Der Nutzer und wie er arbeiten will (wichtig)

- Schreibt Deutsch (manchmal Englisch, kurze Nachrichten, Tippfehler, oft mit Screenshot). **Antworten auf Deutsch,
  kurz, ohne Code-Jargon.** Er ist Pokerspieler, kein Programmierer.
- Typische Anfragen: „warum ist das als Fehler gewertet?“, „warum kann ich hier nicht raisen?“, „kannst du X hinzufügen“.
  Bei Bewertungsfragen erst prüfen, ob die App recht hat (nachrechnen), dann ehrlich erklären oder korrigieren.
  Eigene Fehler offen zugeben (er rechnet nach).
- Ziel immer: **so nah an GTO wie möglich, aber nicht zu langsam.**
- **Jede Änderung = neue Version** (Zähler `VERSION` in `native/app/version.hpp`).
  Danach immer:
  1. Abschnitt „### Neu in Version N (…)“ oben in Teil B von `UEBERGABE.md` (vor der vorigen Version),
  2. kompletter Build (PC-Zip, APK),
  3. Quellcode-Zip,
  4. **die Dateien einzeln senden**: immer `chip-compass-pc.zip` und `chip-compass.apk` zum direkten Testen (ausdrücklich gewünscht: Zip statt EXE),
     dazu `chip-compass-quellcode.zip`,
  5. GitHub aktualisieren (siehe 5.).
- UI-Wünsche, die er geäußert hat: wenig Clutter, Einstellungen über Zahnrad-Fenster statt ausklappbarer Bereiche,
  Werte pro 100 Entscheidungen statt pro 100 Hände, Zahlen mit deutschem Komma.

## 3. Wo was liegt

GitHub: **https://github.com/marius1cramer/chip-compass** (öffentlich, Branch `main`), dort liegt der neue Aufbau (seit Version 137), Stand Version 169 (APK dort noch Version 143).
Neuester Stand: `chip-compass-quellcode.zip` im neuesten Ordner `version-N/` der Projektdateien. Aufbau (genauer in `UEBERGABE.md` A.1):

```
build.py        baut alles nach out/
web/            Oberfläche: index.html (Gerüst), css/, js/engine (Rechnen), js/app (Ansichten, icm/, freizeit/, review/), data/ (Charts, ICM), bundle.py
native/         Programm in C++: Makefile, app/ (Server, Datenbank, Aufträge), core/ (Solver, 3-Wege, Grafikkarte), android/ (Handy-App, Keystore)
werkzeuge/      Charts, ICM-Situationen, Kalibrierung und Spot-Bibliothek rechnen
tests/          run.py startet alles; seite/, programm/, solver/
UEBERGABE.md    ausführliche Übergabe mit Versionsgeschichte
```

**Privat (nie ins öffentliche Repo):** `native/android/poker-trainer.keystore` (Passwort `pokertrainer`, Alias im
build_apk.sh). Er steckt nur in `chip-compass-quellcode.zip`, das der Nutzer privat bekommt. Ohne denselben Keystore
lassen sich App-Updates nicht über die alte App installieren. Ebenfalls nicht ins Repo: `*.db` (Nutzerdaten).

**Aus Kompatibilität absichtlich alte Namen behalten:** Android-Paket `de.pokertrainer.app`, localStorage-Schlüssel
`pokertrainer-*`, Datenbank `poker_trainer.db`, Umgebungsvariablen `POKER_*`, `libpokertrainer.so`.
Das PC-Programm übernimmt beim ersten Start die alte Datenbank aus `../Poker-Trainer/` (`migrateOldFolder`).

## 4. Bauen in einer frischen Umgebung

Keine festen Pfade mehr, der Ordner kann überall liegen.

```bash
# 1) Werkzeuge
apt-get update && apt-get install -y mingw-w64 aapt android-sdk-platform-23 dalvik-exchange apksigner zipalign ninja-build librsvg2-bin mesa-vulkan-drivers
pip install --break-system-packages ziglang cmake      # zig = Android-Übersetzer, cmake für libomp
# außerdem nötig: g++, make, java, node, python3, rsvg-convert, Playwright (python) für die Tests

# 2) Quellen aus dem privaten Quellcode-Zip (enthält den Keystore!)
unzip chip-compass-quellcode.zip && cd chip-compass-quellcode && (cd web && npm install)

# 3) Spot-Bibliothek fürs Handy liegt nicht im Zip, aus der letzten APK holen (sonst ist die APK nur 1,5 statt 40 MB groß)
unzip -o <letzte>/chip-compass.apk assets/spot-paket.db -d native/android

# 4) Bauen
python3 build.py ui linux      # schnell: Oberfläche und Testprogramm (native/build/chip-compass)
python3 build.py               # alles nach out/: PC-Zip, APK, Quellcode-Zip, HTML (erstes Mal 15–20 min wegen libomp)

# 5) Testen
python3 tests/run.py           # oder einzelne: python3 tests/run.py seite icm_ft
```
Testprogramm von Hand starten: `POKER_DATA_DIR=/tmp/t POKER_NO_BROWSER=1 POKER_NO_SUPERVISOR=1 native/build/chip-compass`, dann
http://127.0.0.1:8377 (`/api/info` zeigt die Version). `POKER_UI_FILE=…` lädt eine andere HTML. Wine läuft in der Umgebung nicht,
die Windows-Fassung lässt sich nur bauen, nicht starten.

## 5. GitHub aktualisieren

Am 25.12.2026 auf Wunsch des Nutzers geschehen (Version 137 und 138, alter Aufbau ersetzt), am 26.12.2026 Version 139 bis 143, am 28.12.2026 Version 169. Ablauf:
```bash
cd <Klon von marius1cramer/chip-compass>
git rm -rq web native && cp -a <quellcode>/{build.py,web,native,werkzeuge,tests,UEBERGABE.md} .
find . -name "*.keystore" -not -path "./.git/*" -delete      # NIE den Keystore committen
git checkout HEAD -- web/logo/chip-compass-logo.png          # liegt nur im Repo (README-Bild)
cp out/chip-compass.apk out/chip-compass-pc.zip downloads/   # Versionszeile in downloads/LIESMICH.md anpassen
git add build.py web native werkzeuge tests UEBERGABE.md downloads   # gezielt, nicht -A
git commit -m "Version N: …"  &&  git push origin main
```
Vor dem Commit prüfen: `git diff --cached --name-only | grep -i "keystore\|\.db$"` muss leer sein.

## 6. Technik in Kürze

**Preflop** (`werkzeuge/charts/modell.js`, Ergebnis `web/data/preflop-charts.json`, auf 5-%-Schritte kodiert):
- Charts für 6–9 Spieler, 3–200 bb; RFI, gegen Open (Call/3-Bet), gegen 3-Bet (Call/4-Bet/All-in), gegen 4-Bet, Squeeze/Cold.
- EV-Modell mit Equity-Realisierung `R(i, Rolle, SPR, p3)`; gemessene Realisierung aus Solver-Kalibrierung
  (`werkzeuge/kalibrierung/tabelle.py` schreibt `web/data/realisierung.json`).
  In 4-Bet-Pots: `p3='c'` (Caller) bzw. `'a'` (4-Bettor), Messpunkte nach SPR (50/100/200 bb), nach Handgruppen geglättet.
- 4-Bet-Bluffs per Bisektion ins Gleichgewicht (`solveDown`, `BM`), Antwort auf 4-Bet mit `T.tau4`.
- Charts neu rechnen: `node werkzeuge/charts/rechnen.js [Stacks] [Spieler]`. Prüfen: `node werkzeuge/charts/dominanz.js` (0 Verstöße),
  `node werkzeuge/charts/pruefen.js`, `python3 tests/run.py chart_`.
- Bewertung preflop über Chart-Häufigkeit und EV-Abstand; Isolations-Raise gegen kurze All-ins (`isoNeed`).

**Postflop** (nativer Solver, `startSolveNative` in der HTML → `POST /api/solve`):
- Wurzel-Optionen = Menü der App: ohne Bet Check + Bets 10 % (mind. 1 bb), 33, 75, 125, 250 % Pot (am Turn/River
  33/50/75/125/250), All-in bis 4× Pot; gegen Bet Fold, Call, Raise 2,5× und 4×, All-in bis 3× (Pot+Call);
  nach Bet–Raise–Re-Raise nur noch All-in. Der Gegner hat dieselben Optionen.
- Unterhalb der Wurzel `configFor`: Flop-Spot (Normal) Flop 33/75 %, Turn 75 %, River 75 %, Raises nur All-in, max. 1 Raise,
  Turn-Karten gebündelt; Turn-Spot 50/100 % + Raise 75 %; River-Spot 33/75/125 % + Raise 75 %. All-in immer zusätzlich.
- Stopp: Ziel-Exploitability (Flop 1 %, Turn 0,5 %, River 0,3 %) oder Budget `NBUDGET=[15000,6000,2000]` ms
  (bei über 5 % bis doppelt so lang), Gegner `NVBUDGET`.
- Bewertung `solverQ` (Stufen Bester/Guter Zug, Ungenauigkeit, Fehler, Patzer): Verlust in % vom Pot gegen beste Aktion,
  Grenzen 0,5/1,5/5/15 % × `STREETM` (nativ Flop 1,2, Turn 1,1, River 1), Mischaktionen ≥ 15 % höchstens „Guter Zug“,
  ungenaue Rechnung (Expl > 3 %) bekommt Nachsicht `uncPot`.
- Population-Exploits (Drill-Option): Regeln im Solver (`setPop`, `POKER_POP_RULES`), Bewertung relativ zu GTO.

**Statistik/HUD**: Einträge in `LOG` (localStorage + SQLite), preflop `logPre`, postflop `logPost` (ab v114 mit `la`
= Aggressor der Vor-Street). `hudFromLog` berechnet VPIP/PFR/3-Bet/C-Bet usw.

## 7. Offene Punkte und bekannte Grenzen

1. **Flop-Benchmark (vom Nutzer angefragt, wartet auf seine Wahl).** Er wollte wissen, wie ungenau der Flop-Solver ist:
   App-Modus gegen genauen Modus derselben Engine, 50 Flops, BTN vs BB 100 bb, SRP und 3-Bet-Pot, je Flop 12 Spots
   (BB als Erster, BTN gegen jede Bet-Größe, BTN nach Check, BB gegen jede Bet-Größe), Kennzahlen EV-Verlust,
   Fehlbewertung, Schieflage, Bericht `bench/REPORT.md` + CSV, ein Befehl. **Der Ordner `bench/` ist verloren gegangen**
   (Umgebung ersetzt, nie gepusht) und müsste neu gebaut werden. Bauplan, falls er es will:
   - `bench/flopbench.cpp` bindet `native/core/solver.cpp` unverändert ein; App-Modus = `configFor` Flop Normal +
     `bundleTurn`, Ziel 1 %, Zwischenstände bei 5 % und 3 %; genauer Modus = alle 49 Turn-Karten, unterhalb der Wurzel
     Flop 33/75 % (+Raise ¾ Pot nur im 3-Bet-Pot), Turn/River 75 % + Raise ¾ Pot + All-in, max. 2 Raises, Ziel 0,3 %
     mit Plateau-Abbruch (< 5 % Verbesserung ab 300 Iterationen; die int16-Speicherung bleibt bei großen Bäumen bei
     0,35–0,55 % stehen).
   - Ranges aus `web/sv/refs.js` (9 Spieler, 100 bb, auf 5 % gerundet), spätere Spots wie in der App eingegrenzt
     (Gewicht × max(0,02; Häufigkeit)) mit der genauen Lösung; Menüs exakt wie `postflop()`; Bewertung = Port von `solverQ`.
   - Pilot-Ergebnis (3-Bet-Pot 5 Flops + SRP 1 Flop, 62 Spots): Ø EV-Verlust 0,35 % Pot, 8 % der Hände > 1 %,
     1 % > 5 %; Fehlalarm 2,5 %, übersehene Fehler 2,1 % (beide schon unter 5 %); mittlere/große Bets leicht
     unterschätzt (~1 % Pot); schlimmster Fall: Monster raisen gegen Bet statt Call (bis 21 % Pot).
     Der Bericht liegt beim Nutzer als `REPORT.md`.
   - Laufzeit hier (2 Kerne, 7 GB): 3-Bet-Pot ~19 min/Flop, SRP ~3,8 h/Flop (eine genaue SRP-Rechnung 72 min, 5 GB) →
     volles Testset ~205 h. Angebotene Varianten: (1) 3-Bet-Pot 50 Flops + SRP 10 Flops reduziert, (2) nur 3-Bet-Pot,
     (3) auf seinem PC mit `bash bench/run.sh`. **Er hat noch nicht geantwortet.**
2. Realisierungstabellen für Single-Raised- und 3-Bet-Pots stammen aus 16 handverlesenen Flops (zu viele tiefe,
   verbundene Boards; 65s wirkt dadurch besser). 4-Bet-Pots sind mit 80 repräsentativen Flops gemessen
   (`tools/flops80.py`). Neu messen kostet Stunden (SRP-Szenarien ~60–120 s pro Flop).
3. Tiefe Stacks (125–200 bb): 5-Bet ist im Modell immer All-in; Verteidigung gegen 4-Bets eher weit (Median ~77 % bei 200 bb),
   einzelne Wheel-Asse callen. Offenes Angebot an den Nutzer: echte (Nicht-All-in-)5-Bet für tiefe Stacks.
4. Small Blind gegen Big Blind: kleine Paare 5-betten gegen die SB-4-Bet oft All-in (Modell sagt: SB blufft viel), fragwürdig.
5. Browser-Variante nutzt den groben JS-Solver (siehe 1.); nur PC und Android sind „genau“.
6. Umgebung: Hintergrundprozesse werden kurz nach Ende einer Antwort gestoppt; lange Rechnungen (Charts ~30 min,
   Kalibrierung, Benchmark) nur laufen lassen, solange man aktiv daran arbeitet. Playwright-Tests mit der reinen HTML
   nutzen den langsamen JS-Solver (eine Flop-Hand kann 1–2 min dauern).

## 8. Letzte Versionen (Details in UEBERGABE.md)

| Version | Inhalt |
|---|---|
| 126 | Drill „Turnier (ICM)“: Preflop am Final Table, im Geld und auf der Bubble, 40 vorgerechnete Situationen, Kopf mit Platz nach Chips und Durchschnitts-Stack. Quellen `web/sv/icm_*.js`. |
| 127 | Turnier (ICM) auch im Tab „Spielen“ (ganze Hand, ab dem Flop in Chips), Preistabelle in Vielfachen vom Buy-in, 7 echte Preisverteilungen, 49 Situationen. Turnier nur am PC, nicht am Handy. Quellen `web/sv/icm_*`. |
| 128 | Turnier: „Nur ab dem Flop spielen“ im Tab „Spielen“; Tabelle aus dem Bild ersetzt durch den Auszahlungsschlüssel vom Foxwoods Casino (300 und 500 Spieler), jetzt 8 Verteilungen, 56 Situationen. |
| 129 | ICM-Prüfprotokoll (Zahnrad der Turnier-Auswahl, Datei speichern; nachrechnen mit `node web/sv/icm_check.js datei.json`); am Turniertisch bleiben alle Stacks auch nach dem Fold sichtbar. |
| 130 | Turnier: Final Table auch mit 2 bis 8 Spielern (Heads-up mit eigenen Regeln), Auswahl der Spielerzahl, jetzt 104 Situationen. |
| 131 | Statistik: Filter „Spieler am Tisch“ (9, 8–6, 5–3, Heads-up) für Übersicht, Preflop, Postflop und HUD; Postflop-Züge und Review speichern die echte Spielerzahl. |
| 132 | Tabelle „Je Street“ (Spielen, Drill, Freizeit-Tisch) nach Spielerzahl aufteilbar: Alle, 9, 8–6, 5–3, 2; auch im Drill Turnier (ICM). |
| 133 | Am PC heißt der Tab „Spielen“ jetzt „ICM“ (kein Cash Game, kein Freizeit-Tisch mehr dort; Handy unverändert). Solver rechnet ab dem Flop mit ICM statt Chips (Prozessor, Grafikkarte, Browser). |
| 134 | ICM: bei jedem Spot eine andere Auszahlung (72 neue Strukturen), neue Phase „Satellite“ mit 5 bis 25 gleich viel werten Tickets, ICM-Werte mit zwei Open-Source-Tools verglichen (stimmen überein). |
| 135 | Drill ab dem Flop blieb manchmal bei „Solver prüft den Spot …“ hängen (Rechnung von einer anderen verdrängt), jetzt wird neu gerechnet. |
| 142 | ICM-Kopf: verbleibende Spieler groß, Farbe nach Abstand zur Bubble im Verhältnis zum Feld (rot bis grün); Rückblick zeigt die richtige Auszahlungstabelle. |
| 143 | ICM preflop mit gemessenen Pot-Anteilen statt Schätzwerten, alle 258 Situationen neu gelöst (auf dem PC des Nutzers); ab dem Flop mit Grafikkarte 2- bis 3-mal genauer; Tische gleichmäßig besetzt (10 übrig = 5 und 5); Chart ohne Überschrift über der Auszahlung; Tests per Doppelklick (`chip-compass-test.zip`). |
| 144 | „Eigenes Turnier“ (Preise, Starter, Stacks eingeben, Preflop in der App rechnen, Ergebnisdatei laden), das Turnier des Nutzers ist fertig gerechnet dabei; Charts auch für alle Turnier-Situationen; Häufigkeit je Aktion und Anteil gespielter Hände über jedem Chart; Logo überall rund und als Vektorgrafik; Fenstertitel nur „Chip Compass“, mittig; `chip-compass-turnier-rechnen.zip` zum Rechnen per Doppelklick. |
| 145 | Knopf „Drill/ICM einstellen“ überall gleich groß, zeigt die vier Streets statt abgeschnittenem Text; scharfes Symbol in der Windows-Taskleiste (das Programm setzt es selbst, weil Edge nur ein grobes liefert); Logo-Fassung für kleine Größen überarbeitet |
| 146 | Option „Alle Hände zufällig“ (Standard aus) für ICM, ICM-Drill und Cash-Drill: Hände so oft wie beim echten Austeilen, auch klare Folds; Statistik-Filter „Nur zufällig ausgeteilte“; HUD auch für den ICM-Drill |
| 147 | Neue Statistik-Seite (`web/js/app/statistik/`), Verlauf wird nie mehr gekürzt, Push/Fold SB gegen BB selbst gerechnet, Lösungs-Import CSV/JSON. Offen: Quelle für Preflop-Lösungen (Entscheidung des Nutzers), Auszahlung für importierte Turniere eingeben. |
| 160 | Fehler-Export: Hände von vor Version 156 werden aus den gespeicherten Angaben Schritt für Schritt nachgestellt (`feAlt`), Board und Farben fehlen dort. Leere Statistik-Auswahl führt per Knopf zu den vorhandenen Händen. |
| 158 | „Eigenes Turnier“: Werte während der Rechnung geändert = Hinweis und „Neu rechnen“; Tische des alten Stands verfallen überall (`T.v` in der Kennung der Situation). |
| 157 | „Eigenes Turnier“ überarbeitet: Knopf fest oben rechts, Fenster schließt nicht mehr durch Klick daneben, Eingaben sofort als Entwurf gespeichert (`pokertrainer-turnier-entwurf`), ein Preisfeld je Platz, Vorlagen. Enthält 156 (Statistik und Fehler exportieren). |
| 156 | Export in der Statistik: Excel, CSV (`statistik/export.js`) und alle Fehler mit ganzer Hand History als Textdatei (`statistik/fehler-export.js`). `handverlauf.js` schreibt Trainer-Hände mit Fehler mit (`pokertrainer-hh1` …), erst ab 156. Farben und Handy-Hinweise der Statistik verbessert. |
| 151 | 1.000 Turnier-Flops werden auf dem PC im Hintergrund vorgerechnet (`web/js/app/icm/flops.js`), Lösung je Flop für alle Hände, Anhalten und Stand unter „Drill einstellen“; das 208-Tische-Turnier des Nutzers ist fest enthalten. |
| 141 | Tab „ICM“: Chart „Was du machen sollst“ und Range des Gegners, auf Wunsch schon vor der Entscheidung; Zahnrad-Knöpfe am PC oben neben „Einstellungen“; Drill ICM nach Positionen (z. B. BTN gegen BB). |
| 140 | ICM: neue Phase „Pre-Bubble“ (bis zum Geld müssen noch 10 % der gestarteten Spieler raus), 40 neue Situationen, jetzt 258. |
| 139 | „Warum?“ nach jeder Turnier-Entscheidung (Tab „ICM“ und Drill): Vergleich mit Chips, nötige Equity, Folds, Wert des Stacks. Ersetzt „So wird bewertet“ im Tab „ICM“. Quelle `web/js/app/icm/erklaerung.js`. |
| 138 | Platz auf allen Bildschirmgrößen besser genutzt (`web/css/bildschirme.css`: Laptop drei Spalten, große Monitore vergrößert, Tablet und Handy quer volle Breite); Knöpfe benannt und per Tastatur bedienbar, Zurücksetzen fragt nach |
| 137 | Code komplett neu geordnet, am Verhalten und an den Ergebnissen nichts geändert (Einzelheiten in UEBERGABE.md, Teil A). |
| 136 | Drill mit „Turnier (ICM)“: Street wählbar (Preflop, Flop, Turn, River), bisher nur Preflop. |
| 124 | Nur PC: Flop und Turn rechnen auf der Grafikkarte (am Flop knapp 7-mal so schnell), sonst Prozessor; Umschalter unter Für Fortgeschrittene. APK unverändert, noch v123. |
| 118 | Aufgeräumt (19 Dateien, toter Code/CSS), Review-Verlauf verdeckt Tisch nicht mehr, 3 Spalten ab 1700 px, eine Verlustzeile, HUD im Drill erklärt fehlende Werte |
| 119 | Drill: Bewertung und Lösung erst am Ende einer zu Ende gespielten Hand (Einstellung, Standard an), Auswertung aller Entscheidungen; `pop`/`real` bleiben gespeichert |
| 120 | Je-Street-Tabelle im Drill (Handy) und unter Statistik → HUD, WTSD/W$SD aus zu Ende gespielten Drill-Händen, HUD-Erklärtexte entfernt |
| 121 | Drill-Statistikzeile bleibt bei „Bewertung am Ende“ sichtbar (eingefroren bis Handende) |
| 122 | Hand-Auswertung: Überschrift jeder Einzelbewertung in ihrer eigenen Farbe (vorher Farbe der Gesamtwertung) |
| 123 | Tabelle „Je Street“: Klick auf „Entscheidungen“ wechselt zwischen alle / letzte 100 / letzte 500 je Street |
| 117 | Ab dem Flop: Aktionen mit ≥ 15 % Solver-Häufigkeit (`MIXF`) zählen mit 0 bb Verlust als Bester Zug |
| 116 | PC: ab 1500 px drei Spalten (Tisch, Bewertung, Chart/Range bzw. Verlauf), kompakter Kopf bei niedrigen Fenstern, Charts/Statistik breiter |
| 115 | Bedienung: Kurzbewertung in der Handy-Leiste, Aktionsleiste am Laptop fest, kompakte Statistik über dem Tisch, Stack-Wahl in Charts, Fortgeschrittene Einstellungen eingeklappt, pro 100 Entscheidungen, Hilfetexte nativ, leeres Review; Spot-Paket 4.685 Spots (APK ~40 MB) |
| 114 | Chip „Open-Raise-/3-Bet-/4-Bet-/Limp-Pot · Aggressor“ ab dem Flop; Turn-C-Bet im HUD nur nach Bet auf der Vor-Street, Karten nennen Zahl der Entscheidungen; Postflop-Drill-Infozeile ohne Pot/Preflop-Text |
| 113 | All-in nach Bet–Raise–Re-Raise; Situations-Chip „raist auf …“ |
| 112 | „Ab dem Flop spielen“ in Spielen (Preflop automatisch nach Chart, nur Hände, die den Flop sehen) |
| 111 | Isolations-Raise gegen kurzen All-in nach nötiger Equity (<25 % nur All-in, 25–33 % beides, >33 % Raise) |
| 110 | 4-Bet-Antworten stabil (Bisektion der Bluffs, Glättung, 200-bb-Messung) |
| 109 | 4-Bet-Pots mit Solver gemessen; Einstellungen per Zahnrad-Fenster |
| 108 | Min-Bet fair, längere Rechnung bei Ungenauigkeit, Nachsicht `uncPot` |
| 107 | Gegner mit denselben Bet-/Raise-Optionen wie der Spieler |
| 106 | Flop-Bet 10 % (min. 1 bb) statt ½ Pot |
| 104/105 | Study entfernt; Drill „GTO + Population-Exploits“ (Exploit-Bewertung relativ zu GTO) |
| 103 | Umbenennung in Chip Compass, Logo |
| 102 | Charts für 125/150/175/200 bb |

## 9. Checkliste für die nächste Änderung

1. Code ändern (`web/js`, `web/css`, `native`), Test in `tests/` ergänzen oder anpassen.
2. `VERSION` in `native/app/version.hpp` erhöhen, Abschnitt oben in Teil B von `UEBERGABE.md`.
3. `python3 build.py ui linux`, passende Tests laufen lassen; bei Chart-Änderungen Dominanz und Stimmigkeit prüfen.
4. `python3 build.py`, APK-Größe prüfen (~40 MB), Dateien nach `version-N/` in die Projektdateien legen und einzeln senden.
5. GitHub nur nach Zustimmung des Nutzers, ohne Keystore und ohne `*.db`.
6. Dem Nutzer kurz auf Deutsch sagen, was sich ändert und warum, ohne Code-Begriffe.
