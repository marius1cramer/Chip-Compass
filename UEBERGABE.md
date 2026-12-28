# Übergabe: Chip Compass, früher Poker-Trainer (Preflop-Charts, Drill, Turnier/ICM, Postflop-Solver)

Dieses Dokument richtet sich an ein anderes LLM oder einen Entwickler. Teil A beschreibt den heutigen Stand (seit Version 137 neu geordnet),
Teil B sind die Änderungen je Version (neueste oben), Teil C sind fachliche Einzelheiten (Charts, Bewertung, Wünsche des Nutzers).
In den Abschnitten zu Version 136 und älter stehen noch die alten Dateinamen, die Übersetzung steht in A.6.

---

## A. Aufbau seit Version 137

### A.1 Ordner

```
build.py            baut alles nach out/ (Aufruf und Werkzeuge stehen oben in der Datei)
web/                Oberfläche, Vanilla JS ohne Framework
  index.html        Gerüst mit den Ansichten; <!-- @css … -->, <!-- @js … -->, <!-- @data … --> sagen, was in welcher Reihenfolge hineinkommt
  bundle.py         setzt daraus die eine HTML zusammen (Browser-Fassung; build.py macht daraus auch die Fassung für PC und Handy)
  css/              grundlagen, layout, tabellen, bereiche, handy-lite, bildschirme (Platz je Bildschirmgröße, lädt als letztes)
  data/             preflop-charts.json, equity-169, realisierung.json, icm-situationen.json, icm-potanteil.json, icm-turnier.json (alles gerechnet, nicht von Hand ändern)
  js/engine/        Rechnen ohne Oberfläche: ranges (Charts und Zugriff), preflop-ev, preflop-kalt (Cold-Spots), kurzstack (Push/Fold, 15–39 bb),
                    postflop-solver (Browser-Ersatz), population
  js/app/           Oberfläche: basis (Karten, Tisch, Hilfen), navigation, einstellungen, bewertung, spielen, postflop (gemeinsamer Ablauf ab dem Flop),
                    postflop-optionen, drill-* (Auswahl, Preflop, Postflop, 3-Wege), solver-anbindung, andere-hand (Klick auf Hände im Chart), spot-bibliothek, flops-rechnen (Knopf „Flops rechnen“), konzepte (Muster in den Fehlern, rechnet ohne Oberfläche), konzept-drill (Training daraus), verlauf, charts,
                    fehlerstatistik (Verlauf LOG), gegner-range; Unterordner statistik/ (daten, pushfold, loesungen rechnen ohne Oberfläche; diagramme, export, training, auswertung (Fenster nach dem Training), seite), freizeit/, icm/ (engine und loesen = Rechnen, flops = 1000 Flops vorausrechnen, erklaerung = „Warum?“, turnier* = „Eigenes Turnier“, charts), review/
  js/pc-start.js    nur PC und Handy: Verbindung zum Programm (Speichern, nativer Solver)
  pwa/, logo/       installierbare Browser-App, Logo-Generator
native/             Programm in C++17 (Windows, Linux zum Testen, Android)
  Makefile          Linux und Windows, je Datei ein Objekt
  app/              main (Start), http, api (Adressen), jobs (Warteschlange, Prioritäten), solve_hu / solve_3way (Auftrag lesen, rechnen),
                    gpu_guard (Absturzschutz Grafikkarte), db, library (Spot-Bibliothek), platform (Windows/Linux/Android), version.hpp
  core/             cards, cfr.hpp (gemeinsame Bausteine), solver.cpp (Rechnen), solver_tree.cpp (Baum), solver_population.cpp, solver3 (3-Wege), gpu
  android/          build_apk.sh, MainActivity (Oberfläche), SolverProcess (startet das Programm), res/, Keystore (privat!)
werkzeuge/          Rechnungen, die Daten für web/data liefern
  app.js            lädt web/js in Node, alle Werkzeuge rechnen damit genau wie die App
  charts/           modell.js (Chart-Modell, früher refs.js), rechnen.js, groessen.js (andere Open-Größen, breiten.json), limp.py (SB-Limp), pruefen.js, dominanz.js
  preflop-rechner/  eigener Preflop-Solver in C++ (2 bis 9 Spieler oder --blinds = nur SB gegen BB mit Limp; --open = Größe des Raises)
  icm/              laden.js, loesen.js, rechnen.js, uebernehmen.js, reihenfolge.js (stimmt die Reihenfolge der Hände?), protokoll_pruefen.js (rechnet ein Prüfprotokoll der App nach)
  kalibrierung/     messen.sh/.cpp, szenarien*.js, tabelle.py (schreibt realisierung.json), daten/ (Messwerte); für ICM messen_icm.sh/.cpp, szenarien_icm.js,
                    tabelle_icm.py (schreibt icm-potanteil.json), daten_icm/
  pc-rechnen/       Zips zum Rechnen auf dem Windows-PC: alle Situationen (start.js) oder ein eigenes Turnier (turnier.js, turnier.txt)
  pc-test/          Zip zum Testen auf dem Windows-PC
  spot_paket.py     Spot-Bibliothek für das Handy vorrechnen
tests/              run.py (startet alle), cc.py (gemeinsame Hilfen), seite/, programm/, solver/, daten/
```

Alle JS-Dateien werden zu einem Skript zusammengesetzt und teilen sich einen Namensraum: kein import/export, die Reihenfolge in `index.html` zählt
für alles, was beim Laden sofort läuft.

### A.2 Bauen
```
cd web && npm install                 einmalig (Schriften)
python3 build.py ui                   out/chip-compass.html und die Fassung für PC/Handy
python3 build.py linux                native/build/chip-compass (für die Tests)
python3 build.py                      zusätzlich PC-Zip, APK und Quellcode-Zip nach out/
```
Welche Programme nötig sind, steht oben in `build.py` und `native/android/build_apk.sh`. Die Spot-Bibliothek fürs Handy
(`native/android/assets/spot-paket.db`, 124 MB) liegt nicht im Quellcode-Zip: aus der letzten APK holen
(`unzip chip-compass.apk assets/spot-paket.db -d native/android`). Ohne sie ist die APK nur etwa 1,5 MB statt 40 MB groß und das Handy muss alles selbst rechnen.
Windows lässt sich hier nur bauen, nicht starten (Wine läuft in der Umgebung nicht).

### A.3 Tests
`python3 tests/run.py` startet alles, `python3 tests/run.py seite|programm|solver` einen Teil, `python3 tests/run.py icm_ft hud` einzelne Tests.
Jeder Test bekommt einen eigenen Netzraum und einen leeren Datenordner, mehrere laufen gleichzeitig (`-j`). Ein älterer Stand lässt sich mit
`--html` und `--exe` prüfen. Nicht mehr gleichzeitig starten, als der Rechner Kerne hat: Die Tests spielen echte Hände und warten auf den Solver,
bei Überlast laufen sie in Zeitgrenzen.

### A.4 Daten neu rechnen
- Charts: `node werkzeuge/charts/rechnen.js [Stacks] [Spieler]` (`--pruefen` vergleicht nur mit den vorhandenen Daten), danach `node werkzeuge/charts/dominanz.js` (0 Verstöße) und `node werkzeuge/charts/pruefen.js`.
- Andere Open-Größen: `node werkzeuge/charts/groessen.js` (~1 h auf einem Kern, Teile gleichzeitig möglich) nach jeder Änderung an modell.js. Die Breiten in `breiten.json` kommen aus
  `preflop-rechner --open 3 --stack 100 --ziel 40` (Anteil geöffneter Hände je Position geteilt durch den bei 2,5 bb).
- SB-Limp: `preflop-rechner --blinds --stack 100 --ziel 30` je Stack (unter 40 bb `--open 2`), dann `python3 werkzeuge/charts/limp.py …blinds.csv`.
- Realisierung: `werkzeuge/kalibrierung/messen.sh`, dann `python3 werkzeuge/kalibrierung/tabelle.py`, danach die Charts.
- Mitgeliefertes Turnier des Nutzers: `node werkzeuge/pc-rechnen/turnier.js` mit seiner `turnier.txt` (seit 151: 208 Tische), Ergebnis mit `id: "e1"` nach `web/data/icm-turnier.json`.
- ICM-Situationen: `node werkzeuge/icm/rechnen.js <Teil> <Teile>` (mehrere Teile gleichzeitig), dann `node werkzeuge/icm/uebernehmen.js`. Vorhandene Situationen behalten
  Stacks und Auszahlung aus `web/data/icm-situationen.json` (maßgeblich), nur die Lösung wird neu gerechnet. Danach `node werkzeuge/icm/reihenfolge.js`.
- Wert eines Calls bei ICM: `werkzeuge/kalibrierung/messen_icm.sh` (~2 h), `python3 werkzeuge/kalibrierung/tabelle_icm.py --pruefen`, danach alle ICM-Situationen.

### A.5 Arbeitsablauf für eine Änderung
1. In `web/js`, `web/css` oder `native` ändern, Test dazu in `tests/` ergänzen.
2. `VERSION` in `native/app/version.hpp` erhöhen, unter Teil B „### Neu in Version N (…)“ ganz oben eintragen.
3. `python3 build.py ui linux`, passende Tests, dann `python3 build.py`.
4. Prüfen: `/api/info` zeigt die neue Version, APK etwa 40 MB, Quellcode-Zip ohne `*.db`.
5. Nie ins öffentliche Repo: `native/android/poker-trainer.keystore`, `*.db`.
Absichtlich alte Namen (Kompatibilität): Android-Paket `de.pokertrainer.app`, `pokertrainer-*` im localStorage, `poker_trainer.db`, `POKER_*`, `libpokertrainer.so`.

### A.6 Wo ist was hingekommen
| bis Version 136 | ab Version 137 |
|---|---|
| `web/chip-compass.html` (alles in einer Datei) | `web/index.html`, `web/css`, `web/js`, `web/data` |
| `web/build.py`, `native/build.sh` | `build.py`, `native/Makefile` |
| BOOT-Skript in build.py | `web/js/pc-start.js` |
| `native/app/main.cpp` | `native/app/*.cpp` |
| `web/sv/refs.js`, `runrefs.js`, `rundeep.js`, `insert_pre.py` | `werkzeuge/charts/modell.js`, `rechnen.js` |
| `web/sv/chk_dom.js`, `tests3/t_stimm.py` | `werkzeuge/charts/dominanz.js`, `tests/seite/chart_stimmigkeit.py` |
| `web/sv/icm_engine.js`, `icm_solve.js`, `insert_icm.py`, `icm_check.js` | `web/js/app/icm/engine.js`, `werkzeuge/icm/*` |
| `native/tools/calib.cpp`, `eqr_table.py`, `apply_eqr.py`, `native/calib/` | `werkzeuge/kalibrierung/` |
| `native/tests3/t_*.py` | `tests/seite`, `tests/programm`, `tests/solver` |
| `web/sv/pre.js` (alter Chart-Solver), Study-Ansicht im Solver | entfernt (unbenutzt) |

---

## B. Änderungen je Version

### Neu in Version 169 (mehrere Spieler gehen bei All-ins mit)
Wunsch des Nutzers: Es sollen realistisch 3 bis 5 Spieler in einem Pot sein können, auch bei ICM. Erster Teil: gespielte Hände, sobald jemand All-in ist.
- `app/mitgehen.js`: `sidePots` (beliebig viele Spieler), `mitEV` (EV eines Calls gegen mehrere All-ins, 1500 simulierte Hände, Spieler mit offener Entscheidung über `mit`), `mitspieler` (Ablauf am Tisch, gemeinsam für `playHand` und `icmPlay`).
- Cash: nach deinem Open-Shove, nach einem All-in gegen deinen Raise, nach deinem All-in gegen einen Raise und gegen einen Open-Shove. Der erste Mitgeher spielt nach den Ranges der Lösung (`gegenJam`, `solvePush`, `solveReshove`), jeder weitere callt, wenn sein EV gegen alle bisherigen positiv ist. Geht hinten jemand über dich All-in, entscheidest du noch einmal.
- Turnier: dieselben Stellen, gerechnet in Preisgeld (`wertICM`), gegen ein All-in mit den Strategien aus `icmIso`. Platz und Tickets zählen jetzt auch, wenn in einer Hand mehrere ausscheiden.
- Unverändert: Die gelösten Charts und EVs, die Situationen und alle gespeicherten Flops. In der Bewertung deiner Entscheidung gilt weiter „höchstens einer dahinter“. Mit normalem Raise, Call oder 3-Bet (niemand All-in) antwortet weiter nur ein Spieler. Dafür fehlen Ranges; sie liefert der Preflop-Rechner 3.
- Preflop-Rechner 3 (`werkzeuge/preflop-rechner`): bis 9 Spieler, 15 bis 250 bb, bis 5 Spieler am Flop, unter 40 bb Open 2 bb, kleine 3-Bet und All-in. Pots mit mehreren Spielern teilen sich ab dem Flop Tabellen nach Positionsgruppe (`amFlop`). Klar schlechte Züge werden nur jedes zehnte Mal gerechnet und zehnfach gezählt (`--genau` schaltet das ab). Zweite Ausgabe `…-mehr.csv`: Open + Call, Open + 3-Bet kalt, Squeeze und die All-in-Zweige. Startdatei `Preflop rechnen.bat` rechnet 15 Stacks in zwei Durchgängen.
- Danach zu tun: Ergebnisse als neue Cash-Charts einbauen. Dabei werden gespeicherte Cash-Flops ungültig, deren Ranges sich ändern; vorher den Nutzer fragen.
- Test: `tests/seite/mitgehen.py`.

### Neu in Version 168 (Spieler hinter dir gegen ein All-in)
Meldung des Nutzers: „warum sagt der solver call und raise sind gleich gut … es muss zumindest miteinberechnet werden“ (77 am BTN gegen 10 bb All-in vom LJ, SB 4 bb und BB 20 bb dahinter).
- Fehler vorher: Im Cash Game kam der EV des Calls aus `solvePush().call` (nur du gegen den All-in), Raise und All-in bekamen in `isoSpot` denselben EV kopiert, die Aufteilung 70 % All-in / 30 % Call war fest eingetragen. Die Spieler dahinter fehlten in allen Zahlen.
- Jetzt `gegenJam(o, h, stk, isz)` in `engine/kurzstack.js`: Call, Raise und All-in werden zusammen gelöst, jeder Spieler dahinter foldet, geht mit (auch mit kleinerem Stack, Side Pots) oder geht über dich All-in, du antwortest darauf. Beispiel oben: Call und All-in je etwa +0,1 bb statt +0,51 bb.
- Vereinfacht: höchstens ein Spieler dahinter geht mit, nach einem Overcall wird durchgecheckt, Equity zu dritt aus den Equitys zu zweit. Gegen eine Simulation mit denselben Strategien bis etwa 0,15 bb genau. Die Range des All-ins kommt weiter aus `solvePush`.
- `jamSpot` (verlauf.js) wählt die Raise-Größe und gilt für Drill und „Spielen“, Review und Charts (`baseOpen` unter 15 bb) nutzen `gegenJam` direkt. Raise/All-in gibt es nur noch, wenn hinten jemand mehr hat als der All-in, sonst wäre es dasselbe wie ein Call.
- Zwei Raise-Größen: `sp.kl = 'allin'`, `sp.k` = Anteil des All-ins, der Rest von `sp.r` ist der kleine Raise (`zweiRaises`). `isoSpot`, `isoBig` und `isoBigOK` sind entfallen.
- Unter der Bewertung steht, wie oft hinter dir noch jemand mitgeht (`jamNote`, `sp.weiter`).
- Offen: In „Spielen“ und beim Zu-Ende-Spielen folden die Spieler dahinter nach deinem Zug weiterhin immer. Das Turnier (`icmIso`) rechnete die Spieler dahinter schon vorher ein.
- Test: `tests/seite/isolations_raise.py`.

