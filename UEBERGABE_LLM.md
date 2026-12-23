# Übergabe an ein anderes LLM: Chip Compass (Stand 22.12.2026, Version 123)

Dieses Dokument ist der Einstieg. Es sagt, was das Projekt ist, wie der Nutzer arbeitet, wie man in einer frischen
Umgebung baut und ausliefert, und was offen ist. Die Einzelheiten jeder Version stehen in `UEBERGABE.md` (Abschnitte
„Neu in Version …“, neueste oben). Achtung: Die Abschnitte 1–9 am Ende von `UEBERGABE.md` stammen teils aus Version 40–72
und sind an manchen Stellen veraltet (z. B. Zeilenzahlen, Bet-Größen, „8 Turn-Karten“ gilt nur für den Browser-Solver).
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
- **Statistik**: Trefferquote, Ø bb verloren je Entscheidung (Preflop/Flop/Turn/River), HUD-Werte aus eigenen Händen.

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
- **Jede Änderung = neue Version** (Zähler in `native/app/main.cpp`, `static const char* VERSION = "123";`).
  Danach immer:
  1. Abschnitt „### Neu in Version N (…)“ oben in `UEBERGABE.md` (unter „## 0“, vor der vorigen Version),
  2. kompletter Build (PC-Zip, APK),
  3. Quellcode-Zip,
  4. **die Dateien einzeln senden**: immer `chip-compass-pc.zip` und `chip-compass.apk` zum direkten Testen (ausdrücklich gewünscht: Zip statt EXE),
     dazu `chip-compass-quellcode.zip`,
  5. GitHub aktualisieren (siehe 5.).
- UI-Wünsche, die er geäußert hat: wenig Clutter, Einstellungen über Zahnrad-Fenster statt ausklappbarer Bereiche,
  Werte pro 100 Entscheidungen statt pro 100 Hände, Zahlen mit deutschem Komma.

## 3. Wo was liegt

GitHub: **https://github.com/marius1cramer/chip-compass** (öffentlich, Branch `main`). Aufbau:

```
web/chip-compass.html   die gesamte Oberfläche (~4500 Zeilen, Vanilla JS, kein Framework), MASTER der UI
web/sv/refs.js          Preflop-Chart-Generator (Modell, Realisierung, Gleichgewichte) – erzeugt die Charts
web/sv/runrefs.js, rundeep.js, insert_pre.py, chk_dom.js   Charts neu rechnen und in die HTML einsetzen
web/build.py            baut alles (PC-HTML, Exe, APK, Zips)
web/logo/               Logo-Generator (make_logo.py) und SVGs
native/app/main.cpp     Server: HTTP-API, SQLite, Solver-Jobs, configFor (Bet-Größen), Budgets
native/core/solver.cpp/.hpp   Heads-up-Postflop-Solver (Discounted CFR, voller Baum, int16-Speicher)
native/core/solver3.cpp       3-Wege-Solver
native/android/         Android-Projekt, build_apk.sh, Keystore (NICHT im öffentlichen Repo)
native/tools/           calib.cpp (Kalibrierung), eqr_table.py, apply_eqr.py, scenarios*.js, flops80.py, embed.py
native/calib/           Kalibrierdaten (eqr.json = Realisierungstabellen), Szenarien, Ergebnisse
native/tests3/          Tests (Playwright/Python, Node, C++), je Version meist einer: t_<thema>.py
downloads/              fertige chip-compass.apk und chip-compass-pc.zip + LIESMICH.md (Versionszeile)
UEBERGABE.md            ausführliche Übergabe mit Versionsgeschichte
```

**Privat (nie ins öffentliche Repo):** `native/android/poker-trainer.keystore` (Passwort `pokertrainer`, Alias im
build_apk.sh). Er steckt nur in `chip-compass-quellcode.zip`, das der Nutzer privat bekommt. Ohne denselben Keystore
lassen sich App-Updates nicht über die alte App installieren. Ebenfalls nicht ins Repo: `*.db` (Nutzerdaten).

**Aus Kompatibilität absichtlich alte Namen behalten:** Android-Paket `de.pokertrainer.app`, localStorage-Schlüssel
`pokertrainer-*`, Datenbank `poker_trainer.db`, Umgebungsvariablen `POKER_*`, `libpokertrainer.so`.
Das PC-Programm übernimmt beim ersten Start die alte Datenbank aus `../Poker-Trainer/` (`migrateOldFolder`).

## 4. Bauen in einer frischen Umgebung (am 19.12.2026 so erfolgreich gemacht)

Die Build-Skripte erwarten feste Pfade: Web-Quelle in `/home/claude/src`, native Quelle in `/home/claude/pt`,
die **Master-UI in `/mnt/user-data/outputs/chip-compass.html`**, Arbeitsordner für Android `/home/claude/and`.

