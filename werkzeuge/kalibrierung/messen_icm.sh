#!/bin/bash
# Misst alle Szenarien aus daten_icm/ mit dem Solver, vier Prozesse gleichzeitig (zusammen etwa 2 Stunden auf 4 Kernen, je ~1 GB Speicher).
# Ablauf: node szenarien_icm.js → messen_icm.sh → python3 tabelle_icm.py --pruefen → ../icm/rechnen.js. Fertige Szenarien (.ok) werden übersprungen.
set -e
cd "$(dirname "$0")"
N=../../native
mkdir -p $N/build
g++ -O3 -march=native -fopenmp -std=c++17 -I$N/core -I$N/app messen_icm.cpp $N/core/solver{,_tree,_population}.cpp -o $N/build/messen_icm
for p in 0 1 2 3; do
  for f in daten_icm/*.json daten_icm/druck/*.json; do
    o=${f%.json}.$p.out
    [ -e "$o.ok" ] || { OMP_NUM_THREADS=1 $N/build/messen_icm "$f" $p 4 > "$o" && touch "$o.ok"; }
  done &
done
wait