### Neu in Version 167 (Auswertung nach dem Training, andere Hände im Chart)
Wunsch des Nutzers: „nach Beendigung des Trainings eine Zusammenfassung“, „gerne auch die echten Fehlerspots miteinbinden“, „trenn die Fehlerspots von der Gesamtauswertung“.
- „Training beenden“ bzw. „Auswertung ansehen“ öffnet das Fenster `#tr-fenster` (`statistik/auswertung.js`), auch nach „Jetzt trainieren“ bei einem Leak. Vorher sprang die App direkt in die Statistik, dorthin führt jetzt ein Knopf.
- Zwei Teile, bewusst getrennt: „Auswertung“ (Zahlen, Fazit, Tabelle je Muster mit Gegenproben) und „Fehlerspots“ (Fehler aus dem Training mit Tisch und Bewertung, darunter die echten Fehler aus dem normalen Spiel zu denselben Mustern).
- `TRN.s[].sp` = je Entscheidung {ts, id, von, art, w}, w = Zeitstempel des Fehlers, dem der Spot ähnelt; behalten für die letzten 10 Trainings. Tischbilder nur im Speicher (`TRB`), nach Neustart mitgeschriebene Hand oder Angaben aus dem Verlauf.
- Spots aus „Meine Fehler üben“ (`tr` beginnt mit `kz|`) zählen nicht mehr in die übrige Statistik (`F.kz` in `stPasst`, Filter „nicht mitzählen | nur diese“). In die Muster fließen sie weiter ein. „Alles“ beim Export enthält sie.
  Die Zahlen über dem Tisch und „Je Street“ beginnen für das Training bei 0 (`trZahlenWeg`), danach stehen die alten wieder da (`trZahlenHer`).
- Letzte Auswertung noch einmal öffnen: Statistik, Leaks, Karte „Muster in deinen Fehlern“.
- Test: `tests/seite/training_auswertung.py`, dazu `konzept_postflop.py`.
- **Andere Hände ansehen** (Wunsch: „dass man preflop andere Hände ansehen kann durch Klicken im Chart“): Klick auf eine Hand im Preflop-Chart unter der Bewertung zeigt Lösung, EV und Stufe jeder Aktion für diese Hand.
  Gilt im Drill, in „Spielen“, im Review und im Turnier, auch in „Letzte Spots“. Code: `andere-hand.js`; `bwCash`/`bwIcm` rechnen mit denselben Funktionen wie die eigene Bewertung (`gradeMine`, `nd.judge`) und merken die Rechnung unter `data-bw`.
  Vor dem Archivieren schließt `bwZu` das Feld. Test: `tests/seite/andere_hand.py`.

### Neu in Version 166 (Training aus den eigenen Fehlern)
Wunsch des Nutzers: „einen Algorithmus bauen der mir speziell(e) Spots baut basierend auf meinen Fehlern. Aber auf einer konzeptionellen Ebene“, „auch basiert auf den Karten, mit denen ich oft in ähnlichen Situationen Fehler mache“.
- Start: Knopf „Meine Fehler üben“ im Drill (`#d-kz`) oder Karte „Muster in deinen Fehlern“ unter Statistik, Leaks (`kzKarte`). Läuft als Training (`SET.train.kz`), danach gelten die alten Einstellungen (`trVorher`).
- `konzepte.js` ordnet jede Entscheidung bis zu 11 Themen mit je zwei Seiten zu (`Thema|0` = der vorsichtige Zug wäre richtig gewesen, `Thema|1` = der andere). Fehler zählen nur, wenn der gewählte Zug auf der falschen Seite lag.
  Neuere Entscheidungen zählen mehr (0,94 je späterer Gelegenheit). `kzZiel` wählt das nächste Muster zufällig nach Fehlerquote (Beta-Verteilung) mal Verlust; etwa 30 % Gegenproben (andere Seite), etwa 10 % Themen mit wenig Daten.
- Hand und Lage: `kzNah` misst, wie ähnlich ein Kandidat den Fehlern ist (Ränge, suited, Abstand; Position, Gegner, Stack, Board, Handstärke). Wiederholte Hände der letzten 10 Spots werden seltener.
- Preflop kommen die Kandidaten aus den Charts (Turnier: ICM-Lösung). Alte Preflop-Fehler werden mit den heutigen Charts nachgerechnet; widersprechen sich Chart und EV, zählt der Fehler nicht und der Spot wird nicht geübt (`kzEinig`).
- Ab dem Flop löst der Solver eine passende Lage einmal für alle Hände, erst danach wird die eigene Hand ausgesucht (`kzPost`). Passt das gesuchte Muster dort zu keiner Hand, kommt ein anderes Muster des Nutzers aus derselben Lage. Schon gespeicherte Flops werden mitbenutzt.
  Bis der erste Spot fertig ist, gibt es Preflop-Spots. Im Browser ohne Programm nur Preflop.
- Chip-EV und Turnier haben getrennte Muster und getrennte Übungen. Importierte Hände zählen nicht mit.
- Neu im Verlauf: `eq` (Equity der Hand) bei Entscheidungen ab dem Flop, `tr` = `kz|Muster|Art`.
- Tests: `tests/node/konzepte.js`, `tests/seite/konzept_drill.py`, `tests/programm/konzept_postflop.py`.

### Neu in Version 165 (Charts kennen alle angebotenen Raise-Größen)
Meldung des Nutzers: „manchmal sind die Charts nicht aktuell ich vermute wegen der raise option“ (QQ am BB gegen LJ, 30 bb: Chart All-in 100 %, laut EV aber kleine 3-Bet 2,5 bb besser).
- **Ursache:** Seit es die kleine 3-Bet bei 15 bis 39 bb als Knopf gibt, stand sie nur in der EV-Zeile (`evSmall3`), das Chart (`solveReshove`) kannte nur All-in, Call, Fold.
- **`kleinDrei(o, h, os, t3)`** (`population.js`) ersetzt `s3Cont`/`evSmall3`: kleines Gleichgewicht mit Fold, Call, kleiner 3-Bet, All-in gegen Fold, Call, All-in des Eröffners (100 Durchgänge, etwa 0,1 s, zwischengespeichert). `offenKurz` liefert das Chart.
  Näherung mit denselben Annahmen wie bisher. Der Eröffner kann die kleine 3-Bet jetzt auch callen (3-Bet-Pot ab dem Flop).
- **Chart-Objekt:** `sp.r` = alle Raises, `sp.k` = davon der kleine, `sp.kl` = seine Aktion (`raise3`/`raise5`). Ebenso `fr.k` in der Bewertung. Statistik und Verlauf sehen weiter nur den gesamten Raise-Anteil.
- **5-Bet ab 57 bb:** `fuenfSpot` nimmt den Anteil aus `fuenfBet` ins Chart. Gegen die Population bleibt das alte Chart (`sp.basis`, `ext.k5`).
- **Eröffnen mit 15 bis 24 bb:** Drill, Spielen und Review zeigen das gemischte Chart mit All-in-Anteil wie der Tab „Charts“ (`ext.mix`, `zeigSpot`).
- Entfallen: `ext.r3`, `small3`, `s3eq` (kleine 3-Bet pauschal gleich gut wie All-in, wenn dahinter tiefe Stacks sitzen).
- Legende und Balken: All-in ist immer violett, auch „Raise auf 30 bb (LJ All-in)“ (`rlFarbe`).
- **Widerspruch Chart und EV:** `res.wid`, wenn das EV-Modell eine Aktion mehr als 0,35 bb vor allem sieht, was das Chart spielt; `evLine` schreibt es dazu. Anlass: J8s am CO gegen 3-Bet vom BB, 150 bb (Chart Fold, EV Call +1,63).
  Häufig gegen 3-Bets ab 75 bb (22 bis 26 % der Hände, nach Kombos), sonst meist unter 10 %. Die Charts dort sind nicht neu gerechnet.
  Nachgemessen mit `messen.cpp` (J8s in der Call-Range des CO, 24 Flops, 40 Iterationen, 3 bis 4 % Exploitability): Call +0,7 bb statt +1,63, Realisierung 1,05 statt 1,34. Die vier Viertel der Flops streuen aber von −2,6 bis +9,8 bb,
  für eine Entscheidung zwischen Fold und Call reicht das nicht. Für neue Charts gegen 3-Bets bräuchte es deutlich mehr Flops je Spot oder die eigenen Preflop-Lösungen des Nutzers.
- Gegenprobe zu QQ mit dem Preflop-Rechner (6 Spieler, 30 bb, angepasst auf Open 2 und 3-Bet 6/7 plus All-in, nur 44 Mio. Hände): BB gegen CO und BTN 3-bettet QQ dort zu 99 bis 100 % klein.
- Unverändert: `solveReshove`, `baseOpen`, `vsOpenSpot`, `vs3betSpot`, `vs4Spot`, also auch Bibliothek und gespeicherte Flops. Unter 15 bb bleibt das Chart reines Push/Fold.
- Test: `tests/seite/chart_kleine_raises.py`.

### Neu in Version 164 (Knopf „Flops rechnen“)
Wunsch des Nutzers: „einen button hinzufügen der Flops mit den momentanen einstellungen rechnet und speichert, turns und rivers werden on the fly berechnet“.
- „Drill einstellen“, Abschnitt „Flops vorrechnen“ (nur PC mit Solver): 50, 100, 250 oder 500 Flops zur jetzigen Auswahl. Code: `web/js/app/flops-rechnen.js`.
  Eine Bestellung (`SET.flopA`) merkt sich ihre Auswahl, läuft nach Neustart weiter, mehrere nacheinander. Solange eine offen ist, ruhen die 1000 Turnier-Flops und der Aufbau der Bibliothek.
- Gerechnet wird mit denselben drei Bahnen wie bei den Turnier-Flops (`icmFlopBahn(weiter, Quelle)`), Lösung für alle Hände. Chip-EV: `sett` = `cashflop|FLV|LIBV|RAISEMENU`, `gen` = {m, D};
  D enthält alle Karten, `drillPost(…, {fest: D, alle: {q, t, pop}})` spielt sie ab. Genauigkeit, Rechenzeit und Population-Exploits gelten wie eingestellt (`evGA` = EV gegen GTO je Hand).
  Turnier: in `ICMF.list` mit `m.w = 1`, zählt nicht zu den 1000.
- Drill am Flop: zuerst gespeicherte Flops (`flopDrill`), die seltensten zuerst, jedes Mal andere eigene Hand, neuer Turn und River (`flopNeueKarten`), neue Gegnerhand aus seiner Range (`neueGegnerhand`).
- Turnier-Drill kann Hände jetzt auch zu Ende spielen (`ICMS().full`, Feld „Nach dem Flop weiterspielen“); Chip-EV nutzt dafür `SET.L.d.full`. Beim ersten Druck auf den Knopf wird es eingeschaltet.
- 3-Wege-Pots gehen nicht: Ihre Lösungen kann das Programm nicht speichern.
- Test: `tests/programm/flops_rechnen.py`.

### Neu in Version 163 (normaler Raise nach Bet, Raise und Re-Raise)
Rückmeldung des Nutzers zu einem Flop (BB bettet 2, du raist auf 5, BB auf 12,5 bei 165 bb effektiv): „wtf kein raise das hatte ich schon so häufig“. Es gab nur All-in.
- `raiseSteps` bietet ab zwei Raises auf einer Street 2,5× und Pot (nach dem Call) an, höchstens den halben Stack, dazu All-in. Gilt für dich, den Gegner, Turnier und Review.
  Keine Drill-Startspots betroffen (dort gab es höchstens eine Bet), deshalb bleiben Bibliothek und Turnier-Flops gültig: `RAISEMENU` und `ICMFV` unverändert.
- Solver-Baum: Steht die Wurzel schon gegen einen Raise, kann der andere auf den nächsten Raise auch All-in gehen (`solver_tree.cpp`, Browser-Solver ebenso). Vorher nur Fold oder Call, das hätte Re-Raises zu gut gemacht.
- Gemessen auf 4 Prozessorkernen, Spot des Nutzers mit angenommenen Ranges: Flop 2,9 auf 7,7 s, Turn 0,1 auf 0,3 s, River gleich.
- Test: `tests/programm/raise_groessen.py`.

### Neu in Version 162 (Range des Gegners in ganzen Händen bei Chip-EV)
Meldung des Nutzers: „die Range des gegner Fehlt auf allen streets zumindest bei chip ev“.
- Ursache: `playHand` (`spielen.js`) gab `postflop()` kein `onRange` mit und zeigte auch preflop nichts. Betroffen waren alle Hände, die preflop beginnen und weiterlaufen
  („Hand zu Ende spielen“, „Realistisch“) und „Spielen“ als Cash Game (nur schmale Bildschirme und Handy). Einzelne Spots, Postflop-Spots und Turnier hatten die Range.
- `pre()` zeigt jetzt die Range aus `ext.opp` (`opp(v, r, Text)`), `post()` gibt `onRange` mit. Text ab dem Flop für alle in `oppPostHTML` (`gegner-range.js`). Gezeigt werden dieselben Ranges, mit denen gerechnet wird.
- „Bewertung erst am Ende der Hand“: `auswertung()` liefert zusätzlich `chart`. In der Chart-Spalte steht die Range zu jeder Entscheidung, die letzte aufgeklappt (`.oppalle`), auch in „Letzte Spots“. Der eingeklappte Punkt „Chart und Range“ in der Bewertung entfällt.
- Automatisch gespielte Züge zeigen die Range auch. Nebenbei behoben: Ihr Text überschrieb am Ende der Hand die Bewertung der Entscheidung davor, und sie zählten bei „x von y Entscheidungen richtig“ mit.
- Test: `tests/seite/gegner_range_hand.py`.