```bash
# 1) Werkzeuge
apt-get update && apt-get install -y mingw-w64 aapt android-sdk-platform-23 dalvik-exchange apksigner zipalign ninja-build
pip install --break-system-packages ziglang cmake      # zig = Android-Crosscompiler (arm64), cmake für libomp
# vorhanden sein müssen außerdem: g++, java, node, python3, rsvg-convert, zip, Playwright (python) für Tests

# 2) Quellen aus dem privaten Quellcode-Zip (enthält den Keystore!) oder aus dem Repo + Keystore
unzip chip-compass-quellcode.zip -d /home/claude/qz
cp -a /home/claude/qz/chip-compass-quellcode/web    /home/claude/src
cp -a /home/claude/qz/chip-compass-quellcode/native /home/claude/pt
cp /home/claude/qz/chip-compass-quellcode/UEBERGABE.md /home/claude/src/UEBERGABE.md
mkdir -p /home/claude/src/pwa /home/claude/src/desk /home/claude/pt/ui /home/claude/pt/build
cd /home/claude/src && npm install                       # Schriften (@fontsource) für die eingebettete HTML
cp /home/claude/src/chip-compass.html /mnt/user-data/outputs/chip-compass.html   # falls die Master-UI fehlt

# 3) Spot-Bibliothek für Android: liegt NICHT im Quellcode-Zip (11 MB). Aus der letzten APK holen:
mkdir -p /home/claude/pt/android/assets
unzip -o downloads/chip-compass.apk assets/spot-paket.db -d /tmp/x && mv /tmp/x/assets/spot-paket.db /home/claude/pt/android/assets/
#    Ohne sie wird die APK nur ~1,5 MB statt ~40 MB groß (seit v115: 4.685 Spots, 124 MB) und die Handy-App muss alles selbst rechnen.

# 4) Bauen (erstes Mal ~15–20 min, weil build_apk.sh LLVM für libomp klont und baut; danach ~5–8 min)
cd /home/claude/src && python3 build.py
#    Ergebnis: /mnt/user-data/outputs/chip-compass-pc.zip, chip-compass.apk
```

Linux-Testprogramm (gleicher Code wie die Exe):
```bash
cd /home/claude/pt && g++ -O3 -march=x86-64-v2 -fopenmp -std=c++17 -Iapp -o build/chip-compass \
  app/main.cpp core/solver.cpp core/solver3.cpp build/ui_html.cpp build/sqlite3_linux.o -lpthread
# Start ohne Browser, eigener Datenordner, ohne Wächter; Tests in einem eigenen Netz-Namensraum (unshare -n, lo hochfahren):
POKER_DATA_DIR=/tmp/t POKER_NO_BROWSER=1 POKER_NO_SUPERVISOR=1 ./build/chip-compass   # → http://127.0.0.1:8377, /api/info
# POKER_UI_FILE=… lädt eine andere HTML (z. B. pt/ui/index.html mit ptNative-Einbindung aus dem QUICK-Build)
```
`QUICK=1 python3 build.py` baut nur die UI. Wine läuft in der Sandbox nicht; Windows-spezifisch sind nur Sockets,
Pfade und Browserstart.

Quellcode-Zip: Ordner `chip-compass-quellcode/` mit `web/`, `native/` (inkl. Keystore), `UEBERGABE.md`; vorige Version
kopieren, geänderte Dateien ersetzen, `zip -qr -X /mnt/user-data/outputs/chip-compass-quellcode.zip chip-compass-quellcode`.

## 5. GitHub aktualisieren

```bash
cd <Klon von marius1cramer/chip-compass>
rm -rf web native && cp -a <quellcode>/web web && cp -a <quellcode>/native native
find web native -name "*.keystore" -delete            # NIE den Keystore committen
git checkout web/logo/chip-compass-logo.png          # liegt nur im Repo (README-Bild)
cp <quellcode>/UEBERGABE.md . ; cp chip-compass.apk chip-compass-pc.zip downloads/
sed -i '1s/Version 122/Version 123/' downloads/LIESMICH.md
git add web native UEBERGABE.md downloads            # gezielt, nicht -A (keine Arbeitsordner mitnehmen)
git commit -m "Version N: …"  &&  git push origin main
```
Vor dem Commit prüfen: `git diff --cached --name-only | grep -i "keystore\|\.db$"` muss leer sein.

## 6. Technik in Kürze

**Preflop** (`web/sv/refs.js`, Ergebnis als Tabellen `PRE` in der HTML, auf 5-%-Schritte kodiert):
- Charts für 6–9 Spieler, 3–200 bb; RFI, gegen Open (Call/3-Bet), gegen 3-Bet (Call/4-Bet/All-in), gegen 4-Bet, Squeeze/Cold.
- EV-Modell mit Equity-Realisierung `R(i, Rolle, SPR, p3)`; gemessene Realisierung aus Solver-Kalibrierung
  (`native/calib/eqr.json` → `tools/apply_eqr.py` schreibt `EQR_T`/`eqrMeas` in refs.js **und** HTML).
  In 4-Bet-Pots: `p3='c'` (Caller) bzw. `'a'` (4-Bettor), Messpunkte nach SPR (50/100/200 bb), nach Handgruppen geglättet.
- 4-Bet-Bluffs per Bisektion ins Gleichgewicht (`solveDown`, `BM`), Antwort auf 4-Bet mit `T.tau4`.
- Charts neu rechnen: `node sv/runrefs.js` → `python3 sv/insert_pre.py <html>`; tiefe Stacks `node sv/rundeep.js` →
  `python3 sv/insert_pre.py --merge sv/pre_deep.json <html>` (zusammen ~25–30 min). Prüfen: `node sv/chk_dom.js <Stack>`
  (0 Dominanz-Verstöße), `tests3/t_stimm.py` (Chart ↔ EV-Modell), `tests3/t_p4b.py` (Antworten auf 4-Bets).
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

1. Code ändern (UI: `/mnt/user-data/outputs/chip-compass.html` ist Master; nach `web/` im Repo kopieren).
2. Test schreiben/ausführen (`native/tests3/t_<thema>.py`), bei Chart-Änderungen Dominanz und Stimmigkeit prüfen.
3. `VERSION` erhöhen, Abschnitt in `UEBERGABE.md`, `python3 build.py`, APK-Größe prüfen (~40 MB mit Spot-Bibliothek seit v115).
4. Linux-Programm bauen und kurz starten (`/api/info` zeigt die neue Version).
5. Quellcode-Zip bauen (mit Keystore), drei Dateien einzeln senden, GitHub aktualisieren (ohne Keystore).
6. Dem Nutzer kurz auf Deutsch sagen, was sich ändert und warum, ohne Code-Begriffe.