### Neu in Version 161 (Genauigkeit im Turnier auf der Karte prüfen)
- Im Turnier (ICM) holte jede Genauigkeitsprüfung die ganze Lösung von der Karte und rechnete die eigenen Werte auf dem Prozessor (`profileValue`). Jetzt macht das der Shader `mean.comp`.
- Gemessen auf der RTX 4070 Laptop mit Version 157, 8 Rechnungen, 262 s: Karte 27 % der Zeit unter 10 % Auslastung. Mitten in der Rechnung 26,7 s (22 Prüfungen, je 1,2 s),
  vor dem Start 25,9 s, am Ende 12,0 s, am Anfang 7,0 s. Version 159 betrifft vor allem Start und Ende, diese hier die Mitte.
- Lange Flops enden am Zeitbudget (37,5 s), nicht am Ziel. Dort bringt die gesparte Zeit mehr Durchgänge, also genauere Lösungen, keine kürzere Rechnung.
- Gleiche Zahl an Durchgängen: Strategie und EV gleich, der Abstand zu GTO weicht erst ab der fünften Stelle ab. `ICMFV` bleibt.

### Neu in Version 160 (ältere Fehler im Export nachvollziehbar)
Rückmeldung des Nutzers zum Fehler-Export: „damit kann man die hände nicht nachvollziehen“. Alle 42 Fehler waren von vor Version 156 und standen nur als Kurzzeile da.
- `feAlt` (`fehler-export.js`) stellt ältere Hände aus dem Verlauf nach: alle Entscheidungen mit derselben Kennung `i` (auch die guten) der Reihe nach, davor die Züge, die sich aus Spot-Art und Gegner ergeben (`feDavor`).
  Raise-Größen nur bei Cash ab 40 bb, dort sind sie fest. Mit den mitgeschriebenen Händen verglichen: 799 von 806 Größen gleich, der Rest war die 5-Bet und steht jetzt ohne Größe da.
  Der Pot ist Verlust geteilt durch Verlust in Pots (`l / lp`), also nur bei Zügen mit Verlust bekannt.
- Board, Farben der Karten, Bet-Größen des Gegners und der Ausgang wurden vor 156 nie gespeichert. Auch die Spot-Bibliothek hilft nicht: Die Startwerte gespielter Drill-Spots (`PREF.q`) werden nicht behalten.
- Leere Auswahl (z. B. „Import“ ohne importierte Hände): Knöpfe führen zu den Bereichen mit Entscheidungen (`stWoanders`). Anlass: „ich sehe die fehler hände nicht mehr in der Übersicht“.
- Der Kopf der Datei und das Export-Fenster sagen, wie viele Hände vollständig sind.

### Neu in Version 159 (Grafikkarte zwischen den Flops besser auslasten)
Wunsch des Nutzers: Die GPU-Nutzung schwankt zwischen 0 und 100 %, die 1000 Turnier-Flops sollen schneller fertig werden.
- Ursache: Die Karte stand still, während der Prozessor das Ergebnis auswertete, die Seite prüfte und speicherte und der nächste Baum entstand.
- `jobs.cpp`: ein dauerhafter Neben-Thread (`aside`). Er baut den Baum der nächsten Vorausrechnung (`upcoming`, `Job::tree`, höchstens einer auf Vorrat, nur bis `pauseMb()`)
  und schließt Vorausrechnungen von der Karte ab (`finishAside`). Dringende Rechnungen schließt weiter der Solver-Thread selbst ab. Kein kurzlebiger Thread, wegen OpenMP unter MinGW.
- `flops.js`: drei Flops sind gleichzeitig in Auftrag (`ICMF_BAHNEN`). `pickNext()` nimmt den Vorrat für den Drill vor den Turnier-Flops.
- Rechnung und `ICMFV` unverändert, fertige Flops bleiben gültig. Sechs Flops alt gegen neu bei fester Zahl an Durchgängen: Byte für Byte gleich.
- Gemessen mit simulierter Karte auf 4 Kernen, sechs Flops: Pausen zusammen 5,35 auf 1,83 s. Der Rest ist das Hochladen. Auf der echten Karte noch nicht gemessen.

### Neu in Version 158 (Eigenes Turnier während der Rechnung ändern)
Frage des Nutzers: „warum 8 spieler ich habe 6 eingestellt ist das ein fehler?“. Die Rechnung lief noch mit 144 Startern, ohne es zu sagen.
- **Fenster**: Weicht das Formular vom gerechneten Turnier ab (`turAnders`), nennt die Statuszeile die alten Werte (`turAlt`). Während der Rechnung wird der Hauptknopf zu „Neu rechnen“, „Anhalten“ steht daneben (`#t-halt`).
- **Stand `T.v`**: Neue Preise, Starter oder ein neuer Durchschnitt geben dem Turnier eine neue Kennung, die Situationen heißen `e1-<v>:9-1` (ohne `v` wie bisher `e1:9-1`). Dadurch verfallen vorbereitete Spots (`ICMP_Q`), der laufende Tisch im Tab „ICM“ und Turnier-Flops der alten Tische, und die Statistik ordnet alte Hände keinen neuen Tischen zu.
- **Auswahl**: War das Turnier ausgewählt („Nur dieses Turnier spielen“), merkt `ICMS().pvW` das, bis die erste neue Situation fertig ist. Dann wird bei offenem Fenster auch neu ausgeteilt (`TR.geben`).
- Test: `tests/seite/turnier_eingabe.py` erweitert.

### Neu in Version 157 (Fenster „Eigenes Turnier“ überarbeitet)
Rückmeldung des Nutzers: „der eigenes turnier Button braucht noch viel Arbeit der verschwindet immer so schnell speichert nichts und man muss die plätze so in das text feld eintragen ganz nervig“.
- **Knopf**: stand unter der Auszahlung (`icmPay`) und rutschte nach jeder Entscheidung unter die Auflösung. Jetzt fest oben in der rechten Spalte: im Drill in `#d-game`, im Tab „ICM“ in `#p-tur` (`#p-game` ist dort ausgeblendet), sonst unsichtbar. Wer Knöpfe in `#d-game` sucht, nimmt `[data-g]`, nicht `.chip`.
- **Fenster**: Ein Klick daneben schließt `#t-set` nicht mehr (`einstellungen.js`), nur „Fertig“ und Esc.
- **Speichern**: Jede Eingabe landet nach 250 ms als Entwurf in `pokertrainer-turnier-entwurf` (`TENT`, je Turnier Texte statt Zahlen, auch unfertig oder falsch). `TF.f` ist der offene Entwurf. Ins Turnier (`TUR`) kommt er erst mit „Preflop rechnen“ oder „Tisch hinzufügen“ (`turUebernehmen`), bis dahin gelten die alten Charts. „Änderungen verwerfen“ löscht den Entwurf. Neue Turniere stehen sofort in der Liste (gestrichelt) und bekommen ihre Kennung schon als Entwurf.
- **Preise**: ein Feld je Platz (`turPreisFelder`), am Ende immer ein leeres. Enter geht weiter, Rücktaste im leeren Feld entfernt den Platz, eine eingefügte Liste wird verteilt (`turPreise`, liest auch weiter `turnier.txt`). „Mehrere Plätze mit gleichem Preis“ = Gruppe `[Plätze, Text]`; Turniere mit mehr als 18 Plätzen erscheinen gleich so. „Vorlage übernehmen“ nimmt Preise und Starter aus `ICMD.pays`.
- Tests: `tests/seite/turnier_eingabe.py` (neu), `icm_turnier` und `programm/eigenes_turnier` angepasst.

### Neu in Version 156 (Statistik und Fehler exportieren, Seite geprüft)
Wunsch des Nutzers: „kannst du die Statistiken exportierbar machen und die einmal testen auf Verständlichkeit und Farbschema und nutzen“.
- **Export:** Knopf „Export“ oben in der Statistik (`stExport`, `stExSpeichern` in `seite.js`), Umfang „Aktuelle Auswahl“ (Filter gelten) oder „Alles“. `statistik/export.js` baut die Blätter
  (Info, Übersicht, Kennzahlen, Leaks, Verlauf je Tag, Hand-Matrix, Züge) und schreibt die .xlsx selbst (ZIP mit `CompressionStream`, ohne Bibliothek), dazu CSV der Züge (Semikolon, Dezimalkomma, BOM).
  Gerechnet wird mit denselben Funktionen wie die Seite. Jede Zeile gehört zu genau einer Kombination aus Ursprung und Rechnung, bb und Buy-ins haben eigene Spalten. Ohne Vergleich bleiben Felder leer.
- **`dateiSpeichern`** (`basis.js`): Browser als Download, Android über `PTAndroid.saveFile` und den Speichern-Dialog (`MainActivity`), weil das WebView keine Downloads kennt. Das ICM-Prüfprotokoll nutzt es auch.
- **Handy:** Hinweise (`data-tip`) gingen beim Antippen nie auf, der Fokus schloss sie sofort. Jetzt zeigt Antippen den Hinweis, noch einmal schließt ihn. Tabellen sind schmaler, die Zeilennamen bleiben beim Schieben stehen.
- **Farben:** dunkel waren der Punkt „Du“ (Kontrast 1,75 zur Spur, jetzt `--st-ich`) und Violett für All-in (1,97) kaum zu sehen. „Wo genau?“ zeigte schwache Gruppen grau statt rot (`.stv.bad` fehlte).
  Gewinn und Verlust ist grau statt grün, weil Kartenglück. In „Hände“ ist die Bewertung rund und die Aktion eckig, beide nutzen Rot und Grün.
- **Texte:** Qualität mit Wort (gut, mittel, schwach), „durch Zufall“ statt „Glück“, „je kräftiger das Rot“ statt „je dunkler“ (im dunklen Schema falsch), Legende bei den Handgruppen, leere Spalte „Ergebnis“ fällt weg.
- **Alle Fehler mit Hand History** (Wunsch: „kannst du die Fehler auch exportierbar machen alle zusamennen die ganze hand history“): dritter Knopf im Export, eine Textdatei (`statistik/fehler-export.js`).
  `handverlauf.js` schreibt jede Trainer-Hand mit (`hvStand` in `renderTable`, `hvWahl` in `ask`, `hvBewertung` in `pushLog`, `hvLoesung` vor `logPost`) und `hvBauen` macht aus den Tischständen die Züge.
  Gespeichert werden nur Hände mit Fehler oder Patzer (q ≥ 3, `gs` vorhanden, nicht `X`), 100 je Schlüssel `pokertrainer-hh1`, `-hh2` … Zu älteren Fehlern gibt es keinen Verlauf, sie stehen als Kurzzeile am Ende.
  Importierte Hände kommen vollständig aus dem Review; Turnierhände sind dort mit Chip-EV bewertet und so gekennzeichnet. Zurücksetzen löscht die mitgeschriebenen Hände.
- **Hand-Kennung:** Spielen und Drill teilen sich `HAND`. War beides offen, bekam eine Entscheidung die Kennung der Hand im anderen Bereich. `hvWahl` setzt jetzt die richtige.
- Test: `tests/node/export.js`, `tests/node/fehler_export.js`, `tests/seite/fehler_verlauf.py` (spielt zufällige Hände, Züge müssen zum Pot passen), `tests/seite/statistik.py` erweitert. Der Speichern-Dialog in der Android-App ist gebaut, aber nicht auf einem Gerät getestet.

### Neu in Version 155 (mehr Raise-Größen ab dem Flop, „Letzte Spots“ aufgeteilt)
Frage des Nutzers zu einem Flop-Spot gegen eine Bet (Fold, Call, Raise auf 10 oder 16 bb): „bet sizings sind nicht gut, nur 4??“.
- **`raiseMenu`** (`postflop-optionen.js`): gegen eine Bet zu 2,5× und 4× auch ein Raise in Höhe des Pots und des 1¾-fachen Pots (nach dem Call), wenn er sich um mindestens
  ein Viertel von den anderen unterscheidet und höchstens 70 % des Stacks kostet; All-in immer. Flop, Turn und River, du und der Gegner. Handy am Flop: nur der größte davon.
- **Turnier (ICM):** Turn und River neu, der Flop behält `raiseSteps`, sonst passen die 1000 vorausgerechneten Flops nicht mehr. Wer das ändert, muss `ICMFV` erhöhen und alle neu rechnen.
- **Review** nutzt weiter `raiseSteps` (dazu deine echte Größe), sonst müssten alle alten Hände neu gerechnet werden.
- **Bibliothek:** Spots von früher (`gen.menue` fehlt) werden mit der alten Auswahl nachgestellt und ausgesucht (`altMenue`). Stehst du gegen eine Bet, wird danach mit allen Größen neu gerechnet, während du nachdenkst.
  `RAISEMENU` steckt in `prefKey`: Der Vorrat wird nach dem Update einmal neu geholt. Lösungen in der Datenbank bleiben unverändert.
- **`spotLangweilig`** zählt die Zusatz-Größen (`extra`) nicht als Fehler, sonst wäre wegen des tiefen All-ins fast jeder Spot „lehrreich“.
- Gemessen auf 4 Prozessorkernen: Turn 0,7 auf 0,9 bis 1,8 s, River gleich. Am Flop gleiche Zeit (Budget), dafür ungenauer: Abstand zu GTO 2,6 auf 3,0 % und 5,4 auf 9,6 % vom Pot. Auf der Grafikkarte nicht gemessen.
- Test: `tests/programm/raise_groessen.py`.
- **Letzte Spots:** Eine Hand, die vor dem Flop beginnt und weitergespielt wird, bekommt zwei Felder (Preflop, Postflop), jedes mit der Bewertung seiner eigenen Entscheidungen (Wunsch des Nutzers).
  `decGrab` merkt Bewertung und Chart je Entscheidung in `snap.dec`, `decTeile` trennt nach Board, `start` ist der Schritt, zu dem ein Klick springt (schlechteste Entscheidung der Gruppe).
  Im Rückblick während einer verdeckten Hand ist die Bewertung des alten Spots jetzt sichtbar (Klasse `rueck`). Test: `tests/seite/letzte_spots_teilen.py`.

### Neu in Version 154 (Tab „Charts“: Größe des Open-Raise, SB-Limp)
Wünsche des Nutzers: „kannst du bei den charts auch das betsising einstellen aber nur von den open raises“ und „es fehlt noch sb limt gegen bb“.
- **Größe des Open-Raise** (`#c-op`, `SET.chOpen`): 2 / 2,2 / 2,5 / 3 / 4 bb, bei 15 bis 39 bb 2 / 2,2 / 2,5 / 3 bb, SB immer 0,5 bb mehr. Nur im Tab „Charts“ und nur Cash:
  `mitOpen(größe, f)` setzt `OPENZ` für die Dauer eines Aufrufs, alle anderen Bereiche rechnen mit 0 = Standard. Wer Charts zwischenspeichert, braucht `OPENZ` im Schlüssel.
- Daten `web/data/preflop-open.json` (`PRE_OPEN`): `tief[Größe][Stack]` wie `preflop-charts.json`, aber nur für 9 Spieler (kleinere Tische sind dessen hintere Positionen, geprüft), `kurz[Größe]` nur Open-Ranges.
  Die Standardgröße steht weiter in `preflop-charts.json` und ist unverändert. Kein `node`-EV für andere Größen (`geo()` kennt nur den Standard).
- Breite je Größe: Verhältnis aus dem Preflop-Rechner, angewandt in `aufBreite` (modell.js).
- Turnier: Größen fest, sie stehen jetzt im Text beim Eröffnen.
- **SB-Limp** (`limpCharts`, `web/data/sb-limp.json`): SB eröffnet mit Limp-Möglichkeit, BB gegen Limp, SB gegen Raise bzw. All-in des BB. 15 bis 200 bb, All-in neben dem Raise bis 40 bb. Unabhängig vom Chart „Open-Raise“, dort bleibt der SB bei Raise oder Fold.
  Im Turnier gab es das schon unter „Gegen Open“ (SB limpt).
- Test: `tests/seite/chart_groessen.py`.

### Neu in Version 153 (ICM-Tische neu gerechnet, knappe Hände markiert)
Frage des Nutzers zu einem Chart, in dem 44 und 55 All-in gehen, 66 und 77 folden: „und wtf ist das?“. Der Unterschied lag unter 0,06 bb (Blocker: HJ raist 66/77 und foldet sie auf das All-in), das Chart zeigte aber ein klares Ja oder Nein.
- **Knappe Hände:** `icmKnapp` (Grenze `ICM_KNAPP` 0,05 bb) setzt im Turnier-Chart einen Punkt in die Ecke, wenn die zwei besten Aktionen der Lösung fast gleich gut sind (ergänzte Aktionen zählen nicht).
- **Range des Gegners:** `icmOppStatt` zeigt in Lila, womit er stattdessen direkt All-in geht (bzw. in Rot, womit er nur raist, wenn er All-in ist). Vorher sah die Range löchrig aus (KQs fehlte). Diese Hände zählen nicht zu den Kombos.
- **Gecallte Raises und Limps:** Bei ICM ab dem Flop bekam der Eröffner gegen den BB im Schnitt 0,125 bb zu wenig, der BB 0,095 bb zu viel (Weglassprobe, ohne Satellites). `icmPress(…, rolle)` nutzt dafür eigene Werte `druck.call` mit Rollen-Glied (`tabelle_icm.py`); 3-Bet-Pots behalten die gemeinsamen, dort wurde es mit dem Glied schlechter.
- **Aufwach-Risiko:** `icmWach` begrenzt die festen 3 % je Spieler dahinter (`ICM_WAKE`, gegen Raise und Call `ICM_SQ`) auf die Häufigkeit, mit der dieser Spieler in der Lösung selbst callt bzw. 3-bettet. In Satellites callten Short Stacks dadurch zu selten (sa37: LJ mit 4 bb 3,5 statt 6,6 %). Beim Lösen zählt das Mittel über die Durchgänge (`tr.mittel`).
- Alle 258 Situationen und die 208 Tische des Nutzers sind damit neu gerechnet (5000 bis 20000 Durchgänge, auf seinem PC, 65 Minuten). Stacks und Auszahlungen unverändert. Im Mittel ändert sich eine Eröffnungsrange um knapp 1 Prozentpunkt; Heads-up bleibt gleich, weil es dort keinen ICM-Druck gibt.
- Nicht geändert, aber geprüft: mehr Bet-Größen bei der Flop-Messung ändern den Wert um weniger als 0,05 bb (2 Spots). Satellites nicht in Mittelwerte über All-in-Häufigkeiten mischen, dort ist All-in fast immer normal.
- Test: `tests/seite/icm_knapp.py`.

### Neu in Version 152

- **Turnier, gegen ein All-in:** Neben Fold und Call gibt es jetzt All-in und, wenn er höchstens den halben Stack kostet, auch Raise, sobald hinter dir noch jemand mit mehr Chips als der Einsatz sitzt. Der Baum (`icmTree`) und die gespeicherten Lösungen sind unverändert. `icmIso` in `icm/engine.js` löst beim Austeilen ein kleines Spiel mit den Spielern dahinter; EV = Call der Lösung + Unterschied zwischen Einsatz und Call in diesem Spiel. Angezeigt als Näherung, nie Maßstab für den EV-Verlust. Mit simulierten Händen geprüft: Einsatz und Call lagen je bis etwa 0,4 bb daneben, meist gleich gerichtet.
- Beim Weiterspielen folden die Spieler dahinter wie bisher immer (höchstens ein Spieler antwortet).

### Neu in Version 151 (1000 Turnier-Flops vorausrechnen)
- **Turnier-Flops** (`web/js/app/icm/flops.js`): Das PC-Programm rechnet im Hintergrund 1.000 Flops (wählbar 2.000, 5.000) für den Drill „Turnier (ICM)“ vor.
  Läuft nach dem Start von selbst (`SET.icmF`), Anhalten und Stand unter „Drill einstellen“. Es sind Vorausrechnungen: Der aktuelle Spot hat Vorrang, der Vorrat
  zur gerade gewählten Auswahl kommt zuerst; der Aufbau der Cash-Bibliothek ruht so lange.
- **Auswahl** (`icmFlopPlan`): kein fester Plan. Aus zehn Austeilungen gewinnt die, deren Merkmale bisher am meisten fehlen (Turnier, Phase, effektiver Stack, Pot-Art,
  Positionen, Stack-Rang, in Position oder nicht, Lage, Höhe, Farben und Form des Flops; Gewichte in `ICMF_W`, eigene Turniere zählen dreifach). Kein Board doppelt,
  auch nicht mit vertauschten Farben. Deshalb ist Anhalten, Fortsetzen und Vergrößern jederzeit möglich.
- **Lösung für alle Hände**: Anfrage `all: true` ohne `hero`; das Ergebnis enthält `evA`, `evCA`, `foldA`, `eqCA` je Aktion und Hand (`addAllHands` in `solve_hu.cpp`).
  Rechenzeit und Genauigkeit sind dabei fest, damit eine geänderte Einstellung die Flops nicht wertlos macht. Der Drill zieht je Flop eine lehrreiche Hand (`spotLangweilig`).
- **Speicher**: `spot_lib` mit `sett = icmflop|1`, `gen = {m: Merkmale, D: Austeilung}`, Lösung in `solve_cache` (rund 30–100 KB je Flop). Neu `/api/lib/flops` und `/api/lib/get`.
  `m.fp` ist ein Kennzeichen der Preflop-Lösung: Wird ein Tisch neu gerechnet, zählen seine Flops nicht mehr und werden ersetzt. Ändert sich die Postflop-Rechnung
  oder das Menü der Bet-Größen, `ICMFV` erhöhen.
- Solange Turnier-Flops rechnen, schiebt das Programm den Ruhezustand von Windows hinaus (`SetThreadExecutionState`).
- Mitgeliefert ist jetzt das auf dem PC gerechnete Turnier des Nutzers mit 144 Spielern und 208 Tischen (vorher 26 Tische mit 200 Spielern).
- Test: `tests/programm/turnier_flops.py`.

### Neu in Version 150 (Raise auch gegen Raise, 3-Bet und 4-Bet)
Der Nutzer saß gegen eine 4-Bet (18 bb, effektiv 120 bb) und fragte: „wo ist die raise option“. Regel jetzt überall: Raise steht neben dem All-in, sobald er erlaubt ist (Mindest-Raise) und höchstens den halben effektiven Stack kostet. Darunter ist er praktisch das All-in.
- **Cash, 5-Bet:** Aktion `raise5` auf das 2,2-Fache (40 bb bzw. 51 bb), höchstens den halben Stack (`klein5`); ab 57 bb effektiv, mit 3-Bet aus den Blinds ab 72 bb. EV und Antwort des 4-Bettors aus `fuenfBet` (kleines Gleichgewicht auf Basis von `evNode`, Näherung). Maßstab bleibt das Chart, das dort nur Fold, Call und All-in kennt.
- **Cash, 3-Bet bei 15 bis 39 bb:** immer wählbar, die Größe ist auf den halben Stack begrenzt (`klein3`).
- **ICM, 3-Bet:** fehlte unter 20 bb und wo sie über 40 % des Stacks kostet. `icmZusatzDrei` löst sie bei fester Eröffnungs-Range (400 Durchgänge, etwa 0,2 s; gegen Situationen mit bekannter 3-Bet: Abweichung mit 150 Durchgängen 0,29 bb im Median, mit 600 0,04 bb).
- **ICM, kleine 4-Bet (Aktion `Q`):** `icmZusatzVier` auf das 2,3-Fache. Sie steht nicht im Baum, Werte und Antworten liegen in `X.vier`, `icmVierWerte` hängt sie nach jedem Durchgang an. Dein Spot gegen das All-in danach hat den Schlüssel `W…`. Der Call der 4-Bet nutzt die Anteile aus 3-Bet-Pots, eigene Messungen gibt es dafür nicht.
- Weiter ohne Raise: gegen ein All-in, wenn hinter dir niemand mehr sitzt. Gegen ein ICM-4-Bet-All-in gibt es nur Call oder Fold.
- Test: `tests/seite/preflop_knoepfe.py` erweitert.
- **Position des Gegners im Drill, Chip-EV** (Wunsch des Nutzers; bisher nur bei ICM): Auswahl `#d-vpos` unter „Deine Position“, gespeichert als `SET.dsel.vpos`, -1 = alle, gelesen über `drillVf()`. `vposUI()` sperrt unmögliche Paarungen und setzt einen nicht mehr passenden Gegner auf „Alle“.
  - Open-Raise mit gewähltem Gegner nur im Small Blind gegen den Big Blind (wie bei ICM). Bei „Preflop realistisch“ folden alle außer dem gewählten Gegner.
  - Ab dem Flop: `potPair` (ohne Gegner; Reihenfolge der Zufallszahlen nie ändern, sonst passt die Bibliothek nicht mehr) und `potPairVs` (alle Paarungen, auch z. B. BTN callt CO). `srpStack` hebt kurze Stacks an, wenn die Paarung dort keine Calls hat (SB gegen CO/BTN bei 20 bb). 3-Wege: der Gewählte ist einer der beiden Gegner.
  - Bibliothek: Der Gegner steht nicht in der Datenbank, `libGegner` leitet ihn aus dem Startwert ab. Neue Adresse `/api/lib/list`, `/api/lib/pick` nimmt `id`. Vor dem Anzeigen prüft `ctx.passt` den Gegner (Ergebnis `andere` = nächster Spot).
  - Tests: `tests/seite/gegner_position.py`, `tests/programm/bibliothek_gegner.py`.

### Neu in Version 149 (Limp raus, Raise und All-in immer zur Wahl)
Wunsch des Nutzers: „kannst du preflop die limp option rausnehmen und stattdessen immer die All in option und den Preflop raise anzeigen außer vielleicht im small blind, aber das kannst du entscheiden, wie wichtig limpen da ist.“
- **Cash (Drill, ganze Hand):** kein Limp mehr, auch nicht im Small Blind, denn dafür gibt es keine Lösung (Charts: Raise oder Fold). `heroLimps` ist weg. Review bewertet importierte Limps wie bisher.
- **Turnier (ICM):** Limp bleibt im Small Blind. Die Lösungen limpen dort im Schnitt mit 14 % der Hände bei 8–15 bb, 36 % bei 15–25 bb, 71 % bei 25–40 bb, heads-up 80–97 %. Andere Positionen limpen im Baum ohnehin nicht.
- **Kleiner Raise unter 15 bb (Cash):** Aktion `raise2` (2 bb, SB 2,5 bb) neben dem All-in, wenn der effektive Stack mindestens doppelt so groß ist (`kleinOpen`). EV aus `evRfiShort(p, os)`, also demselben Modell wie bei 15–39 bb (`ext.k2`). Er ist nie „Bester Zug“, denn die Lösung bleibt Push-or-Fold. Danach geht die Hand mit `solveReshove` weiter (`klein` in `playHand`).
- **Fehlende Aktionen bei ICM:** `icmFehlt`/`icmErweitern` ergänzen beim Anzeigen All-in über 25 bb (Eröffnen) und über 40 bb (gegen Raise) sowie den Raise unter 8 bb. Häufigkeit 0, EV aus einem kleinen Gleichgewicht: Die Gegner stellen sich auf die Hände ein,
  für die diese Aktion besser wäre als die beste der Lösung. Vergleich an gut 150 Situationen, in denen das All-in schon in der Lösung steht: Abweichung im Median 0,003 bb, 90 % der knappen Hände unter 0,04 bb; beim Raise 0,07 und rund 0,2 bb.
  Kostet beim ersten Anzeigen einer Situation etwa 0,1 s. Ergänzte Aktionen (`X.zus`) zählen nicht als Maßstab für den EV-Verlust; `protokoll_pruefen.js` überspringt sie. Die mitgelieferten Lösungen sind unverändert.
- **Freizeit-Tisch:** kein Limp als Erster, außer „Komplettieren“ im Small Blind. „Mitlimpen“ hinter Limpern bleibt.
- Test: `tests/seite/preflop_knoepfe.py`.
- **„Letzte Spots“ im Drill nach Chip-EV und ICM getrennt** (Wunsch des Nutzers): Einträge in `ARCH` tragen `icm`, `stripUI('d')` zeigt nur die gewählte Spielart, je Spielart und Street-Gruppe bleiben 16 Spots (`ARCHMAX_D` entfällt). Bei ICM erscheint die Reihe Postflop, sobald Flop, Turn oder River gewählt oder gespielt sind; vorher war sie immer ausgeblendet. Test: `tests/seite/letzte_spots.py`.

### Neu in Version 148 (neun Stack-Bereiche)
- **Wunsch:** den eigenen Stack bei „Zufällige Stack-Größe“ feiner einstellen, neun Stufen bis 200 bb, bei wenig bb enger. Ersetzt Short/Mid/Big. Bereiche und Größen stehen in `HSB` (`basis.js`); 15 bb ist die Push/Fold-Grenze.
- **Umstellung:** `hsNeu` übersetzt gespeicherte `s`/`m`/`b` in die neuen Bereiche. 125–200 bb ist erst an, wenn der Nutzer es wählt.
- **Gegner:** `oppStack(hero)`: weiter bis 100 bb, aber bei über 100 bb eigenem Stack ist etwa jeder zweite Gegner auch so tief. Sonst wäre der effektive Stack nie über 100 bb.
- **Postflop-Drill:** Der effektive Stack kommt jetzt direkt aus dem gewählten Bereich (`postStack`, mindestens 20 bb), vorher war er das Minimum mit einem zufälligen Gegner-Stack. Die Spot-Bibliothek filtert danach (`e0` in `libFilter`, `Filter::ranges` in `library.cpp`); vorher kamen von dort Spots mit beliebigem Stack.
- **Statistik, RFI statt PFR:** Unter „Dein Stil vor dem Flop“ steht statt PFR jetzt RFI (Raise, wenn alle vor dir gefoldet haben, `S.rfi` in `stHud`), direkt darunter 3-Bet. „Üben“ in der Statistik übersetzt Short/Mid/Big mit `hsNeu`.
- Tests: `tests/seite/stack_bereiche.py`, `tests/programm/bibliothek_stack.py`.

### Neu in Version 147 (neue Statistik-Seite)
- **Seite:** `web/js/app/statistik/` und `web/css/statistik.css` ersetzen `statistik.js` und `hud.js`. Reiter Übersicht, Leaks, Hand-Matrix, Fortschritt, Streets, Hände. Zustand in `SV`, Auswahl in `stAuswahl()`, jeder Reiter ist eine Funktion in `ST_BAU`.
- **Trennung:** `daten.js` macht aus LOG (`stAusLog`) und importierten Händen (`stAusHand`) gleiche Datensätze mit Ursprung `o` und Bewertung `ev`. `stPasst` verlangt immer genau einen Wert für beide, Chip-EV und ICM können nie in einer Zahl landen. ICM-Verluste stehen in Buy-ins (`l·u`), Chip-EV in bb. Importierte Turniere sind `unk` („ICM unbekannt“) und bekommen nie eine Bewertung.
- **Neue Felder in LOG:** e (effektiver Stack), i (Hand-Kennung, verbindet alle Züge einer Hand), g (Häufigkeit Raise/Call der Lösung), gs (B berechnet, N Näherung, X kein GTO), v, li, u, sc, rf, tr (Training). Alte Einträge bleiben gültig, dort fehlen Ziel, Hand-Verbindung und der ICM-Verlust in Buy-ins.
- **Nichts wird mehr gelöscht:** über 8.000 Einträgen wandern die ältesten als Blöcke nach `pokertrainer-log-a1…` (nur in der Datenbank, `window.ptArchiv`).
- **Kennzeichnung:** Solver, ICM-Tabellen, Push/Fold = Berechnet. Cash-Charts ab 15 bb = Näherung (Entscheidung des Nutzers). Eigene Dateien = Importiert.
- **Push/Fold** (`pushfold.js`): CFR+ SB gegen BB, Chip-EV oder ICM; geprüft in `tests/node/pushfold.js`. Die Equity-Tabelle weicht typisch 0,4, höchstens 1,1 Prozentpunkte ab.
- **Lösungs-Import** (`loesungen.js`): CSV/JSON, Format oben in der Datei. Quelle und Version sind Pflicht, bei ICM auch Stacks und Auszahlung.
- **Leaks:** Schlüssel `stKey`, Leak erst ab 30 Spots und gesicherter Abweichung. „Jetzt trainieren“ (`training.js`) stellt den Drill ein, merkt sich die Einstellungen in `SET.train.prev` und stellt sie danach wieder her. Trainings stehen in `pokertrainer-training`.
- **Noch ohne GTO-Vergleich:** importierte Turniere, Limp-Pots und Cold-Spots vor dem Flop, Freizeit-Tisch und Drill gegen die Population. Auszahlungen für importierte Turniere lassen sich noch nicht eingeben.
- **Tests:** neuer Ordner `tests/node`, `tests/seite/statistik.py` neu, `tests/programm/verlauf_archiv.py`.

### Neu in Version 146 („Alle Hände zufällig“)
Wunsch des Nutzers: „bei ICM und bei ICM und Cash Drill eine Option, wo man alle Hände spielt, random, also AK off ist genauso selten wie 72 off preflop, um Tendenzen aus den statistischen Daten ziehen zu können. Als Option, die default aus ist“.
- **`SET.L.d.all` / `SET.L.s.all`** (Standard aus, Text `ALLE_TXT` in `basis.js`): Häkchen über „Nur knappe Hände“, das dann verschwindet. Drill (Cash und ICM teilen sich `L.d`), Tab „ICM“ und „Spielen“ (`L.s`).
  Cash: `preSpotHand(…, all)` zieht echte Kombinationen; ohne die Option werden klare Folds zu 75 % übersprungen. Auch das Überspringen von Spots, in denen jede Antwort richtig wäre, entfällt. ICM: `icmPickHand(…, all)` ohne Faktor 0,25 für klare Folds, `icmPickWeighted(c, all)` mit echter Häufigkeit.
  Gegen 3-Bet und 4-Bet kommen nur Hände, mit denen man nach Chart dort ist, so oft wie man dorthin kommt. „Preflop realistisch“ (Cash, ganze Runde) gibt es weiter; ist es an, ist das neue Häkchen ausgeblendet.
- **Verlauf:** Preflop-Einträge ohne Auswahl der Hand tragen `z: 1` (neue Option, „Preflop realistisch“, Spielen/ICM ohne „Nur knappe Hände“). Statistik hat dafür die Zeile „Preflop-Hände: Alle / Nur zufällig ausgeteilte“ (`SV.z`, `zOk`). Ältere Einträge haben kein `z`.
- **HUD** hat jetzt auch die Quelle „Drill ICM“ (nur am PC). Test: `tests/seite/alle_haende.py`.

### Neu in Version 145 (Einstellen-Knopf einheitlich, scharfes Symbol in der Taskleiste)
Wünsche des Nutzers: „die Einstellungen sind nicht einheitlich, kannst du den Text irgendwie visuell darstellen oder weglassen“, „das Logo sieht low Quality aus“ (Bild der Windows-Taskleiste).
- **Knopf „Drill/ICM einstellen“ im Kopf** (ab 1000 px): feste Breite 246 px und Höhe 46 px (nicht höher machen, sonst rutscht der Tisch bei 1366 × 768 unter die Knopfleiste; Test `icm_street`), statt der abgeschnittenen Auswahl die vier Streets, an = heller Text mit grünem Strich (`knopfBild` in `einstellungen.js`, `.gvis` in `bereiche.css`). Im Tab „ICM“ ist Preflop aus, wenn „Nur ab dem Flop“ gewählt ist.
  Der volle Text steht im Hinweis beim Darüberfahren (`title`) und weiter unsichtbar in `.gsum` (Tests lesen ihn; auf dem Handy sichtbar wie bisher).
- **Symbol in der Taskleiste** (`taskbarIcon` in `native/app/platform.cpp`): Edge macht das Fenstersymbol aus einem kleinen Bild der Seite, vergrößert wirkt es weich (am PC des Nutzers gemessen, 150 %). Das Programm setzt deshalb per `WM_SETICON` das Symbol aus der Exe
  (32 bzw. 16 px mal Skalierung). Edge setzt seins bei jedem Titelwechsel zurück, darum ein Hook auf `EVENT_OBJECT_NAMECHANGE` und Nachprüfen nach 10, 60 und 300 ms.
- **Logo-Fassung für kleine Größen**: `logo_mittel.svg` (24 bis 48 px und Symbol der Seite: 8 Einsätze, kein Ring, größere Nadel), `logo_small.svg` nur noch 16 und 20 px. `.ico` hat jetzt auch 30, 36, 60 und 72 px für 125, 150 und 225 %.

### Neu in Version 144 (eigenes Turnier, Turnier-Charts, Prozentzahlen, rundes Logo, Fenstertitel)
Wünsche des Nutzers: „schreib daneben noch wie viel % der Zeit die einzelnen Aktionen gemacht werden und wie viel % der Hände gespielt wird insgesamt“, „Logo rund … als Vektorgrafik (überall)“,
„Beschriftung auf nur Chip Compass und das zentriert“, „custom Turnier-Auszahlungsschlüssel“, „eine Datei zum Berechnen von Preflop-Spots für das Turnier“, „gerne auch ein Turnier erstellen und berechnen der Preflop-Sachen in der Applikation“.
- **Legende** (`chartKey`, `chartKeySp` in `verlauf.js`, `icmKey` in `icm/drill.js`): Häufigkeit je Aktion und „Gespielt: x % der Hände“ über jedem Chart (ICM, Drill, Spielen, Review, Charts).
  Gegen eine 3-Bet/4-Bet zählt nur, womit man überhaupt dort ist (`chartWeg`, `nd.weg`); ist das unbekannt, stehen nur die Namen da. Im Tab „Charts“ waren die Zahlen gegen 3-Bets bisher auf alle Hände bezogen.
- **Eigenes Turnier** (`icm/turnier.js`, Fenster `#t-set`): Name, Preise in Buy-ins (`turPreise` liest Aufzählungen, Zeilen und Bereiche „10-18: 2,5“), Starter, Durchschnitt, Umfang (26, 78 oder 208 Situationen; ein größerer enthält die kleineren), dazu eigene Tische mit Stacks je Position.
  Gespeichert in `pokertrainer-turniere`; `turMischen()` hängt fertige Situationen an `ICMD` an (Schlüssel `e1:9-1`, Auszahlung am Datensatz in `pv` mit `eigen: 1`), dadurch funktionieren Spielen, Drill, Protokoll und Charts ohne Sonderfälle.
  Neue Turniere sind bei „Preisverteilung“ sofort mit ausgewählt (`SET.icm.tur` merkt sich, welche schon bekannt sind). „Nur dieses Turnier spielen“ lässt auch die mitgelieferten Satellites weg.
- Gerechnet wird in Web Workern (`turArbeiterUrl`): Der Code kommt aus der Seite selbst (Block `engine` und alles zwischen `/*ICM-BEGIN*/` und `/*ICM-SOLVE-END*/`), Zahl = Prozessorkerne − 2. Anhalten und später weiterrechnen geht.
- `icmSolve` ist aus `werkzeuge/icm/loesen.js` nach `web/js/app/icm/loesen.js` gewandert (`icmLoeser`, `icmRechne`, `icmOffen`, `icmKurz`) und rechnet beim Verlängern weiter statt von vorn. Ergebnis unverändert (pb11 identisch).
- Situationen stellt `icm/turnier-spots.js` zusammen (`turSpots`, fester Startwert): Final Table 9 bis 2, Bubble, Pre-Bubble, im Geld; Satellites, wenn alle Preise gleich sind. Vorlagen `TUR_FT`/`TUR_TISCH` benutzt auch `rechnen.js`.
- Mitgeliefert: `data/icm-turnier.json` = Turnier des Nutzers (100, 40, 20, 12, 8, 6, 5, 5, 4; zusammen 200 Buy-ins), fertig gerechnet, noch mit 200 Startern. Richtig sind 144 Spieler mit zusammen 200 Buy-ins (Angabe vom 26.12.), so steht es in `turnier.txt`; die 208 Tische dafür rechnet sein PC, das Ergebnis ersetzt die eingebauten. Durchschnitt 15 bb: aus seinem Zeitplan geschätzt (13:00 bis 20:00 Uhr, 350 Minuten Spielzeit, Levels unbekannt; je nach Startstack 10 bis 20 bb bei neun Spielern). In der App änderbar.
- **Charts** (`icm/charts.js`): Umschalter „Chip-EV (Cash) / Turnier (ICM)“. Jede der 258 mitgelieferten und jede eigene Situation mit Position, Spot, Gegner; Klick auf eine Hand zeigt Häufigkeit und EV.
- **Batch-Datei**: `werkzeuge/pc-rechnen/turnier.js` + `turnier.txt` + `Turnier rechnen.bat`; `packen.sh <node.exe>` baut zusätzlich `chip-compass-turnier-rechnen.zip`. Ergebnis `mein-turnier.json`, in der App mit „Ergebnis laden“. Die Verteilung auf Prozesse steckt jetzt in `pool.js`.
- **Logo**: `make_logo.py` erzeugt nur noch runde Chips ohne Fläche. Fenster-, Tab- und Taskleistensymbol ist `logo_small.svg` als eingebettetes SVG (`<!--ICON-->` in `bundle.py`), Android bekommt eine Vektorgrafik (`drawable/ic_launcher_fg.xml`),
  die PWA `logo.svg`. Nur wo Windows, iOS oder altes Android Bilder verlangen, gibt es welche: `.ico` (16 bis 256 px), `ic_launcher.png`, `maske.svg` für zugeschnittene Symbole.
- **Fenstertitel** (`titel.js`): „Chip Compass“. Der Browser setzt ihn immer links; im eigenen Fenster rücken ihn breite Leerzeichen in die Mitte (U+200B davor, sonst schneidet der Browser sie ab), solange das Fenster vorn ist. Unter Linux geprüft, unter Windows nicht prüfbar.
- Tests: `tests/seite/icm_turnier.py` (neu); `icm_prebubble`, `icm_reihenfolge` (jetzt 258 + 26 Situationen), `icm_sat` angepasst.

### Neu in Version 143 (ICM preflop so genau wie Chip-EV, Chart über der Auszahlung)
Wünsche des Nutzers: „kannst du es genauso genau wie chip ev machen?“ (55 foldete, wo 44 raiste) und im Tab „ICM“ sowie im Drill ICM: „Titel weglassen“, Chart über die Auszahlung.
- Ursache: Der Wert eines gecallten Pots kam aus Equity × geschätzter Realisierung (`ICM_SL/OF/SLO/OFO`, `ICM_HU/HUL`). Diese Konstanten sind entfernt.
- Neu: Der Anteil am Pot kommt aus 689 Flop-Lösungen des nativen Solvers in 51 Turnier-Spots (mit Ante, SPR 0,8 bis 10). `icmShare()` rechnet ihn aus Equity,
  Streuung und Eigenschaften der Hand, Position und SPR (`web/data/icm-potanteil.json`, Block `ICM_ANT`). Weggelassene Spots (leave-one-out): Fehler 0,045 des Pots statt 0,112.
- ICM ab dem Flop: 664 weitere Lösungen, dieselben Flops in Chips und in Preisgeld (37 Spots). `icmPress()` verschiebt den Anteil je nach Druck auf beide Spieler;
  Druck = nötige Equity für ein All-in − ½, Steigung mindestens 0,15 (Satellites liegen meist außerhalb der Messung). Weggelassene Spots: Fehler 0,50 bb statt 0,87 bb, im Median 0,16 statt 0,40 bb.
- Heads-up in Chips gegen poker.academy (Limp/Raise in %): 20 bb 71/23 (dort 73/25), 40 bb 49/50 (44/53), 60 bb 19/74 (35/62).
- Alle 258 Situationen neu gelöst, Auszahlungen unverändert, Stacks bis auf die 86 Tische (unten) auch. Beim Eröffnen spielt die schlechtere von zwei klar vergleichbaren Händen (z. B. 44 gegen 55) nur noch in 0,14 % der Fälle öfter, mit höherem EV in 0,17 % (bis 142: 0,11 % und 0,57 %);
  bei Antworten 1,40 % und 2,82 % (bis 142: 1,03 % und 2,91 %), dort oft echte Blocker-Effekte. Gerechnet auf dem PC des Nutzers mit 5000 bis 20000 Durchgängen:
  `werkzeuge/pc-rechnen/packen.sh <node.exe>` baut dafür `chip-compass-icm-rechnen.zip` (Doppelklick, Ergebnis `icm-ergebnis.json` als `werkzeuge/icm/teil0.json` ablegen, dann `uebernehmen.js`).
  Prüfprotokolle aus älteren Versionen passen deshalb nicht mehr zu `protokoll_pruefen.js`.
- Sehr kleine Ranges: Unter etwa 24 Kombos (`icmTeil`) zählen Schnitt und Streuung aus den Messungen (`ICM_TYP`), und der Rest bis zum ganzen Pot geht an den anderen (`icmRest`).
  Ohne das hing der Wert eines Calls an der eigenen Call-Range: Call war +0,27 bb wert, solange niemand callte, die Lösung pendelte und zeigte 99 als Fold.
- `rechnen.js` prüft nach dem Lösen, bei wie vielen Händen noch über 0,05 bb verschenkt werden (`offen`), und rechnet bis 20000 Durchgänge weiter, solange es über 1 % sind. Ersetzt die feste Liste.
- Der Solver hat für die Messung `thinRiver` (fasst je zwei River-Ränge zusammen), Standard aus; die App rechnet unverändert.
- „kannst du die gesamte icm rechnung genauer machen … bitte die Graphikkarten berechnung nutzen“: Ab dem Flop rechnet `/api/solve` mit `icm` jetzt schärfer (`sharp` in `parseSolve`,
  `sizesIcm`): Ziel 0,4/0,2/0,1 % vom Pot (Flop/Turn/River, sonst 1/0,5/0,3), 2,5-faches Zeitbudget, am Flop alle Turn-Karten einzeln, ab dem Turn mehr Bet-Größen.
  Flop und Turn nur mit Grafikkarte (`gpuReady()`), der River immer. Die Karte rechnete ICM schon seit Version 133. `icmV` im Cache-Schlüssel trennt alte, gröbere Lösungen.
- „weniger als 9 spieler am tisch wäre ja in der Realität auch so“: Tische sind gleichmäßig besetzt (`tische()` in `rechnen.js`): 10 übrig = 5 und 5. Betrifft 86 Situationen,
  die überzähligen Plätze sind samt Stack ins Feld gewandert. Test in `icm_reihenfolge.py`. `icmDeal()` überspringt bei festem Gegner Tische, an denen das Paar fast nie zum Flop kommt (`icmFlopRate`), sonst fand es seltene Paare manchmal nicht.
- „Warum?“ leitet den eigenen Pot-Anteil jetzt aus dem EV ab. Chart ohne die Überschrift „Was du machen sollst“; `#p-chart`/`#d-chart` stehen vor `#p-pay`/`#d-pay`.
- `werkzeuge/pc-test/packen.sh` baut `out/chip-compass-test.zip`: Test per Doppelklick auf dem Windows-PC (Rechenkern, Karte gegen Prozessor, Programm mit eigenem Datenordner). Die Tests mit Browser laufen nur unter Linux.
- Tests: `tests/seite/icm_reihenfolge.py` (neu), `tests/seite/icm_auswahl.py`.

### Neu in Version 142 (verbleibende Spieler deutlich, Auszahlung im Rückblick)
Wunsch des Nutzers: „spieler left“ besser kenntlich machen, als ganze Zahl und nach Abstand zur Bubble relativ zum Feld gefärbt (Bubble rot, weit weg grün).
- `icmHead()`: Feld `.icmn` mit der Spielerzahl. Farbe `icmHeat()`/`icmHeatCss()`: (übrig − bezahlt) / Starter, 0 % rot, 5 % gelb, ab 10 % grün; im Geld immer grün. Satellites zählen bis zu den Tickets. `icmStart()` = gestartete Spieler (Situation, sonst Name der Preisverteilung).
- Text „alle im Geld“ hängt jetzt an der Spielerzahl statt an der Phase: Zwei Final Tables mit 9 Spielern zahlen nur 7 Plätze, dort stand es falsch.
- Rückblick auf frühere Spots und Hände: Die Auszahlungstabelle wird mitgespeichert (`pay` in `ARCHS`), vorher blieb die des aktuellen Spots stehen.
- Test: `tests/seite/icm_uebrig.py`.

### Neu in Version 141 (Chart und Range im Tab „ICM“, Einstellungen im Kopf, Drill nach Positionen)
Wünsche des Nutzers: Chart „was ich machen soll“ und Range auch im Tab „ICM“; die Einstellungen des Bereichs neben „Einstellungen“; im Drill ICM bestimmte Spots üben, z. B. Button gegen Big Blind.
- Tab „ICM“: `#p-chart` (dritte Spalte) zeigt nach jeder Preflop-Entscheidung die Lösung für alle Hände (`icmSolHTML`) und die Range des Gegners (`icmOppHTML`), ab dem Flop die Range des Gegners (`icmOppPost`). Schalter `ICMS().vor`: schon vor der Entscheidung. Der Chart in der Fehler-Bewertung entfällt dafür, der Rückblick speichert ihn mit. `icmNode().sol()` liefert die Lösung ohne Wahl. Einen Chart ab dem Flop gibt es nicht, der Solver liefert dort nur die eigene Hand.
- Zahnrad-Knöpfe von „ICM“ und Drill stehen ab 1000 px in `.topset` im Kopf (`place()` in `einstellungen.js`), sichtbar ist nur der des offenen Bereichs. Auf dem Handy unverändert.
- Drill ICM: „Deine Position“ (`hp`) und „Dein Gegner“ (`vp`), leer = alle. `icmPairs()` liefert mögliche Paare je Tischgröße, `icmFits()` sperrt unmögliche Knöpfe, `icmPick(need)` nimmt nur passende Situationen. Beim Eröffnen gibt es keinen Gegner (außer SB gegen BB). Ab dem Flop folden bei festem Gegner alle anderen.
- Test: `tests/seite/icm_auswahl.py`.

### Neu in Version 140 (Pre-Bubble im ICM-Training)
Wunsch des Nutzers: bei ICM auch die Phase vor der Bubble üben, „10 % Menschen vor der Bubble“.
- Neue Phase „Pre-Bubble“ (`pbub`) im Tab „ICM“ und im Drill: Bis zum Geld müssen noch 10 % aller gestarteten Spieler ausscheiden (300 gestartet, 36 bezahlt: noch 66 Spieler). Alte Einstellungen werden einmal ergänzt (`v140`).
- 40 neue Situationen, jetzt 258: zwei je echter Preisverteilung und 24 gewürfelte (`zz72` bis `zz95`) mit mindestens 100 Spielern. Feld `ent` = gestartete Spieler, steht im Kopf über dem Tisch. Durchschnitts-Stack 26 bis 36 bb.
- Die bisherigen Situationen und ihre Lösungen sind unverändert. Achtung: `rechnen.js` erzeugt 42 der alten Situationen heute mit anderen Stacks als in `icm-situationen.json` gespeichert (schon in Version 139 so); alte deshalb nicht einzeln neu rechnen, ohne das zu beachten.
- Test: `tests/seite/icm_prebubble.py`.

### Neu in Version 139 („Warum?“ nach Turnier-Entscheidungen)
Wunsch des Nutzers: erklären, warum der ICM-Solver so spielt, im Tab „ICM“ anstelle von „So wird bewertet“ und auch im Drill.
- `web/js/app/icm/erklaerung.js`: Block „Warum?“ in der Bewertung (dadurch auch im Rückblick). `icmWhyPre()` preflop, `icmWhyPost()` ab dem Flop; ersetzt die Zeile „ICM-Druck“.
- Vergleich mit Chips: dieselbe Entscheidung in Chips, der Gegner spielt weiter seine ICM-Strategie. Preflop `icmChips()` (`icmTree` mit `sc.chips`, höchstens ~35 ms je Situation), ab dem Flop `Solver::rootEVChips()`. Das ist nicht die Chip-Lösung des ganzen Spiels.
- `/api/solve` mit ICM liefert im fertigen Ergebnis zusätzlich `evC` (EV in Chips), `fold` (Folds des Gegners je Bet/Raise) und `eqC` (Equity, wenn er weiterspielt), siehe `Solver::replyTo()`. Alte Lösungen aus dem Zwischenspeicher haben das nicht, dann fehlen diese Sätze. Der Browser-Solver rechnet dasselbe selbst (`why()`).
- „nötig wären x % Folds“ preflop: aus dem EV der Aktion und dem Wert, wenn alle folden; ab dem Flop für einen reinen Bluff ohne Equity.
- „So wird bewertet“ gibt es nur noch auf dem Handy (Cash Game) und an anderen Stellen; die Preflop-Grenzen stehen jetzt unter „So wird mit ICM gerechnet“.
- Tests: `tests/seite/icm_warum.py` (rund 30.000 Texte gegen die EVs der Lösung), `tests/programm/icm_warum.py`.

### Neu in Version 138 (Platz auf allen Bildschirmen, Bedeutung der Knöpfe)
Wunsch des Nutzers: ungenutzten oder schlecht verteilten Platz auf allen Bildschirmgrößen nutzen, Inhalte, Funktionen und Stil behalten; Knöpfe in ihrer Bedeutung anpassen, wo nötig.
- Alle Regeln je Bildschirm stehen in `web/css/bildschirme.css` (Übersicht oben in der Datei). Höhenmaße nehmen `var(--vh)` statt `100vh`, weil große Monitore mit `zoom` vergrößert werden.
- Laptop ab 1280 px im Querformat (Seitenverhältnis ab 31:20), sonst ab 1700 px: drei Spalten. Die Tischgröße hängt seit v125 an der Fensterhöhe, der Tisch verliert dadurch nichts (v118 hatte die Grenze deshalb auf 1700 gesetzt). „Letzte Spots“ steht jetzt oben in der dritten Spalte, darunter Chart und Range. Bedingung doppelt: CSS und `SPALTEN3` in `drill-preflop.js`; verschoben wird nur noch an einer Stelle (`place()` in `einstellungen.js`).
- Ab 2200×1100 px alles 1,2- bis 2-mal so groß; ultrabreit stehen im Turnier-Drill Lösung und Range nebeneinander.
- 640 bis 999 px: volle Breite, Drill-Bewertung und Chart nebeneinander; Handy quer (Höhe bis 560 px): Tisch links, Entscheidung rechts.
- Niedrige Fenster (bis 740 px): flachere Aktionsleiste und etwas kleinerer Tisch, eigene Karten bleiben frei. Handy hochkant unverändert.
- Bedeutung: Auswahlgruppen und Bereiche sind benannt, Zahnrad-Knöpfe sagen, was sie einstellen, „Hand-Historien laden“ geht mit der Tastatur, Pfeiltasten wählen im Chart eine Hand, Tab bleibt im offenen Fenster. Zurücksetzen-Links sind rot und fragen nach (`sicher()`), vorher war die Statistik mit einem Klick weg.
- Tests: `tests/seite/platz.py` (viele Größen, Umschalten zwischen den Spalten), `tests/seite/bedeutung.py`.

### Neu in Version 137 (Code neu geordnet, nichts am Verhalten geändert)
Wunsch des Nutzers: „kannst du die gesamte software refactorn“. Aufbau siehe Teil A.
- Oberfläche: eine Datei mit rund 4.500 sehr langen Zeilen in Module zerlegt, die Riesenfunktionen (`playHand`, `postflop`, `newDrill`, Review) aufgeteilt, doppelter und unbenutzter Code entfernt.
- Programm: `main.cpp` und Solver in Bausteine zerlegt, gemeinsame CFR-Bausteine in `core/cfr.hpp`. Unbenutztes (Study-Ansicht, Chance-Sampling) entfernt.
- Bau, Tests und Rechen-Werkzeuge je an einem Ort, ohne feste Pfade.
- Einzige Verhaltensänderung: kaputte Anfragen an das Programm (ungültige Zeichen, zu kurze Listen) geben eine Fehlermeldung statt eines Absturzes.
- Geprüft gegen Version 136: 29 aufgezeichnete Abläufe der Oberfläche gleich, Solver-Antworten (River, Turn, Flop, 3-Wege; PC und Handy-Fassung) Zahl für Zahl gleich, Rechenzeit gleich, Charts nachgerechnet gleich.
- Falle: `Discount` im Solver als Wert übergeben, nicht als Referenz (Referenz kostet 9 bis 17 % Tempo).

### Neu in Version 136 (Turnier-Drill: Street wählbar)
Wunsch des Nutzers: im Drill auch mit „Turnier (ICM)“ die Street wählen (bisher nur Preflop).
- Neue Auswahl `ICMS().st` (`pre`, `0`, `1`, `2`; Standard Preflop). Ohne Preflop sind „Preflop-Spots“ und „Nur knappe Hände“ ausgeblendet.
- `icmDeal()` teilt aus, bis nach den ICM-Strategien ein Pot zu zweit den Flop erreicht; `icmDrillPost()` nutzt `postflop()` mit `mode:'i'`, `icm` und `drill:{street}`. Streets davor spielt der Computer, Spots ohne echten Fehler werden übersprungen.
- `icmPrefill()` rechnet 6 Spots voraus (Karten und Startwert gemerkt, dadurch gleicher Ablauf und fertige Lösung im Programm).
- Statistik `i` füllt jetzt alle Streets, Serie über alle Streets (`ST.is`); Population-Exploits gelten nie mit ICM.
- Test: `tests3/t_icm_street.py` (Browser und Programm, danach `sv/icm_check.js`).

### Neu in Version 135 (Drill blieb nach verdrängter Rechnung hängen)
Gefunden im Prüfprotokoll des Nutzers (`r0.ev is not iterable`, 2-mal im Drill ab dem Flop).
- Eine neue dringende Rechnung stoppt alle laufenden dringenden. War die gestoppte noch nicht begonnen, kam eine leere Antwort (`{done:true}`), der Drill brach ab und blieb bei „Solver prüft den Spot …“ stehen. War sie begonnen, galt das unfertige Ergebnis als fertig.
- `/api/result` meldet jetzt `error` (nichts gerechnet) bzw. `pr:true` (vorzeitig gestoppt); `startSolveNative` wirft dann einen Fehler, und Spot-Prüfung, Bewertung und Gegner rechnen einmal neu (nicht für beendete Hände, `dead()`).
- Test: `tests3/t_abbruch.py` (`ART=leer` / `ART=echt`, mit `ALT_HTML` lässt sich der alte Fehler nachstellen).

### Neu in Version 134 (wechselnde Auszahlungen, Satellites)
Wunsch des Nutzers: bei jedem Spot eine andere Auszahlungsstruktur, dazu Satellites mit 5 bis 25 gleich viel werten Tickets, und ein Vergleich mit einem Open-Source-ICM-Tool.
- 72 neue Situationen `zz…` mit je eigener, gewürfelter Auszahlung (`rndPay()` in `sv/icm_solve.js`: 45 bis 900 Spieler, 10 bis 18 % bezahlt, Steilheit und Mindestpreis zufällig) und 42 Satellites `sa…` (5 bis 25 Tickets, jede Zahl zweimal, 1 bis 5 Spieler vor dem Ende). Die Auszahlung steht in der Situation selbst (`pv`), nicht in `icm_pays.json`. Vorgerechnet, nicht im Spiel gewürfelt: Eine Preflop-Lösung dauert bis zu 30 s.
- `icmPick()` nimmt nie zweimal hintereinander dieselbe Auszahlung (`icmLast`).
- Neue Phase „Satellite“ (`sat`), neue Preisverteilung „Zufällig“ (`zz`); alte Einstellungen werden einmal ergänzt (`v134`). Der Filter „Preisverteilung“ gilt nicht für Satellites.
- Auszahlungstabelle ab 13 Zeilen dreispaltig (`ptg3`), damit am Laptop nichts zu scrollen ist.
- 1 bb im Satellite = Durchschnittswert eines Big Blinds im Turnier (`icmFlat`/`icmBB`), denn für einen großen Stack ist ein weiterer Big Blind fast nichts wert. Verlust zusätzlich in Prozent von einem Ticket.
- Vergleich mit Open Source: `@poker-apprentice/icm-calculator` 1.0.0 (npm, MIT) und `Roadplaslicer/poker-icm-calculator` (GitHub, Python). Bis 21 Spieler exakt gerechnet, größte Abweichung unter 0,0001 Buy-ins; größere Felder nur per Simulation, Unterschiede im Rahmen des Zufallsfehlers. Aufruf der npm-Fassung: Preise vorher mit 1.000.000 malnehmen, sie rundet auf Cent.
- Die Stacks der 104 alten Situationen in `icm_out.json` sind teils anders gemischt als `icm_solve.js` sie heute erzeugt; maßgeblich ist `icm_out.json`.
- Situationen, die pendeln (z. B. `zz28`, `sa30`), laufen mit 20000 statt 2500 Durchgängen (Liste in `icm_solve.js`).
- Tests: `tests3/t_icm_sat.py`.

### Neu in Version 133 (Tab „ICM“, ICM auch ab dem Flop)
Wunsch des Nutzers: im Tab „Spielen“ keine Cash-Game-Auswahl mehr, Tab heißt „ICM“; Chip-EV übt er im Drill. Und: prüfen, ob wirklich mit ICM entschieden wird.
- Am PC heißt der Tab „ICM“ (Adresse weiter `#spielen`), `icmPOn()=icmPC()`; Auswahl Cash/Turnier und Freizeit-Tisch sind dort ausgeblendet. Handy und schmales Fenster unverändert „Spielen“ mit Cash Game. Drill-Auswahl heißt „Chip-EV (Cash)“ / „Turnier (ICM)“.
- **Bis Version 132 rechnete der Solver ab dem Flop in Chips.** Jetzt mit ICM: `icmUtil()` erzeugt je Spieler eine Tabelle (129 Stützstellen) „Endstack → Preisgeld in bb“, `/api/solve` nimmt sie als `icm` [am Zug, Gegner], `Spot::util`/`Solver::val` werten damit Fold, Showdown und All-in (Prozessor und Grafikkarte; Browser-Solver ebenso). Abstand zu GTO dann Best Response minus eigener Wert (`profileValue`), weil das Spiel kein Nullsummenspiel mehr ist.
  Einschränkung: Split Pots bei All-in vor dem River zählen als halber Gewinn (Equity-Matrix), am River genau.
- Anzeige: nötige Equity ab dem Flop mit ICM (`callReq`), Vergleich zu Chips in der Bewertung.
- Prüfung Preflop: 223.080 Call/Fold-Entscheidungen am Final Table mit eigener ICM- und Equity-Rechnung (Python/C) nachgerechnet, EV im Mittel 0,05 bb auseinander (Zufallsfehler der Equity).
- Sehr selten erreichte Spots (Gegenspiel auf Züge unter 1 %) sind nicht ausgelernt. Einzeln nachlernen macht das Gleichgewicht schlechter (getestet, verworfen); nur die Anzeige wird bereinigt.
- Tests: `tests3/t_icmpost.cpp` (River mit bekannter Lösung), `t_gpu.cpp` mit ICM-Fällen, `sv/icm_check.js` prüft die nötige Equity ab dem Flop.

### Neu in Version 132 (Tabelle „Je Street“ nach Spielerzahl)
Wunsch des Nutzers: die Tabelle mit Trefferquote und EV-Verlust je Street nach den Gruppen aufteilen.
- Über der Tabelle „Je Street“ (Spielen, Drill, Freizeit-Tisch) Auswahl „Spieler“: Alle, 9, 8–6, 5–3, 2 (`SET.decN`, `SZL`, `hudTable`). Gruppen werden aus `LOG` gerechnet, seit dem letzten Zurücksetzen; kombinierbar mit letzte 100/500.
- Am PC hat jetzt auch der Drill Turnier (ICM) diese Tabelle (nur Preflop gefüllt).
- Verdeckte Drill-Hand („Bewertung am Ende“): `__dFreeze` merkt Zeit und Stand vom Handbeginn, die Umschalter wirken dort jetzt auch, ohne die laufende Hand zu verraten.
- Test: `tests3/t_jestreet.py`.

### Neu in Version 131 (Statistik nach Spielerzahl filtern)
Wunsch des Nutzers: Statistik nach Full Ring (9), 8–6 und 5–3 Spielern filtern; dazu Heads-up (2).
- Neue Zeile „Spieler am Tisch“ (`#s-sz`, `SV.sz`, `szOf`, `szOk`), wirkt auf Übersicht, Preflop, Postflop und HUD (auch „Je Street“ und Hand-Historien).
- Postflop-Züge speichern jetzt ebenfalls die Spielerzahl `n`. Ältere bekommen sie beim Start vom zeitlich nächsten Eintrag derselben Quelle (`logFillN`, höchstens 10 Minuten entfernt, Kennzeichen `nz`), sonst zählen sie nur unter „Alle“.
- Review speichert die echte Spielerzahl der Hand (vorher mindestens 6, weil die Charts dort beginnen); alte Review-Einträge behalten 6.
- Test: `tests3/t_spielerzahl.py`.

### Neu in Version 130 (Final Table mit 2 bis 8 Spielern)
Wunsch des Nutzers: auch Final-Table-Spots, wenn nur noch 2 bis 8 Spieler übrig sind.
- `TABLES` kennt jetzt 2 bis 5 Spieler (nur für Turniertische; Cash Game weiter 6 bis 9). Heads-up: SB = Dealer, preflop zuerst, ab dem Flop in Position (`postflop`, `icmTree`).
- Je Verteilung Situationen mit 8, 7, 6, 5, 4, 3 und 2 Spielern, zusammen 104. Auswahl „Spieler am Final Table“ (`SET.icm.fn`); `icmPick()` zieht erst Phase, dann Gruppe.
- (Seit Version 143 ersetzt.) Heads-up hat eigene Schätzwerte (`ICM_HU`, `ICM_HUL`), abgeglichen mit https://poker.academy/blog/post/how-to-play-heads-up-poker-in-tournaments. Mit 2 Spielern
  ist ICM dasselbe wie Chips, es gibt keinen ICM-Druck.
- Test: `tests3/t_icm_ft.py`.

### Neu in Version 129 (ICM-Prüfprotokoll, alle Stacks sichtbar)
Wunsch des Nutzers: ein Protokoll nur für ICM zur Funktionsprüfung; am Turniertisch alle Stackgrößen sehen, auch wenn nur ab dem Flop gespielt wird.
- Turniertisch (`T.rk` gesetzt): gefoldete Sitze zeigen weiter ihren Stack (weiß auf dunkel) statt „Fold“.
- `ICMLOG` in `icm_ui.js`: jede Turnierhand aus Spielen und Drill mit Situation, Karten, Lösung, EVs, Bewertung, Postflop-Entscheidungen (`ctx.trace` in
  `postflop`), Verlauf und Ergebnis, dazu Programmfehler. Nur localStorage (`chip-compass-icmlog`, ohne `pokertrainer`-Vorsatz, damit es nicht in die Datenbank geht),
  höchstens 300 Einträge. Speichern und Leeren im Zahnrad der Turnier-Auswahl unter „Prüfprotokoll“.
- Nachrechnen: `node sv/icm_check.js <datei.json>` (ICM am Final Table mit eigener exakter Formel, eigener Showdown-Vergleich, Chips, EVs, Bewertung).
- Test: `tests3/t_icm_log.py`.

### Neu in Version 128 (Turnier: nur ab dem Flop, Auszahlungsschlüssel)
Wunsch des Nutzers: Auszahlungsschlüssel aus dem Internet statt der Tabelle aus seinem Bild, und im Turnier nur ab dem Flop spielen können.
- „Nur ab dem Flop spielen“ in der Turnier-Auswahl von „Spielen“ (`data-iflop`, gleiche Einstellung wie im Cash Game: `SET.L.s.flop`). `icmPlay(keep)`: solange `AUTO`
  an ist, zieht der Computer deine Aktion nach Häufigkeit, zeichnet und zählt nichts und teilt still neu aus, bis ein Flop erreicht ist.
- Verteilung `gg` entfernt. Neu `f3` und `f5`: offizieller Auszahlungsschlüssel des Foxwoods Casino (Prozent vom Preistopf nach Teilnehmerzahl), gerechnet mit
  300 und 500 Spielern, Buy-in ohne Gebühr. Jetzt 8 Verteilungen, 56 Situationen; Kennungen heißen Verteilung + Nummer (`f50` = f5, Nr. 0).
- `icm_solve.js` rechnet auf Wunsch nur einzelne Verteilungen (4. Argument), `insert_icm.py` ersetzt nur die neu gerechneten.
- Turnier: alle Knöpfe in einer Reihe, damit die Leiste den eigenen Stack nicht verdeckt.

### Neu in Version 127 (Turnier auch in „Spielen“, echte Preisverteilungen)
Wunsch des Nutzers: Turnier (ICM) auch im Tab „Spielen“ mit denselben Einstellungen wie im Drill, dazu die Preisverteilung als Tabelle in
Vielfachen vom Buy-in und 4 bis 8 echte Verteilungen. Das Ganze **nur am PC** (`icmPC()`: Fenster ab 1000 px und nicht Android).
- Umschalter `#p-game` (`SET.icm.onP`), Drill `#d-game` (`SET.icm.on`). Phase, Preisverteilung und eigener Stack gelten für beide gemeinsam.
  Die Auswahl (`#d-icmsel`, `#p-icmsel`) baut `icm_ui.js` aus `ICM_CH`.
- `icmPlay()`: ganze Hand; preflop alle nach den ICM-Strategien, Bewertung über `icmNode()` (gemeinsam mit dem Drill). Ab dem Flop `postflop()`
  mit `mode:'t'`, **in Chips, ohne ICM**. Am Ende steht der Wert des Stacks in Buy-ins vorher und nachher. Statistik getrennt: Modus `'t'`.
- Tischgröße hängt jetzt an der Hand (`T.seats.length`) in `renderTable`, `sitHTML`, `runout`, `showdown`, `postflop`, nicht mehr am globalen `N`.
- `sv/icm_pays.json`: 7 Verteilungen (Tabelle aus dem Bild des Nutzers, 6 Ergebnislisten von cardplayer.com), Preise durch den Buy-in inklusive
  Gebühr geteilt. Annahmen: Tabelle aus dem Bild mit 1 T$ = 1 Buy-in; WSOP Online 2024 mit 141 statt 144 Plätzen (passt zum Preistopf); 50/50: die Zahl der 1.500-$-Plätze
  (118 bis 281) ist aus dem Preistopf errechnet. `icm_solve.js` rechnet je Verteilung 7 Situationen (49 zusammen), Feld `pk`.
- Tests: `tests3/t_icm_play.py` neu, `t_icm.py` angepasst.

### Neu in Version 126 (Drill „Turnier (ICM)“)
Wunsch des Nutzers: Final Table, Bubble und „im Geld, 50 bis 9 übrig“ mit ICM trainieren, die Turniersituation (Durchschnitts-Stack, Platz
nach Chips) gut sichtbar.
- Umschalter „Cash Game / Turnier (ICM)“ im Drill (`#d-game`, `SET.icm`). Eigene Auswahl (`#d-icmsel`): Phase, Spot-Art, eigener Stack. Statistik
  getrennt vom Cash-Drill: Modus `'i'` in `ST.sb`, `ST.hb` und `LOG`. Nur Preflop; „Hand zu Ende spielen“ gilt im ICM-Drill nicht.
- Kopf über dem Tisch (`icmHead`, steckt im Tisch-HTML, damit der Rückblick stimmt), Platz im Turnier an jedem Sitz (`T.rk`).
- `sv/icm_engine.js`: `icmModel` = Malmuth-Harville als Integral über Exponentialzeiten (Trapez in ln t, 70 Stützstellen, gegen die exakte
  Teilmengen-Formel ≤ 1e-5 Buy-ins), andere Tische einmalig vorverrechnet, ~0,05 ms je Bewertung. `icmTree`/`icmPass`/`icmSolve`: Spielbaum
  Open (Raise/All-in, SB auch Limp) → genau ein Antwortender (Call/3-Bet/All-in) → Eröffner (Fold/Call/All-in) → Call/Fold. 4-Bet immer All-in,
  1 bb Ante vom BB. Zuschauer bekommen ihren ICM-Wert, wenn andere aufeinandertreffen. Spieler hinter dem Antwortenden nur als Risiko
  (`ICM_WAKE`, `ICM_SQ`). Lösung mit CFR+ (Mehrspieler, kein Beweis für ein Gleichgewicht; nachgemessen: je Spot-Art im Mittel ≤ 0,001 bb
  Abweichung, gegen 3-Bets bis 0,045 bb).
- (Seit Version 143 gemessen.) Annahmen, die geschätzt sind: Wert gecallter Pots (`ICM_SL/OF/SLO/OFO`, Streuung in `flat`). Eingestellt so, dass 30 bb in Chips (ohne ICM)
  Opens von UTG 18 %, CO 34 %, BTN 40 % ergeben; die Vergleichswerte kamen aus dem Gedächtnis, nicht aus einer Quelle.
- 40 Situationen in `sv/icm_solve.js` (Beispielturnier 360 Buy-ins, 50 bezahlt). Neu rechnen: `for p in 0 1 2 3: node sv/icm_solve.js $p 4 2500`
  (zusammen ~6 min auf 4 Kernen), dann `python3 sv/insert_icm.py <html>`; das setzt auch Änderungen an `icm_engine.js`/`icm_ui.js` ein. Diese beiden
  Dateien sind die Quelle, nicht der Block in der HTML.
- EV-Verlust in bb = Preisgeld-Verlust geteilt durch den ICM-Wert von 1 bb im eigenen Stack.
- Test: `tests3/t_icm.py`. Offen: ICM ab dem Flop, eigene Stacks/Auszahlungen eingeben, ICM-Charts zum Nachschlagen.

### Neu in Version 125 (PC: Platz besser genutzt)
- Am PC (ab 1000 px, nicht in der Handy-Ansicht) steht die Tabelle „Je Street“ nicht mehr über dem Tisch, sondern als Kasten oben in der
  Seitenspalte (`#p-stbox`, `#d-stbox`; `stats()` entscheidet über `DESK = matchMedia('(min-width:1000px)')`). Aufgeklappt schiebt sie
  den Tisch nicht mehr nach unten.
- Tischgröße richtet sich nach der Fensterhöhe: `max-width:min(900px, (100vh − 500px) · 1,5)`, mindestens 420 px. So liegen die eigenen
  Karten nie unter der Aktionsleiste.
- Tests: `tests3/t_platz.py` (2030×1215, 1600×900, 1366×768), `t_bedienung.py` und `t_decr.py` auf den neuen Ort angepasst.
- Baut auf Version 124 (Grafikkarte) auf.

### Neu in Version 124 (Grafikkarte)
Wunsch des Nutzers: Berechnung auf die Grafikkarte. Vorher als eigenständiger Test gemessen (Projektordner `grafikkarten-test/`), Rechner des
Nutzers: Core Ultra 7 155H, RTX 4070 Laptop. Flop Normal bis 1 %: 28,3 s Prozessor, 4,1 s Karte (6,9-fach); Turn 1,86 s / 0,30 s;
Flop Genau 60 Durchgänge 49,2 s / 10,2 s. River bleibt auf dem Prozessor (0,04 s, kürzer als die Vorbereitung). AVX2 brachte nichts.
- `core/gpu.hpp/.cpp`: Vulkan, herstellerunabhängig, `vulkan-1.dll` wird erst beim Start geladen. Gleiches DCFR, gleiches int16-Format und
  gleicher Baum wie `solver.cpp` (`friend struct GpuSolver`). Ebenenweise statt rekursiv: Reach nach unten (`fwd`), Endknoten (`fold`, `allin`,
  `show` mit Präfixsummen gesamt und je Karte), Werte nach oben (`own`, `opp`, `chance`). `avg`/`best` ersetzen `fwd`/`own` für
  `exploitability()`. Große Bäume werden in Gruppen von Karten-Teilbäumen gerechnet (`Chunk`, `SLOT_BYTES`), Abgaben auf ~40 ms begrenzt.
- `core/gpu/shader/*.comp` → `core/gpu/shaders.sh` → `core/gpu/shaders.hpp` (eingecheckt, glslc nur bei Änderungen nötig). `core/gpu/vk`: Vulkan-Header.
- `main.cpp`: nur mit `-DCC_GPU` (build.sh, PC). Die Android-App ist unverändert. `gpuWants`: Flop/Turn über 4 MB Solver-Speicher, nur
  eigenständige Karten. `runJobInner`: `step`/`check`/`fetch`/`release`; fällt die Karte aus, beginnt die Rechnung auf dem Prozessor von vorn.
  Angehaltene Vorausrechnungen geben die Karte frei und machen später weiter. Wächter-Datei `chip-compass-grafikkarte.tmp`: nach zwei
  Abstürzen hintereinander während einer Kartenrechnung bleibt die Karte in dieser Version aus.
- Einstellungen → Für Fortgeschrittene: „Flop und Turn rechnen auf“ (`SET.gpu`, Anfrage `gpu:false`, nicht Teil des Cache-Schlüssels).
  `/api/info` liefert `gpu` (Name) und `gpuWhy`, Ergebnisse `gpu:true`.
- Geprüft und verworfen (Idee des Nutzers): River-Karten gleichen Rangs ohne Flush-Möglichkeit bündeln (`Spot::bundleRiver`, im Programm
  immer aus). 1,7- bis 2,8-mal schneller, Strategie gleich gut, aber auf 5s3sJh bekamen 13–22 % der Hände bei den normalen Bet-Größen eine
  andere Bewertungsstufe (Rechenrauschen: 2–6 %). Der Nutzer hat sich für exakt entschieden.
- Tests: `tests3/t_gpu.cpp` (Karte gegen Prozessor), `tests3/t_gpu.py` (ganzes Programm: Kartenfehler, Pause, Absturzschutz). Ohne echte Karte
  `CC_GPU_SOFT=1` mit Mesa llvmpipe; `CC_NO_GPU=1` schaltet ab, `CC_GPU_FAIL=n` simuliert einen Fehler.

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

### Stand Version 50 (Umstieg auf das native PC-Programm, zur Geschichte)

Der Nutzer will nur noch ein PC-Programm (Windows). Rust ging nicht, weil die Rust-Windows-Bausteine in der Build-Umgebung gesperrt sind; daher **C++17**, gebaut mit MinGW (`x86_64-w64-mingw32-g++-posix`, statisch, nur Windows-System-DLLs).

```
pt/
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

---

## C. Fachliches

## C.1 Worum es geht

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

## C.2 Konventionen im Code
- **Handindex:** `i = a*13+b`, Rang-Index 0 = A … 12 = 2. `a===b` ist ein Paar, `a<b` suited, `a>b` offsuit. Kombos: Paar 6, suited 4, offsuit 12.
- **Chart-Objekt:** `{r: Float32Array(169), c: Float32Array(169)}`. `r` ist die Raise-/All-in-Häufigkeit, `c` die Call-Häufigkeit, Fold = 1−r−c.
- **Flags am Chart-Objekt:**
  - `aiEq`: All-in zählt wie Raise.
  - `callEq`: Call zählt wie Raise.
  - `contEq`: gegen 4-Bet werden Call und All-in als „weiterspielen“ (r+c) bewertet.
- **Positionen:** `0..N-1`, `N-3` = BTN, `N-2` = SB, `N-1` = BB. Namen in `POS`.
- **Tests:** `window.__fast = true` überspringt Animationen und Wartezeiten.

## C.3 Preflop-Charts (`werkzeuge/charts/modell.js`, Referenz-Charts mit GTO-Struktur)

Zahlen und Regeln stammen aus Version 41 bis 45, spätere Änderungen stehen in Teil B. Im Zweifel gilt der Code.

Der alte CFR-Solver  lieferte rein lineare 3-/4-Bet-Ranges (keine Bluffs, kleine Paare und Offsuit-Asse 3-bet pur), BTN zu eng, Blinds verteidigten zu weit. Parameter-Tuning half nicht (Strukturproblem des Equity-×-Realisierung-Modells). Er ist seit Version 137 entfernt.

### Aufbau von `modell.js`
- **RFI:** Range-Strings `RFI100` je Anzahl Spieler dahinter (8 = UTG 9-max … 1 = SB), automatisch auf Zielbreiten `RFI_T` getrimmt (schwächste Hände nach Equity × Realisierung zuerst): 11 / 12,5 / 14,5 / 17,8 / 21,5 / 27,5 / 44 / 45 %. Dadurch sind 6- bis 9-max konsistent. Unter 100 bb verlieren kleine Paare und Suited Connectors aus früher Position an Gewicht, Offsuit-Broadways gewinnen.
- **Gegen Open:** Value-3-Bets = obere Hände nach Equity gegen die obere Hälfte der Open-Range, Menge `a3·W` (gegen enge Opens relativ mehr). Bluffs aus Liste `BL3` (A5s–A2s, Suited-Könige, Suited Connectors …), Anteil 0,4–0,8 der Value-Kombos je nach Open-Breite; gute Calls nur gemischt. Calls: Equity gegen Open-Range × `R()` ≥ Preis + Squeeze-Marge (SB extra Marge).
- **Gegen 3-Bet:** Value-4-Bets = obere Hände nach Equity gegen den Value-Teil der 3-Bet (`v4f`=42 % von dessen Kombos), Bluffs aus `BL4`. Calls über `R(...,p3=1)` mit Dominanz-Malus für schwache Kicker und OOP-Marge. **Minimum Defense:** Eröffner spielt mindestens `pot/(pot+raise)+5 %` weiter.
- **EV-Prüfung der Bluffs:** 3-Bet-Bluffs werden in einer gedämpften Iteration (`blIt`=5) ausgedünnt, wenn der 3-Bet nach EV mehr als `evtol`=0,3 bb schlechter ist als Call/Fold; 4-Bet-Bluffs werden ausgeschlossen, wenn sie gegenüber Call/Fold > 0,3 bb verlieren. Folge: gegen enge Opens (UTG) fast nur Value-3-Bets.
- **Begrenzte EV-Anpassung der 3-Bets (v45):** gedämpfte Iteration (`evIt`=8): Value- und *starke* Call-Hände (`evMerge`=2,2 × Value-Region) wandern Richtung 3-Bet, wenn EV(3-Bet) > max(Call, Fold) (weich, `evW`=0,25 bb); Bluffs werden nur weniger; Gesamt-3-Bet höchstens +30 % (`evCap`). Freie Anpassung aller Knoten (`work/correct.js`) schaukelt sich auf (Modell will linear 3-/4-betten) und wurde verworfen. Stimmigkeit (Chart-Aktionen > 0,35 bb unter EV-Bester): 100 bb 16 % → 6 %, 60 bb 11 % → 6 %, 40 bb 9 % → 2 %; Rest v. a. Value-Untergrenzen bei 4-Bet/5-Bet-Jam.
- **All-in-Knoten exakt:** 4-Bet-Jam (bei `jam4`), 5-Bet-Jam, Call gegen Jam über Fold Equity + Equity mit Card Removal (`WM`, `EQ`), Fictitious Play (200 Iterationen, quadratisch gewichtet). Value-4-Bets callen den 5-Bet-Jam immer, Value-3-Bets callen knappe Jams (bis 3,5 % unter Pot Odds).
- `R(i, role, spr, p3)`: Realisierung je Handtyp (Position, suited, Verbundenheit, Kicker, Set-Implied-Odds), nähert sich bei kleinem SPR 1.
- Neu rechnen: siehe A.4.

### Plausibilität (9 Spieler, 100 bb)
- BTN gegen UTG: 3-Bet 3,9 %, Call 6,9 %. BB gegen BTN: 3-Bet 14 %, Call 47 % (Verteidigung ~61 %). SB gegen BTN: 3-Bet 15 %, Call 5 %.
- BTN gegen BB-3-Bet: 4-Bet 11 % (QQ+/AK + A5s–A2s/KJs/KTs gemischt), Call 38 %, Fold 51 %.
- 40 bb: 4-Bet = All-in, Jam-Ranges enthalten kleine Paare, AQo/AJo und Ass-Bluffs; AKo callt als Value-3-Bet den Jam (früherer Kritikpunkt LJ gegen UTG).

### Datenformat (unverändert)
- `web/data/preflop-charts.json`: `PRE["N|S"] = { f: [RFI je Position 0..N-2], p: { "o-k": "openR,openC,v3R,v3C,v4R,v4C,v5C" } }`, RLE in 5-%-Schritten (`A`–`U`), Snap ≤ 5 % → 0, ≥ 95 % → 1.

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

## C.4 Bewertung (Lichess-artige Kategorien)

Die Kategorien von gut nach schlecht: 0 Bester Zug, 1 Guter Zug, 2 Ungenauigkeit, 3 Fehler, 4 Patzer.

### Preflop (`gradePre`, ab Version 42 nach EV-Verlust)
- EV je Aktion relativ zum Fold in bb: ab 40 bb `evNode(sp.node)` (Spielbaum Open → 3-Bet → 4-Bet → All-in mit denselben Formeln wie `werkzeuge/charts/modell.js`: `eqVs`, `shareIn`, `realz`, Margen `MG`; Gegner spielen nach den Charts), darunter `sp.ev` aus `solvePush`/`solveReshove`. Jedes Chart-Objekt aus `prePair`/`rfiSpot` trägt `node={t,o,k,d}`.
- Aktion der Lösung (Häufigkeit ≥ 5 %): Verlust 0 → häufigste Aktion „Bester Zug“, sonst „Guter Zug“.
- Abweichung: Verlust = EV der besten Chart-Aktion − EV der gewählten Aktion (≥ 0). Grenzen `LOSSQ=[0.1,0.35,1]`: Guter Zug / Ungenauigkeit / Fehler / Patzer.
- Kleiner 3-Bet bei 15–39 bb (`raise3`): EV über `evSmall3` (Eröffner spielt mit `s3Cont` weiter = Call-Range gegen All-in, aufgefüllt bis Minimum Defense + 5 % nach Equity gegen deine All-in-Range; im Spiel nutzt der Gegner dieselbe Range). `ext.r3={h,v,os,t3,S}`.
- Open-Raise bei 15–39 bb: `evRfiShort` (Spieler dahinter nach `solveReshove`, du antwortest bestmöglich); Open-Jam über `solvePush(p).push.ev` (auch ab 40 bb). Iso-Spots: EV von Call für Raise/All-in (`isoSpot` übernimmt `ev`). Call nach eigenem kleinen 3-Bet: EV aus der Equity.
- Ohne EV-Modell bleibt nur Limp (seit Version 149 nur noch im Review: Häufigkeit, Zeile „nicht berechnet“ plus EVs der übrigen Aktionen).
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

## C.5 UI-Wünsche des Nutzers (bitte beibehalten)

- **Layout:** Auf dem PC zwei Spalten: rechts Einstellungen, Feedback und Chart, Aktionen unter dem Tisch. Auf dem Handy eine feste Aktionsleiste unten.
- **Preflop-Optionen:** beim Eröffnen Fold, Raise, All-in (kein Limp, seit Version 149; Ausnahme Small Blind im Turnier), sonst bis zu 4 (Fold, Call, Raise/3-Bet/4-Bet, All-in). Postflop 2–7 Optionen inklusive 2,5×-Pot-Overbet.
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
- **Stacks:** 3–100 bb, optional zufällige Stacks für alle Spieler. Eigener Stack wählbar aus neun Bereichen (`HSB`), mehrere gleichzeitig: 3–5, 6–9, 10–14, 15–19, 20–29, 30–49, 50–79, 80–124, 125–200 bb.

## C.6 Bekannte Grenzen

- **Preflop:** Realisierung ist gemessen bzw. geschätzt, Value- und Bluff-Mengen folgen Regeln nach GTO-Vorbild. Keine Limps im Chart und keine Limp-Knöpfe (SB Raise oder Fold). Bei sehr engen Ranges können einzelne Jam-Calls knapp an den Pot Odds liegen.
- **15–39 bb:** `solveReshove` schätzt Call-EVs mit pauschalen Realisierungsfaktoren.
- **ICM preflop:** Wert eines Calls ist aus Flop-Lösungen abgeleitet, je Spot eine Näherung. Auf eine Eröffnung antwortet höchstens ein Spieler, 4-Bet ist immer All-in, Squeezes dahinter zählen nur als geschätztes Risiko (`ICM_WAKE`, `ICM_SQ`). Am unsichersten: 3-Bet-Pots mit wenig Geld dahinter und Satellites.
- **Browser-Fassung ohne Programm:** grober JS-Solver (8 Turn-Karten am Flop, keine River-Bets). PC und Handy rechnen mit dem nativen Solver.
- **Rückmeldungen des Nutzers:** Er schickt Screenshots. Erst den Spot nachstellen (Position, Stacks, Aktionen) und die geladene Range prüfen, dann ändern.
